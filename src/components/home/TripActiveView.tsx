import { useEffect, useRef, useState } from 'react';
import {
    Car,
    CheckCircle2,
    MapPin,
    MessageSquare,
    Phone,
    RotateCcw,
    Share2,
    Shield,
    Star,
    User,
    X,
    XCircle
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTripStore } from '../../stores/useTripStore';
import { supabase } from '../../lib/supabase';

import car3d from '../../assets/3d/car_3d.png';
import bike3d from '../../assets/3d/bike_3d.png';
import tuktuk3d from '../../assets/3d/tuktuk_3d.png';
import truck3d from '../../assets/3d/truck_3d.png';

interface TripActiveViewProps {
    onChatOpen: () => void;
    onTripEnded: () => void;
    driverEtaMinutes?: number | null;
    offeredDriverName?: string | null;
    noDriversExhausted?: boolean;
    onRetryDispatch?: () => void;
    onRequestSheetExpand?: (expanded: boolean) => void;
}

interface AssignmentVehicleJoin {
    vehicles?: {
        model?: string | null;
        plate?: string | null;
    } | null;
}

const CANCEL_REASONS = [
    { id: 'driver_delay', label: 'Motorista a demorar muito' },
    { id: 'wrong_pickup', label: 'Local de recolha errado' },
    { id: 'passenger_changed_mind', label: 'Mudei de planos' }
];

const CANCELLATION_LABELS: Record<string, string> = {
    passenger_changed_mind: 'Cancelada pelo passageiro.',
    driver_delay: 'Cancelada por demora na chegada.',
    wrong_pickup: 'Cancelada devido ao ponto de recolha.',
    driver_cancelled: 'O motorista cancelou a viagem.',
    no_drivers_available: 'Nenhum motorista disponível neste momento.'
};

const getServiceThumbnail = (serviceId?: string) => {
    if (serviceId === 'bike') return bike3d;
    if (serviceId === 'txopela') return tuktuk3d;
    if (serviceId === 'carga') return truck3d;
    return car3d;
};

