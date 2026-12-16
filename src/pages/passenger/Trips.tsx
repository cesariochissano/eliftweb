import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import { ArrowLeft, MapPin, Clock, Calendar, ChevronRight, AlertCircle, User, RotateCcw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/button';
import Map from '../../components/map/Map';
import { GeoService } from '../../services/geo.service';
import { PassengerBottomNav } from '../../components/navigation/PassengerBottomNav';

const STATUS_BADGE: Record<string, { label: string; className: string }> = {
    REQUESTING: { label: 'A procurar', className: 'bg-yellow-100 text-yellow-800' },
    ACCEPTED: { label: 'Aceite', className: 'bg-blue-100 text-blue-700' },
    ARRIVED: { label: 'Motorista chegou', className: 'bg-blue-100 text-blue-700' },
    IN_PROGRESS: { label: 'Em andamento', className: 'bg-indigo-100 text-indigo-700' },
    COMPLETED: { label: 'Concluída', className: 'bg-green-100 text-green-700' },
    CANCELLED: { label: 'Cancelada', className: 'bg-red-100 text-red-700' }
};

interface TripHistoryDriverProfile {
    id?: string;
    first_name?: string | null;
    last_name?: string | null;
    avatar_url?: string | null;
    rating?: number | null;
}

interface TripHistoryRow {
    id: string;
    created_at: string;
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
                    driver:drivers (
                        id,
                        profiles (
                            first_name,
                            last_name,
                            avatar_url,
                            rating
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
                    const { data: driverProfiles } = await supabase
                        .from('profiles')
                        .select('id, first_name, last_name, avatar_url, rating')
                        .in('id', driverIds);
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

        if (type === 'accident') {
            navigate('/passenger/report-accident', { state: { tripId: reportTrip.id } });
        } else {
            navigate('/passenger/contact', {
                state: {
                    tripId: reportTrip.id,
                    reportType: type,
                    initialSubject: type === 'forgot_item' ? 'Esqueci um item' : 'Problema com viagem'
                }
            });
        }
        setReportTrip(null);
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

    return (
        <div className="min-h-dvh bg-gray-50 flex flex-col font-sans">
            <header className="bg-white px-4 pb-3.5 pt-header-safe shadow-sm flex items-center gap-4 sticky top-0 z-10">
                <Button variant="ghost" size="icon" onClick={() => navigate(-1)} aria-label="Voltar">
                    <ArrowLeft size={24} />
                </Button>
                <h1 className="text-xl font-bold">Minhas Viagens</h1>
            </header>

            <main className="flex-1 p-4 pb-nav-safe space-y-4 max-w-lg mx-auto w-full">
                {error && (
                    <div role="alert" className="bg-red-50 border border-red-200 text-red-700 rounded-2xl p-4 flex items-center justify-between gap-3 text-sm">
                        <span>{error}</span>
                        <button type="button" onClick={() => void fetchTrips()} className="font-bold underline shrink-0">
                            Tentar novamente
                        </button>
                    </div>
                )}

                {loading ? (
                    <div className="flex justify-center p-8">
                        <div className="animate-spin w-8 h-8 border-4 border-[#3ae012] border-t-transparent rounded-full" />
                    </div>
                ) : trips.length === 0 ? (
                    <div className="text-center py-20 text-gray-400">
                        <Calendar size={48} className="mx-auto mb-4 opacity-50" />
                        <p>Ainda não realizou nenhuma viagem.</p>
                    </div>
                ) : (
                    <div className="space-y-4">
                        {trips.map((trip) => {
                            const driverProfile = trip.driver?.profiles;
                            return (
                                <div key={trip.id} className="bg-white rounded-2xl p-4 shadow-sm border border-gray-100 cursor-pointer" onClick={() => setViewTrip(trip)}>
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
                                            <div className="font-bold text-lg">{parseTripPrice(trip.price)} MZN</div>
                                            {driverProfile && (
                                                <div className="flex items-center justify-end gap-2 mt-2">
                                                    <div className="text-xs text-right text-gray-500">
                                                        <div>{driverProfile.first_name || 'Motorista'}</div>
                                                        {driverProfile.rating != null && (
                                                            <div className="flex justify-end text-yellow-500">{'★'.repeat(Math.round(Number(driverProfile.rating) || 5))}</div>
                                                        )}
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

                                    <div className="pt-4 border-t border-gray-50 flex justify-between items-center text-xs text-gray-500">
                                        <div className="flex gap-4">
                                            <span className="flex items-center gap-1"><Clock size={14} /> {trip.duration_min ?? '—'} min</span>
                                            <span className="flex items-center gap-1"><MapPin size={14} /> {trip.distance_km ?? '—'} km</span>
                                        </div>
                                        <Button
                                            variant="ghost" size="sm"
                                            className="text-gray-500 hover:text-gray-800 font-medium h-8"
                                            onClick={(e) => { e.stopPropagation(); setReportTrip(trip); }}
                                        >
                                            Relatar Problema
                                        </Button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </main>

            {/* View Details/Map Modal */}
            {viewTrip && (
                <div className="fixed inset-0 z-50 flex flex-col bg-white animate-in slide-in-from-right duration-300">
                    <header className="px-4 pb-3.5 pt-header-safe shadow-sm flex items-center gap-4 z-10 bg-white">
                        <Button variant="ghost" size="icon" onClick={() => setViewTrip(null)} aria-label="Fechar detalhes">
                            <ArrowLeft size={24} />
                        </Button>
                        <h1 className="text-xl font-bold">Detalhes da Viagem</h1>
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
                                    <h2 className="text-2xl font-bold">{parseTripPrice(viewTrip.price)} MZN</h2>
                                    <p className="text-sm text-gray-500">{viewTrip.payment_method === 'WALLET' ? 'Carteira eLift' : 'Dinheiro'}</p>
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
                                    className="w-full h-12 rounded-2xl bg-[#101b0d] text-white hover:bg-black font-bold gap-2"
                                    onClick={() => handleRepeat(viewTrip)}
                                >
                                    <RotateCcw size={16} />
                                    Pedir esta viagem novamente
                                </Button>
                                <Button
                                    className="w-full h-12 rounded-2xl bg-gray-100 text-gray-900 hover:bg-gray-200 font-bold"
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
                    <div className="bg-white w-full rounded-t-[2rem] p-6 z-10 animate-in slide-in-from-bottom duration-300 pb-safe">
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

            <PassengerBottomNav />
        </div>
    );
}
