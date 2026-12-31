import { useEffect, useState } from 'react';
import { Bell, Crosshair, MapPin, RotateCcw, Send } from 'lucide-react';
import { Button } from '../ui/button';
import { classifyPrecisionTier, formatApproximateRadiusLabel } from '../../hooks/geolocation-core';
import {
    getGeolocationPermissionStatus,
    getNotificationsPermissionStatus,
    getPermissionRecoveryInstructions,
    isNotificationsPreferenceEnabled,
    requestExactGeolocationFix,
    requestNotificationPermission,
    setNotificationsPreferenceEnabled,
    type PermissionUiStatus,
} from '../../services/permissions.service';
import {
    hasActiveDevicePushSubscription,
    sendSelfTestPushNotification,
    syncDevicePushSubscription,
} from '../../services/push-subscription.service';

interface DevicePermissionsSectionProps {
    role?: 'passenger' | 'driver' | 'fleet';
    currentAccuracy?: number | null;
    onRecalibrateGps?: () => void;
}

export function DevicePermissionsSection({
    role = 'passenger',
    currentAccuracy = null,
    onRecalibrateGps,
}: DevicePermissionsSectionProps) {
    const [geoStatus, setGeoStatus] = useState<PermissionUiStatus>('prompt');
    const [notifStatus, setNotifStatus] = useState<PermissionUiStatus>(() => getNotificationsPermissionStatus());
    const [notifPrefEnabled, setNotifPrefEnabled] = useState<boolean>(() => isNotificationsPreferenceEnabled());
    const [measuredAccuracy, setMeasuredAccuracy] = useState<number | null>(currentAccuracy);
    const [calibrating, setCalibrating] = useState(false);
    const [pushActive, setPushActive] = useState(false);
    const [testingPush, setTestingPush] = useState(false);
    const [geoFeedback, setGeoFeedback] = useState<string | null>(null);
    const [notifFeedback, setNotifFeedback] = useState<string | null>(null);

    const effectiveAccuracy = currentAccuracy ?? measuredAccuracy;
    const precisionTier = classifyPrecisionTier(effectiveAccuracy);
    const approxLabel = formatApproximateRadiusLabel(effectiveAccuracy);

    useEffect(() => {
        let cancelled = false;
        const syncStatuses = () => {
            void getGeolocationPermissionStatus().then((nextGeo) => {
                if (cancelled) return;
                setGeoStatus(nextGeo);
                setNotifStatus(getNotificationsPermissionStatus());
            });
            void hasActiveDevicePushSubscription().then((active) => {
                if (!cancelled) setPushActive(active);
            });
        };

        syncStatuses();
        const handleVisible = () => {
            if (document.visibilityState === 'visible') {
                syncStatuses();
            }
        };
        document.addEventListener('visibilitychange', handleVisible);
        return () => {
            cancelled = true;
            document.removeEventListener('visibilitychange', handleVisible);
        };
    }, []);

    const handleCalibrateGps = async () => {
        if (calibrating) return;
        setCalibrating(true);
        setGeoFeedback(null);
        onRecalibrateGps?.();

        const res = await requestExactGeolocationFix();
        setGeoStatus(res.status);
        if (res.accuracy !== null) {
            setMeasuredAccuracy(res.accuracy);
        }
        if (res.status === 'denied') {
            setGeoFeedback(getPermissionRecoveryInstructions('geolocation'));
        } else if (res.error) {
            setGeoFeedback(res.error);
        } else if (res.accuracy !== null && classifyPrecisionTier(res.accuracy) === 'approximate') {
            setGeoFeedback(
                `Sinal ainda aproximado (${formatApproximateRadiusLabel(res.accuracy)}). Aproxime-se de uma janela ou active "Localização exacta" nas definições.`
            );
        } else {
            setGeoFeedback('GPS exacto calibrado com sucesso.');
        }
        setCalibrating(false);
    };

    const handleToggleNotifications = async () => {
        setNotifFeedback(null);
        const nextEnabled = !notifPrefEnabled;

        if (!nextEnabled) {
            setNotificationsPreferenceEnabled(false);
            setNotifPrefEnabled(false);
            return;
        }

        const result = await requestNotificationPermission();
        setNotifStatus(result);

        if (result === 'denied') {
            setNotificationsPreferenceEnabled(false);
            setNotifPrefEnabled(false);
            setNotifFeedback(getPermissionRecoveryInstructions('notifications'));
            return;
        }

        setNotificationsPreferenceEnabled(true);
        setNotifPrefEnabled(true);
        if (result === 'granted') {
            const synced = await syncDevicePushSubscription();
            setPushActive(synced);
            setNotifFeedback(
                synced
                    ? 'Notificações activas no telemóvel! Pode testar abaixo.'
                    : 'Notificações permitidas dentro da app. Para receber fora do app, use a eLift instalada pelo Chrome ou Safari.'
            );
        }
        if (result === 'unsupported') {
            setNotifFeedback('Alertas dentro da aplicação activos. Este navegador não suporta notificações de sistema.');
        }
    };

    const handleTestPush = async () => {
        if (testingPush) return;
        setTestingPush(true);
        setNotifFeedback(null);
        const res = await sendSelfTestPushNotification();
        setPushActive(res.ok || (await hasActiveDevicePushSubscription()));
        setNotifFeedback(res.message);
        setTestingPush(false);
    };

    const isNotificationsActive = notifPrefEnabled && notifStatus !== 'denied';

    const geoBadge = (() => {
        if (geoStatus === 'denied') {
            return { text: 'Bloqueada', cls: 'bg-red-50 text-red-700' };
        }
        if (geoStatus === 'unsupported') {
            return { text: 'Indisponível', cls: 'bg-gray-100 text-gray-500' };
        }
        if (precisionTier === 'approximate') {
            return { text: `Aproximada ${approxLabel ?? ''}`.trim(), cls: 'bg-amber-50 text-amber-800' };
        }
        if (precisionTier === 'exact' && effectiveAccuracy !== null) {
            return { text: `Exacta (±${Math.round(effectiveAccuracy)} m)`, cls: 'bg-[#10d772]/15 text-[#0a9e52]' };
        }
        if (geoStatus === 'granted') {
            return { text: 'Permitida', cls: 'bg-[#10d772]/15 text-[#0a9e52]' };
        }
        return { text: 'Por activar', cls: 'bg-gray-100 text-gray-600' };
    })();

    return (
        <section className="space-y-2.5">
            <h2 className="text-xs font-extrabold text-gray-500 px-2 uppercase tracking-wider">
                Permissões e Dispositivo
            </h2>

            <div className="bg-white rounded-3xl overflow-hidden shadow-sm border border-gray-200/80 divide-y divide-gray-100">
                {/* GPS Accuracy Row */}
                <div className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-full bg-[#10d772]/15 flex items-center justify-center text-[#0a9e52] shrink-0">
                                <MapPin size={18} />
                            </div>
                            <div className="min-w-0">
                                <span className="font-bold text-sm text-[#101b0d] block">Localização GPS Exacta</span>
                                <span className="text-xs text-gray-500 block">
                                    {role === 'driver'
                                        ? 'Essencial para radar, ofertas próximas e navegação'
                                        : role === 'fleet'
                                          ? 'Para posicionar garagens no mapa e calibrar o aparelho'
                                          : 'Garante recolha exacta à sua porta'}
                                </span>
                            </div>
                        </div>
                        <span className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold shrink-0 ${geoBadge.cls}`}>
                            {geoBadge.text}
                        </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void handleCalibrateGps()}
                            disabled={calibrating}
                            className="rounded-xl border-gray-200 bg-[#f7f8f6] hover:bg-gray-100 text-[#101b0d] font-bold text-xs h-9 px-3"
                        >
                            {calibrating ? (
                                <>
                                    <RotateCcw size={13} className="mr-1.5 animate-spin text-[#0a9e52]" />
                                    A calibrar GPS…
                                </>
                            ) : (
                                <>
                                    <Crosshair size={13} className="mr-1.5 text-[#0a9e52]" />
                                    {geoStatus === 'granted' ? 'Recalibrar GPS Exacto' : 'Activar GPS Exacto'}
                                </>
                            )}
                        </Button>
                    </div>

                    {(geoFeedback || geoStatus === 'denied') && (
                        <p className="text-xs leading-relaxed rounded-2xl px-3 py-2 bg-[#f7f8f6] text-gray-600 border border-gray-200/70">
                            {geoFeedback || getPermissionRecoveryInstructions('geolocation')}
                        </p>
                    )}
                </div>

                {/* Notifications Row */}
                <div className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-full bg-amber-50 flex items-center justify-center text-amber-600 shrink-0">
                                <Bell size={18} />
                            </div>
                            <div className="min-w-0">
                                <span className="font-bold text-sm text-[#101b0d] block">
                                    {role === 'driver'
                                        ? 'Alertas e novos pedidos'
                                        : role === 'fleet'
                                          ? 'Alertas operacionais da frota'
                                          : 'Notificações da viagem'}
                                </span>
                                <span className="text-xs text-gray-500 block">
                                    {notifStatus === 'denied'
                                        ? 'Bloqueadas nas definições do dispositivo'
                                        : notifStatus === 'granted'
                                            ? 'Activas no ecrã e em segundo plano'
                                            : 'Alertas de chegada, estado e mensagens'}
                                </span>
                            </div>
                        </div>

                        <button
                            type="button"
                            role="switch"
                            aria-checked={isNotificationsActive}
                            aria-label="Activar notificações da viagem"
                            onClick={() => void handleToggleNotifications()}
                            className={`w-12 h-6 rounded-full transition-colors relative shrink-0 ${
                                isNotificationsActive ? 'bg-[#10d772]' : 'bg-gray-200'
                            }`}
                        >
                            <div
                                className={`absolute top-1 w-4 h-4 bg-white rounded-full shadow-sm transition-transform ${
                                    isNotificationsActive ? 'left-7' : 'left-1'
                                }`}
                            />
                        </button>
                    </div>

                    {notifStatus === 'granted' && notifPrefEnabled && (
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                            <span className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold ${
                                pushActive ? 'bg-[#10d772]/15 text-[#0a9e52]' : 'bg-gray-100 text-gray-600'
                            }`}>
                                {pushActive ? 'Push activo neste telemóvel' : 'Push em sincronização'}
                            </span>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={testingPush}
                                onClick={() => void handleTestPush()}
                                className="rounded-xl border-gray-200 bg-[#f7f8f6] hover:bg-gray-100 text-[#101b0d] font-bold text-xs h-9 px-3"
                            >
                                <Send size={12} className="mr-1.5 text-[#0a9e52]" />
                                {testingPush ? 'A enviar…' : 'Testar notificação'}
                            </Button>
                        </div>
                    )}

                    {(notifFeedback || notifStatus === 'denied') && (
                        <p className="text-xs leading-relaxed rounded-2xl px-3 py-2 bg-amber-50/80 text-amber-900 border border-amber-200/80">
                            {notifFeedback || getPermissionRecoveryInstructions('notifications')}
                        </p>
                    )}
                </div>
            </div>
        </section>
    );
}
