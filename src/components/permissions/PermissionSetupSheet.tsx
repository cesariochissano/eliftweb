import { useState } from 'react';
import { Bell, Crosshair, MapPin, ShieldCheck, X } from 'lucide-react';
import { Button } from '../ui/button';
import { classifyPrecisionTier, formatApproximateRadiusLabel } from '../../hooks/geolocation-core';
import {
    dismissPermissionOnboarding,
    getPermissionRecoveryInstructions,
    requestExactGeolocationFix,
    requestNotificationPermission,
    setNotificationsPreferenceEnabled,
    type PermissionUiStatus,
} from '../../services/permissions.service';
import { syncDevicePushSubscription } from '../../services/push-subscription.service';

interface PermissionSetupSheetProps {
    isOpen: boolean;
    onClose: () => void;
    geoStatus: PermissionUiStatus;
    notifStatus: PermissionUiStatus;
    accuracy: number | null;
    onRetryGps: () => void;
}

export function PermissionSetupSheet({
    isOpen,
    onClose,
    geoStatus,
    notifStatus,
    accuracy,
    onRetryGps,
}: PermissionSetupSheetProps) {
    const [busyGeo, setBusyGeo] = useState(false);
    const [busyNotif, setBusyNotif] = useState(false);
    const [feedback, setFeedback] = useState<string | null>(null);
    const [localNotifStatus, setLocalNotifStatus] = useState<PermissionUiStatus | null>(null);

    if (!isOpen) return null;

    const effectiveNotifStatus = localNotifStatus ?? notifStatus;
    const approxLabel = formatApproximateRadiusLabel(accuracy);
    const isApprox = classifyPrecisionTier(accuracy) === 'approximate';

    const handleActivateGps = async () => {
        if (busyGeo) return;
        setBusyGeo(true);
        setFeedback(null);
        onRetryGps();
        const res = await requestExactGeolocationFix();
        setBusyGeo(false);

        if (res.status === 'denied') {
            setFeedback(getPermissionRecoveryInstructions('geolocation'));
            return;
        }
        if (res.accuracy !== null && classifyPrecisionTier(res.accuracy) === 'approximate') {
            setFeedback(
                `O sistema ainda devolve localização aproximada (${formatApproximateRadiusLabel(res.accuracy)}). Confirme se a opção "Localização exacta" está ligada nas permissões do telemóvel.`
            );
            return;
        }
        onRetryGps();
        if (effectiveNotifStatus === 'granted' || effectiveNotifStatus === 'unsupported') {
            onClose();
        } else {
            setFeedback('Localização GPS exacta activada.');
        }
    };

    const handleActivateNotifications = async () => {
        if (busyNotif) return;
        setBusyNotif(true);
        setFeedback(null);
        const status = await requestNotificationPermission();
        setLocalNotifStatus(status);
        setBusyNotif(false);

        if (status === 'granted') {
            setNotificationsPreferenceEnabled(true);
            void syncDevicePushSubscription();
            setFeedback('Notificações activadas neste dispositivo.');
            return;
        }
        if (status === 'denied') {
            setNotificationsPreferenceEnabled(false);
            setFeedback(getPermissionRecoveryInstructions('notifications'));
        }
    };

    const handleDismiss = () => {
        dismissPermissionOnboarding();
        onClose();
    };

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label="Permissões da aplicação eLift"
            className="fixed inset-0 z-[1500] bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
            <div className="w-full max-w-md bg-white rounded-t-[2rem] sm:rounded-3xl p-5 pb-[max(20px,env(safe-area-inset-bottom))] shadow-2xl space-y-4">
                <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-2xl bg-[#101b0d] text-[#10d772] flex items-center justify-center shrink-0">
                            <ShieldCheck size={20} />
                        </div>
                        <div>
                            <h2 className="text-base font-black text-[#101b0d]">Experiência completa no telemóvel</h2>
                            <p className="text-xs text-gray-500">Permissões usadas apenas durante as suas viagens</p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={handleDismiss}
                        aria-label="Fechar"
                        className="w-8 h-8 rounded-full bg-gray-100 text-gray-500 hover:bg-gray-200 flex items-center justify-center shrink-0"
                    >
                        <X size={16} />
                    </button>
                </div>

                <div className="space-y-2.5">
                    <div className="rounded-2xl bg-[#f7f8f6] border border-gray-200/80 p-3.5 flex items-center justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                            <MapPin size={17} className="text-[#0a9e52] shrink-0 mt-0.5" />
                            <div className="min-w-0">
                                <p className="text-xs font-extrabold text-[#101b0d]">
                                    Localização Exacta (GPS)
                                </p>
                                <p className="text-[11px] text-gray-600 mt-0.5 leading-snug">
                                    {geoStatus === 'denied'
                                        ? 'Permissão bloqueada. Veja abaixo como reactivar.'
                                        : isApprox
                                            ? `Actualmente aproximada (${approxLabel}). Calibre para o motorista parar à sua porta.`
                                            : 'Encontra a sua rua com precisão em vez de estimativa por antena.'}
                                </p>
                            </div>
                        </div>
                        <Button
                            type="button"
                            size="sm"
                            onClick={() => void handleActivateGps()}
                            disabled={busyGeo}
                            className="rounded-xl bg-[#101b0d] hover:bg-black text-white font-bold text-xs shrink-0 px-3"
                        >
                            <Crosshair size={13} className="mr-1 text-[#10d772]" />
                            {busyGeo ? '...' : isApprox ? 'Recalibrar' : 'Activar'}
                        </Button>
                    </div>

                    {effectiveNotifStatus !== 'unsupported' && (
                        <div className="rounded-2xl bg-[#f7f8f6] border border-gray-200/80 p-3.5 flex items-center justify-between gap-3">
                            <div className="flex items-start gap-2.5 min-w-0">
                                <Bell size={17} className="text-amber-600 shrink-0 mt-0.5" />
                                <div className="min-w-0">
                                    <p className="text-xs font-extrabold text-[#101b0d]">Notificações em Segundo Plano</p>
                                    <p className="text-[11px] text-gray-600 mt-0.5 leading-snug">
                                        {effectiveNotifStatus === 'granted'
                                            ? 'Activas para chegada do motorista e mensagens.'
                                            : 'Avise quando o motorista chegar mesmo noutro aplicativo.'}
                                    </p>
                                </div>
                            </div>
                            {effectiveNotifStatus === 'granted' ? (
                                <span className="text-[11px] font-extrabold text-[#0a9e52] bg-[#10d772]/15 px-2.5 py-1 rounded-full shrink-0">
                                    Activas
                                </span>
                            ) : (
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => void handleActivateNotifications()}
                                    disabled={busyNotif}
                                    className="rounded-xl bg-[#101b0d] hover:bg-black text-white font-bold text-xs shrink-0 px-3"
                                >
                                    {busyNotif ? '...' : 'Permitir'}
                                </Button>
                            )}
                        </div>
                    )}
                </div>

                {feedback && (
                    <p className="text-xs leading-relaxed rounded-2xl bg-amber-50 border border-amber-200/80 text-amber-900 px-3.5 py-2.5">
                        {feedback}
                    </p>
                )}

                <Button
                    type="button"
                    variant="outline"
                    onClick={handleDismiss}
                    className="w-full rounded-2xl h-11 font-bold text-gray-700 border-gray-200"
                >
                    Continuar para a eLift
                </Button>
            </div>
        </div>
    );
}
