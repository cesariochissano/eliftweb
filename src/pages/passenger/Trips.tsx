import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '../../lib/supabase';
import {
    ArrowLeft,
    Banknote,
    Calendar,
    Check,
    ChevronRight,
    AlertCircle,
    Copy,
    Headphones,
    RotateCcw,
    Share2,
    Star,
    User,
    Wallet,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/button';
import Map from '../../components/map/Map';
import { GeoService } from '../../services/geo.service';
import { TripService } from '../../services/trip.service';
import { EliftIntelligence } from '../../lib/elift-intelligence';
import { ELIFT_SERVICES, normalizeEliftServiceType } from '../../services/fleet-core';
import type { EliftServiceType } from '../../types/fleet';
import { StarRatingDisplay, StarRatingSelector } from '../../components/ui/StarRatingSelector';
import { PassengerBottomNav } from '../../components/navigation/PassengerBottomNav';
import { MobilePageShell } from '../../components/navigation/MobilePageShell';

import car3d from '../../assets/3d/car_3d.png';
import tuktuk3d from '../../assets/3d/tuktuk_3d.png';
import bike3d from '../../assets/3d/bike_3d.png';
import truck3d from '../../assets/3d/truck_3d.png';

const SERVICE_IMAGES: Record<EliftServiceType, string> = {
    drive: car3d,
    txopela: tuktuk3d,
    bike: bike3d,
    carga: truck3d,
};

const STATUS_BADGE: Record<string, { label: string; className: string }> = {
    REQUESTING: { label: 'A procurar', className: 'bg-amber-100 text-amber-800' },
    ACCEPTED: { label: 'Aceite', className: 'bg-blue-100 text-blue-700' },
    ARRIVED: { label: 'No local', className: 'bg-blue-100 text-blue-700' },
    IN_PROGRESS: { label: 'Em curso', className: 'bg-[#101b0d] text-[#10d772]' },
    COMPLETED: { label: 'Concluída', className: 'bg-[#10d772]/15 text-[#0a9e52]' },
    CANCELLED: { label: 'Cancelada', className: 'bg-red-50 text-red-600' },
};

type HistoryFilter = 'all' | EliftServiceType | 'cancelled';

interface TripHistoryDriverProfile {
    id?: string;
    first_name?: string | null;
    last_name?: string | null;
    avatar_url?: string | null;
    rating?: number | null;
    rating_count?: number | null;
}

interface TripHistoryDriverInfo {
    id?: string;
    vehicle_make?: string | null;
    vehicle_model?: string | null;
    vehicle_plate?: string | null;
    vehicle_color?: string | null;
    profiles?: TripHistoryDriverProfile | null;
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
    driver?: TripHistoryDriverInfo | null;
}

function parseTripPrice(raw: unknown): number {
    const val = parseFloat((raw?.toString() || '0').replace(/[^0-9.]/g, ''));
    return Number.isFinite(val) ? val : 0;
}

function parseDistanceKm(raw: unknown): number {
    const val = parseFloat((raw?.toString() || '0').replace(/[^0-9.]/g, ''));
    return Number.isFinite(val) && val > 0 ? val : 0;
}

function formatDayHeading(iso: string): string {
    const date = new Date(iso);
    const now = new Date();
    const sameYear = date.getFullYear() === now.getFullYear();
    const day = date.getDate();
    const month = date.toLocaleDateString('pt-PT', { month: 'long' });
    const weekday = date.toLocaleDateString('pt-PT', { weekday: 'long' });
    return sameYear ? `${day} ${month}, ${weekday}` : `${day} ${month} ${date.getFullYear()}, ${weekday}`;
}

function formatTripTime(iso: string): string {
    return new Date(iso).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
}

function formatDetailDate(iso: string): string {
    const date = new Date(iso);
    const day = date.getDate();
    const month = date.toLocaleDateString('pt-PT', { month: 'long' });
    return `${day} ${month} às ${formatTripTime(iso)}`;
}

function shortAddress(addr: string): string {
    const first = (addr || '').split(',')[0].trim();
    return first || addr || '—';
}

export default function PassengerTrips() {
    const navigate = useNavigate();
    const [trips, setTrips] = useState<TripHistoryRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [reportTrip, setReportTrip] = useState<TripHistoryRow | null>(null);
    const [viewTrip, setViewTrip] = useState<TripHistoryRow | null>(null);
    const [tripFilter, setTripFilter] = useState<HistoryFilter>('all');
    const [submittedRatings, setSubmittedRatings] = useState<Record<string, number>>({});
    const [ratingModalTrip, setRatingModalTrip] = useState<TripHistoryRow | null>(null);
    const [modalStars, setModalStars] = useState(0);
    const [modalComment, setModalComment] = useState('');
    const [modalSaving, setModalSaving] = useState(false);
    const [modalError, setModalError] = useState<string | null>(null);
    const [copiedReceiptId, setCopiedReceiptId] = useState<string | null>(null);

    const fetchTrips = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const {
                data: { user },
            } = await supabase.auth.getUser();
            if (!user) {
                setTrips([]);
                return;
            }

            let rows: TripHistoryRow[] = [];
            const relResult = await supabase
                .from('trips')
                .select(
                    `
                    *,
                    driver:drivers!trips_driver_id_fkey (
                        id,
                        vehicle_make,
                        vehicle_model,
                        vehicle_plate,
                        vehicle_color,
                        profiles!drivers_id_fkey (
                            first_name,
                            last_name,
                            avatar_url,
                            rating,
                            rating_count
                        )
                    )
                `
                )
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

                const driverIds = [...new Set(rows.map((r) => r.driver_id).filter(Boolean))] as string[];
                if (driverIds.length > 0) {
                    const [profilesRes, driversMetaRes] = await Promise.all([
                        supabase
                            .from('profiles')
                            .select('id, first_name, last_name, avatar_url, rating, rating_count')
                            .in('id', driverIds),
                        supabase
                            .from('drivers')
                            .select('id, vehicle_make, vehicle_model, vehicle_plate, vehicle_color')
                            .in('id', driverIds),
                    ]);

                    let driverProfiles = profilesRes.data;
                    if (profilesRes.error) {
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
                    const driverMetaMap = new globalThis.Map<string, TripHistoryDriverInfo>(
                        ((driversMetaRes.data || []) as TripHistoryDriverInfo[])
                            .filter((d): d is TripHistoryDriverInfo & { id: string } => Boolean(d.id))
                            .map((d) => [d.id, d])
                    );

                    rows = rows.map((r) => {
                        if (!r.driver_id) return { ...r, driver: null };
                        const meta = driverMetaMap.get(r.driver_id);
                        return {
                            ...r,
                            driver: {
                                id: r.driver_id,
                                vehicle_make: meta?.vehicle_make ?? null,
                                vehicle_model: meta?.vehicle_model ?? null,
                                vehicle_plate: meta?.vehicle_plate ?? null,
                                vehicle_color: meta?.vehicle_color ?? null,
                                profiles: profileMap.get(r.driver_id) || null,
                            },
                        };
                    });
                }
            } else {
                rows = (relResult.data || []) as TripHistoryRow[];
            }

            const relevantTrips = rows.filter(
                (trip) =>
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
                          : 'Problema com viagem',
            },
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
                    serviceType: normalizeEliftServiceType(trip.service_type),
                },
            },
        });
    };

    const handleShareReceipt = async (trip: TripHistoryRow) => {
        const svc = ELIFT_SERVICES[normalizeEliftServiceType(trip.service_type)].label;
        const price = parseTripPrice(trip.price);
        const vehicleLine = [trip.driver?.vehicle_color, trip.driver?.vehicle_make, trip.driver?.vehicle_model]
            .filter(Boolean)
            .join(' ');
        const lines = [
            `Resumo eLift · ${svc}`,
            `Data: ${formatDetailDate(trip.created_at)}`,
            `Origem: ${trip.origin_address}`,
            `Destino: ${trip.destination_address}`,
            trip.duration_min ? `Duração: ${trip.duration_min} min` : null,
            trip.distance_km ? `Distância: ${trip.distance_km} km` : null,
            vehicleLine ? `Viatura: ${vehicleLine}${trip.driver?.vehicle_plate ? ` (${trip.driver.vehicle_plate})` : ''}` : null,
            `Total: ${price} MT (${trip.payment_method === 'WALLET' ? 'Carteira eLift' : 'Dinheiro'})`,
        ]
            .filter(Boolean)
            .join('\n');

        if (navigator.share) {
            try {
                await navigator.share({ title: `Recibo eLift · ${svc}`, text: lines });
                return;
            } catch {
                // User cancelled or share unsupported -> fallback to copy
            }
        }
        try {
            await navigator.clipboard.writeText(lines);
            setCopiedReceiptId(trip.id);
            window.setTimeout(() => setCopiedReceiptId((prev) => (prev === trip.id ? null : prev)), 2000);
        } catch {
            // Clipboard unavailable
        }
    };

    const monthSummary = useMemo(() => {
        const now = new Date();
        const completedThisMonth = trips.filter((t) => {
            if (t.status !== 'COMPLETED') return false;
            const d = new Date(t.created_at);
            return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
        });
        const spent = completedThisMonth.reduce((acc, t) => acc + parseTripPrice(t.price), 0);
        const km = completedThisMonth.reduce((acc, t) => acc + parseDistanceKm(t.distance_km), 0);
        return {
            count: completedThisMonth.length,
            spent: Math.round(spent),
            km: Number(km.toFixed(1)),
        };
    }, [trips]);

    const filteredTrips = useMemo(() => {
        return trips.filter((trip) => {
            if (tripFilter === 'all') return true;
            if (tripFilter === 'cancelled') return trip.status === 'CANCELLED';
            return normalizeEliftServiceType(trip.service_type) === tripFilter;
        });
    }, [trips, tripFilter]);

    const groupedTrips = useMemo(() => {
        const groups: Array<{ key: string; label: string; items: TripHistoryRow[] }> = [];
        const byKey = new globalThis.Map<string, { key: string; label: string; items: TripHistoryRow[] }>();
        for (const trip of filteredTrips) {
            const d = new Date(trip.created_at);
            const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
            let group = byKey.get(key);
            if (!group) {
                group = { key, label: formatDayHeading(trip.created_at), items: [] };
                byKey.set(key, group);
                groups.push(group);
            }
            group.items.push(trip);
        }
        return groups;
    }, [filteredTrips]);

    const renderStatusBadge = (tripStatus: string) => {
        const badge = STATUS_BADGE[tripStatus] || { label: tripStatus, className: 'bg-gray-100 text-gray-700' };
        return (
            <span className={`inline-flex text-[10px] font-extrabold uppercase tracking-wide px-2 py-0.5 rounded-full ${badge.className}`}>
                {badge.label}
            </span>
        );
    };

    const isRatingOpen = (trip: TripHistoryRow): boolean => {
        if (trip.status !== 'COMPLETED' || !trip.driver_id) return false;
        if ((submittedRatings[trip.id] ?? 0) > 0) return false;
        const completedRef = trip.completed_at || trip.updated_at || trip.created_at;
        return EliftIntelligence.isTripRatingWindowOpen(completedRef);
    };

    const headerHero = !loading && trips.length > 0 ? (
        <div className="relative overflow-hidden rounded-2xl bg-white/[0.06] border border-white/10 px-3.5 py-2.5">
            {/* Subtle route accent line */}
            <svg
                aria-hidden="true"
                viewBox="0 0 240 44"
                className="pointer-events-none absolute right-0 top-0 h-full w-32 opacity-20"
                fill="none"
            >
                <path
                    d="M8 36 C 55 36, 65 10, 120 14 S 190 34, 232 10"
                    stroke="#10d772"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                />
                <circle cx="8" cy="36" r="3" fill="#10d772" />
                <circle cx="232" cy="10" r="3.5" fill="#10d772" />
            </svg>

            <div className="relative z-10 grid grid-cols-3 divide-x divide-white/10 text-center">
                <div className="pr-2">
                    <p className="text-sm sm:text-base font-black text-white tabular-nums-elift leading-tight">
                        {monthSummary.count}
                    </p>
                    <p className="text-[10px] font-semibold text-gray-400">No mês</p>
                </div>
                <div className="px-2">
                    <p className="text-sm sm:text-base font-black text-[#10d772] tabular-nums-elift leading-tight">
                        {monthSummary.spent} MT
                    </p>
                    <p className="text-[10px] font-semibold text-gray-400">Total gasto</p>
                </div>
                <div className="pl-2">
                    <p className="text-sm sm:text-base font-black text-white tabular-nums-elift leading-tight">
                        {monthSummary.km} km
                    </p>
                    <p className="text-[10px] font-semibold text-gray-400">Distância</p>
                </div>
            </div>
        </div>
    ) : null;

    const latestTripId = filteredTrips[0]?.id ?? null;

    return (
        <>
            <MobilePageShell
                title="Minhas Viagens"
                heroContent={headerHero}
                bottomNav={<PassengerBottomNav mode="contained" />}
                contentClassName="pt-3.5"
            >
                <div className="space-y-4">
                    {error && (
                        <div
                            role="alert"
                            className="bg-red-50 border border-red-200 text-red-700 rounded-2xl p-3.5 flex items-center justify-between gap-3 text-xs font-semibold"
                        >
                            <span>{error}</span>
                            <button
                                type="button"
                                onClick={() => void fetchTrips()}
                                className="font-extrabold underline shrink-0"
                            >
                                Repetir
                            </button>
                        </div>
                    )}

                    {/* Service filter pills with 3D thumbnails */}
                    {!loading && trips.length > 0 && (
                        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                            <button
                                type="button"
                                onClick={() => setTripFilter('all')}
                                className={`h-8 px-3.5 rounded-full text-xs font-extrabold whitespace-nowrap transition-all shrink-0 ${
                                    tripFilter === 'all'
                                        ? 'bg-[#101b0d] text-white shadow-sm'
                                        : 'bg-white text-gray-600 border border-gray-200/80'
                                }`}
                            >
                                Todos
                            </button>
                            {(['drive', 'txopela', 'bike', 'carga'] as EliftServiceType[]).map((svc) => {
                                const active = tripFilter === svc;
                                return (
                                    <button
                                        key={svc}
                                        type="button"
                                        onClick={() => setTripFilter(svc)}
                                        className={`h-8 pl-1.5 pr-3 rounded-full text-xs font-extrabold whitespace-nowrap transition-all inline-flex items-center gap-1.5 shrink-0 ${
                                            active
                                                ? 'bg-[#101b0d] text-white shadow-sm'
                                                : 'bg-white text-gray-700 border border-gray-200/80'
                                        }`}
                                    >
                                        <img
                                            src={SERVICE_IMAGES[svc]}
                                            alt=""
                                            className="w-5 h-5 object-contain shrink-0"
                                        />
                                        <span>{ELIFT_SERVICES[svc].shortLabel}</span>
                                    </button>
                                );
                            })}
                            <button
                                type="button"
                                onClick={() => setTripFilter('cancelled')}
                                className={`h-8 px-3 rounded-full text-xs font-extrabold whitespace-nowrap transition-all shrink-0 ${
                                    tripFilter === 'cancelled'
                                        ? 'bg-red-600 text-white shadow-sm'
                                        : 'bg-white text-gray-600 border border-gray-200/80'
                                }`}
                            >
                                Canceladas
                            </button>
                        </div>
                    )}

                    {loading ? (
                        <div className="flex justify-center py-14">
                            <div className="animate-spin w-7 h-7 border-[3px] border-[#10d772] border-t-transparent rounded-full" />
                        </div>
                    ) : filteredTrips.length === 0 ? (
                        <div className="text-center py-16 px-6 space-y-2">
                            <div className="w-14 h-14 mx-auto rounded-full bg-white border border-gray-200/80 flex items-center justify-center text-gray-400">
                                <Calendar size={24} />
                            </div>
                            <p className="text-sm font-extrabold text-[#101b0d]">
                                {trips.length === 0 ? 'Ainda sem viagens' : 'Nenhuma viagem neste filtro'}
                            </p>
                            <p className="text-xs text-gray-500">
                                {trips.length === 0
                                    ? 'Quando concluir o seu primeiro trajecto, aparecerá aqui.'
                                    : 'Experimente outro separador para ver o histórico completo.'}
                            </p>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            {groupedTrips.map((group) => (
                                <section key={group.key} className="space-y-2">
                                    <h2 className="text-[11px] font-bold text-gray-500 px-1 capitalize">
                                        {group.label}
                                    </h2>

                                    <div className="space-y-2">
                                        {group.items.map((trip) => {
                                            const serviceKey = normalizeEliftServiceType(trip.service_type);
                                            const serviceMeta = ELIFT_SERVICES[serviceKey];
                                            const isCancelled = trip.status === 'CANCELLED';
                                            const finalPrice = parseTripPrice(trip.price);
                                            const origPrice = trip.original_price ? parseTripPrice(trip.original_price) : 0;
                                            const hasDiscount = !isCancelled && origPrice > finalPrice;
                                            const isLatest = trip.id === latestTripId;
                                            const canRate = isRatingOpen(trip);
                                            const ratedStars = submittedRatings[trip.id] ?? 0;

                                            return (
                                                <div
                                                    key={trip.id}
                                                    onClick={() => setViewTrip(trip)}
                                                    className="bg-white rounded-2xl p-3 border border-gray-200/75 shadow-[0_1px_2px_rgba(16,27,13,0.03)] hover:border-[#10d772]/45 active:scale-[0.995] transition-all cursor-pointer"
                                                >
                                                    <div className="flex items-center gap-3">
                                                        <div
                                                            className={`w-12 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                                                                isCancelled ? 'bg-gray-100 opacity-60' : 'bg-[#f7f8f6]'
                                                            }`}
                                                        >
                                                            <img
                                                                src={SERVICE_IMAGES[serviceKey]}
                                                                alt={serviceMeta.label}
                                                                className="w-10 h-9 object-contain"
                                                            />
                                                        </div>

                                                        <div className="min-w-0 flex-1">
                                                            <div className="flex items-center gap-1.5 min-w-0">
                                                                <p className="text-[13px] font-extrabold text-[#101b0d] truncate">
                                                                    {serviceMeta.label}, {formatTripTime(trip.created_at)}
                                                                </p>
                                                                {trip.guest_name && (
                                                                    <span className="px-1.5 py-0.5 rounded-full bg-[#101b0d] text-[#10d772] text-[9px] font-extrabold shrink-0">
                                                                        {trip.guest_name}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <p
                                                                className={`text-xs truncate mt-0.5 ${
                                                                    isCancelled ? 'font-bold text-red-600' : 'text-gray-500'
                                                                }`}
                                                            >
                                                                {isCancelled
                                                                    ? 'Cancelada'
                                                                    : shortAddress(trip.destination_address)}
                                                            </p>
                                                        </div>

                                                        <div className="text-right shrink-0 pl-1">
                                                            {!isCancelled && (
                                                                <>
                                                                    <p className="text-[14px] font-black text-[#101b0d] tabular-nums-elift leading-tight">
                                                                        {finalPrice} MT
                                                                    </p>
                                                                    {hasDiscount && (
                                                                        <p className="text-[10px] text-gray-400 line-through tabular-nums-elift leading-tight">
                                                                            {origPrice} MT
                                                                        </p>
                                                                    )}
                                                                </>
                                                            )}
                                                            {trip.status === 'COMPLETED' && ratedStars > 0 && !hasDiscount && (
                                                                <div className="mt-0.5 flex justify-end">
                                                                    <StarRatingDisplay stars={ratedStars} size={10} />
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>

                                                    {/* Compact dual action buttons on most recent trip (Yango pattern) */}
                                                    {isLatest && (
                                                        <div className="grid grid-cols-2 gap-2 mt-3 pt-2.5 border-t border-gray-100">
                                                            {canRate ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        setModalStars(0);
                                                                        setModalComment('');
                                                                        setModalError(null);
                                                                        setRatingModalTrip(trip);
                                                                    }}
                                                                    className="h-9 rounded-xl bg-[#101b0d] hover:bg-black text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors"
                                                                >
                                                                    <Star size={13} className="text-[#10d772]" />
                                                                    <span>Avaliar</span>
                                                                </button>
                                                            ) : (
                                                                <button
                                                                    type="button"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        handleRepeat(trip);
                                                                    }}
                                                                    className="h-9 rounded-xl bg-[#f7f8f6] hover:bg-gray-200/70 text-[#101b0d] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors"
                                                                >
                                                                    <RotateCcw size={13} />
                                                                    <span>Repetir</span>
                                                                </button>
                                                            )}
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    setReportTrip(trip);
                                                                }}
                                                                className="h-9 rounded-xl bg-[#f7f8f6] hover:bg-gray-200/70 text-[#101b0d] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors"
                                                            >
                                                                <Headphones size={13} />
                                                                <span>Ajuda</span>
                                                            </button>
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </section>
                            ))}
                        </div>
                    )}
                </div>
            </MobilePageShell>

            {/* Trip Details Screen (Yango composition in eLift Contraste palette) */}
            {viewTrip && (() => {
                const serviceKey = normalizeEliftServiceType(viewTrip.service_type);
                const serviceMeta = ELIFT_SERVICES[serviceKey];
                const driverProfile = viewTrip.driver?.profiles;
                const driverName = [driverProfile?.first_name, driverProfile?.last_name]
                    .filter(Boolean)
                    .join(' ')
                    .trim();
                const vehicleText = [
                    viewTrip.driver?.vehicle_color,
                    viewTrip.driver?.vehicle_make,
                    viewTrip.driver?.vehicle_model,
                ]
                    .filter(Boolean)
                    .join(' ');
                const plate = viewTrip.driver?.vehicle_plate?.trim() || '';
                const finalPrice = parseTripPrice(viewTrip.price);
                const origPrice = viewTrip.original_price ? parseTripPrice(viewTrip.original_price) : 0;
                const discountAmount = origPrice > finalPrice ? origPrice - finalPrice : 0;
                const canRateDetail = isRatingOpen(viewTrip);
                const ratedStarsDetail = submittedRatings[viewTrip.id] ?? 0;

                return (
                    <div className="fixed inset-0 z-50 flex flex-col bg-[#f7f8f6] animate-in slide-in-from-right duration-250">
                        {/* Contraste Hero Header with overlapping 3D vehicle + driver avatar */}
                        <header className="relative overflow-hidden bg-[#101b0d] text-white px-4 pt-[max(12px,env(safe-area-inset-top))] pb-5 rounded-b-[1.75rem] shadow-md shrink-0 z-10">
                            <div
                                aria-hidden="true"
                                className="pointer-events-none absolute -top-12 right-4 w-44 h-44 rounded-full bg-[#10d772]/15 blur-2xl"
                            />
                            <div className="relative max-w-lg mx-auto">
                                <div className="flex items-center justify-between">
                                    <button
                                        type="button"
                                        onClick={() => setViewTrip(null)}
                                        aria-label="Fechar detalhes"
                                        className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center active:scale-95 transition-all"
                                    >
                                        <ArrowLeft size={20} />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => void handleShareReceipt(viewTrip)}
                                        aria-label="Partilhar resumo da viagem"
                                        className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center active:scale-95 transition-all"
                                    >
                                        {copiedReceiptId === viewTrip.id ? (
                                            <Check size={18} className="text-[#10d772]" />
                                        ) : (
                                            <Share2 size={18} />
                                        )}
                                    </button>
                                </div>

                                <div className="flex flex-col items-center text-center -mt-3">
                                    <div className="flex items-center justify-center -space-x-4 mb-1.5">
                                        <img
                                            src={SERVICE_IMAGES[serviceKey]}
                                            alt={serviceMeta.label}
                                            className="w-24 h-16 object-contain drop-shadow-[0_6px_16px_rgba(16,215,114,0.22)] z-10"
                                        />
                                        {driverProfile && (
                                            <div className="w-14 h-14 rounded-full border-[3px] border-[#101b0d] bg-white/10 overflow-hidden flex items-center justify-center shrink-0 z-20">
                                                {driverProfile.avatar_url ? (
                                                    <img
                                                        src={driverProfile.avatar_url}
                                                        alt={driverName || 'Motorista'}
                                                        className="w-full h-full object-cover"
                                                    />
                                                ) : (
                                                    <User size={22} className="text-gray-300" />
                                                )}
                                            </div>
                                        )}
                                    </div>
                                    <h1 className="text-xl font-black tracking-tight">{serviceMeta.label}</h1>
                                    <p className="text-xs font-medium text-gray-300 mt-0.5 flex items-center gap-2">
                                        <span>{formatDetailDate(viewTrip.created_at)}</span>
                                        {viewTrip.status !== 'COMPLETED' && renderStatusBadge(viewTrip.status)}
                                    </p>
                                </div>
                            </div>
                        </header>

                        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pb-[max(24px,env(safe-area-inset-bottom))]">
                            <div className="max-w-lg mx-auto px-4 pt-4 space-y-4">
                                {/* Quick action row */}
                                <div className="grid grid-cols-2 gap-2.5">
                                    <button
                                        type="button"
                                        onClick={() => handleRepeat(viewTrip)}
                                        className="h-11 rounded-2xl bg-[#101b0d] hover:bg-black text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-sm transition-all"
                                    >
                                        <RotateCcw size={14} className="text-[#10d772]" />
                                        <span>Repetir viagem</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setReportTrip(viewTrip)}
                                        className="h-11 rounded-2xl bg-white hover:bg-gray-50 border border-gray-200/80 text-[#101b0d] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-all"
                                    >
                                        <Headphones size={14} />
                                        <span>Ajuda</span>
                                    </button>
                                </div>

                                {/* Unified Map + Route Card */}
                                <section className="bg-white rounded-3xl border border-gray-200/80 overflow-hidden shadow-sm">
                                    <div className="h-48 w-full relative bg-[#eef1ec]">
                                        {GeoService.isValidCoordinates(viewTrip.origin_lat, viewTrip.origin_lng)
                                            && GeoService.isValidCoordinates(viewTrip.dest_lat, viewTrip.dest_lng) ? (
                                            <Map
                                                userLocation={{ lat: Number(viewTrip.origin_lat), lng: Number(viewTrip.origin_lng) }}
                                                pickupLocation={{ lat: Number(viewTrip.origin_lat), lng: Number(viewTrip.origin_lng) }}
                                                destinationLocation={{ lat: Number(viewTrip.dest_lat), lng: Number(viewTrip.dest_lng) }}
                                                tripStatus="ACCEPTED"
                                            />
                                        ) : (
                                            <div className="w-full h-full flex items-center justify-center text-gray-400 text-xs font-semibold">
                                                Mapa indisponível para esta viagem
                                            </div>
                                        )}
                                    </div>

                                    <div className="p-4 space-y-3">
                                        <div className="flex items-start gap-3">
                                            <div className="mt-1.5 w-2.5 h-2.5 rounded-full border-[2.5px] border-[#0a9e52] bg-white shrink-0" />
                                            <p className="text-[13px] font-bold text-[#101b0d] leading-snug">
                                                {viewTrip.origin_address}
                                            </p>
                                        </div>
                                        <div className="flex items-start gap-3">
                                            <div className="mt-1.5 w-2.5 h-2.5 rounded-full bg-[#101b0d] shrink-0" />
                                            <div className="min-w-0">
                                                <p className="text-[13px] font-bold text-[#101b0d] leading-snug">
                                                    {viewTrip.destination_address}
                                                </p>
                                                {(viewTrip.duration_min || viewTrip.distance_km) && (
                                                    <p className="text-[11px] text-gray-500 mt-0.5 tabular-nums-elift">
                                                        {[
                                                            viewTrip.duration_min ? `Duração: ${viewTrip.duration_min} min` : null,
                                                            viewTrip.distance_km ? `${viewTrip.distance_km} km` : null,
                                                        ]
                                                            .filter(Boolean)
                                                            .join(' • ')}
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </section>

                                {/* Driver & Vehicle Details */}
                                {(driverProfile || vehicleText || plate || viewTrip.guest_name) && (
                                    <section className="space-y-2">
                                        <h2 className="text-sm font-black text-[#101b0d] px-1">Detalhes</h2>
                                        <div className="bg-white rounded-3xl border border-gray-200/80 divide-y divide-gray-100 shadow-sm overflow-hidden">
                                            {driverProfile && (
                                                <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                                                    <div className="min-w-0">
                                                        <p className="text-[13px] font-extrabold text-[#101b0d] truncate">
                                                            {driverName || 'Motorista eLift'}
                                                        </p>
                                                        <p className="text-[11px] text-gray-500">Motorista</p>
                                                    </div>
                                                    {(() => {
                                                        const disp = EliftIntelligence.formatUserRatingDisplay(
                                                            driverProfile.rating,
                                                            driverProfile.rating_count
                                                        );
                                                        return (
                                                            <div className="inline-flex items-center gap-1 text-xs font-extrabold text-[#101b0d] shrink-0">
                                                                <Star
                                                                    size={13}
                                                                    className={
                                                                        disp.isNew
                                                                            ? 'text-gray-400'
                                                                            : 'fill-[#10d772] text-[#10d772]'
                                                                    }
                                                                />
                                                                <span>{disp.label}</span>
                                                            </div>
                                                        );
                                                    })()}
                                                </div>
                                            )}

                                            {(vehicleText || plate) && (
                                                <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                                                    <div className="min-w-0">
                                                        <p className="text-[13px] font-extrabold text-[#101b0d] truncate">
                                                            {vehicleText || serviceMeta.label}
                                                        </p>
                                                        <p className="text-[11px] text-gray-500">{serviceMeta.label}</p>
                                                    </div>
                                                    {plate && (
                                                        <span className="font-mono text-xs font-black text-[#101b0d] bg-[#f7f8f6] border border-gray-200/80 px-2.5 py-1 rounded-lg shrink-0">
                                                            {plate}
                                                        </span>
                                                    )}
                                                </div>
                                            )}

                                            {viewTrip.guest_name && (
                                                <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                                                    <div className="min-w-0">
                                                        <p className="text-[13px] font-extrabold text-[#101b0d] truncate">
                                                            {viewTrip.guest_name}
                                                        </p>
                                                        <p className="text-[11px] text-gray-500">
                                                            Passageiro convidado{viewTrip.guest_phone ? ` · ${viewTrip.guest_phone}` : ''}
                                                        </p>
                                                    </div>
                                                </div>
                                            )}

                                            {viewTrip.status === 'COMPLETED' && (
                                                <div className="px-4 py-3 flex items-center justify-between gap-3">
                                                    <p className="text-xs font-bold text-gray-500">A sua avaliação</p>
                                                    {ratedStarsDetail > 0 ? (
                                                        <StarRatingDisplay stars={ratedStarsDetail} size={14} />
                                                    ) : canRateDetail ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setModalStars(0);
                                                                setModalComment('');
                                                                setModalError(null);
                                                                setRatingModalTrip(viewTrip);
                                                            }}
                                                            className="px-3 py-1 rounded-full bg-[#101b0d] text-white text-[11px] font-extrabold"
                                                        >
                                                            Avaliar agora
                                                        </button>
                                                    ) : (
                                                        <StarRatingDisplay stars={0} size={14} />
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    </section>
                                )}

                                {/* Price Breakdown */}
                                <section className="space-y-2">
                                    <h2 className="text-sm font-black text-[#101b0d] px-1">Preço</h2>
                                    <div className="bg-white rounded-3xl border border-gray-200/80 p-4 shadow-sm space-y-3">
                                        {discountAmount > 0 && (
                                            <>
                                                <div className="flex items-center justify-between text-xs text-gray-600">
                                                    <span>Preço base</span>
                                                    <span className="font-semibold tabular-nums-elift">{origPrice} MT</span>
                                                </div>
                                                <div className="flex items-center justify-between text-xs text-[#0a9e52] font-bold">
                                                    <span>Desconto promocional</span>
                                                    <span className="tabular-nums-elift">-{discountAmount} MT</span>
                                                </div>
                                                <div className="h-px bg-gray-100" />
                                            </>
                                        )}

                                        <div className="flex items-center justify-between">
                                            <span className="text-sm font-black text-[#101b0d]">Total</span>
                                            <span className="text-base font-black text-[#101b0d] tabular-nums-elift">
                                                {finalPrice} MT
                                            </span>
                                        </div>

                                        <div className="rounded-2xl bg-[#f7f8f6] px-3.5 py-2.5 flex items-center justify-between">
                                            <span className="text-xs font-extrabold text-[#101b0d]">
                                                {viewTrip.payment_method === 'WALLET' ? 'Carteira eLift' : 'Dinheiro'}
                                            </span>
                                            {viewTrip.payment_method === 'WALLET' ? (
                                                <Wallet size={16} className="text-[#0a9e52]" />
                                            ) : (
                                                <Banknote size={16} className="text-[#0a9e52]" />
                                            )}
                                        </div>
                                    </div>
                                </section>

                                {/* Utility List */}
                                <section className="bg-white rounded-3xl border border-gray-200/80 divide-y divide-gray-100 shadow-sm overflow-hidden">
                                    <button
                                        type="button"
                                        onClick={() => void handleShareReceipt(viewTrip)}
                                        className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-[#f7f8f6]/70 transition-colors"
                                    >
                                        <span className="flex items-center gap-3 text-[13px] font-bold text-[#101b0d]">
                                            {copiedReceiptId === viewTrip.id ? (
                                                <Check size={16} className="text-[#0a9e52]" />
                                            ) : (
                                                <Copy size={16} className="text-[#101b0d]" />
                                            )}
                                            {copiedReceiptId === viewTrip.id
                                                ? 'Resumo copiado!'
                                                : 'Partilhar / copiar resumo'}
                                        </span>
                                        <ChevronRight size={17} className="text-gray-300" />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setReportTrip(viewTrip)}
                                        className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-[#f7f8f6]/70 transition-colors"
                                    >
                                        <span className="flex items-center gap-3 text-[13px] font-bold text-[#101b0d]">
                                            <AlertCircle size={16} className="text-red-500" />
                                            Relatar problema
                                        </span>
                                        <ChevronRight size={17} className="text-gray-300" />
                                    </button>
                                </section>
                            </div>
                        </div>
                    </div>
                );
            })()}

            {/* Reporting Options Drawer */}
            {reportTrip && (
                <div className="fixed inset-0 z-[60] flex items-end justify-center">
                    <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setReportTrip(null)} />
                    <div className="bg-white w-full sm:max-w-lg rounded-t-[2rem] p-6 z-10 animate-in slide-in-from-bottom duration-250 pb-[max(24px,env(safe-area-inset-bottom))]">
                        <div className="w-10 h-1 bg-gray-200 rounded-full mx-auto mb-5" />
                        <h2 className="text-lg font-black text-[#101b0d] mb-3 px-1">Relatar um problema</h2>
                        <div className="space-y-1.5">
                            <button
                                type="button"
                                className="w-full text-left p-3.5 rounded-2xl hover:bg-[#f7f8f6] font-bold text-sm flex justify-between items-center"
                                onClick={() => handleReport('forgot_item')}
                            >
                                Esqueci um item
                                <ChevronRight size={18} className="text-gray-300" />
                            </button>
                            <button
                                type="button"
                                className="w-full text-left p-3.5 rounded-2xl hover:bg-[#f7f8f6] font-bold text-sm flex justify-between items-center"
                                onClick={() => handleReport('driver_issue')}
                            >
                                Motorista não profissional
                                <ChevronRight size={18} className="text-gray-300" />
                            </button>
                            <button
                                type="button"
                                className="w-full text-left p-3.5 rounded-2xl hover:bg-[#f7f8f6] font-bold text-sm flex justify-between items-center"
                                onClick={() => handleReport('vehicle_issue')}
                            >
                                Veículo em más condições
                                <ChevronRight size={18} className="text-gray-300" />
                            </button>
                            <div className="h-px bg-gray-100 my-1.5" />
                            <button
                                type="button"
                                className="w-full text-left p-3.5 rounded-2xl bg-red-50 text-red-600 hover:bg-red-100 font-bold text-sm flex justify-between items-center"
                                onClick={() => handleReport('accident')}
                            >
                                Esteve num acidente?
                                <AlertCircle size={18} />
                            </button>
                        </div>
                        <Button
                            variant="ghost"
                            className="w-full mt-3 font-bold h-11 rounded-full"
                            onClick={() => setReportTrip(null)}
                        >
                            Cancelar
                        </Button>
                    </div>
                </div>
            )}

            {/* Delayed History Rating Modal (2h user rule + silent nocturnal grace) */}
            {ratingModalTrip && (
                <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center">
                    <div
                        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
                        onClick={() => !modalSaving && setRatingModalTrip(null)}
                    />
                    <div className="relative bg-white w-full sm:max-w-md rounded-t-[2rem] sm:rounded-3xl p-6 pb-[max(24px,env(safe-area-inset-bottom))] z-10 space-y-4">
                        <div className="text-center space-y-1">
                            <h3 className="text-lg font-extrabold text-[#101b0d]">Avaliar viagem</h3>
                            <p className="text-xs text-gray-500">
                                {shortAddress(ratingModalTrip.origin_address)} → {shortAddress(ratingModalTrip.destination_address)}
                            </p>
                            <p className="text-[11px] font-semibold text-[#0a9e52]">
                                Disponível durante 2 horas após a conclusão
                            </p>
                        </div>

                        <StarRatingSelector
                            value={modalStars}
                            onChange={(s) => {
                                setModalStars(s);
                                setModalError(null);
                            }}
                            size={32}
                            disabled={modalSaving}
                        />

                        <input
                            type="text"
                            value={modalComment}
                            onChange={(e) => setModalComment(e.target.value)}
                            placeholder="Comentário opcional..."
                            className="w-full h-11 px-4 rounded-xl bg-[#f7f8f6] border border-gray-200 text-sm outline-none focus:border-[#10d772]"
                        />

                        {modalError && (
                            <p role="alert" className="text-xs font-semibold text-red-600 text-center">
                                {modalError}
                            </p>
                        )}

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
