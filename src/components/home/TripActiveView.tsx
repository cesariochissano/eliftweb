import { useEffect, useState } from 'react';
import { MessageSquare, Phone, Share2, Shield, User, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTripStore } from '../../stores/useTripStore';
import { supabase } from '../../lib/supabase';

interface TripActiveViewProps {
    onChatOpen: () => void;
    onTripEnded: () => void;
}

export function TripActiveView({ onChatOpen, onTripEnded }: TripActiveViewProps) {
    const navigate = useNavigate();
    const { status, tripDetails, cancelTrip, isActionLoading, offlineQueue, resetTrip } = useTripStore();
    const [showCancelOptions, setShowCancelOptions] = useState(false);
    const [cancelError, setCancelError] = useState<string | null>(null);
    const [driverProfile, setDriverProfile] = useState<{ name: string; phone: string | null; rating: number | null; vehicle: string | null } | null>(null);
    const [shareFeedback, setShareFeedback] = useState<string | null>(null);

    useEffect(() => {
        let isCurrent = true;
        const driverId = tripDetails?.driverId;
        setDriverProfile(null);
        if (!driverId) return () => { isCurrent = false; };

        const loadDriverProfile = async () => {
            const [{ data: profile }, { data: assignment }] = await Promise.all([
                supabase.from('profiles').select('first_name, last_name, phone, rating').eq('id', driverId).maybeSingle(),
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
                rating: Number.isFinite(Number(profile?.rating)) && profile?.rating != null ? Number(profile.rating) : null,
                vehicle: vehicleDescription || null
            });
        };

        void loadDriverProfile();
        return () => { isCurrent = false; };
    }, [tripDetails?.driverId]);

    const handleShareTrip = async () => {
        if (!tripDetails) return;
        const shareData = {
            title: 'A minha viagem eLift',
            text: `Estou numa viagem eLift. Destino: ${tripDetails.destination}.`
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

    if (!tripDetails) return null;

    if (status === 'CANCELLED' || status === 'COMPLETED') {
        const cancelIsPending = offlineQueue.some(item =>
            item.action === 'cancelTrip' && item.payload.tripId === tripDetails.id
        );

        return (
            <div className="flex-1 px-6 pb-6 flex flex-col items-center justify-center text-center">
                <h2 className="text-xl font-bold text-gray-900">
                    {cancelIsPending ? 'Cancelamento pendente' : status === 'CANCELLED' ? 'Viagem cancelada' : 'Viagem concluída'}
                </h2>
                <p className="mt-2 text-sm text-gray-500">
                    {cancelIsPending
                        ? 'Aguarde a ligação para sincronizar o cancelamento.'
                        : 'Esta viagem já não está activa.'}
                </p>
                <button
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

            {/* STATUS HEADER - Compact */}
            <div className="flex items-center justify-between mb-2">
                <div>
                    <h2 className="text-xl font-bold tracking-tight">
                        {status === 'REQUESTING' && 'Procurando Motorista...'}
                        {status === 'ACCEPTED' && 'Motorista a Caminho'}
                        {status === 'ARRIVED' && 'Motorista Chegou'}
                        {status === 'IN_PROGRESS' && 'Em Viagem'}
                    </h2>
                    <p className="text-[13px] text-gray-500 font-medium -mt-0.5">
                        {status === 'REQUESTING' && 'Aguarde um momento'}
                        {status === 'ACCEPTED' && 'O motorista aceitou a viagem'}
                        {status === 'ARRIVED' && 'Encontre o veículo no ponto'}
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

            {/* DRIVER INFO (If Assigned) */}
            {(status === 'ACCEPTED' || status === 'ARRIVED' || status === 'IN_PROGRESS') && (
                <div className="bg-gray-50 rounded-2xl p-4 flex items-center gap-4 mb-4">
                    <div className="w-12 h-12 bg-gray-200 rounded-full flex items-center justify-center font-bold text-gray-500">
                        <User size={20} />
                    </div>
                    <div className="flex-1">
                        <h3 className="font-bold">{driverProfile?.name || 'A carregar dados do motorista…'}</h3>
                        {driverProfile?.vehicle && <p className="text-xs text-gray-500">{driverProfile.vehicle}</p>}
                        {driverProfile?.rating != null && (
                            <div className="flex gap-1 mt-1">
                                <span className="text-xs bg-black text-white px-2 py-0.5 rounded-full">⭐ {driverProfile.rating.toFixed(1)}</span>
                            </div>
                        )}
                    </div>

                    {/* Actions (Chat/Call) */}
                    <div className="flex gap-2">
                        {status !== 'IN_PROGRESS' && (
                            <button onClick={onChatOpen} className="w-10 h-10 bg-white rounded-full flex items-center justify-center shadow-sm text-blue-600">
                                <MessageSquare size={20} />
                            </button>
                        )}
                        {driverProfile?.phone && (
                            <a href={`tel:${driverProfile.phone}`} aria-label="Ligar ao motorista" className="w-10 h-10 bg-green-500 rounded-full flex items-center justify-center shadow-sm text-white">
                                <Phone size={20} />
                            </a>
                        )}
                    </div>
                </div>
            )}

            {/* TRIP PROGRESS (Radar or Route) */}
            {status === 'REQUESTING' && (
                <div className="flex flex-col items-center justify-center py-4 bg-gray-50/50 rounded-3xl mb-4">
                    <div className="relative">
                        {/* Multiple Radar Waves */}
                        <div className="absolute inset-0 bg-black/5 rounded-full animate-radar scale-[2]"></div>
                        <div className="absolute inset-0 bg-black/10 rounded-full animate-radar delay-700 scale-[1.5]"></div>
                        <div className="w-14 h-14 bg-white rounded-full flex items-center justify-center shadow-md relative z-10 border border-gray-100">
                            <div className="w-11 h-11 bg-black rounded-full flex items-center justify-center text-white">
                                <span className="text-lg font-bold">DR</span>
                            </div>
                        </div>
                    </div>
                    <p className="text-xs font-bold mt-3 text-gray-400 uppercase tracking-widest">Buscando na área...</p>
                </div>
            )}

            {/* ACTIONS GRID (Safety, Share, Cancel) - Unified & Balanced */}
            {cancelError && <p role="alert" className="mb-3 text-sm text-red-600">{cancelError}</p>}
            {shareFeedback && <p role="status" className="mb-3 text-sm text-gray-600">{shareFeedback}</p>}
            <div className="flex items-center mt-auto pb-8">
                <button onClick={() => navigate('/passenger/report-accident', { state: { tripId: tripDetails.id } })} aria-label="Ajuda de segurança" className="mr-2 w-12 h-12 bg-gray-100 rounded-2xl flex items-center justify-center text-gray-700 active:scale-90 transition-all">
                    <Shield size={20} />
                </button>
                <button onClick={() => void handleShareTrip()} aria-label="Partilhar viagem" className="mr-3 w-12 h-12 bg-gray-100 rounded-2xl flex items-center justify-center text-gray-700 active:scale-90 transition-all">
                    <Share2 size={20} />
                </button>
                <div className="flex-1">
                    {showCancelOptions ? (
                        <div className="flex gap-2 animate-fade-in h-12">
                            <button
                                disabled={isActionLoading}
                                onClick={() => handleCancel('passenger_changed_mind')}
                                className="flex-1 bg-red-500 text-white rounded-2xl text-xs font-black uppercase tracking-wider flex items-center justify-center px-4 shadow-lg shadow-red-200 active:scale-95 transition-all disabled:opacity-60"
                            >
                                Confirmar
                            </button>
                            <button
                                onClick={() => setShowCancelOptions(false)}
                                className="h-12 w-12 bg-gray-200 rounded-2xl flex items-center justify-center text-gray-600 active:scale-95 transition-all"
                            >
                                <X size={20} />
                            </button>
                        </div>
                    ) : (
                        <button
                            disabled={isActionLoading}
                            onClick={() => setShowCancelOptions(true)}
                            className="w-full h-12 bg-gray-100 text-gray-500 rounded-2xl text-xs font-bold flex items-center justify-center gap-2 hover:bg-red-50 hover:text-red-500 active:scale-95 transition-all disabled:opacity-60"
                        >
                            <X size={16} />
                            Cancelar
                        </button>
                    )}
                </div>
            </div>

        </div>
    );
}
