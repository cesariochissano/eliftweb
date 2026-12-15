import { useEffect, useState } from 'react';
import { Car, CheckCircle2, MessageSquare, Phone, Share2, Shield, Star, User, X, XCircle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTripStore } from '../../stores/useTripStore';
import { supabase } from '../../lib/supabase';

interface TripActiveViewProps {
    onChatOpen: () => void;
    onTripEnded: () => void;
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
    driver_cancelled: 'O motorista cancelou a viagem.'
};

export function TripActiveView({ onChatOpen, onTripEnded }: TripActiveViewProps) {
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
    const [driverProfile, setDriverProfile] = useState<{
        name: string;
        phone: string | null;
        avatarUrl: string | null;
        rating: number | null;
        vehicle: string | null;
    } | null>(null);
    const [shareFeedback, setShareFeedback] = useState<string | null>(null);

    // Receipt & Rating state
    const [rating, setRating] = useState<number>(5);
    const [ratingComment, setRatingComment] = useState('');
    const [submittingRating, setSubmittingRating] = useState(false);
    const [ratingError, setRatingError] = useState<string | null>(null);

    useEffect(() => {
        let isCurrent = true;
        const driverId = tripDetails?.driverId;
        setDriverProfile(null);
        if (!driverId) return () => { isCurrent = false; };

        const loadDriverProfile = async () => {
            const [{ data: profile }, { data: assignment }] = await Promise.all([
                supabase.from('profiles').select('first_name, last_name, phone, avatar_url, rating').eq('id', driverId).maybeSingle(),
                supabase.from('assignments').select('vehicles(model, plate)').eq('driver_id', driverId).eq('status', 'ACTIVE').limit(1).maybeSingle()
            ]);
            if (!isCurrent) return;

            const name = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim();
            const vehicle = (assignment as any)?.vehicles;
            const vehicleDescription = vehicle
                ? [vehicle.model, vehicle.plate].filter(Boolean).join(' • ')
                : null;
            setDriverProfile({
                name: name || 'Motorista atribuído',
                phone: profile?.phone || null,
                avatarUrl: profile?.avatar_url || null,
                rating: Number.isFinite(Number(profile?.rating)) && profile?.rating != null ? Number(profile.rating) : null,
                vehicle: vehicleDescription || null
            });
        };

        void loadDriverProfile();
        return () => { isCurrent = false; };
    }, [tripDetails?.driverId]);

    useEffect(() => {
        setShowCancelOptions(false);
        setCancelError(null);
        setRating(5);
        setRatingComment('');
        setRatingError(null);
    }, [tripDetails?.id]);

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
                return;
            }
            if (useTripStore.getState().status === 'IDLE') onTripEnded();
        } catch {
            setCancelError('Não foi possível cancelar a viagem. Verifique a ligação e tente novamente.');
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
            <div className="flex-1 px-6 pb-6 flex flex-col">
                <div className="flex items-center gap-3 mb-4">
                    <div className="w-11 h-11 rounded-full bg-green-100 text-[#0b9b52] flex items-center justify-center shrink-0">
                        <CheckCircle2 size={24} />
                    </div>
                    <div>
                        <h2 className="text-xl font-bold text-gray-900">Viagem concluída</h2>
                        <p className="text-xs text-gray-500">Obrigado por viajar com a eLift</p>
                    </div>
                </div>

                {/* Fare Receipt Card */}
                <div className="bg-gray-50 rounded-2xl p-4 mb-4 space-y-2.5 border border-gray-100">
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

                {/* Driver Rating */}
                <div className="mb-4">
                    <p className="text-xs font-bold uppercase tracking-wider text-gray-500 text-center mb-2">
                        Como foi a viagem com {driverProfile?.name || 'o motorista'}?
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

                <div className="flex flex-col gap-2 mt-auto">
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
            <div className="flex-1 px-6 pb-6 flex flex-col items-center justify-center text-center">
                <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mb-3">
                    <XCircle size={26} />
                </div>
                <h2 className="text-xl font-bold text-gray-900">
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
                    className="mt-6 h-12 px-6 rounded-2xl bg-black text-white font-bold"
                >
                    Voltar ao início
                </button>
            </div>
        );
    }

    return (
        <div className="flex-1 px-6 pb-6 flex flex-col items-stretch">
            {/* STATUS HEADER */}
            <div className="flex items-center justify-between mb-3">
                <div>
                    <h2 className="text-xl font-bold tracking-tight">
                        {status === 'REQUESTING' && 'Procurando Motorista...'}
                        {status === 'ACCEPTED' && 'Motorista a Caminho'}
                        {status === 'ARRIVED' && 'Motorista Chegou'}
                        {status === 'IN_PROGRESS' && 'Em Viagem'}
                    </h2>
                    <p className="text-[13px] text-gray-500 font-medium -mt-0.5">
                        {status === 'REQUESTING' && 'A procurar parceiros disponíveis na área'}
                        {status === 'ACCEPTED' && 'O motorista aceitou a viagem'}
                        {status === 'ARRIVED' && 'Encontre o veículo no ponto de partida'}
                        {status === 'IN_PROGRESS' && `Destino: ${tripDetails.destination.split(',')[0]}`}
                    </p>
                </div>

                <div className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider ${status === 'REQUESTING' ? 'bg-yellow-100 text-yellow-700 animate-pulse' :
                    status === 'IN_PROGRESS' ? 'bg-green-100 text-green-700' :
                        'bg-blue-100 text-blue-700'
                    }`}>
                    {status}
                </div>
            </div>

            {/* DRIVER INFO */}
            {(status === 'ACCEPTED' || status === 'ARRIVED' || status === 'IN_PROGRESS') && (
                <div className="bg-gray-50 rounded-2xl p-4 flex items-center gap-4 mb-4">
                    <div className="w-12 h-12 bg-gray-200 rounded-full overflow-hidden flex items-center justify-center font-bold text-gray-500 shrink-0">
                        {driverProfile?.avatarUrl ? (
                            <img src={driverProfile.avatarUrl} alt={driverProfile.name} className="w-full h-full object-cover" />
                        ) : (
                            <User size={20} />
                        )}
                    </div>
                    <div className="flex-1 min-w-0">
                        <h3 className="font-bold truncate">{driverProfile?.name || 'A carregar dados do motorista…'}</h3>
                        {driverProfile?.vehicle && <p className="text-xs text-gray-500 truncate">{driverProfile.vehicle}</p>}
                        {driverProfile?.rating != null && (
                            <div className="flex gap-1 mt-1">
                                <span className="text-xs bg-black text-white px-2 py-0.5 rounded-full">⭐ {driverProfile.rating.toFixed(1)}</span>
                            </div>
                        )}
                    </div>

                    {/* Actions (Chat/Call) */}
                    <div className="flex gap-2 shrink-0">
                        <button
                            type="button"
                            onClick={onChatOpen}
                            aria-label="Abrir conversa com motorista"
                            className="w-10 h-10 bg-white rounded-full flex items-center justify-center shadow-sm text-blue-600"
                        >
                            <MessageSquare size={20} />
                        </button>
                        {driverProfile?.phone && (
                            <a href={`tel:${driverProfile.phone}`} aria-label="Ligar ao motorista" className="w-10 h-10 bg-green-500 rounded-full flex items-center justify-center shadow-sm text-white">
                                <Phone size={20} />
                            </a>
                        )}
                    </div>
                </div>
            )}

            {/* RADAR (REQUESTING) */}
            {status === 'REQUESTING' && (
                <div className="flex flex-col items-center justify-center py-4 bg-gray-50/50 rounded-3xl mb-4">
                    <div className="relative">
                        <div className="absolute inset-0 bg-black/5 rounded-full animate-radar scale-[2]"></div>
                        <div className="absolute inset-0 bg-black/10 rounded-full animate-radar delay-700 scale-[1.5]"></div>
                        <div className="w-14 h-14 bg-white rounded-full flex items-center justify-center shadow-md relative z-10 border border-gray-100">
                            <div className="w-11 h-11 bg-[#101b0d] rounded-full flex items-center justify-center text-[#10d772]">
                                <Car size={20} />
                            </div>
                        </div>
                    </div>
                    <p className="text-xs font-bold mt-3 text-gray-400 uppercase tracking-widest">
                        {tripDetails.price} MT • Dinheiro
                    </p>
                </div>
            )}

            {/* CANCEL OPTIONS PICKER */}
            {showCancelOptions && (
                <div className="mb-3 bg-red-50/60 border border-red-100 rounded-2xl p-3 space-y-2">
                    <div className="flex items-center justify-between">
                        <p className="text-xs font-bold text-red-700">Motivo do cancelamento:</p>
                        <button type="button" onClick={() => setShowCancelOptions(false)} className="text-gray-400 hover:text-gray-700">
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

            {/* ACTIONS GRID */}
            {cancelError && <p role="alert" className="mb-3 text-sm text-red-600">{cancelError}</p>}
            {shareFeedback && <p role="status" className="mb-3 text-sm text-gray-600">{shareFeedback}</p>}

            <div className="flex items-center mt-auto pb-8">
                <button
                    type="button"
                    onClick={() => navigate('/passenger/report-accident', { state: { tripId: tripDetails.id } })}
                    aria-label="Ajuda de segurança"
                    className="mr-2 w-12 h-12 bg-gray-100 rounded-2xl flex items-center justify-center text-gray-700 active:scale-90 transition-all"
                >
                    <Shield size={20} />
                </button>
                <button
                    type="button"
                    onClick={() => void handleShareTrip()}
                    aria-label="Partilhar viagem"
                    className="mr-3 w-12 h-12 bg-gray-100 rounded-2xl flex items-center justify-center text-gray-700 active:scale-90 transition-all"
                >
                    <Share2 size={20} />
                </button>
                <div className="flex-1">
                    <button
                        type="button"
                        disabled={isActionLoading}
                        onClick={() => setShowCancelOptions(!showCancelOptions)}
                        className="w-full h-12 bg-gray-100 text-gray-600 rounded-2xl text-xs font-bold flex items-center justify-center gap-2 hover:bg-red-50 hover:text-red-500 active:scale-95 transition-all disabled:opacity-60"
                    >
                        <X size={16} />
                        {showCancelOptions ? 'Fechar opções' : 'Cancelar viagem'}
                    </button>
                </div>
            </div>
        </div>
    );
}