export function TripActiveView({
    onChatOpen,
    onTripEnded,
    driverEtaMinutes = null,
    offeredDriverName = null,
    noDriversExhausted = false,
    onRetryDispatch,
    onRequestSheetExpand,
}: TripActiveViewProps) {
    const navigate = useNavigate();
    const {
        status,
        tripDetails,
        cancellationReason,
        cancelTrip,
        submitDriverRating,
        isActionLoading,
        offlineQueue,
        resetTrip
    } = useTripStore();

    const [showCancelOptions, setShowCancelOptions] = useState(false);
    const [cancelError, setCancelError] = useState<string | null>(null);
    const cancelSectionRef = useRef<HTMLDivElement | null>(null);
    const [driverProfile, setDriverProfile] = useState<{
        driverId: string;
        name: string;
        phone: string | null;
        avatarUrl: string | null;
        rating: number | null;
        model: string | null;
        plate: string | null;
    } | null>(null);
    const [shareFeedback, setShareFeedback] = useState<string | null>(null);

    const [rating, setRating] = useState<number>(5);
    const [ratingComment, setRatingComment] = useState('');
    const [submittingRating, setSubmittingRating] = useState(false);
    const [ratingError, setRatingError] = useState<string | null>(null);

    const assignedDriverId = tripDetails?.driverId ?? null;

    useEffect(() => {
        if (!assignedDriverId) return;
        let isCurrent = true;

        const loadDriverProfile = async () => {
            const [{ data: profile }, { data: assignment }] = await Promise.all([
                supabase
                    .from('profiles')
                    .select('first_name, last_name, phone, avatar_url, rating')
                    .eq('id', assignedDriverId)
                    .maybeSingle(),
                supabase
                    .from('assignments')
                    .select('vehicles(model, plate)')
                    .eq('driver_id', assignedDriverId)
                    .eq('status', 'ACTIVE')
                    .limit(1)
                    .maybeSingle()
            ]);
            if (!isCurrent) return;

            const name = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim();
            const joined = assignment as AssignmentVehicleJoin | null;
            const vehicle = joined?.vehicles;

            setDriverProfile({
                driverId: assignedDriverId,
                name: name || 'Motorista atribuído',
                phone: profile?.phone || null,
                avatarUrl: profile?.avatar_url || null,
                rating: Number.isFinite(Number(profile?.rating)) && profile?.rating != null ? Number(profile.rating) : null,
                model: vehicle?.model || null,
                plate: vehicle?.plate || null
            });
        };

        void loadDriverProfile();
        return () => {
            isCurrent = false;
        };
    }, [assignedDriverId]);

    const activeDriverProfile = assignedDriverId && driverProfile?.driverId === assignedDriverId
        ? driverProfile
        : null;

    useEffect(() => {
        if (!showCancelOptions && !cancelError) return;
        const scrollTimer = window.setTimeout(() => {
            cancelSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, 180);
        return () => window.clearTimeout(scrollTimer);
    }, [showCancelOptions, cancelError]);

    const toggleCancelOptions = () => {
        const next = !showCancelOptions;
        setShowCancelOptions(next);
        onRequestSheetExpand?.(next);
    };

    const handleShareTrip = async () => {
        if (!tripDetails) return;
        const shareData = {
            title: 'A minha viagem eLift',
            text: `Estou numa viagem eLift. Partida: ${tripDetails.origin}. Destino: ${tripDetails.destination}.`
        };
        setShareFeedback(null);
        try {
            if (navigator.share) {
                await navigator.share(shareData);
                return;
            }
            await navigator.clipboard.writeText(shareData.text);
            setShareFeedback('Detalhes da viagem copiados.');
        } catch (error) {
            if (error instanceof Error && error.name === 'AbortError') return;
            setShareFeedback('Não foi possível partilhar a viagem neste dispositivo.');
        }
    };

    const handleCancel = async (reason: string) => {
        if (!tripDetails) return;
        setCancelError(null);
        try {
            const cancelled = await cancelTrip(tripDetails.id, reason);
            if (!cancelled) {
                setCancelError('Não foi possível cancelar a viagem. Verifique a ligação e tente novamente.');
                onRequestSheetExpand?.(true);
                return;
            }
            onRequestSheetExpand?.(false);
            if (useTripStore.getState().status === 'IDLE') onTripEnded();
        } catch {
            setCancelError('Não foi possível cancelar a viagem. Verifique a ligação e tente novamente.');
            onRequestSheetExpand?.(true);
        }
    };

    const handleFinishWithRating = async () => {
        if (!tripDetails) return;
        setSubmittingRating(true);
        setRatingError(null);
        try {
            await submitDriverRating(tripDetails.id, rating, ratingComment);
            resetTrip();
            onTripEnded();
        } catch {
            setRatingError('Não foi possível guardar a avaliação agora. Pode voltar ao início.');
        } finally {
            setSubmittingRating(false);
        }
    };

    if (!tripDetails) return null;

    if (status === 'COMPLETED') {
        const waitingCost = Number(tripDetails.waitingTimeCost || 0);
        const routeAdjustment = Number(tripDetails.routeAdjustmentCost || 0);
        const totalFare = Math.max(0, Number(tripDetails.price || 0) + waitingCost + routeAdjustment);

        return (
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-white">
                <div className="shrink-0 px-4 sm:px-5 pt-2 pb-3 flex items-center gap-3">
                    <div className="w-11 h-11 rounded-full bg-green-100 text-[#0a9e52] flex items-center justify-center shrink-0">
                        <CheckCircle2 size={24} />
                    </div>
                    <div>
                        <h2 className="text-xl font-extrabold text-[#101b0d]">Viagem concluída</h2>
                        <p className="text-xs text-gray-500">Obrigado por viajar com a eLift</p>
                    </div>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar px-4 sm:px-5 space-y-4 pb-2">
                    <div className="bg-gray-50 rounded-2xl p-4 space-y-2.5 border border-gray-100">
                        <div className="flex items-baseline justify-between">
                            <span className="text-xs font-bold uppercase tracking-wider text-gray-400">Total a pagar (Dinheiro)</span>
                            <span className="text-2xl font-black text-[#101b0d]">{totalFare.toFixed(0)} MT</span>
                        </div>
                        <div className="text-xs text-gray-600 space-y-1 pt-2 border-t border-gray-200/60">
                            <div className="flex justify-between gap-2">
                                <span className="text-gray-400 shrink-0">Partida:</span>
                                <span className="font-medium text-right truncate">{tripDetails.origin}</span>
                            </div>
                            <div className="flex justify-between gap-2">
                                <span className="text-gray-400 shrink-0">Destino:</span>
                                <span className="font-medium text-right truncate">{tripDetails.destination}</span>
                            </div>
                            <div className="flex justify-between gap-2">
                                <span className="text-gray-400">Trajeto:</span>
                                <span className="font-medium">{tripDetails.distance} • {tripDetails.duration}</span>
                            </div>
                            {waitingCost > 0 && (
                                <div className="flex justify-between gap-2">
                                    <span className="text-gray-400">Tempo de espera:</span>
                                    <span className="font-medium">+{waitingCost} MT</span>
                                </div>
                            )}
                            {routeAdjustment > 0 && (
                                <div className="flex justify-between gap-2">
                                    <span className="text-gray-400">Paragens/Ajuste:</span>
                                    <span className="font-medium">+{routeAdjustment} MT</span>
                                </div>
                            )}
                        </div>
                    </div>

                    <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-gray-500 text-center mb-2">
                            Como foi a viagem com {activeDriverProfile?.name || 'o motorista'}?
                        </p>
                        <div className="flex items-center justify-center gap-2 mb-3">
                            {[1, 2, 3, 4, 5].map((star) => (
                                <button
                                    key={star}
                                    type="button"
                                    onClick={() => setRating(star)}
                                    aria-label={`Avaliar ${star} estrela${star > 1 ? 's' : ''}`}
                                    className="p-1.5 transition-transform active:scale-90"
                                >
                                    <Star
                                        size={28}
                                        className={star <= rating ? 'fill-amber-400 text-amber-400' : 'text-gray-300'}
                                    />
                                </button>
                            ))}
                        </div>
                        <input
                            type="text"
                            value={ratingComment}
                            onChange={(e) => setRatingComment(e.target.value)}
                            placeholder="Comentário opcional sobre a viagem..."
                            className="w-full h-11 px-4 rounded-xl bg-gray-50 border border-gray-200 text-sm outline-none focus:border-[#10d772]"
                        />
                        {ratingError && <p role="alert" className="text-xs text-red-600 mt-2 text-center">{ratingError}</p>}
                    </div>
                </div>

                <div className="shrink-0 px-4 sm:px-5 pt-2.5 pb-[max(12px,env(safe-area-inset-bottom))] border-t border-gray-100 bg-white flex flex-col gap-2">
                    <button
                        type="button"
                        disabled={submittingRating}
                        onClick={() => void handleFinishWithRating()}
                        className="h-12 w-full rounded-2xl bg-[#101b0d] text-white font-bold disabled:opacity-60"
                    >
                        {submittingRating ? 'A enviar avaliação...' : 'Enviar avaliação e concluir'}
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            resetTrip();
                            onTripEnded();
                        }}
                        className="h-10 w-full rounded-xl text-xs font-bold text-gray-500 hover:bg-gray-100"
                    >
                        Voltar ao início sem avaliar
                    </button>
                </div>
            </div>
        );
    }

    if (status === 'CANCELLED') {
        const cancelIsPending = offlineQueue.some(item =>
            item.action === 'cancelTrip' && item.payload.tripId === tripDetails.id
        );
        const readableReason = cancellationReason
            ? (CANCELLATION_LABELS[cancellationReason] || cancellationReason)
            : 'Esta viagem foi cancelada.';

        return (
            <div className="flex-1 px-5 pb-6 flex flex-col items-center justify-center text-center">
                <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mb-3">
                    <XCircle size={26} />
                </div>
                <h2 className="text-xl font-bold text-[#101b0d]">
                    {cancelIsPending ? 'Cancelamento pendente' : 'Viagem cancelada'}
                </h2>
                <p className="mt-2 text-sm text-gray-500 max-w-xs">
                    {cancelIsPending
                        ? 'Aguarde a ligação para sincronizar o cancelamento.'
                        : readableReason}
                </p>
                <button
                    type="button"
                    onClick={() => {
                        resetTrip();
                        onTripEnded();
                    }}
                    className="mt-6 h-12 px-6 rounded-2xl bg-[#101b0d] text-white font-bold"
                >
                    Voltar ao início
                </button>
            </div>
        );
    }

    const driverFirstName = activeDriverProfile?.name?.split(' ')[0] || 'O motorista';
    const serviceThumb = getServiceThumbnail(tripDetails.serviceId);

    const statusHeadline =
        status === 'REQUESTING'
            ? (noDriversExhausted
                ? 'Nenhum motorista disponível neste momento'
                : offeredDriverName
                    ? `A contactar ${offeredDriverName}...`
                    : 'Procurando motorista...')
            : status === 'ACCEPTED'
                ? `${driverFirstName} está a caminho`
                : status === 'ARRIVED'
                    ? `${driverFirstName} chegou`
                    : 'Em viagem';

    const statusSubtitle =
        status === 'REQUESTING'
            ? (noDriversExhausted
                ? 'Os motoristas próximos não aceitaram ou estão ocupados'
                : offeredDriverName
                    ? 'A aguardar aceitação do parceiro mais próximo'
                    : 'A localizar parceiros livres na sua zona')
            : status === 'ACCEPTED'
                ? (driverEtaMinutes
                    ? `Chega em cerca de ${driverEtaMinutes} min`
                    : 'A dirigir-se para o ponto de encontro')
                : status === 'ARRIVED'
                    ? 'Está à espera no ponto de encontro'
                    : (driverEtaMinutes
                        ? `Faltam cerca de ${driverEtaMinutes} min • ${tripDetails.destination.split(',')[0]}`
                        : `Destino: ${tripDetails.destination.split(',')[0]}`);

    return (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-white">
            {/* STICKY STATUS HEADER */}
            <div className="shrink-0 px-4 sm:px-5 pt-2 pb-2.5 flex items-start justify-between gap-2">
                <div className="min-w-0">
                    <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-[#101b0d] leading-tight truncate">
                        {statusHeadline}
                    </h2>
                    <p className="text-xs text-gray-500 font-semibold mt-0.5 truncate">
                        {statusSubtitle}
                    </p>
                </div>

                {driverEtaMinutes && (status === 'ACCEPTED' || status === 'IN_PROGRESS') ? (
                    <span className="shrink-0 bg-[#10d772]/15 text-[#0a9e52] px-2.5 py-1 rounded-full text-xs font-extrabold">
                        {driverEtaMinutes} min
                    </span>
                ) : (
                    <span className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                        status === 'REQUESTING'
                            ? 'bg-amber-100 text-amber-800 animate-pulse'
                            : 'bg-[#10d772]/15 text-[#0a9e52]'
                    }`}>
                        {status === 'REQUESTING' ? 'À procura' : status === 'ARRIVED' ? 'Chegou' : 'Activa'}
                    </span>
                )}
            </div>

            {/* SCROLLABLE MIDDLE */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar px-4 sm:px-5 space-y-2.5">

            {/* PICKUP / MEETING POINT STRIP */}
            {(status === 'ACCEPTED' || status === 'ARRIVED') && (
                <div className="bg-amber-50/90 border border-amber-200/70 rounded-2xl px-3.5 py-2.5 mb-3 flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-full bg-amber-200/60 flex items-center justify-center shrink-0">
                        <MapPin size={14} className="text-amber-900" />
                    </div>
                    <div className="min-w-0">
                        <p className="text-xs font-extrabold text-[#101b0d] truncate">
                            Ponto de encontro: {tripDetails.origin.split(',')[0]}
                        </p>
                        <p className="text-[11px] font-medium text-amber-900/75 truncate">
                            {tripDetails.origin}
                        </p>
                    </div>
                </div>
            )}

            {/* DRIVER CARD (SCREEN 3) */}
            {(status === 'ACCEPTED' || status === 'ARRIVED' || status === 'IN_PROGRESS') && (
                <div className="bg-white rounded-2xl border border-gray-200/80 shadow-sm p-3.5 mb-3 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                            <div className="w-12 h-12 bg-gray-100 rounded-full overflow-hidden flex items-center justify-center font-bold text-gray-500 shrink-0 ring-2 ring-[#10d772]/30">
                                {activeDriverProfile?.avatarUrl ? (
                                    <img src={activeDriverProfile.avatarUrl} alt={activeDriverProfile.name} className="w-full h-full object-cover" />
                                ) : (
                                    <User size={20} />
                                )}
                            </div>
                            <div className="min-w-0">
                                <h3 className="font-extrabold text-sm text-[#101b0d] truncate">
                                    {activeDriverProfile?.name || 'A carregar motorista...'}
                                </h3>
                                <div className="flex items-center gap-1.5 mt-0.5 text-xs font-bold text-gray-600">
                                    {activeDriverProfile?.rating != null ? (
                                        <span className="inline-flex items-center gap-0.5">
                                            <Star size={12} className="fill-amber-400 text-amber-400" />
                                            {activeDriverProfile.rating.toFixed(1)}
                                        </span>
                                    ) : (
                                        <span className="text-[11px] text-gray-400">Motorista eLift</span>
                                    )}
                                </div>
                            </div>
                        </div>

                        <div className="flex flex-col items-end shrink-0">
                            <img
                                src={serviceThumb}
                                alt="Veículo"
                                className="h-9 w-auto object-contain mb-1"
                            />
                            {activeDriverProfile?.plate && (
                                <span className="bg-gray-100 border border-gray-200 text-[#101b0d] px-2 py-0.5 rounded-md text-[11px] font-black tracking-wider uppercase">
                                    {activeDriverProfile.plate}
                                </span>
                            )}
                            {activeDriverProfile?.model && (
                                <span className="text-[11px] font-medium text-gray-500 mt-0.5 max-w-[140px] truncate">
                                    {activeDriverProfile.model}
                                </span>
                            )}
                        </div>
                    </div>

                    {/* Side-by-Side Message & Call */}
                    <div className="grid grid-cols-2 gap-2.5">
                        <button
                            type="button"
                            onClick={onChatOpen}
                            className="h-10 rounded-xl bg-gray-100 hover:bg-gray-200 text-[#101b0d] text-xs font-bold flex items-center justify-center gap-2 transition-colors active:scale-95"
                        >
                            <MessageSquare size={15} />
                            Mensagem
                        </button>
                        {activeDriverProfile?.phone ? (
                            <a
                                href={`tel:${activeDriverProfile.phone}`}
                                className="h-10 rounded-xl bg-[#10d772]/15 hover:bg-[#10d772]/25 text-[#0a9e52] text-xs font-extrabold flex items-center justify-center gap-2 transition-colors active:scale-95"
                            >
                                <Phone size={15} />
                                Ligar
                            </a>
                        ) : (
                            <button
                                type="button"
                                disabled
                                className="h-10 rounded-xl bg-gray-50 text-gray-400 text-xs font-bold flex items-center justify-center gap-2 cursor-not-allowed"
                            >
                                <Phone size={15} />
                                Sem contacto
                            </button>
                        )}
                    </div>
                </div>
            )}

            {/* RADAR (REQUESTING) */}
            {status === 'REQUESTING' && (
                <div className="flex flex-col items-center justify-center py-4 bg-gray-50/80 border border-gray-100 rounded-2xl mb-3">
                    {noDriversExhausted ? (
                        <div className="text-center px-3 space-y-2.5">
                            <p className="text-xs font-semibold text-gray-500">
                                Pode tentar procurar novamente ou cancelar o pedido.
                            </p>
                            {onRetryDispatch && (
                                <button
                                    type="button"
                                    onClick={onRetryDispatch}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#101b0d] text-white text-xs font-bold hover:bg-black active:scale-95 transition-all"
                                >
                                    <RotateCcw size={13} />
                                    Procurar novamente
                                </button>
                            )}
                        </div>
                    ) : (
                        <>
                            <div className="relative">
                                <div className="absolute inset-0 bg-[#10d772]/20 rounded-full animate-radar scale-[2]" />
                                <div className="w-12 h-12 bg-[#101b0d] rounded-full flex items-center justify-center text-[#10d772] relative z-10 shadow-md">
                                    <Car size={20} />
                                </div>
                            </div>
                            <p className="text-xs font-extrabold mt-3 text-gray-500 uppercase tracking-widest">
                                {tripDetails.price} MT • Dinheiro
                            </p>
                        </>
                    )}
                </div>
            )}

            {/* Destination summary bar during trip */}
            {(status === 'ACCEPTED' || status === 'ARRIVED' || status === 'IN_PROGRESS') && (
                <div className="flex items-center justify-between gap-2 px-1 py-1.5 text-xs text-gray-600 mb-2">
                    <div className="flex items-center gap-2 min-w-0">
                        <span className="w-2.5 h-2.5 bg-[#101b0d] rounded-[2px] shrink-0" />
                        <span className="font-bold text-[#101b0d] truncate">
                            {tripDetails.destination.split(',')[0]}
                        </span>
                    </div>
                    <span className="shrink-0 font-extrabold text-[#101b0d]">{tripDetails.price} MT</span>
                </div>
            )}

            {/* CANCEL OPTIONS PICKER */}
            {showCancelOptions && (
                <div ref={cancelSectionRef} className="mb-3 bg-red-50/70 border border-red-100 rounded-2xl p-3 space-y-2">
                    <div className="flex items-center justify-between">
                        <p className="text-xs font-bold text-red-700">Motivo do cancelamento:</p>
                        <button
                            type="button"
                            onClick={() => {
                                setShowCancelOptions(false);
                                onRequestSheetExpand?.(false);
                            }}
                            aria-label="Fechar motivos de cancelamento"
                            className="text-gray-400 hover:text-gray-700"
                        >
                            <X size={16} />
                        </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                        {CANCEL_REASONS.map((item) => (
                            <button
                                key={item.id}
                                type="button"
                                disabled={isActionLoading}
                                onClick={() => void handleCancel(item.id)}
                                className="px-3 py-1.5 rounded-xl bg-white border border-red-200 text-xs font-bold text-red-600 hover:bg-red-500 hover:text-white transition-colors disabled:opacity-50"
                            >
                                {item.label}
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {cancelError && <p role="alert" className="mb-2 text-xs font-semibold text-red-600">{cancelError}</p>}
            {shareFeedback && <p role="status" className="mb-2 text-xs font-semibold text-gray-600">{shareFeedback}</p>}
            </div>

            {/* PINNED FOOTER ACTIONS */}
            <div className="shrink-0 px-4 sm:px-5 pt-2.5 pb-[max(12px,env(safe-area-inset-bottom))] border-t border-gray-100 bg-white flex items-center gap-2">
                <button
                    type="button"
                    onClick={() => navigate('/passenger/report-accident', { state: { tripId: tripDetails.id } })}
                    aria-label="Ajuda de segurança"
                    title="Segurança"
                    className="w-11 h-11 bg-gray-100 rounded-xl flex items-center justify-center text-[#101b0d] hover:bg-gray-200 active:scale-90 transition-all shrink-0"
                >
                    <Shield size={18} />
                </button>
                <button
                    type="button"
                    onClick={() => void handleShareTrip()}
                    aria-label="Partilhar viagem"
                    title="Partilhar viagem"
                    className="w-11 h-11 bg-gray-100 rounded-xl flex items-center justify-center text-[#101b0d] hover:bg-gray-200 active:scale-90 transition-all shrink-0"
                >
                    <Share2 size={18} />
                </button>
                <button
                    type="button"
                    disabled={isActionLoading}
                    onClick={toggleCancelOptions}
                    className="flex-1 h-11 bg-red-50/70 hover:bg-red-50 text-red-600 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 active:scale-95 transition-all disabled:opacity-60"
                >
                    <X size={15} />
                    {showCancelOptions ? 'Fechar opções' : 'Cancelar viagem'}
                </button>
            </div>
        </div>
    );
}
