import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
    createVapidAuthorizationHeader,
    encryptWebPushPayloadAes128Gcm,
} from "./webpush-rfc8291.ts";

type PushKind = "OFFER" | "STATUS" | "CHAT" | "SOS" | "DOCUMENTS" | "SYSTEM" | "SUPPORT" | "FLEET" | "PROMO" | "TEST";

interface SendPushBody {
    tripId?: string;
    notificationId?: string;
    targetUserId?: string;
    selfTest?: boolean;
    kind?: PushKind;
    title?: string;
    body?: string;
    url?: string;
    tag?: string;
}

const CORS_HEADERS: Record<string, string> = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(payload: Record<string, unknown>, status = 200): Response {
    return new Response(JSON.stringify(payload), {
        status,
        headers: {
            ...CORS_HEADERS,
            "Content-Type": "application/json",
            "Connection": "keep-alive",
        },
    });
}

Deno.serve(async (req: Request) => {
    if (req.method === "OPTIONS") {
        return new Response("ok", { headers: CORS_HEADERS });
    }
    if (req.method !== "POST") {
        return jsonResponse({ error: "Method not allowed" }, 405);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
        return jsonResponse({ error: "Missing Supabase function environment configuration" }, 500);
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
        global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: userErr } = await userClient.auth.getUser();
    const callerId = userData?.user?.id;
    if (userErr || !callerId) {
        return jsonResponse({ error: "Unauthorized" }, 401);
    }

    let reqBody: SendPushBody;
    try {
        reqBody = (await req.json()) as SendPushBody;
    } catch {
        return jsonResponse({ error: "Invalid JSON payload" }, 400);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const tripId = typeof reqBody.tripId === "string" ? reqBody.tripId.trim() : "";
    const notificationId = typeof reqBody.notificationId === "string" ? reqBody.notificationId.trim() : "";
    const requestedTargetUserId = typeof reqBody.targetUserId === "string" ? reqBody.targetUserId.trim() : "";
    const selfTest = Boolean(reqBody.selfTest);

    let kind: PushKind = reqBody.kind ?? (selfTest ? "TEST" : "STATUS");
    let title = typeof reqBody.title === "string" && reqBody.title.trim()
        ? reqBody.title.trim().slice(0, 120)
        : "eLift";
    let body = typeof reqBody.body === "string" && reqBody.body.trim()
        ? reqBody.body.trim().slice(0, 260)
        : "Actualização importante da eLift.";
    let defaultUrl = "/notifications";
    let defaultTag = `elift-${kind.toLowerCase()}`;
    let targetUserId: string | null = null;

    if (selfTest) {
        targetUserId = callerId;
        kind = "TEST";
        title = typeof reqBody.title === "string" && reqBody.title.trim()
            ? reqBody.title.trim().slice(0, 120)
            : "Notificações eLift activas!";
        body = typeof reqBody.body === "string" && reqBody.body.trim()
            ? reqBody.body.trim().slice(0, 260)
            : "Este dispositivo está pronto para receber alertas da eLift mesmo fora do app.";
        defaultUrl = "/notifications";
        defaultTag = `elift-test-${Date.now()}`;
    } else if (tripId) {
        const { data: trip, error: tripErr } = await adminClient
            .from("trips")
            .select("id, status, passenger_id, driver_id, offered_driver_id")
            .eq("id", tripId)
            .maybeSingle();

        if (tripErr || !trip) {
            return jsonResponse({ error: "Trip not found" }, 404);
        }

        if (callerId === trip.passenger_id) {
            if (kind === "OFFER") {
                if (trip.status === "REQUESTING" && trip.offered_driver_id) {
                    targetUserId = trip.offered_driver_id;
                    defaultUrl = "/driver/dashboard";
                }
            } else if (trip.driver_id) {
                targetUserId = trip.driver_id;
                defaultUrl = "/driver/dashboard";
            }
        } else if (callerId === trip.driver_id || callerId === trip.offered_driver_id) {
            targetUserId = trip.passenger_id;
            defaultUrl = "/home";
        } else {
            return jsonResponse({ error: "Forbidden for this trip" }, 403);
        }

        defaultTag = `elift-${kind.toLowerCase()}-${tripId}`;
    } else if (notificationId || requestedTargetUserId) {
        const { data: adminMember } = await adminClient
            .from("admin_members")
            .select("user_id, is_active")
            .eq("user_id", callerId)
            .eq("is_active", true)
            .maybeSingle();

        const isActiveAdmin = Boolean(adminMember?.is_active);

        if (notificationId) {
            const { data: notif, error: notifErr } = await adminClient
                .from("notifications")
                .select("id, user_id, title, body, category, action_url")
                .eq("id", notificationId)
                .maybeSingle();

            if (notifErr || !notif) {
                return jsonResponse({ error: "Notification not found" }, 404);
            }

            if (!isActiveAdmin && notif.user_id !== callerId) {
                return jsonResponse({ error: "Forbidden" }, 403);
            }

            targetUserId = notif.user_id;
            title = String(notif.title || title).slice(0, 120);
            body = String(notif.body || body).slice(0, 260);
            defaultUrl = typeof notif.action_url === "string" && notif.action_url.startsWith("/")
                ? notif.action_url
                : "/notifications";
            defaultTag = `elift-notif-${notif.id}`;
        } else {
            if (!isActiveAdmin && requestedTargetUserId !== callerId) {
                return jsonResponse({ error: "Forbidden" }, 403);
            }
            targetUserId = requestedTargetUserId;
            defaultTag = `elift-${kind.toLowerCase()}-${Date.now()}`;
        }
    } else {
        return jsonResponse({ error: "tripId, notificationId, targetUserId or selfTest is required" }, 400);
    }

    if (!targetUserId) {
        return jsonResponse({ sent: 0, skipped: "no_target_user" }, 200);
    }

    const vapidPublicKey = Deno.env.get("VAPID_PUBLIC_KEY") ?? "";
    const vapidPrivateKey = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";
    const vapidSubject = Deno.env.get("VAPID_SUBJECT") || "mailto:suporte@elift.app";

    if (!vapidPublicKey || !vapidPrivateKey) {
        return jsonResponse({ sent: 0, skipped: "vapid_secrets_missing" }, 200);
    }

    const { data: subscriptions, error: subErr } = await adminClient
        .from("push_subscriptions")
        .select("id, endpoint, p256dh, auth")
        .eq("user_id", targetUserId);

    if (subErr || !subscriptions || subscriptions.length === 0) {
        return jsonResponse({ sent: 0, skipped: "no_subscriptions" }, 200);
    }

    const payloadJson = JSON.stringify({
        title,
        body,
        url: typeof reqBody.url === "string" && reqBody.url.startsWith("/") ? reqBody.url : defaultUrl,
        tag: typeof reqBody.tag === "string" && reqBody.tag.trim() ? reqBody.tag.trim() : defaultTag,
    });

    let sent = 0;
    let failed = 0;
    const expiredIds: string[] = [];

    for (const sub of subscriptions) {
        try {
            const encryptedBody = await encryptWebPushPayloadAes128Gcm({
                payloadJson,
                p256dh: sub.p256dh,
                auth: sub.auth,
            });
            const authorization = await createVapidAuthorizationHeader({
                endpoint: sub.endpoint,
                subject: vapidSubject,
                vapidPublicKey,
                vapidPrivateKey,
            });

            const pushRes = await fetch(sub.endpoint, {
                method: "POST",
                headers: {
                    "Authorization": authorization,
                    "Content-Type": "application/octet-stream",
                    "Content-Encoding": "aes128gcm",
                    "TTL": "3600",
                    "Urgency": "high",
                },
                body: encryptedBody,
            });

            if (pushRes.ok || pushRes.status === 201 || pushRes.status === 202) {
                sent += 1;
            } else if (pushRes.status === 404 || pushRes.status === 410) {
                expiredIds.push(sub.id);
            } else {
                failed += 1;
            }
        } catch {
            failed += 1;
        }
    }

    if (expiredIds.length > 0) {
        await adminClient.from("push_subscriptions").delete().in("id", expiredIds);
    }

    return jsonResponse({ sent, failed, pruned: expiredIds.length }, 200);
});
