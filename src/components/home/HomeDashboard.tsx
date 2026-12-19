import React, { useEffect, useMemo, useState } from 'react';
import {
    Home as HomeIcon,
    Briefcase,
    Navigation,
    RotateCcw,
    MapPinned,
    Pencil,
    ArrowRight,
    MapPin,
    ChevronRight,
    Clock,
    Wallet,
    User,
    Ticket,
    ShieldCheck,
    Headphones,
    History,
} from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Logo } from '../ui/logo';
import { ServiceGrid } from './ServiceGrid';
import { PassengerBottomNav } from '../navigation/PassengerBottomNav';
import { PwaInstallPromptBanner } from '../pwa/PwaInstallPromptBanner';
import { EliftIntelligence } from '../../lib/elift-intelligence';
import type { GeoPermissionState } from '../../hooks/geolocation-core';
import { formatApproximateRadiusLabel } from '../../hooks/geolocation-core';
import { supabase } from '../../lib/supabase';
import bannerVehiclesImg from '../../assets/3d/banner_delivery_vehicles.png';
import type { SavedPlace } from '../../types/trip';
import type { RepeatTripPayload } from './RecentActivityList';

const HOME_VISIT_DATE_KEY = 'elift_home_visit_date_v1';

const SERVICE_LABELS: Record<string, string> = {
    drive: 'Lift Drive',
    txopela: 'Lift Txopela',
    bike: 'Lift Bike',
    carga: 'Lift Carga',
};

interface OnlineDriverCoord {
    id: string;
    lat: number;
    lng: number;
    bearing?: number;
    serviceType?: 'drive' | 'bike' | 'txopela' | 'carga';
}

interface RecentTripSummary {
    id: string;
    serviceLabel: string;
    serviceType: string;
    origin: string;
    destination: string;
    originLat?: number;
    originLng?: number;
    destLat?: number;
    destLng?: number;
    createdAt: string;
}

interface HomeDashboardProps {
    userName?: string;
    userAvatar?: string | null;
    currentAddress: string;
    userCoords: { lat: number; lng: number } | null;
    isGeolocationLoading?: boolean;
    geolocationError?: string | null;
    gpsAccuracy?: number | null;
    isGpsApproximate?: boolean;
    gpsPermissionState?: GeoPermissionState;
    onRetryGps?: () => void;
    onOpenPermissionHelp?: () => void;
    onEditPickupClick: () => void;
    onServiceSelect: (id: string) => void;
    onRequestClick: () => void;
    onSavedPlaceSelect?: (place: SavedPlace) => void;
    onConfigurePlace?: (slot: 'home' | 'work') => void;
    onRepeatTrip?: (trip: RepeatTripPayload) => void;
    savedPlaces?: SavedPlace[];
    selectedService?: string;
    onlineDrivers?: OnlineDriverCoord[];
    isDesktop?: boolean;
}

const DESKTOP_NAV_LINKS = [
    { id: 'home', label: 'Início', path: '/home', icon: HomeIcon },
    { id: 'trips', label: 'Viagens', path: '/passenger/trips', icon: Clock },
    { id: 'wallet', label: 'Carteira', path: '/passenger/wallet', icon: Wallet },
    { id: 'account', label: 'Conta', path: '/passenger/menu', icon: User },
];

