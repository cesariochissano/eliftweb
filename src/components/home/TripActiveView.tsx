import { useEffect, useRef, useState } from 'react';
import {
    CheckCircle2,
    MapPin,
    MessageSquare,
    Phone,
    RefreshCw,
    RotateCcw,
    Share2,
    Shield,
    Star,
    User,
    X,
    XCircle,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTripStore } from '../../stores/useTripStore';
import { supabase } from '../../lib/supabase';
import { EliftIntelligence } from '../../lib/elift-intelligence';
import { StarRatingSelector } from '../ui/StarRatingSelector';
import type { DispatchAlternativeOption, DispatchServiceKey } from '../../services/trip-dispatch-core';

import car3d from '../../assets/3d/car_3d.png';
import bike3d from '../../assets/3d/bike_3d.png';
import tuktuk3d from '../../assets/3d/tuktuk_3d.png';
import truck3d from '../../assets/3d/truck_3d.png';

interface TripActiveViewProps {
    onChatOpen: () => void;
    onSosOpen?: () => void;
    onTripEnded: () => void;
    driverEtaMinutes?: number | null;
    offeredDriverName?: string | null;
    noDriversExhausted?: boolean;
    searchRadiusKm?: number | null;
    alternativeService?: DispatchAlternativeOption | null;
    longWaitWarning?: boolean;
    onRetryDispatch?: () => void;
    onChangeService?: (targetService?: DispatchServiceKey) => Promise<boolean> | Promise<void> | void;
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
    { id: 'unable_to_contact', label: 'Não consegui contactar o motorista' },
    { id: 'wrong_pickup', label: 'Local de recolha errado' },
    { id: 'driver_asked_cancel', label: 'Motorista pediu para cancelar' },
    { id: 'passenger_changed_mind', label: 'Mudei de planos' },
];

const CANCELLATION_LABELS: Record<string, string> = {
    passenger_changed_mind: 'Cancelada pelo passageiro.',
    driver_delay: 'Cancelada por demora na chegada.',
    unable_to_contact: 'Cancelada por impossibilidade de contacto.',
    wrong_pickup: 'Cancelada devido ao ponto de recolha.',
    driver_asked_cancel: 'Cancelada a pedido do motorista.',
    driver_cancelled: 'O motorista cancelou a viagem.',
    no_drivers_available: 'Nenhum motorista disponível neste momento.',
    other_reason: 'Cancelada pelo passageiro.',
};

const QUICK_COMPLIMENTS = [
    'Carro limpo',
    'Boa condução',
    'Simpático',
    'Pontual',
];

const SERVICE_META: Record<string, { title: string; seats: string; thumb: string }> = {
    drive: { title: 'Lift Drive', seats: '4 lugares', thumb: car3d },
    txopela: { title: 'Lift Txopela', seats: '2 lugares', thumb: tuktuk3d },
    bike: { title: 'Lift Bike', seats: '1 lugar', thumb: bike3d },
    carga: { title: 'Lift Carga', seats: '2 lug. • Carga', thumb: truck3d },
};

const getServiceMeta = (serviceId?: string) => SERVICE_META[serviceId || 'drive'] ?? SERVICE_META.drive;

const formatCompactAddress = (rawAddress: string): string => {
    const parts = rawAddress
        .split(',')
        .map((segment) => segment.trim())
        .filter(Boolean);
    if (parts.length <= 2) return parts.join(', ') || rawAddress;
    return `${parts[0]}, ${parts[1]}`;
};

