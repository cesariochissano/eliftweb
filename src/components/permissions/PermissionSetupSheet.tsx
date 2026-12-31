import { useState } from 'react';
import { Bell, Camera, Crosshair, ExternalLink, MapPin, ShieldCheck, X } from 'lucide-react';
import { Button } from '../ui/button';
import { classifyPrecisionTier, formatApproximateRadiusLabel } from '../../hooks/geolocation-core';
import { isInAppBrowser } from '../../services/driver-onboarding-core';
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
    role?: 'passenger' | 'driver' | 'fleet';
    geoStatus: PermissionUiStatus;
    notifStatus: PermissionUiStatus;
    accuracy: number | null;
    onRetryGps: () => void;
}

export function PermissionSetupSheet({
    isOpen,
    onClose,
    role = 'passenger',
    geoStatus,
    notifStatus,
    accuracy,
    onRetryGps,
}: PermissionSetupSheetProps) {
    const [busyGeo, setBusyGeo] = useState(false);
    const [busyNotif, setBusyNotif] = useState(false);
    const [feedback, setFeedback] = useState<string | null>(null);
    const [localGeoStatus, setLocalGeoStatus] = useState<PermissionUiStatus | null>(null);
    const [localNotifStatus, setLocalNotifStatus] = useState<PermissionUiStatus | null>(null);

    if (!isOpen) return null;

    const effectiveGeoStatus = localGeoStatus ?? geoStatus;
    const effectiveNotifStatus = localNotifStatus ?? notifStatus;
    const approxLabel = formatApproximateRadiusLabel(accuracy);
    const isApprox = classifyPrecisionTier(accuracy) === 'approximate';
    const inAppBrowser =
        typeof navigator !== 'undefined' && isInAppBrowser(navigator.userAgent);

    const handleActivateGps = async () => {
        if (busyGeo) return;
        setBusyGeo(true);
        setFeedback(null);
        onRetryGps();
        const res = await requestExactGeolocationFix();
        setLocalGeoStatus(res.status);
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
            dismissPermissionOnboarding();
            onClose();
        } else {
            setFeedback('Localização GPS exacta activada! Agora active também as notificações.');
        }
    };

    const handleActivateNotifications = async () => {
        if (busyNotif) return;
        setBusyNotif(true);
        setFeedback(null);
        const status = await requestNotificationPermission();
        setLocalNotifStatus(status);

        if (status === 'granted') {
            setNotificationsPreferenceEnabled(true);
            const synced = await syncDevicePushSubscription();
            setBusyNotif(false);
            setFeedback(
                synced
                    ? 'Notificações activadas e telemóvel registado para receber alertas mesmo com o app fechado!'
                    : 'Notificações permitidas! Para alertas com o app fechado, abra sempre a eLift instalada pelo Chrome ou Safari.'
            );
            return;
        }

        setBusyNotif(false);
        if (status === 'denied') {
            setNotificationsPreferenceEnabled(false);
            setFeedback(getPermissionRecoveryInstructions('notifications'));
        }
    };

    const handleDismiss = () => {
        dismissPermissionOnboarding();
        onClose();
    };

    const subtitleByRole =
        role === 'driver'
            ? 'Permita GPS exacto e notificações para receber pedidos e avisos da eLift.'
            : role === 'fleet'
              ? 'Active notificações para acompanhar aprovações e alertas da sua frota.'
              : 'Permissões usadas apenas durante as suas viagens e avisos da eLift.';

    const notifDescription =
        role === 'driver'
            ? 'Receba novos pedidos de viagem, aprovação de documentos e avisos mesmo com o ecrã bloqueado.'
            : role === 'fleet'
              ? 'Receba alertas de motoristas, documentos e actividade da frota no telemóvel.'
              : 'Saiba quando o motorista aceitar e chegar, mesmo fora do aplicativo.';

    const geoDescription =
        effectiveGeoStatus === 'denied'
            ? 'Permissão bloqueada. Veja abaixo como reactivar.'
            : isApprox
              ? `Actualmente aproximada (${approxLabel}). Calibre para maior precisão.`
              : role === 'driver'
                ? 'Necessária para aparecer no radar e receber viagens perto de si.'
                : 'Encontra a sua rua com precisão em vez de estimativa por antena.';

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
                            <h2 className="text-base font-black text-[#101b0d]">Activar permissões da eLift</h2>
                            <p className="text-xs text-gray-500 leading-snug">{subtitleByRole}</p>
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

                {inAppBrowser && (
                    <div className="rounded-2xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-amber-900">
                        <ExternalLink size={15} className="shrink-0 mt-0.5" />
                        <p className="leading-snug">
                            Abriu a eLift num navegador interno (Facebook, Instagram ou WhatsApp). Toque em <strong>⋮</strong> e escolha <strong>“Abrir no Chrome / Safari”</strong> para activar notificações e câmera sem falhas.
                        </p>
                    </div>
                )}

                <div className="space-y-2.5">
                    {effectiveNotifStatus !== 'unsupported' && (
                        <div className="rounded-2xl bg-[#f7f8f6] border border-gray-200/80 p-3.5 flex items-center justify-between gap-3">
                            <div className="flex items-start gap-2.5 min-w-0">
                                <Bell size={17} className="text-amber-600 shrink-0 mt-0.5" />
                                <div className="min-w-0">
                                    <p className="text-xs font-extrabold text-[#101b0d]">Notificações no Telemóvel</p>
                                    <p className="text-[11px] text-gray-600 mt-0.5 leading-snug">
                                        {effectiveNotifStatus === 'granted'
                                            ? 'Activas neste dispositivo.'
                                            : notifDescription}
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

                    <div className="rounded-2xl bg-[#f7f8f6] border border-gray-200/80 p-3.5 flex items-center justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                            <MapPin size={17} className="text-[#0a9e52] shrink-0 mt-0.5" />
                            <div className="min-w-0">
                                <p className="text-xs font-extrabold text-[#101b0d]">
                                    Localização Exacta (GPS)
                                </p>
                                <p className="text-[11px] text-gray-600 mt-0.5 leading-snug">
                                    {geoDescription}
                                </p>
                            </div>
                        </div>
                        {effectiveGeoStatus === 'granted' && !isApprox ? (
                            <span className="text-[11px] font-extrabold text-[#0a9e52] bg-[#10d772]/15 px-2.5 py-1 rounded-full shrink-0">
                                Activa
                            </span>
                        ) : (
                            <Button
                                type="button"
                                size="sm"
                                onClick={() => void handleActivateGps()}
                                disabled={busyGeo}
                                className="rounded-xl bg-[#101b0d] hover:bg-black text-white font-bold text-xs shrink-0 px-3"
                            >
                                <Crosshair size={13} className="mr-1 text-[#10d772]" />
                                {busyGeo ? '...' : isApprox ? 'Recalibrar' : 'Permitir'}
                            </Button>
                        )}
                    </div>

                    {role === 'driver' && (
                        <div className="rounded-2xl bg-[#f7f8f6] border border-gray-200/70 p-3 flex items-start gap-2.5">
                            <Camera size={16} className="text-[#0a9e52] shrink-0 mt-0.5" />
                            <p className="text-[11px] text-gray-600 leading-snug">
                                <strong className="text-[#101b0d]">Câmera:</strong> o telemóvel pedirá acesso automaticamente quando tocar em <em>“Tirar foto”</em> em Documentos &amp; Viatura.
                            </p>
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
