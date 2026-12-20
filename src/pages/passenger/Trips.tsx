import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import { ArrowLeft, MapPin, Clock, Calendar, ChevronRight, AlertCircle, User, RotateCcw, Star } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/button';
import Map from '../../components/map/Map';
import { GeoService } from '../../services/geo.service';
import { TripService } from '../../services/trip.service';
import { EliftIntelligence } from '../../lib/elift-intelligence';
import { StarRatingDisplay, StarRatingSelector } from '../../components/ui/StarRatingSelector';
import { PassengerBottomNav } from '../../components/navigation/PassengerBottomNav';
import { MobilePageShell } from '../../components/navigation/MobilePageShell';

const STATUS_BADGE: Record<string, { label: string; className: string }> = {
    REQUESTING: { label: 'A procurar', className: 'bg-yellow-100 text-yellow-800' },
    ACCEPTED: { label: 'Aceite', className: 'bg-blue-100 text-blue-700' },
    ARRIVED: { label: 'Motorista chegou', className: 'bg-blue-100 text-blue-700' },
    IN_PROGRESS: { label: 'Em andamento', className: 'bg-[#101b0d] text-[#10d772]' },
    COMPLETED: { label: 'Concluída', className: 'bg-[#10d772]/15 text-[#0a9e52]' },
    CANCELLED: { label: 'Cancelada', className: 'bg-red-100 text-red-700' }
};

interface TripHistoryDriverProfile {
    id?: string;
    first_name?: string | null;
    last_name?: string | null;
    avatar_url?: string | null;
    rating?: number | null;
    rating_count?: number | null;
}

interface TripHistoryRow {
    id: string;
    created_at: string;
    updated_at?: string | null;
    completed_at?: string | null;
    status: string;
    price?: number | string | null;
    payment_method?: string | null;
    origin_address: string;
    destination_address: string;
    origin_lat?: number | null;
    origin_lng?: number | null;
    dest_lat?: number | null;
    dest_lng?: number | null;
    service_type?: string | null;
    duration_min?: number | null;
    distance_km?: number | null;
    driver_id?: string | null;
    original_price?: number | string | null;
    guest_name?: string | null;
    guest_phone?: string | null;
    driver?: {
        id?: string;
        profiles?: TripHistoryDriverProfile | null;
    } | null;
}

function parseTripPrice(raw: unknown): number {
    const val = parseFloat((raw?.toString() || '0').replace(/[^0-9.]/g, ''));
    return Number.isFinite(val) ? val : 0;
}

