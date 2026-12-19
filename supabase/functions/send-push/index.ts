import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
    createVapidAuthorizationHeader,
    encryptWebPushPayloadAes128Gcm,
} from "./webpush-rfc8291.ts";

type PushKind = "OFFER" | "STATUS" | "CHAT" | "SOS";

interface SendPushBody {
    tripId?: string;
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

    const tripId = typeof reqBody.tripId === "string" ? reqBody.tripId.trim() : "";
    const kind: PushKind = reqBody.kind ?? "STATUS";
    const title = typeof reqBody.title === "string" && reqBody.title.trim()
        ? reqBody.title.trim().slice(0, 120)
        : "eLift";
    const body = typeof reqBody.body === "string" && reqBody.body.trim()
        ? reqBody.body.trim().slice(0, 240)
        : "Actualização da sua viagem eLift.";

    if (!tripId) {
        return jsonResponse({ error: "tripId is required" }, 400);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { data: trip, error: tripErr } = await adminClient
        .from("trips")
        .select("id, status, passenger_id, driver_id, offered_driver_id")
        .eq("id", tripId)
        .maybeSingle();

    if (tripErr || !trip) {
        return jsonResponse({ error: "Trip not found" }, 404);
    }

    let targetUserId: string | null = null;
    let defaultUrl = "/home";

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
        tag: typeof reqBody.tag === "string" && reqBody.tag.trim() ? reqBody.tag.trim() : `elift-${kind.toLowerCase()}-${tripId}`,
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