export function TripActiveView({
    onChatOpen,
    onSosOpen,
    onTripEnded,
    driverEtaMinutes = null,
    offeredDriverName = null,
    noDriversExhausted = false,
    searchRadiusKm = null,
    alternativeService = null,
    longWaitWarning = false,
    onRetryDispatch,
    onChangeService,
    onRequestSheetExpand,
}: TripActiveViewProps) {
    const navigate = useNavigate();
    const {
        status,
        tripDetails,
        cancellationReason,
        cancelTrip,
        submitTripRating,
        isActionLoading,
        offlineQueue,
        resetTrip,
    } = useTripStore();

    const [showCancelOptions, setShowCancelOptions] = useState(false);
    const [showOtherCancelInput, setShowOtherCancelInput] = useState(false);
    const [otherCancelReason, setOtherCancelReason] = useState('');
    const [cancelError, setCancelError] = useState<string | null>(null);
    const [isChangingService, setIsChangingService] = useState(false);
    const cancelSectionRef = useRef<HTMLDivElement | null>(null);
    const [driverProfile, setDriverProfile] = useState<{
        driverId: string;
        name: string;
        phone: string | null;
        avatarUrl: string | null;
        rating: number | null;
        ratingCount: number | null;
        model: string | null;
        plate: string | null;
    } | null>(null);
    const [shareFeedback, setShareFeedback] = useState<string | null>(null);

    const [rating, setRating] = useState<number>(0);
    const [selectedCompliments, setSelectedCompliments] = useState<string[]>([]);
    const [ratingComment, setRatingComment] = useState('');
    const [submittingRating, setSubmittingRating] = useState(false);
    const [ratingError, setRatingError] = useState<string | null>(null);

    const assignedDriverId = tripDetails?.driverId ?? null;

    useEffect(() => {
        if (!assignedDriverId) return;
        let isCurrent = true;

        const loadDriverProfile = async () => {
            const primaryProfilePromise = supabase
                .from('profiles')
                .select('first_name, last_name, phone, avatar_url, rating, rating_count')
                .eq('id', assignedDriverId)
                .maybeSingle();

            const assignmentPromise = supabase
                .from('assignments')
                .select('vehicles(model, plate)')
                .eq('driver_id', assignedDriverId)
                .eq('status', 'ACTIVE')
                .limit(1)
                .maybeSingle();

            const [primaryRes, { data: assignment }] = await Promise.all([primaryProfilePromise, assignmentPromise]);
            let profile = primaryRes.data as {
                first_name?: string | null;
                last_name?: string | null;
                phone?: string | null;
                avatar_url?: string | null;
                rating?: number | null;
                rating_count?: number | null;
            } | null;

            if (primaryRes.error) {
                const fallbackRes = await supabase
                    .from('profiles')
                    .select('first_name, last_name, phone, avatar_url, rating')
                    .eq('id', assignedDriverId)
                    .maybeSingle();
                profile = fallbackRes.data as typeof profile;
            }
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
                ratingCount: typeof profile?.rating_count === 'number' ? profile.rating_count : null,
                model: vehicle?.model || null,
                plate: vehicle?.plate || null,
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
        const pinLine = boardingPin ? ` PIN de embarque: ${boardingPin}.` : '';
        const vehicleLine = activeDriverProfile?.name
            ? ` Motorista: ${activeDriverProfile.name}${activeDriverProfile.plate ? ` (${activeDriverProfile.plate})` : ''}.`
            : '';
        const riderPrefix = tripDetails.guestName
            ? `Viagem eLift para ${tripDetails.guestName}.`
            : 'Estou numa viagem eLift.';
        const shareData = {
            title: tripDetails.guestName ? `Viagem eLift para ${tripDetails.guestName}` : 'A minha viagem eLift',
            text: `${riderPrefix} Partida: ${tripDetails.origin}. Destino: ${tripDetails.destination}.${vehicleLine}${pinLine}`,
        };
        setShareFeedback(null);
        try {
            if (navigator.share) {
                await navigator.share(shareData);
                return;
            }
            await navigator.clipboard.writeText(shareData.text);
            setShareFeedback(tripDetails.guestName ? 'PIN e dados para o passageiro copiados.' : 'Detalhes da viagem copiados.');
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
            setShowOtherCancelInput(false);
            setOtherCancelReason('');
            onRequestSheetExpand?.(false);
            if (useTripStore.getState().status === 'IDLE') onTripEnded();
        } catch {
            setCancelError('Não foi possível cancelar a viagem. Verifique a ligação e tente novamente.');
            onRequestSheetExpand?.(true);
        }
    };

    const renderCancelReasonsPicker = (disabled: boolean) => {
        if (!showCancelOptions) return null;
        return (
            <div ref={cancelSectionRef} className="bg-[#f7f8f6] border border-gray-200/90 rounded-2xl p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-extrabold text-[#101b0d]">Motivo do cancelamento:</p>
                    <button
                        type="button"
                        onClick={() => {
                            setShowCancelOptions(false);
                            setShowOtherCancelInput(false);
                            onRequestSheetExpand?.(false);
                        }}
                        aria-label="Fechar motivos de cancelamento"
                        className="text-gray-400 hover:text-[#101b0d]"
                    >
                        <X size={16} />
                    </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                    {CANCEL_REASONS.map((item) => (
                        <button
                            key={item.id}
                            type="button"
                            disabled={disabled}
                            onClick={() => void handleCancel(item.id)}
                            className="px-3 py-1.5 rounded-full bg-white border border-gray-200 text-xs font-bold text-[#101b0d] hover:border-[#101b0d] hover:bg-[#101b0d] hover:text-white transition-colors disabled:opacity-50"
                        >
                            {item.label}
                        </button>
                    ))}
                    <button
                        type="button"
                        disabled={disabled}
                        onClick={() => setShowOtherCancelInput((prev) => !prev)}
                        className={`px-3 py-1.5 rounded-full border text-xs font-bold transition-colors disabled:opacity-50 ${
                            showOtherCancelInput
                                ? 'bg-[#101b0d] text-white border-[#101b0d]'
                                : 'bg-white border-gray-200 text-gray-700 hover:border-[#101b0d]'
                        }`}
                    >
                        Outro motivo
                    </button>
                </div>

                {showOtherCancelInput && (
                    <div className="flex items-center gap-2 pt-1">
                        <input
                            type="text"
                            maxLength={120}
                            value={otherCancelReason}
                            onChange={(e) => setOtherCancelReason(e.target.value)}
                            placeholder="Escreva brevemente o motivo..."
                            className="flex-1 h-9 rounded-xl bg-white border border-gray-200 px-3 text-xs font-medium text-[#101b0d] outline-none focus:border-[#10d772]"
                        />
                        <button
                            type="button"
                            disabled={disabled}
                            onClick={() =>
                                void handleCancel(
                                    otherCancelReason.trim()
                                        ? `Outro: ${otherCancelReason.trim()}`
                                        : 'other_reason'
                                )
                            }
                            className="h-9 px-3.5 rounded-xl bg-[#101b0d] text-white text-xs font-bold shrink-0 disabled:opacity-45"
                        >
                            Confirmar
                        </button>
                    </div>
                )}
            </div>
        );
    };

    const handleChangeServiceClick = async () => {
        if (!onChangeService || isActionLoading || isChangingService) return;
        setCancelError(null);
        setIsChangingService(true);
        try {
            const result = await onChangeService();
            if (result === false) {
                setCancelError('Não foi possível alterar a categoria agora. Tente novamente.');
                onRequestSheetExpand?.(true);
            }
        } catch {
            setCancelError('Não foi possível alterar a categoria agora. Tente novamente.');
            onRequestSheetExpand?.(true);
        } finally {
            setIsChangingService(false);
        }
    };

    const toggleCompliment = (label: string) => {
        setSelectedCompliments((prev) =>
            prev.includes(label) ? prev.filter((item) => item !== label) : [...prev, label]
        );
    };

    const handleFinishWithRating = async () => {
        if (!tripDetails) return;
        if (rating < 1) {
            setRatingError('Toque nas estrelas verdes para classificar o motorista ou opte por voltar ao início.');
            return;
        }
        if (!tripDetails.driverId) {
            resetTrip();
            onTripEnded();
            return;
        }
        setSubmittingRating(true);
        setRatingError(null);
        try {
            await submitTripRating({
                tripId: tripDetails.id,
                rateeId: tripDetails.driverId,
                raterRole: 'PASSENGER',
                stars: rating,
                tags: selectedCompliments,
                comment: ratingComment.trim(),
            });
            resetTrip();
            onTripEnded();
        } catch (err) {
            setRatingError(err instanceof Error ? err.message : 'Não foi possível guardar a avaliação agora. Pode voltar ao início.');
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
                    <div className="bg-[#101b0d] text-white rounded-3xl p-4 space-y-2.5 shadow-sm">
                        <div className="flex items-baseline justify-between">
                            <span className="text-xs font-bold uppercase tracking-wider text-white/65">Total a pagar (Dinheiro)</span>
                            <span className="text-2xl font-black text-[#10d772] tabular-nums-elift">{totalFare.toFixed(0)} MT</span>
                        </div>
                        <div className="text-xs text-white/80 space-y-1 pt-2 border-t border-white/10">
                            <div className="flex justify-between gap-2">
                                <span className="text-white/55 shrink-0">Partida:</span>
                                <span className="font-medium text-right truncate">{tripDetails.origin}</span>
                            </div>
                            <div className="flex justify-between gap-2">
                                <span className="text-white/55 shrink-0">Destino:</span>
                                <span className="font-medium text-right truncate">{tripDetails.destination}</span>
                            </div>
                            <div className="flex justify-between gap-2">
                                <span className="text-white/55">Trajeto:</span>
                                <span className="font-medium">{tripDetails.distance} • {tripDetails.duration}</span>
                            </div>
                            {waitingCost > 0 && (
                                <div className="flex justify-between gap-2">
                                    <span className="text-white/55">Tempo de espera:</span>
                                    <span className="font-medium">+{waitingCost} MT</span>
                                </div>
                            )}
                            {routeAdjustment > 0 && (
                                <div className="flex justify-between gap-2">
                                    <span className="text-white/55">Paragens/Ajuste:</span>
                                    <span className="font-medium">+{routeAdjustment} MT</span>
                                </div>
                            )}
                        </div>
                    </div>

                    <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-gray-500 text-center mb-1">
                            Como foi a viagem com {activeDriverProfile?.name || 'o motorista'}?
                        </p>
                        <p className="text-[11px] text-gray-400 text-center mb-2">
                            Disponível até 2 horas após a conclusão
                        </p>
                        <div className="mb-3">
                            <StarRatingSelector
                                value={rating}
                                onChange={(nextStars) => {
                                    setRating(nextStars);
                                    setRatingError(null);
                                }}
                                size={30}
                                disabled={submittingRating}
                            />
                        </div>

                        <div className="flex flex-wrap items-center justify-center gap-1.5 mb-3">
                            {QUICK_COMPLIMENTS.map((tag) => {
                                const isActive = selectedCompliments.includes(tag);
                                return (
                                    <button
                                        key={tag}
                                        type="button"
                                        onClick={() => toggleCompliment(tag)}
                                        className={`px-3 py-1 rounded-full text-xs font-bold border transition-colors ${
                                            isActive
                                                ? 'bg-[#10d772]/15 border-[#10d772] text-[#0a9e52]'
                                                : 'bg-white border-gray-200 text-gray-600 hover:border-gray-300'
                                        }`}
                                    >
                                        {tag}
                                    </button>
                                );
                            })}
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
                        disabled={submittingRating || rating < 1}
                        onClick={() => void handleFinishWithRating()}
                        className="h-12 w-full rounded-full bg-[#101b0d] text-white font-bold disabled:opacity-50"
                    >
                        {submittingRating ? 'A enviar avaliação...' : rating < 1 ? 'Seleccione 1 a 5 estrelas' : 'Enviar avaliação e concluir'}
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            resetTrip();
                            onTripEnded();
                        }}
                        className="h-10 w-full rounded-full text-xs font-bold text-gray-500 hover:bg-gray-100"
                    >
                        Voltar ao início sem avaliar
                    </button>
                </div>
            </div>
        );
    }

    if (status === 'CANCELLED') {
        const cancelIsPending = offlineQueue.some((item) =>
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
    const serviceMeta = getServiceMeta(tripDetails.serviceId);
    const boardingPin = EliftIntelligence.deriveTripSecurityPin(tripDetails.id, tripDetails.securityPin);
    const shortOrigin = formatCompactAddress(tripDetails.origin);
    const shortDestination = formatCompactAddress(tripDetails.destination);

    // ---------------------------------------------------------
    // 1. REQUESTING (Figma layout + dynamic 4-step segmented bar)
    // ---------------------------------------------------------
    if (status === 'REQUESTING') {
        const radiusSuffix = searchRadiusKm ? ` até ${searchRadiusKm} km` : '';
        const pillText = noDriversExhausted
            ? 'Sem motoristas por perto · escuta activa'
            : offeredDriverName
                ? `A contactar ${offeredDriverName}...`
                : `A procurar motoristas${radiusSuffix}`;

        const headline = noDriversExhausted
            ? 'Sem motoristas disponíveis agora.'
            : 'Estamos a encontrar o seu Lift.';

        const subtitle = noDriversExhausted
            ? `Continuamos atentos${radiusSuffix}. Assim que um motorista ${serviceMeta.title} ficar disponível, enviamos o pedido automaticamente.`
            : offeredDriverName
                ? 'O parceiro mais próximo recebeu o seu convite. Aguarde confirmação.'
                : 'Aguarde aqui. Avisamos assim que um motorista aceitar a viagem.';

        const altMeta = alternativeService ? SERVICE_META[alternativeService.serviceType] : null;

        // 4 progress bars: 2 active while locating drivers, 3rd animated when driver is offered
        const activeStepCount = noDriversExhausted ? 1 : offeredDriverName ? 3 : 2;
        const busyAction = isActionLoading || isChangingService;

        return (
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-white">
                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar px-4 sm:px-5 pt-1 pb-2 space-y-3">
                    {/* Top soft green/amber status pill */}
                    <div>
                        <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold ${
                            noDriversExhausted
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-[#10d772]/15 text-[#0a9e52]'
                        }`}>
                            <span
                                className={`w-1.5 h-1.5 rounded-full animate-pulse ${
                                    noDriversExhausted ? 'bg-amber-500' : 'bg-[#10d772]'
                                }`}
                            />
                            {pillText}
                        </span>
                    </div>

                    {/* Figma headline + calm helper subtitle */}
                    <div>
                        <h2 className="text-[22px] sm:text-2xl font-black tracking-tight text-[#101b0d] leading-[1.15]">
                            {headline}
                        </h2>
                        <p className="text-xs sm:text-[13px] text-gray-500 font-medium mt-1.5 leading-snug">
                            {subtitle}
                        </p>
                    </div>

                    {/* 4-segment green progress bar */}
                    <div className="grid grid-cols-4 gap-1.5" aria-label="Progresso da procura">
                        {[0, 1, 2, 3].map((idx) => {
                            const isFilled = idx < activeStepCount;
                            const isPulseSegment = !noDriversExhausted && idx === activeStepCount - 1;
                            return (
                                <div
                                    key={idx}
                                    className={`h-1 rounded-full transition-colors duration-300 ${
                                        noDriversExhausted
                                            ? 'bg-amber-200'
                                            : isFilled
                                                ? `bg-[#10d772] ${isPulseSegment ? 'animate-pulse' : ''}`
                                                : 'bg-gray-200'
                                    }`}
                                />
                            );
                        })}
                    </div>

                    {/* Central Figma summary card */}
                    <div className="rounded-2xl border border-gray-200/80 bg-[#f7f8f6]/70 p-3.5 space-y-3">
                        <div className="flex items-center justify-between gap-2.5">
                            <div className="flex items-center gap-3 min-w-0">
                                <img
                                    src={serviceMeta.thumb}
                                    alt={serviceMeta.title}
                                    className="h-10 w-14 object-contain shrink-0 drop-shadow-sm"
                                />
                                <div className="min-w-0">
                                    <p className="text-[15px] font-black text-[#101b0d] truncate">
                                        {serviceMeta.title} • {tripDetails.price} MT
                                    </p>
                                    <p className="text-xs font-medium text-gray-500 truncate mt-0.5">
                                        Dinheiro • {tripDetails.distance} • {tripDetails.duration}
                                    </p>
                                </div>
                            </div>

                            {onChangeService && (
                                <button
                                    type="button"
                                    disabled={busyAction}
                                    onClick={() => void handleChangeServiceClick()}
                                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-gray-200 text-[11px] font-bold text-[#101b0d] hover:border-[#10d772] active:scale-95 transition-all disabled:opacity-50"
                                >
                                    <RefreshCw size={11} className={isChangingService ? 'animate-spin' : ''} />
                                    {isChangingService ? 'A abrir...' : 'Alterar'}
                                </button>
                            )}
                        </div>

                        <div className="border-t border-gray-200/70 pt-2.5 space-y-2.5">
                            <div className="flex items-start gap-2.5">
                                <div className="w-5 h-5 rounded-full border-2 border-[#101b0d] flex items-center justify-center shrink-0 mt-0.5 bg-white">
                                    <div className="w-1.5 h-1.5 rounded-full bg-[#10d772]" />
                                </div>
                                <div className="min-w-0">
                                    <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                                        Origem
                                    </p>
                                    <p className="text-xs sm:text-[13px] font-bold text-[#101b0d] line-clamp-1">
                                        {shortOrigin}
                                    </p>
                                </div>
                            </div>

                            <div className="flex items-start gap-2.5">
                                <div className="w-5 h-5 flex items-center justify-center shrink-0 mt-0.5 text-[#101b0d]">
                                    <MapPin size={16} />
                                </div>
                                <div className="min-w-0">
                                    <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                                        Destino
                                    </p>
                                    <p className="text-xs sm:text-[13px] font-bold text-[#101b0d] line-clamp-1">
                                        {shortDestination}
                                    </p>
                                </div>
                            </div>

                            {tripDetails.guestName && (
                                <div className="pt-2 border-t border-gray-200/70 flex items-center justify-between gap-2 text-xs">
                                    <span className="font-bold text-[#0a9e52]">
                                        Para: {tripDetails.guestName}
                                    </span>
                                    {tripDetails.guestPhone && (
                                        <span className="text-gray-500 font-semibold">{tripDetails.guestPhone}</span>
                                    )}
                                </div>
                            )}
                        </div>

                        {noDriversExhausted && (
                            <div className="pt-1 space-y-2">
                                {alternativeService && altMeta && onChangeService && (
                                    <button
                                        type="button"
                                        disabled={busyAction}
                                        onClick={() => void onChangeService(alternativeService.serviceType)}
                                        className="w-full p-2.5 rounded-xl bg-[#10d772]/15 border border-[#10d772]/40 hover:bg-[#10d772]/20 flex items-center justify-between gap-2 text-left transition-colors disabled:opacity-50"
                                    >
                                        <span className="flex items-center gap-2 min-w-0">
                                            <img
                                                src={altMeta.thumb}
                                                alt={altMeta.title}
                                                className="h-7 w-9 object-contain shrink-0"
                                            />
                                            <span className="text-[11px] font-extrabold text-[#101b0d] truncate">
                                                {alternativeService.count} {altMeta.title} disponível por perto
                                            </span>
                                        </span>
                                        <span className="text-[11px] font-black text-[#0a9e52] shrink-0">
                                            Trocar →
                                        </span>
                                    </button>
                                )}

                                {longWaitWarning && (
                                    <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200/70 rounded-xl px-3 py-2">
                                        A procura está a demorar mais do que o habitual. Pode continuar à espera ou cancelar sem custo.
                                    </p>
                                )}

                                {onRetryDispatch && (
                                    <button
                                        type="button"
                                        onClick={onRetryDispatch}
                                        className="w-full h-10 rounded-xl bg-[#101b0d] hover:bg-black text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 active:scale-[0.99] transition-all"
                                    >
                                        <RotateCcw size={13} />
                                        Procurar novamente agora
                                    </button>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Cancel reasons picker (auto-expanded when opened) */}
                    {renderCancelReasonsPicker(busyAction)}

                    {cancelError && <p role="alert" className="text-xs font-semibold text-red-600">{cancelError}</p>}
                    {shareFeedback && <p role="status" className="text-xs font-semibold text-gray-600">{shareFeedback}</p>}
                </div>

                {/* Pinned Figma footer actions */}
                <div className="shrink-0 px-4 sm:px-5 pt-2.5 pb-[max(12px,env(safe-area-inset-bottom))] border-t border-gray-100 bg-white flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => onSosOpen ? onSosOpen() : navigate('/passenger/report-accident', { state: { tripId: tripDetails.id } })}
                        aria-label="Central SOS e segurança"
                        title="Segurança / SOS"
                        className="w-11 h-11 bg-[#f7f8f6] border border-gray-200/80 rounded-full flex items-center justify-center text-[#101b0d] hover:bg-gray-200/70 active:scale-90 transition-all shrink-0"
                    >
                        <Shield size={18} />
                    </button>
                    <button
                        type="button"
                        onClick={() => void handleShareTrip()}
                        aria-label="Partilhar viagem"
                        title="Partilhar viagem"
                        className="w-11 h-11 bg-[#f7f8f6] border border-gray-200/80 rounded-full flex items-center justify-center text-[#101b0d] hover:bg-gray-200/70 active:scale-90 transition-all shrink-0"
                    >
                        <Share2 size={18} />
                    </button>
                    <button
                        type="button"
                        disabled={busyAction}
                        onClick={toggleCancelOptions}
                        className="flex-1 h-11 rounded-full border border-gray-200 bg-[#f7f8f6] hover:bg-gray-200/70 text-[#101b0d] text-sm font-extrabold flex items-center justify-center gap-1.5 active:scale-[0.99] transition-all disabled:opacity-60"
                    >
                        {showCancelOptions ? 'Fechar opções' : 'Cancelar pedido'}
                    </button>
                </div>
            </div>
        );
    }

    // ---------------------------------------------------------
    // 2. IN_PROGRESS (Compact bottom card maximizing live map)
    // ---------------------------------------------------------
    if (status === 'IN_PROGRESS') {
        const etaLabel = driverEtaMinutes ? `Faltam ~${driverEtaMinutes} min` : 'A caminho do destino';

        return (
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-white">
                <div className="shrink-0 px-4 sm:px-5 pt-1 pb-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                        <h2 className="text-lg font-black tracking-tight text-[#101b0d] truncate">
                            Em viagem
                        </h2>
                        <p className="text-xs font-semibold text-gray-500 truncate">
                            Destino: {shortDestination}
                        </p>
                    </div>
                    <span className="shrink-0 bg-[#10d772]/15 text-[#0a9e52] px-2.5 py-1 rounded-full text-xs font-extrabold">
                        {etaLabel}
                    </span>
                </div>

                <div className="px-4 sm:px-5 pb-[max(12px,env(safe-area-inset-bottom))] flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar space-y-2.5">
                    <div className="rounded-2xl border border-gray-200/80 bg-[#f7f8f6]/80 px-3 py-2.5 flex items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-10 h-10 bg-white rounded-full overflow-hidden flex items-center justify-center font-bold text-gray-500 shrink-0 ring-2 ring-[#10d772]/40">
                                {activeDriverProfile?.avatarUrl ? (
                                    <img src={activeDriverProfile.avatarUrl} alt={activeDriverProfile.name} className="w-full h-full object-cover" />
                                ) : (
                                    <User size={18} />
                                )}
                            </div>
                            <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                    <h3 className="font-extrabold text-sm text-[#101b0d] truncate">
                                        {activeDriverProfile?.name || 'Motorista eLift'}
                                    </h3>
                                    {(() => {
                                        const ratingDisp = EliftIntelligence.formatUserRatingDisplay(
                                            activeDriverProfile?.rating,
                                            activeDriverProfile?.ratingCount
                                        );
                                        return (
                                            <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-gray-600 shrink-0">
                                                <Star size={11} className={ratingDisp.isNew ? 'text-gray-400' : 'fill-[#10d772] text-[#10d772]'} />
                                                {ratingDisp.label}
                                            </span>
                                        );
                                    })()}
                                </div>
                                <p className="text-[11px] font-semibold text-gray-500 truncate">
                                    {[activeDriverProfile?.model || serviceMeta.title, activeDriverProfile?.plate].filter(Boolean).join(' • ')}
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                            <div className="text-right mr-1">
                                <p className="text-sm font-black text-[#101b0d] leading-tight">
                                    {tripDetails.price} MT
                                </p>
                                <p className="text-[10px] font-semibold text-gray-400">Dinheiro</p>
                            </div>
                            <button
                                type="button"
                                onClick={onChatOpen}
                                aria-label="Enviar mensagem ao motorista"
                                title="Mensagem"
                                className="w-9 h-9 rounded-full bg-white border border-gray-200 text-[#101b0d] flex items-center justify-center hover:border-[#10d772] active:scale-95 transition-all"
                            >
                                <MessageSquare size={15} />
                            </button>
                            <button
                                type="button"
                                onClick={() => void handleShareTrip()}
                                aria-label="Partilhar viagem"
                                title="Partilhar"
                                className="w-9 h-9 rounded-full bg-white border border-gray-200 text-[#101b0d] flex items-center justify-center hover:border-[#10d772] active:scale-95 transition-all"
                            >
                                <Share2 size={15} />
                            </button>
                        </div>
                    </div>

                    {shareFeedback && <p role="status" className="text-xs font-semibold text-gray-600">{shareFeedback}</p>}
                </div>
            </div>
        );
    }

    // ---------------------------------------------------------
    // 3. ACCEPTED & ARRIVED (Compact driver card + circular actions + PIN + 3-col grid)
    // ---------------------------------------------------------
    const isArrived = status === 'ARRIVED';
    const statusHeadline = isArrived
        ? `${driverFirstName} chegou`
        : `${driverFirstName} está a caminho`;
    const statusSubtitle = isArrived
        ? 'Confirme a matrícula e o código PIN ao embarcar'
        : driverEtaMinutes
            ? `Chega em cerca de ${driverEtaMinutes} min`
            : 'A dirigir-se para o ponto de encontro';

    return (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-white">
            {/* Header */}
            <div className="shrink-0 px-4 sm:px-5 pt-1.5 pb-2 flex items-start justify-between gap-2">
                <div className="min-w-0">
                    <h2 className="text-lg sm:text-xl font-black tracking-tight text-[#101b0d] leading-tight truncate">
                        {statusHeadline}
                    </h2>
                    <p className="text-xs text-gray-500 font-semibold mt-0.5 truncate">
                        {statusSubtitle}
                    </p>
                </div>

                {!isArrived && driverEtaMinutes ? (
                    <span className="shrink-0 bg-[#10d772]/15 text-[#0a9e52] px-2.5 py-1 rounded-full text-xs font-extrabold">
                        {driverEtaMinutes} min
                    </span>
                ) : (
                    <span className="shrink-0 bg-[#10d772]/15 text-[#0a9e52] px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider">
                        {isArrived ? 'Chegou' : 'Confirmado'}
                    </span>
                )}
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar px-4 sm:px-5 space-y-2.5 pb-1">
                {/* Compact Driver Card with circular Message & Call actions on the right */}
                <div className="bg-white rounded-2xl border border-gray-200/80 shadow-sm px-3.5 py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="w-11 h-11 bg-gray-100 rounded-full overflow-hidden flex items-center justify-center font-bold text-gray-500 shrink-0 ring-2 ring-[#10d772]/35">
                            {activeDriverProfile?.avatarUrl ? (
                                <img src={activeDriverProfile.avatarUrl} alt={activeDriverProfile.name} className="w-full h-full object-cover" />
                            ) : (
                                <User size={19} />
                            )}
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                                <h3 className="font-extrabold text-sm text-[#101b0d] truncate">
                                    {activeDriverProfile?.name || 'A carregar motorista...'}
                                </h3>
                                {(() => {
                                    const ratingDisp = EliftIntelligence.formatUserRatingDisplay(
                                        activeDriverProfile?.rating,
                                        activeDriverProfile?.ratingCount
                                    );
                                    return (
                                        <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-gray-600 shrink-0">
                                            <Star size={11} className={ratingDisp.isNew ? 'text-gray-400' : 'fill-[#10d772] text-[#10d772]'} />
                                            {ratingDisp.label}
                                        </span>
                                    );
                                })()}
                            </div>
                            <p className="text-xs font-medium text-gray-500 truncate mt-0.5">
                                {activeDriverProfile?.model || serviceMeta.title}
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                        <button
                            type="button"
                            onClick={onChatOpen}
                            aria-label="Mensagem ao motorista"
                            title="Mensagem"
                            className="w-10 h-10 rounded-full bg-[#f7f8f6] border border-gray-200/80 hover:border-[#10d772] text-[#101b0d] flex items-center justify-center active:scale-95 transition-all"
                        >
                            <MessageSquare size={17} />
                        </button>
                        {activeDriverProfile?.phone ? (
                            <a
                                href={`tel:${activeDriverProfile.phone}`}
                                aria-label="Ligar ao motorista"
                                title="Ligar"
                                className="w-10 h-10 rounded-full bg-[#10d772]/15 hover:bg-[#10d772]/25 text-[#0a9e52] flex items-center justify-center active:scale-95 transition-all"
                            >
                                <Phone size={17} />
                            </a>
                        ) : (
                            <button
                                type="button"
                                disabled
                                aria-label="Contacto indisponível"
                                className="w-10 h-10 rounded-full bg-gray-100 text-gray-400 flex items-center justify-center cursor-not-allowed"
                            >
                                <Phone size={17} />
                            </button>
                        )}
                    </div>
                </div>

                {/* ARRIVED: Origin -> Destination Timeline + Security Boarding PIN */}
                {isArrived ? (
                    <div className="rounded-2xl bg-[#f7f8f6] border border-gray-200/75 px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-2">
                            <div className="flex items-center gap-2 min-w-0">
                                <span className="w-2.5 h-2.5 rounded-full bg-[#10d772] ring-2 ring-[#10d772]/25 shrink-0" />
                                <span className="text-xs font-bold text-[#101b0d] truncate">
                                    {shortOrigin}
                                </span>
                            </div>
                            <div className="flex items-center gap-2 min-w-0">
                                <span className="w-2.5 h-2.5 rounded-full bg-[#101b0d] shrink-0" />
                                <span className="text-xs font-semibold text-gray-600 truncate">
                                    {shortDestination}
                                </span>
                            </div>
                        </div>

                        <div className="shrink-0 text-right pl-2 border-l border-gray-200">
                            <p className="text-[9px] font-extrabold uppercase tracking-wider text-gray-400 mb-0.5">
                                PIN Embarque
                            </p>
                            <span className="inline-flex items-center gap-1 bg-[#101b0d] text-[#10d772] font-mono font-black text-xs px-2.5 py-1 rounded-lg tracking-widest">
                                {boardingPin}
                            </span>
                            {tripDetails.guestName && (
                                <button
                                    type="button"
                                    onClick={() => void handleShareTrip()}
                                    className="block w-full mt-1 text-[10px] font-extrabold text-[#0a9e52] hover:underline"
                                >
                                    Partilhar com {tripDetails.guestName.split(' ')[0]}
                                </button>
                            )}
                        </div>
                    </div>
                ) : (
                    <div className="rounded-2xl bg-[#f7f8f6] border border-gray-200/75 px-3.5 py-2 flex items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2 min-w-0">
                            <MapPin size={14} className="text-[#0a9e52] shrink-0" />
                            <p className="text-xs font-bold text-[#101b0d] truncate">
                                Recolha: {shortOrigin}
                            </p>
                        </div>
                        <span className="shrink-0 text-[11px] font-extrabold text-gray-500">
                            {tripDetails.distance}
                        </span>
                    </div>
                )}

                {/* 3-Column Metrics Grid: Fare • Plate • Seats */}
                <div className="grid grid-cols-3 gap-2 rounded-2xl bg-gray-50 border border-gray-100 px-3 py-2 text-center">
                    <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Tarifa</p>
                        <p className="text-xs font-black text-[#101b0d] truncate mt-0.5">{tripDetails.price} MT</p>
                    </div>
                    <div className="min-w-0 border-x border-gray-200/70 px-1">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Matrícula</p>
                        <p className="text-xs font-black text-[#101b0d] uppercase tracking-wide truncate mt-0.5">
                            {activeDriverProfile?.plate || 'A atribuir'}
                        </p>
                    </div>
                    <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Lugares</p>
                        <p className="text-xs font-black text-[#101b0d] truncate mt-0.5">{serviceMeta.seats}</p>
                    </div>
                </div>

                {/* Cancel options picker */}
                {renderCancelReasonsPicker(isActionLoading)}

                {cancelError && <p role="alert" className="text-xs font-semibold text-red-600">{cancelError}</p>}
                {shareFeedback && <p role="status" className="text-xs font-semibold text-gray-600">{shareFeedback}</p>}
            </div>

            {/* Pinned Footer Actions */}
            <div className="shrink-0 px-4 sm:px-5 pt-2.5 pb-[max(12px,env(safe-area-inset-bottom))] border-t border-gray-100 bg-white flex items-center gap-2">
                <button
                    type="button"
                    onClick={() => onSosOpen ? onSosOpen() : navigate('/passenger/report-accident', { state: { tripId: tripDetails.id } })}
                    aria-label="Central SOS e segurança"
                    title="Segurança / SOS"
                    className="w-11 h-11 bg-[#f7f8f6] border border-gray-200/80 rounded-full flex items-center justify-center text-[#101b0d] hover:bg-gray-200/70 active:scale-90 transition-all shrink-0"
                >
                    <Shield size={18} />
                </button>
                <button
                    type="button"
                    onClick={() => void handleShareTrip()}
                    aria-label="Partilhar viagem"
                    title="Partilhar viagem"
                    className="w-11 h-11 bg-[#f7f8f6] border border-gray-200/80 rounded-full flex items-center justify-center text-[#101b0d] hover:bg-gray-200/70 active:scale-90 transition-all shrink-0"
                >
                    <Share2 size={18} />
                </button>
                <button
                    type="button"
                    disabled={isActionLoading}
                    onClick={toggleCancelOptions}
                    className="flex-1 h-11 bg-[#f7f8f6] border border-gray-200/80 hover:bg-gray-200/70 text-[#101b0d] rounded-full text-xs font-extrabold flex items-center justify-center gap-1.5 active:scale-95 transition-all disabled:opacity-60"
                >
                    <X size={15} />
                    {showCancelOptions ? 'Fechar opções' : 'Cancelar viagem'}
                </button>
            </div>
        </div>
    );
}