export default function PassengerTrips() {
    const navigate = useNavigate();
    const [trips, setTrips] = useState<TripHistoryRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [reportTrip, setReportTrip] = useState<TripHistoryRow | null>(null);
    const [viewTrip, setViewTrip] = useState<TripHistoryRow | null>(null);
    const [tripFilter, setTripFilter] = useState<'all' | 'month' | 'completed' | 'cancelled'>('all');
    const [submittedRatings, setSubmittedRatings] = useState<Record<string, number>>({});
    const [ratingModalTrip, setRatingModalTrip] = useState<TripHistoryRow | null>(null);
    const [modalStars, setModalStars] = useState(0);
    const [modalComment, setModalComment] = useState('');
    const [modalSaving, setModalSaving] = useState(false);
    const [modalError, setModalError] = useState<string | null>(null);

    const fetchTrips = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) {
                setTrips([]);
                return;
            }

            let rows: TripHistoryRow[] = [];
            const relResult = await supabase
                .from('trips')
                .select(`
                    *,
                    driver:drivers!trips_driver_id_fkey (
                        id,
                        profiles (
                            first_name,
                            last_name,
                            avatar_url,
                            rating,
                            rating_count
                        )
                    )
                `)
                .eq('passenger_id', user.id)
                .order('created_at', { ascending: false });

            if (relResult.error) {
                const flatResult = await supabase
                    .from('trips')
                    .select('*')
                    .eq('passenger_id', user.id)
                    .order('created_at', { ascending: false });
                if (flatResult.error) throw flatResult.error;
                rows = flatResult.data || [];

                const driverIds = [...new Set(rows.map((r) => r.driver_id).filter(Boolean))];
                if (driverIds.length > 0) {
                    const primaryProfiles = await supabase
                        .from('profiles')
                        .select('id, first_name, last_name, avatar_url, rating, rating_count')
                        .in('id', driverIds);
                    let driverProfiles = primaryProfiles.data;
                    if (primaryProfiles.error) {
                        const fallbackProfiles = await supabase
                            .from('profiles')
                            .select('id, first_name, last_name, avatar_url, rating')
                            .in('id', driverIds);
                        driverProfiles = fallbackProfiles.data;
                    }
                    const profileMap = new globalThis.Map<string, TripHistoryDriverProfile>(
                        ((driverProfiles || []) as TripHistoryDriverProfile[])
                            .filter((p): p is TripHistoryDriverProfile & { id: string } => Boolean(p.id))
                            .map((p) => [p.id, p])
                    );
                    rows = rows.map((r) => ({
                        ...r,
                        driver: r.driver_id ? { id: r.driver_id, profiles: profileMap.get(r.driver_id) || null } : null
                    }));
                }
            } else {
                rows = (relResult.data || []) as TripHistoryRow[];
            }

            const relevantTrips = rows.filter((trip) =>
                trip.status !== 'CANCELLED' ||
                (trip.status === 'CANCELLED' && trip.driver_id !== null)
            );
            setTrips(relevantTrips);

            const { data: userRatings, error: ratingsErr } = await supabase
                .from('trip_ratings')
                .select('trip_id, stars')
                .eq('rater_id', user.id);

            if (!ratingsErr && userRatings) {
                const map: Record<string, number> = {};
                userRatings.forEach((r: { trip_id: string; stars: number }) => {
                    map[r.trip_id] = r.stars;
                });
                setSubmittedRatings(map);
            }
        } catch (err) {
            console.error('Failed to load trips:', err);
            setError('Não foi possível carregar o seu histórico de viagens.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void fetchTrips();
    }, [fetchTrips]);

    const handleReport = (type: string) => {
        if (!reportTrip) return;

        navigate('/passenger/contact', {
            state: {
                tripId: reportTrip.id,
                reportType: type,
                initialSubject:
                    type === 'accident'
                        ? 'Relato de Acidente em Viagem'
                        : type === 'forgot_item'
                            ? 'Esqueci um item'
                            : 'Problema com viagem'
            }
        });
        setReportTrip(null);
    };

    const handleSubmitHistoryRating = async () => {
        if (!ratingModalTrip || !ratingModalTrip.driver_id) return;
        if (modalStars < 1) {
            setModalError('Seleccione de 1 a 5 estrelas verdes para enviar.');
            return;
        }
        setModalSaving(true);
        setModalError(null);
        try {
            await TripService.submitTripRating({
                tripId: ratingModalTrip.id,
                rateeId: ratingModalTrip.driver_id,
                raterRole: 'PASSENGER',
                stars: modalStars,
                comment: modalComment.trim(),
            });
            setSubmittedRatings((prev) => ({ ...prev, [ratingModalTrip.id]: modalStars }));
            setRatingModalTrip(null);
            setModalStars(0);
            setModalComment('');
        } catch (err) {
            setModalError(err instanceof Error ? err.message : 'Não foi possível enviar a avaliação.');
        } finally {
            setModalSaving(false);
        }
    };

    const handleRepeat = (trip: TripHistoryRow) => {
        navigate('/home', {
            state: {
                repeatTrip: {
                    origin: trip.origin_address,
                    originLat: typeof trip.origin_lat === 'number' ? trip.origin_lat : undefined,
                    originLng: typeof trip.origin_lng === 'number' ? trip.origin_lng : undefined,
                    destination: trip.destination_address,
                    destLat: typeof trip.dest_lat === 'number' ? trip.dest_lat : undefined,
                    destLng: typeof trip.dest_lng === 'number' ? trip.dest_lng : undefined,
                    serviceType: trip.service_type || 'drive'
                }
            }
        });
    };

    const renderStatusBadge = (tripStatus: string) => {
        const badge = STATUS_BADGE[tripStatus] || { label: tripStatus, className: 'bg-gray-100 text-gray-700' };
        return (
            <div className={`text-xs font-bold px-2.5 py-1 rounded-full w-fit ${badge.className}`}>
                {badge.label}
            </div>
        );
    };

    const filteredTrips = trips.filter((trip) => {
        if (tripFilter === 'completed') return trip.status === 'COMPLETED';
        if (tripFilter === 'cancelled') return trip.status === 'CANCELLED';
        if (tripFilter === 'month') {
            const d = new Date(trip.created_at);
            const now = new Date();
            return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
        }
        return true;
    });

    return (
        <>
            <MobilePageShell
                title="Minhas Viagens"
                bottomNav={<PassengerBottomNav mode="contained" />}
            >
                <div className="space-y-4">
                {error && (
                    <div role="alert" className="bg-red-50 border border-red-200 text-red-700 rounded-2xl p-4 flex items-center justify-between gap-3 text-sm">
                        <span>{error}</span>
                        <button type="button" onClick={() => void fetchTrips()} className="font-bold underline shrink-0">
                            Tentar novamente
                        </button>
                    </div>
                )}

                {!loading && trips.length > 0 && (
                    <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                        {([
                            { id: 'all', label: 'Todas' },
                            { id: 'month', label: 'Este mês' },
                            { id: 'completed', label: 'Concluídas' },
                            { id: 'cancelled', label: 'Canceladas' },
                        ] as const).map((pill) => {
                            const active = tripFilter === pill.id;
                            return (
                                <button
                                    key={pill.id}
                                    type="button"
                                    onClick={() => setTripFilter(pill.id)}
                                    className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold whitespace-nowrap transition-all border ${
                                        active
                                            ? 'bg-[#101b0d] text-white border-[#101b0d]'
                                            : 'bg-white text-gray-600 border-gray-200/80 hover:border-[#10d772]'
                                    }`}
                                >
                                    {pill.label}
                                </button>
                            );
                        })}
                    </div>
                )}

                {loading ? (
                    <div className="flex justify-center p-8">
                        <div className="animate-spin w-8 h-8 border-4 border-[#10d772] border-t-transparent rounded-full" />
                    </div>
                ) : filteredTrips.length === 0 ? (
                    <div className="text-center py-20 text-gray-400">
                        <Calendar size={48} className="mx-auto mb-4 opacity-50" />
                        <p>{trips.length === 0 ? 'Ainda não realizou nenhuma viagem.' : 'Sem viagens neste filtro.'}</p>
                    </div>
                ) : (
                    <div className="space-y-3.5">
                        {filteredTrips.map((trip) => {
                            const driverProfile = trip.driver?.profiles;
                            return (
                                <div key={trip.id} className="bg-white rounded-3xl p-4 shadow-sm border border-gray-200/80 cursor-pointer hover:border-[#10d772]/40 transition-colors" onClick={() => setViewTrip(trip)}>
                                    <div className="flex justify-between items-start mb-4 gap-2">
                                        <div>
                                            <div className="text-xs text-gray-500 font-medium mb-1">
                                                {new Date(trip.created_at).toLocaleDateString('pt-PT', {
                                                    weekday: 'long',
                                                    day: 'numeric',
                                                    month: 'long',
                                                    hour: '2-digit',
                                                    minute: '2-digit'
                                                })}
                                            </div>
                                            {renderStatusBadge(trip.status)}
                                        </div>
                                        <div className="text-right">
                                            <div className="font-bold text-lg tabular-nums-elift">{parseTripPrice(trip.price)} MT</div>
                                            {trip.original_price && parseTripPrice(trip.original_price) > parseTripPrice(trip.price) && (
                                                <div className="text-[11px] text-gray-400 line-through tabular-nums-elift">
                                                    {parseTripPrice(trip.original_price)} MT
                                                </div>
                                            )}
                                            {trip.guest_name && (
                                                <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-[#101b0d] text-[#10d772] text-[10px] font-extrabold">
                                                    Para: {trip.guest_name}
                                                </span>
                                            )}
                                            {driverProfile && (
                                                <div className="flex items-center justify-end gap-2 mt-2">
                                                    <div className="text-xs text-right text-gray-500">
                                                        <div>{driverProfile.first_name || 'Motorista'}</div>
                                                        {(() => {
                                                            const disp = EliftIntelligence.formatUserRatingDisplay(
                                                                driverProfile.rating,
                                                                driverProfile.rating_count
                                                            );
                                                            return (
                                                                <div className="flex items-center justify-end gap-1 text-[11px] font-bold text-[#101b0d]">
                                                                    <Star size={11} className={disp.isNew ? 'text-gray-400' : 'fill-[#10d772] text-[#10d772]'} />
                                                                    <span>{disp.label}</span>
                                                                </div>
                                                            );
                                                        })()}
                                                    </div>
                                                    <div className="w-8 h-8 rounded-full border border-gray-100 overflow-hidden bg-gray-100 flex items-center justify-center text-gray-400 shrink-0">
                                                        {driverProfile.avatar_url ? (
                                                            <img src={driverProfile.avatar_url} alt="Motorista" className="w-full h-full object-cover" />
                                                        ) : (
                                                            <User size={16} />
                                                        )}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    <div className="relative pl-6 space-y-4 mb-4">
                                        <div className="absolute left-2 top-2 bottom-4 w-0.5 bg-gray-200" />
                                        <div className="relative">
                                            <div className="absolute -left-6 top-1 w-4 h-4 rounded-full border-2 border-green-500 bg-white" />
                                            <div className="text-sm font-bold text-gray-900 line-clamp-1">{trip.origin_address}</div>
                                        </div>
                                        <div className="relative">
                                            <div className="absolute -left-6 top-1 w-4 h-4 rounded-full border-2 border-red-500 bg-white" />
                                            <div className="text-sm font-bold text-gray-900 line-clamp-1">{trip.destination_address}</div>
                                        </div>
                                    </div>

                                    <div className="pt-4 border-t border-gray-50 flex flex-wrap justify-between items-center gap-2 text-xs text-gray-500">
                                        <div className="flex gap-4">
                                            <span className="flex items-center gap-1"><Clock size={14} /> {trip.duration_min ?? '—'} min</span>
                                            <span className="flex items-center gap-1"><MapPin size={14} /> {trip.distance_km ?? '—'} km</span>
                                        </div>
                                        <div className="flex items-center gap-2 ml-auto">
                                            {trip.status === 'COMPLETED' && (() => {
                                                const ratedStars = submittedRatings[trip.id] ?? 0;
                                                const completedRef = trip.completed_at || trip.updated_at || trip.created_at;
                                                const canRateNow = ratedStars === 0 && Boolean(trip.driver_id) && EliftIntelligence.isTripRatingWindowOpen(completedRef);

                                                if (ratedStars > 0) {
                                                    return <StarRatingDisplay stars={ratedStars} size={13} />;
                                                }
                                                if (canRateNow) {
                                                    return (
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setModalStars(0);
                                                                setModalComment('');
                                                                setModalError(null);
                                                                setRatingModalTrip(trip);
                                                            }}
                                                            className="px-3 py-1 rounded-full bg-[#101b0d] text-white font-bold text-[11px] hover:bg-black"
                                                        >
                                                            Avaliar motorista
                                                        </button>
                                                    );
                                                }
                                                return <StarRatingDisplay stars={0} size={13} />;
                                            })()}
                                            <Button
                                                variant="ghost" size="sm"
                                                className="text-gray-500 hover:text-gray-800 font-medium h-8"
                                                onClick={(e) => { e.stopPropagation(); setReportTrip(trip); }}
                                            >
                                                Relatar Problema
                                            </Button>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
                </div>
            </MobilePageShell>

            {/* View Details/Map Modal */}
            {viewTrip && (
                <div className="fixed inset-0 z-50 flex flex-col bg-white animate-in slide-in-from-right duration-300">
                    <header className="px-4 pb-4 pt-header-safe shadow-md flex items-center gap-3 z-10 bg-[#101b0d] text-white shrink-0">
                        <button
                            type="button"
                            onClick={() => setViewTrip(null)}
                            aria-label="Fechar detalhes"
                            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
                        >
                            <ArrowLeft size={20} />
                        </button>
                        <h1 className="text-lg font-extrabold">Detalhes da Viagem</h1>
                    </header>

                    <div className="flex-1 flex flex-col overflow-y-auto pb-screen-safe">
                        <div className="h-[42vh] min-h-[220px] w-full relative">
                            {GeoService.isValidCoordinates(viewTrip.origin_lat, viewTrip.origin_lng)
                                && GeoService.isValidCoordinates(viewTrip.dest_lat, viewTrip.dest_lng) ? (
                                <Map
                                    userLocation={{ lat: Number(viewTrip.origin_lat), lng: Number(viewTrip.origin_lng) }}
                                    pickupLocation={{ lat: Number(viewTrip.origin_lat), lng: Number(viewTrip.origin_lng) }}
                                    destinationLocation={{ lat: Number(viewTrip.dest_lat), lng: Number(viewTrip.dest_lng) }}
                                    tripStatus="ACCEPTED"
                                />
                            ) : (
                                <div className="w-full h-full flex items-center justify-center bg-gray-100 text-gray-400 text-sm">
                                    Mapa indisponível para esta viagem
                                </div>
                            )}
                        </div>

                        <div className="p-6 space-y-6 flex-1">
                            <div className="flex justify-between items-center">
                                <div>
                                    <h2 className="text-2xl font-black text-[#101b0d] tabular-nums-elift">{parseTripPrice(viewTrip.price)} MT</h2>
                                    {viewTrip.original_price && parseTripPrice(viewTrip.original_price) > parseTripPrice(viewTrip.price) && (
                                        <p className="text-xs font-semibold text-[#0a9e52]">
                                            Preço original: <span className="line-through text-gray-400">{parseTripPrice(viewTrip.original_price)} MT</span>
                                        </p>
                                    )}
                                    <p className="text-sm text-gray-500">
                                        {viewTrip.payment_method === 'WALLET' ? 'Carteira eLift' : 'Dinheiro'}
                                        {viewTrip.guest_name ? ` · Para: ${viewTrip.guest_name}` : ''}
                                    </p>
                                </div>
                                {renderStatusBadge(viewTrip.status)}
                            </div>

                            <div className="space-y-4">
                                <div className="flex items-start gap-4">
                                    <div className="mt-1.5 w-2.5 h-2.5 rounded-full bg-green-500 shrink-0" />
                                    <div>
                                        <p className="text-xs text-gray-500">Origem</p>
                                        <p className="font-semibold text-sm">{viewTrip.origin_address}</p>
                                    </div>
                                </div>
                                <div className="flex items-start gap-4">
                                    <div className="mt-1.5 w-2.5 h-2.5 rounded-full bg-red-500 shrink-0" />
                                    <div>
                                        <p className="text-xs text-gray-500">Destino</p>
                                        <p className="font-semibold text-sm">{viewTrip.destination_address}</p>
                                    </div>
                                </div>
                            </div>

                            <div className="flex flex-col gap-3 pt-2">
                                    <Button
                                        className="w-full h-12 rounded-full bg-[#101b0d] text-white hover:bg-black font-bold gap-2"
                                        onClick={() => handleRepeat(viewTrip)}
                                    >
                                        <RotateCcw size={16} />
                                        Pedir esta viagem novamente
                                    </Button>
                                    <Button
                                        className="w-full h-12 rounded-full bg-[#f7f8f6] text-[#101b0d] hover:bg-gray-200 font-bold"
                                        onClick={() => setReportTrip(viewTrip)}
                                    >
                                        <AlertCircle className="mr-2 h-4 w-4" />
                                        Relatar Problema
                                    </Button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Reporting Options Drawer */}
            {reportTrip && (
                <div className="fixed inset-0 z-[60] flex items-end justify-center">
                    <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setReportTrip(null)} />
                    <div className="bg-white w-full rounded-t-[2rem] p-6 z-10 animate-in slide-in-from-bottom duration-300 pb-screen-safe">
                        <div className="w-12 h-1 bg-gray-200 rounded-full mx-auto mb-6" />
                        <h2 className="text-xl font-bold mb-4 px-2">Relatar um problema</h2>
                        <div className="space-y-2">
                            <button type="button" className="w-full text-left p-4 rounded-xl hover:bg-gray-50 font-bold flex justify-between items-center" onClick={() => handleReport('forgot_item')}>
                                Esqueci um item
                                <ChevronRight size={20} className="text-gray-300" />
                            </button>
                            <button type="button" className="w-full text-left p-4 rounded-xl hover:bg-gray-50 font-bold flex justify-between items-center" onClick={() => handleReport('driver_issue')}>
                                Motorista não profissional
                                <ChevronRight size={20} className="text-gray-300" />
                            </button>
                            <button type="button" className="w-full text-left p-4 rounded-xl hover:bg-gray-50 font-bold flex justify-between items-center" onClick={() => handleReport('vehicle_issue')}>
                                Veículo em más condições
                                <ChevronRight size={20} className="text-gray-300" />
                            </button>
                            <div className="h-px bg-gray-100 my-2" />
                            <button type="button" className="w-full text-left p-4 rounded-xl bg-red-50 text-red-600 hover:bg-red-100 font-bold flex justify-between items-center" onClick={() => handleReport('accident')}>
                                Esteve num acidente?
                                <AlertCircle size={20} />
                            </button>
                        </div>
                        <Button variant="ghost" className="w-full mt-4 font-bold h-12 rounded-xl" onClick={() => setReportTrip(null)}>
                            Cancelar
                        </Button>
                    </div>
                </div>
            )}

            {/* Delayed History Rating Modal (2h user rule + silent nocturnal grace) */}
            {ratingModalTrip && (
                <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center">
                    <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => !modalSaving && setRatingModalTrip(null)} />
                    <div className="relative bg-white w-full sm:max-w-md rounded-t-[2rem] sm:rounded-3xl p-6 pb-[max(24px,env(safe-area-inset-bottom))] z-10 space-y-4">
                        <div className="text-center space-y-1">
                            <h3 className="text-lg font-extrabold text-[#101b0d]">Avaliar viagem</h3>
                            <p className="text-xs text-gray-500">
                                {ratingModalTrip.origin_address.split(',')[0]} → {ratingModalTrip.destination_address.split(',')[0]}
                            </p>
                            <p className="text-[11px] font-semibold text-[#0a9e52]">
                                Disponível durante 2 horas após a conclusão
                            </p>
                        </div>

                        <StarRatingSelector value={modalStars} onChange={(s) => { setModalStars(s); setModalError(null); }} size={32} disabled={modalSaving} />

                        <input
                            type="text"
                            value={modalComment}
                            onChange={(e) => setModalComment(e.target.value)}
                            placeholder="Comentário opcional..."
                            className="w-full h-11 px-4 rounded-xl bg-gray-50 border border-gray-200 text-sm outline-none focus:border-[#10d772]"
                        />

                        {modalError && <p role="alert" className="text-xs font-semibold text-red-600 text-center">{modalError}</p>}

                        <div className="flex gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                className="flex-1 h-12 rounded-full font-bold"
                                onClick={() => setRatingModalTrip(null)}
                                disabled={modalSaving}
                            >
                                Fechar
                            </Button>
                            <Button
                                type="button"
                                className="flex-1 h-12 rounded-full bg-[#101b0d] hover:bg-black text-white font-bold"
                                onClick={() => void handleSubmitHistoryRating()}
                                disabled={modalSaving || modalStars < 1}
                            >
                                {modalSaving ? 'A guardar...' : 'Enviar avaliação'}
                            </Button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