const formatRelativeTripTime = (isoDate: string): string => {
    const ms = Date.now() - new Date(isoDate).getTime();
    if (!Number.isFinite(ms) || ms < 0) return 'Recente';
    const min = Math.floor(ms / 60000);
    if (min < 60) return `há ${Math.max(1, min)} min`;
    const hours = Math.floor(min / 60);
    if (hours < 24) return `há ${hours}h`;
    const days = Math.floor(hours / 24);
    return `há ${days}d`;
};

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
    userName = 'Passageiro',
    userAvatar = null,
    currentAddress,
    userCoords,
    isGeolocationLoading = false,
    geolocationError = null,
    gpsAccuracy = null,
    isGpsApproximate = false,
    gpsPermissionState = 'unknown',
    onRetryGps,
    onOpenPermissionHelp,
    onEditPickupClick,
    onServiceSelect,
    onRequestClick,
    onSavedPlaceSelect,
    onConfigurePlace,
    onRepeatTrip,
    savedPlaces = [],
    selectedService = 'drive',
    isDesktop = false,
}) => {
    const navigate = useNavigate();
    const { pathname } = useLocation();
    const [recentTrips, setRecentTrips] = useState<RecentTripSummary[]>([]);
    const [loadingRecent, setLoadingRecent] = useState(true);

    const [{ prompt: destinationPrompt, todayKey }] = useState(() => {
        let lastVisited: string | null = null;
        try {
            lastVisited = localStorage.getItem(HOME_VISIT_DATE_KEY);
        } catch {
            lastVisited = null;
        }
        return EliftIntelligence.resolveDailyDestinationPrompt(lastVisited);
    });

    useEffect(() => {
        try {
            localStorage.setItem(HOME_VISIT_DATE_KEY, todayKey);
        } catch {
            // Ignore private browsing storage restrictions
        }
    }, [todayKey]);

    useEffect(() => {
        let active = true;
        const loadRecentTrips = async () => {
            try {
                const { data: { user } } = await supabase.auth.getUser();
                if (!user || !active) return;

                const { data, error } = await supabase
                    .from('trips')
                    .select('id, service_type, origin_address, destination_address, origin_lat, origin_lng, dest_lat, dest_lng, created_at')
                    .eq('passenger_id', user.id)
                    .eq('status', 'COMPLETED')
                    .order('created_at', { ascending: false })
                    .limit(2);

                if (!error && Array.isArray(data) && active) {
                    setRecentTrips(
                        data.map((row) => ({
                            id: String(row.id),
                            serviceType: row.service_type || 'drive',
                            serviceLabel: SERVICE_LABELS[row.service_type || 'drive'] || 'Lift Drive',
                            origin: row.origin_address || 'Partida',
                            destination: row.destination_address || 'Destino',
                            originLat: typeof row.origin_lat === 'number' ? row.origin_lat : undefined,
                            originLng: typeof row.origin_lng === 'number' ? row.origin_lng : undefined,
                            destLat: typeof row.dest_lat === 'number' ? row.dest_lat : undefined,
                            destLng: typeof row.dest_lng === 'number' ? row.dest_lng : undefined,
                            createdAt: row.created_at || new Date().toISOString(),
                        }))
                    );
                }
            } catch {
                // Keep home resilient offline
            } finally {
                if (active) setLoadingRecent(false);
            }
        };

        void loadRecentTrips();
        return () => {
            active = false;
        };
    }, []);

    const firstName = useMemo(() => {
        const trimmed = userName.trim();
        return trimmed ? trimmed.split(/\s+/)[0] : 'Passageiro';
    }, [userName]);

    const greetingPrefix = useMemo(() => EliftIntelligence.getEditorialGreeting(), []);

    const homePlace = savedPlaces.find((p) => p.type === 'home') || null;
    const workPlace = savedPlaces.find((p) => p.type === 'work') || null;

    const approxRadiusLabel = formatApproximateRadiusLabel(gpsAccuracy);

    const shortLocationLabel = useMemo(() => {
        if (geolocationError) {
            return gpsPermissionState === 'denied' ? 'Activar localização exacta' : 'Activar localização GPS';
        }
        if (isGeolocationLoading && !userCoords) return 'A localizar posição actual...';
        const parts = currentAddress
            .split(',')
            .map((p) => p.trim())
            .filter(Boolean);
        const baseLabel = parts.length >= 2 ? `${parts[0]}, ${parts[1]}` : (parts[0] || 'Maputo');
        if (isGpsApproximate && approxRadiusLabel) {
            return `${baseLabel} · GPS aprox. (${approxRadiusLabel})`;
        }
        return baseLabel;
    }, [approxRadiusLabel, currentAddress, geolocationError, gpsPermissionState, isGeolocationLoading, isGpsApproximate, userCoords]);

    const handleGpsActionClick = () => {
        if ((geolocationError || isGpsApproximate) && onOpenPermissionHelp && gpsPermissionState === 'denied') {
            onOpenPermissionHelp();
            return;
        }
        if ((geolocationError || isGpsApproximate) && onRetryGps) {
            onRetryGps();
            if (isGpsApproximate && onOpenPermissionHelp) {
                onOpenPermissionHelp();
            }
            return;
        }
        onEditPickupClick();
    };

    const handleQuickPlaceClick = (slot: 'home' | 'work', existing: SavedPlace | null) => {
        if (existing && onSavedPlaceSelect) {
            onSavedPlaceSelect(existing);
            return;
        }
        if (onConfigurePlace) {
            onConfigurePlace(slot);
            return;
        }
        onRequestClick();
    };

    const renderAvatarButton = (sizeClass: string) => (
        <button
            type="button"
            onClick={() => navigate('/passenger/profile')}
            aria-label="Abrir perfil da conta"
            className={`${sizeClass} rounded-full bg-[#151a14] text-[#10d772] ring-[2.5px] ring-[#10d772] flex items-center justify-center overflow-hidden shadow-lg active:scale-95 transition-transform shrink-0`}
        >
            {userAvatar ? (
                <img src={userAvatar} alt={firstName} className="w-full h-full object-cover" />
            ) : (
                <span className="text-base font-black">{firstName.charAt(0).toUpperCase()}</span>
            )}
        </button>
    );

    const renderLocationInputsOnBlack = () => (
        <section className="space-y-1.5 sm:space-y-2" aria-label="Definir percurso">
            <p className="text-[clamp(0.75rem,3vw,0.85rem)] font-bold text-gray-300 px-0.5">
                {destinationPrompt}
            </p>

            <div className="space-y-2">
                {/* Pill 1: Localização Actual / Partida (Pure white on #000000 for sharp contrast) */}
                <div className="w-full bg-white rounded-full shadow-[0_8px_24px_rgba(0,0,0,0.45)] p-1.5 pl-3 flex items-center gap-2.5">
                    <span className="w-7 h-7 rounded-full bg-[#10d772]/20 flex items-center justify-center shrink-0">
                        <span className="w-2.5 h-2.5 rounded-full bg-[#10d772] ring-2 ring-white" />
                    </span>

                    <button
                        type="button"
                        onClick={onEditPickupClick}
                        title={`Partida: ${currentAddress}`}
                        className="flex-1 min-w-0 text-left py-1"
                    >
                        <span className="block text-[clamp(0.78rem,3.2vw,0.875rem)] font-bold text-[#101b0d] truncate">
                            {shortLocationLabel}
                        </span>
                    </button>

                    <button
                        type="button"
                        onClick={handleGpsActionClick}
                        aria-label={
                            geolocationError
                                ? 'Tentar obter GPS novamente'
                                : isGpsApproximate
                                    ? 'GPS aproximado — recalibrar localização exacta'
                                    : 'Editar ponto de partida'
                        }
                        title={isGpsApproximate ? 'GPS aproximado — toque para recalibrar' : undefined}
                        className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors active:scale-95 ${
                            geolocationError || isGpsApproximate
                                ? 'bg-amber-50 text-amber-700'
                                : 'bg-[#f3f5f2] text-[#101b0d] hover:bg-gray-200'
                        }`}
                    >
                        {geolocationError || isGpsApproximate ? <RotateCcw size={14} /> : <Navigation size={14} />}
                    </button>
                </div>

                {/* Pill 2: Destino directo para pesquisa */}
                <motion.button
                    type="button"
                    whileTap={{ scale: 0.99 }}
                    onClick={onRequestClick}
                    className="w-full bg-white hover:ring-2 hover:ring-[#10d772] rounded-full shadow-[0_8px_24px_rgba(0,0,0,0.45)] p-1.5 pl-3 flex items-center gap-2.5 transition-all text-left"
                >
                    <span className="w-7 h-7 rounded-full bg-[#101b0d] text-white flex items-center justify-center shrink-0">
                        <MapPin size={13} />
                    </span>
                    <span className="flex-1 min-w-0 text-[clamp(0.78rem,3.2vw,0.875rem)] font-bold text-gray-500 truncate">
                        Para onde quer ir?
                    </span>
                    <span className="w-8 h-8 rounded-full bg-[#f3f5f2] text-[#101b0d] flex items-center justify-center shrink-0">
                        <ArrowRight size={15} />
                    </span>
                </motion.button>
            </div>
        </section>
    );

    const renderSavedPlacesOnBlack = () => (
        <section className="space-y-2" aria-label="Os seus locais">
            <div className="flex items-center justify-between px-0.5">
                <h2 className="text-[clamp(0.8rem,3.2vw,0.9rem)] font-extrabold text-white">
                    Os seus locais
                </h2>
                <button
                    type="button"
                    onClick={() => navigate('/passenger/improve-map', { state: { openMyPlaces: true } })}
                    className="inline-flex items-center gap-0.5 text-xs font-bold text-[#10d772] hover:underline"
                >
                    <span>Gerir</span>
                    <ChevronRight size={13} />
                </button>
            </div>

            <div className="grid grid-cols-3 gap-[clamp(0.5rem,2vw,0.75rem)]">
                {/* Card 1: Casa (Elevated dark obsidian on #000000 with safe inner breathing) */}
                <div
                    className={`relative rounded-[20px] px-[clamp(0.75rem,3.2vw,1rem)] py-[clamp(0.45rem,0.9dvh,0.85rem)] flex flex-col justify-between min-h-[clamp(3.75rem,7.6dvh,5rem)] md:min-h-[6rem] transition-all border ${
                        homePlace
                            ? 'bg-[#10d772]/15 border-[#10d772]/60'
                            : 'bg-[#151a14] border-white/15 hover:border-[#10d772]/50'
                    }`}
                >
                    {homePlace && onConfigurePlace && (
                        <button
                            type="button"
                            onClick={() => onConfigurePlace('home')}
                            aria-label="Editar morada de Casa"
                            className="absolute top-2.5 right-2.5 w-6 h-6 rounded-full bg-white/15 text-gray-200 hover:bg-white/25 flex items-center justify-center z-10"
                        >
                            <Pencil size={10} />
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => handleQuickPlaceClick('home', homePlace)}
                        className="flex-1 flex flex-col justify-between gap-2 text-left active:scale-[0.98] transition-transform min-w-0"
                    >
                        <span
                            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                                homePlace ? 'bg-[#10d772] text-[#101b0d]' : 'bg-white/10 text-[#10d772]'
                            }`}
                        >
                            <HomeIcon size={15} />
                        </span>
                        <div className="min-w-0 w-full">
                            <p className="text-[clamp(0.75rem,3vw,0.85rem)] font-extrabold text-white leading-tight truncate">
                                Casa
                            </p>
                            <p className="text-[10.5px] font-medium text-gray-400 truncate mt-0.5">
                                {homePlace ? homePlace.address.split(',')[0] : 'Definir'}
                            </p>
                        </div>
                    </button>
                </div>

                {/* Card 2: Trabalho */}
                <div
                    className={`relative rounded-[20px] px-[clamp(0.75rem,3.2vw,1rem)] py-[clamp(0.45rem,0.9dvh,0.85rem)] flex flex-col justify-between min-h-[clamp(3.75rem,7.6dvh,5rem)] md:min-h-[6rem] transition-all border ${
                        workPlace
                            ? 'bg-[#10d772]/15 border-[#10d772]/60'
                            : 'bg-[#151a14] border-white/15 hover:border-[#10d772]/50'
                    }`}
                >
                    {workPlace && onConfigurePlace && (
                        <button
                            type="button"
                            onClick={() => onConfigurePlace('work')}
                            aria-label="Editar morada do Trabalho"
                            className="absolute top-2.5 right-2.5 w-6 h-6 rounded-full bg-white/15 text-gray-200 hover:bg-white/25 flex items-center justify-center z-10"
                        >
                            <Pencil size={10} />
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => handleQuickPlaceClick('work', workPlace)}
                        className="flex-1 flex flex-col justify-between gap-2 text-left active:scale-[0.98] transition-transform min-w-0"
                    >
                        <span
                            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                                workPlace ? 'bg-[#10d772] text-[#101b0d]' : 'bg-white/10 text-[#10d772]'
                            }`}
                        >
                            <Briefcase size={15} />
                        </span>
                        <div className="min-w-0 w-full">
                            <p className="text-[clamp(0.75rem,3vw,0.85rem)] font-extrabold text-white leading-tight truncate">
                                Trabalho
                            </p>
                            <p className="text-[10.5px] font-medium text-gray-400 truncate mt-0.5">
                                {workPlace ? workPlace.address.split(',')[0] : 'Definir'}
                            </p>
                        </div>
                    </button>
                </div>

                {/* Card 3: Melhorar Mapa (Vibrant Emerald highlight inverting contrast inside black zone) */}
                <button
                    type="button"
                    onClick={() => navigate('/passenger/improve-map')}
                    className="rounded-[20px] px-[clamp(0.75rem,3.2vw,1rem)] py-[clamp(0.45rem,0.9dvh,0.85rem)] bg-[#10d772] hover:bg-[#0ec267] text-[#101b0d] flex flex-col justify-between gap-1 sm:gap-1.5 min-h-[clamp(3.75rem,7.6dvh,5rem)] md:min-h-[6rem] shadow-[0_6px_20px_rgba(16,215,114,0.25)] text-left active:scale-[0.98] transition-all min-w-0"
                >
                    <span className="w-8 h-8 rounded-xl bg-[#101b0d] text-[#10d772] flex items-center justify-center shrink-0">
                        <MapPinned size={15} />
                    </span>
                    <div className="min-w-0 w-full">
                        <p className="text-[clamp(0.75rem,3vw,0.85rem)] font-black text-[#101b0d] leading-tight truncate">
                            Melhorar
                        </p>
                        <p className="text-[10.5px] font-bold text-[#101b0d]/80 truncate mt-0.5">
                            Mapa e locais
                        </p>
                    </div>
                </button>
            </div>
        </section>
    );

    const renderServiceSection = () => (
        <section className="space-y-2" aria-label="Escolha como quer viajar">
            <h2 className="text-[clamp(0.82rem,3.3vw,0.92rem)] font-extrabold text-[#101b0d] px-0.5">
                Escolha como quer viajar
            </h2>
            <ServiceGrid
                onSelectService={onServiceSelect}
                selectedService={selectedService}
            />
        </section>
    );

    const renderBlackPromoBanner = (extraClass = '') => (
        <section aria-label="Envios e entregas eLift" className={extraClass}>
            <motion.button
                type="button"
                whileTap={{ scale: 0.99 }}
                onClick={() => onServiceSelect('carga')}
                className="w-full h-full rounded-[24px] bg-black hover:bg-[#0c100b] border border-black shadow-[0_12px_30px_rgba(16,27,13,0.16)] px-[clamp(0.95rem,4vw,1.35rem)] py-[clamp(0.6rem,1.15dvh,1.05rem)] flex items-center justify-between gap-3 text-left overflow-hidden transition-colors"
            >
                <div className="flex-1 min-w-0 pr-1">
                    <h3 className="text-[clamp(0.875rem,3.5vw,1.02rem)] font-black text-white leading-[1.16] tracking-tight">
                        Transporte qualquer coisa para onde quiser
                    </h3>
                    <p className="text-[clamp(0.6875rem,2.5vw,0.76rem)] font-medium text-gray-300 mt-1 leading-snug">
                        Txopela, Bike ou Carga para envios e encomendas
                    </p>
                    <span className="mt-1.5 sm:mt-2.5 inline-flex items-center gap-1.5 px-3 py-1 sm:py-1.5 rounded-full bg-[#10d772] text-[#101b0d] text-[11px] font-extrabold shadow-sm">
                        <span>Enviar agora</span>
                        <ArrowRight size={12} strokeWidth={2.7} />
                    </span>
                </div>

                <div className="w-[clamp(7rem,30vw,11rem)] shrink-0 flex items-center justify-end -mr-1">
                    <img
                        src={bannerVehiclesImg}
                        alt="Frota 3D eLift Txopela, Bike e Carga"
                        className="w-full h-auto max-h-[clamp(3.75rem,8.5dvh,6.15rem)] object-contain select-none"
                    />
                </div>
            </motion.button>
        </section>
    );

    const renderRecentTripsCard = (extraClass = '') => {
        const latestTrip = recentTrips[0] || null;
        return (
            <div className={`bg-white rounded-[22px] border border-gray-200/80 shadow-sm p-3.5 lg:p-5 flex flex-col justify-between gap-2.5 lg:gap-3 ${extraClass}`}>
                <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-8 h-8 rounded-xl bg-[#f7f8f6] text-[#0a9e52] flex items-center justify-center shrink-0">
                            <History size={16} />
                        </span>
                        <div className="min-w-0">
                            <h3 className="text-[13.5px] font-extrabold text-[#101b0d] leading-tight truncate">
                                Últimas viagens
                            </h3>
                            <p className="text-[11px] font-medium text-gray-500 truncate">
                                {latestTrip ? `${latestTrip.serviceLabel} · ${formatRelativeTripTime(latestTrip.createdAt)}` : 'Histórico e repetição rápida'}
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={() => navigate('/passenger/trips')}
                        className="text-[11.5px] font-bold text-[#0a9e52] hover:underline shrink-0"
                    >
                        Ver tudo
                    </button>
                </div>

                {loadingRecent ? (
                    <div className="h-11 rounded-2xl bg-[#f7f8f6] animate-pulse" />
                ) : latestTrip ? (
                    <div className="bg-[#f7f8f6] rounded-2xl p-2.5 px-3.5 flex items-center justify-between gap-2.5">
                        <div className="min-w-0 flex-1">
                            <p className="text-[12px] font-bold text-[#101b0d] truncate">
                                {latestTrip.destination.split(',')[0]}
                            </p>
                            <p className="text-[10.5px] font-medium text-gray-500 truncate">
                                De {latestTrip.origin.split(',')[0]}
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => {
                                if (onRepeatTrip) {
                                    onRepeatTrip({
                                        origin: latestTrip.origin,
                                        originLat: latestTrip.originLat,
                                        originLng: latestTrip.originLng,
                                        destination: latestTrip.destination,
                                        destLat: latestTrip.destLat,
                                        destLng: latestTrip.destLng,
                                        serviceType: latestTrip.serviceType,
                                    });
                                } else {
                                    onRequestClick();
                                }
                            }}
                            className="px-3.5 py-1.5 rounded-full bg-[#10d772] hover:bg-[#0ec267] text-[#101b0d] text-[11px] font-extrabold shrink-0 active:scale-95 transition-transform"
                        >
                            Repetir
                        </button>
                    </div>
                ) : (
                    <div className="bg-[#f7f8f6] rounded-2xl p-2.5 px-3.5 flex items-center justify-between gap-2.5">
                        <p className="text-[11.5px] font-semibold text-gray-500 leading-snug">
                            As suas viagens concluídas aparecerão aqui para repetir num toque.
                        </p>
                        <button
                            type="button"
                            onClick={onRequestClick}
                            className="px-3.5 py-1.5 rounded-full bg-black text-white text-[11px] font-bold shrink-0 active:scale-95 transition-transform"
                        >
                            Pedir agora
                        </button>
                    </div>
                )}
            </div>
        );
    };

    const renderWalletPromoCard = (extraClass = '') => (
        <div className={`bg-white rounded-[22px] border border-gray-200/80 shadow-sm p-3.5 lg:p-5 flex flex-col justify-between gap-2.5 lg:gap-3 ${extraClass}`}>
            <div className="flex items-center justify-between gap-2">
                <h3 className="text-[13.5px] font-extrabold text-[#101b0d]">Carteira & Promoções</h3>
                <span className="text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-[#10d772]/15 text-[#0a9e52]">
                    Dinheiro activo
                </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
                <button
                    type="button"
                    onClick={() => navigate('/passenger/wallet')}
                    className="rounded-2xl bg-[#f7f8f6] hover:bg-[#edf7f0] border border-transparent hover:border-[#10d772]/40 p-3 text-left transition-all active:scale-[0.98]"
                >
                    <span className="w-7 h-7 rounded-xl bg-white text-[#101b0d] flex items-center justify-center shadow-sm">
                        <Wallet size={14} />
                    </span>
                    <p className="text-[12px] font-extrabold text-[#101b0d] mt-1.5">Carteira</p>
                    <p className="text-[10px] font-medium text-gray-500 truncate">Métodos e saldo</p>
                </button>

                <button
                    type="button"
                    onClick={() => navigate('/passenger/promotions')}
                    className="rounded-2xl bg-[#f7f8f6] hover:bg-[#edf7f0] border border-transparent hover:border-[#10d772]/40 p-3 text-left transition-all active:scale-[0.98]"
                >
                    <span className="w-7 h-7 rounded-xl bg-white text-[#0a9e52] flex items-center justify-center shadow-sm">
                        <Ticket size={14} />
                    </span>
                    <p className="text-[12px] font-extrabold text-[#101b0d] mt-1.5">Cupões</p>
                    <p className="text-[10px] font-medium text-gray-500 truncate">Código promocional</p>
                </button>
            </div>
        </div>
    );

    const renderSafetySupportCard = (extraClass = '') => (
        <div className={`bg-[#101b0d] text-white rounded-[22px] p-3.5 lg:p-5 shadow-sm flex flex-col justify-between gap-2.5 lg:gap-3 ${extraClass}`}>
            <div className="flex items-start justify-between gap-2">
                <div>
                    <h3 className="text-[13.5px] font-extrabold leading-tight">Segurança & Apoio</h3>
                    <p className="text-[11px] font-medium text-white/70 mt-1 leading-snug">
                        Configure até 3 contactos SOS e aceda ao suporte eLift.
                    </p>
                </div>
                <span className="w-8 h-8 rounded-xl bg-white/15 text-[#10d772] flex items-center justify-center shrink-0">
                    <ShieldCheck size={16} />
                </span>
            </div>

            <div className="flex items-center gap-2">
                <button
                    type="button"
                    onClick={() => navigate('/passenger/profile')}
                    className="flex-1 py-2 px-3 rounded-full bg-[#10d772] hover:bg-[#0ec267] text-[#101b0d] text-[11px] font-extrabold text-center active:scale-95 transition-transform"
                >
                    Contactos SOS
                </button>
                <button
                    type="button"
                    onClick={() => navigate('/passenger/support')}
                    aria-label="Abrir centro de suporte"
                    className="py-2 px-3.5 rounded-full bg-white/15 hover:bg-white/20 text-white text-[11px] font-bold inline-flex items-center gap-1.5 shrink-0 active:scale-95 transition-transform"
                >
                    <Headphones size={12} />
                    <span>Apoio</span>
                </button>
            </div>
        </div>
    );

    if (isDesktop) {
        return (
            <div className="flex flex-col bg-[#f7f8f6] h-full w-full overflow-hidden">
                {/* Web Top Header Navigation (Pure eLift Black) */}
                <header className="w-full bg-black text-white border-b border-white/10 px-6 py-3.5 shrink-0 z-20">
                    <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
                        <button
                            type="button"
                            onClick={() => navigate('/home')}
                            aria-label="Início eLift"
                            className="shrink-0 focus:outline-none"
                        >
                            <Logo variant="dark" showRegisteredMark={false} className="h-7" />
                        </button>

                        <nav aria-label="Navegação principal do passageiro" className="flex items-center gap-1.5">
                            {DESKTOP_NAV_LINKS.map((item) => {
                                const Icon = item.icon;
                                const isActive =
                                    pathname === item.path ||
                                    (item.path !== '/home' && pathname.startsWith(`${item.path}/`));
                                return (
                                    <button
                                        key={item.id}
                                        type="button"
                                        onClick={() => navigate(item.path)}
                                        aria-current={isActive ? 'page' : undefined}
                                        className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm transition-all active:scale-95 ${
                                            isActive
                                                ? 'bg-[#10d772] text-[#101b0d] font-extrabold shadow-sm'
                                                : 'text-gray-300 hover:text-white hover:bg-white/10 font-semibold'
                                        }`}
                                    >
                                        <Icon size={16} strokeWidth={isActive ? 2.4 : 2} />
                                        <span>{item.label}</span>
                                    </button>
                                );
                            })}
                        </nav>

                        <div className="flex items-center gap-3 shrink-0">
                            {renderAvatarButton('w-11 h-11')}
                        </div>
                    </div>
                </header>

                {/* Unified Scrollable Desktop Body: Black Hero Band -> Light Curved Sheet */}
                <div className="flex-1 overflow-y-auto overscroll-contain flex flex-col bg-[#f7f8f6]">
                    {/* TOP HERO: Pure Black Command Band */}
                    <section className="w-full bg-black text-white pt-6 pb-12 px-6 shrink-0">
                        <div className="max-w-5xl mx-auto space-y-5">
                            <PwaInstallPromptBanner />

                            <div className="grid grid-cols-12 gap-8 items-end">
                                <div className="col-span-5 space-y-4">
                                    <h1 className="text-[clamp(1.5rem,2.4vw,1.95rem)] font-black tracking-tight text-white leading-[1.12] whitespace-nowrap truncate">
                                        {greetingPrefix}, {firstName}
                                    </h1>
                                    {renderLocationInputsOnBlack()}
                                </div>

                                <div className="col-span-7">
                                    {renderSavedPlacesOnBlack()}
                                </div>
                            </div>
                        </div>
                    </section>

                    {/* BOTTOM LIGHT CURVED SHEET (eLift Contrast System transition) */}
                    <main className="flex-1 bg-[#f7f8f6] rounded-t-[32px] -mt-6 relative z-10 px-6 pt-8 pb-8 flex flex-col">
                        <div className="w-full max-w-5xl mx-auto my-auto space-y-6">
                            <div className="grid grid-cols-12 gap-6 items-stretch">
                                <div className="col-span-7">
                                    {renderServiceSection()}
                                </div>
                                <div className="col-span-5 flex flex-col justify-end">
                                    {renderBlackPromoBanner('h-full max-h-[214px]')}
                                </div>
                            </div>

                            <section aria-label="Actividade recente e atalhos da conta" className="grid grid-cols-12 gap-5 pt-1">
                                {renderRecentTripsCard('col-span-5')}
                                {renderWalletPromoCard('col-span-4')}
                                {renderSafetySupportCard('col-span-3')}
                            </section>
                        </div>
                    </main>
                </div>
            </div>
        );
    }

    return (
        <div className="flex flex-col bg-[#f7f8f6] h-full w-full overflow-hidden">
            {/* Scrollable Mobile / Tablet Canvas: Black Hero Band -> Light Curved Sheet */}
            <div data-home-scroll className="flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar flex flex-col bg-[#f7f8f6]">
                {/* TOP HERO: Pure Black (#000000) extending cleanly to below Os seus locais */}
                <section className="w-full bg-black text-white pt-[max(14px,env(safe-area-inset-top))] pb-[clamp(1.6rem,2.7dvh,2.2rem)] px-4 sm:px-6 shrink-0">
                    <div className="w-full max-w-[540px] md:max-w-2xl mx-auto flex flex-col gap-[clamp(0.32rem,1.05dvh,0.8rem)]">
                        {/* 1. Compact Dark Logo + Same-Line Greeting + Larger Fluid Avatar */}
                        <header className="flex items-center justify-between gap-3 pt-0.5">
                            <div className="min-w-0 flex-1">
                                <Logo
                                    variant="dark"
                                    showRegisteredMark={false}
                                    className="h-[clamp(1.1rem,3.2vw,1.5rem)]"
                                />
                                <h1 className="mt-[clamp(0.2rem,0.6dvh,0.6rem)] text-[clamp(1.1rem,4.5vw,1.4rem)] font-black tracking-tight text-white leading-[1.12] whitespace-nowrap truncate">
                                    {greetingPrefix}, {firstName}
                                </h1>
                            </div>

                            {renderAvatarButton(
                                'w-[clamp(3rem,12.5vw,3.65rem)] h-[clamp(3rem,12.5vw,3.65rem)]'
                            )}
                        </header>

                        <PwaInstallPromptBanner />

                        {/* 2. Prompt + High-Contrast White Location Pills */}
                        {renderLocationInputsOnBlack()}

                        {/* 3. Os seus locais inside Black Hero (Safe inner margins + Emerald Melhorar card) */}
                        {renderSavedPlacesOnBlack()}
                    </div>
                </section>

                {/* BOTTOM LIGHT CURVED SHEET (Inspired by ImproveMap.tsx rounded-t-[28px] -mt-5) */}
                <main className="flex-1 bg-[#f7f8f6] rounded-t-[28px] -mt-4 relative z-10 px-4 sm:px-6 pt-[clamp(0.6rem,1.35dvh,1.25rem)] pb-[clamp(0.35rem,1dvh,1rem)] flex flex-col">
                    <div className="w-full max-w-[540px] md:max-w-2xl mx-auto flex-1 flex flex-col justify-evenly gap-[clamp(0.35rem,1.1dvh,1rem)]">
                        {/* 4. Escolha como quer viajar (ServiceGrid intacto) */}
                        {renderServiceSection()}

                        {/* 5. Banner Inferior Preto de Alto Contraste (sem gatilho roxo no Mobile!) */}
                        {renderBlackPromoBanner()}

                        {/* 6. Tablet Only (>= 768px): Secção contextual aberta para preenchimento natural */}
                        <section
                            aria-label="Actividade recente e atalhos da conta"
                            className="hidden md:grid md:grid-cols-2 md:gap-3 pt-0.5"
                        >
                            {renderRecentTripsCard('md:col-span-2')}
                            {renderWalletPromoCard()}
                            {renderSafetySupportCard()}
                        </section>
                    </div>
                </main>
            </div>

            {/* Bottom Navbar Fixed inside Screen 1 container (Mobile / Tablet only) */}
            <PassengerBottomNav mode="contained" />
        </div>
    );
};
