import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { AnimatePresence, motion } from 'framer-motion';
import { Logo } from '../ui/logo';
import { ServiceGrid } from './ServiceGrid';
import { PassengerBottomNav } from '../navigation/PassengerBottomNav';
import { PwaInstallPromptBanner } from '../pwa/PwaInstallPromptBanner';
import { EliftIntelligence } from '../../lib/elift-intelligence';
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
    onRetryGps?: () => void;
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
    onRetryGps,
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
    const [showMoreMobile, setShowMoreMobile] = useState(false);
    const [recentTrips, setRecentTrips] = useState<RecentTripSummary[]>([]);
    const [loadingRecent, setLoadingRecent] = useState(true);
    const mobileExpandedRef = useRef<HTMLDivElement | null>(null);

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

    const shortLocationLabel = useMemo(() => {
        if (geolocationError) return 'Activar localização GPS';
        if (isGeolocationLoading && !userCoords) return 'A localizar posição actual...';
        const parts = currentAddress
            .split(',')
            .map((p) => p.trim())
            .filter(Boolean);
        if (parts.length >= 2) return `${parts[0]}, ${parts[1]}`;
        return parts[0] || 'Maputo';
    }, [currentAddress, geolocationError, isGeolocationLoading, userCoords]);

    const handleGpsActionClick = () => {
        if (geolocationError && onRetryGps) {
            onRetryGps();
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

    const handleToggleMobileMore = () => {
        setShowMoreMobile((prev) => {
            const next = !prev;
            if (next) {
                window.setTimeout(() => {
                    mobileExpandedRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }, 140);
            }
            return next;
        });
    };

    const renderAvatarButton = (sizeClass: string) => (
        <button
            type="button"
            onClick={() => navigate('/passenger/profile')}
            aria-label="Abrir perfil da conta"
            className={`${sizeClass} rounded-full bg-[#101b0d] text-[#10d772] ring-[2.5px] ring-[#10d772] flex items-center justify-center overflow-hidden shadow-md active:scale-95 transition-transform shrink-0`}
        >
            {userAvatar ? (
                <img src={userAvatar} alt={firstName} className="w-full h-full object-cover" />
            ) : (
                <span className="text-sm font-black">{firstName.charAt(0).toUpperCase()}</span>
            )}
        </button>
    );

    const renderLocationInputs = () => (
        <section className="space-y-1.5 sm:space-y-2" aria-label="Definir percurso">
            <p className="text-[12px] sm:text-[13px] font-bold text-gray-600 px-0.5">
                {destinationPrompt}
            </p>

            <div className="space-y-1.5 sm:space-y-2">
                {/* Pill 1: Localização Actual / Partida */}
                <div className="w-full bg-white rounded-full border border-gray-200/80 shadow-sm p-1.5 pl-2.5 flex items-center gap-2.5">
                    <span className="w-7 h-7 rounded-full bg-[#10d772]/20 flex items-center justify-center shrink-0">
                        <span className="w-2.5 h-2.5 rounded-full bg-[#10d772] ring-2 ring-white" />
                    </span>

                    <button
                        type="button"
                        onClick={onEditPickupClick}
                        title={`Partida: ${currentAddress}`}
                        className="flex-1 min-w-0 text-left py-0.5 sm:py-1"
                    >
                        <span className="block text-[13px] font-bold text-[#101b0d] truncate">
                            {shortLocationLabel}
                        </span>
                    </button>

                    <button
                        type="button"
                        onClick={handleGpsActionClick}
                        aria-label={geolocationError ? 'Tentar obter GPS novamente' : 'Editar ponto de partida'}
                        className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors active:scale-95 ${
                            geolocationError
                                ? 'bg-amber-50 text-amber-700'
                                : 'bg-[#f7f8f6] text-[#101b0d] hover:bg-gray-200/70'
                        }`}
                    >
                        {geolocationError ? <RotateCcw size={14} /> : <Navigation size={14} />}
                    </button>
                </div>

                {/* Pill 2: Destino directo para pesquisa */}
                <motion.button
                    type="button"
                    whileTap={{ scale: 0.99 }}
                    onClick={onRequestClick}
                    className="w-full bg-white hover:border-[#10d772] rounded-full border border-gray-200/80 shadow-sm p-1.5 pl-2.5 flex items-center gap-2.5 transition-colors text-left"
                >
                    <span className="w-7 h-7 rounded-full bg-[#101b0d] text-white flex items-center justify-center shrink-0">
                        <MapPin size={13} />
                    </span>
                    <span className="flex-1 min-w-0 text-[13px] font-bold text-gray-500 truncate">
                        Para onde quer ir?
                    </span>
                    <span className="w-8 h-8 rounded-full bg-[#f7f8f6] text-[#101b0d] flex items-center justify-center shrink-0">
                        <ArrowRight size={15} />
                    </span>
                </motion.button>
            </div>
        </section>
    );

    const renderSavedPlacesRow = () => (
        <section className="space-y-1.5 sm:space-y-2" aria-label="Os seus locais">
            <div className="flex items-center justify-between px-0.5">
                <h2 className="text-[13px] sm:text-[13.5px] font-extrabold text-[#101b0d]">Os seus locais</h2>
                <button
                    type="button"
                    onClick={() => navigate('/passenger/improve-map', { state: { openMyPlaces: true } })}
                    className="inline-flex items-center gap-0.5 text-xs font-bold text-[#0a9e52] hover:underline"
                >
                    <span>Gerir</span>
                    <ChevronRight size={13} />
                </button>
            </div>

            <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
                {/* Card 1: Casa */}
                <div
                    className={`relative rounded-[20px] p-2 sm:p-3 flex flex-col justify-between min-h-[68px] sm:min-h-[82px] transition-all border ${
                        homePlace
                            ? 'bg-[#10d772]/15 border-[#10d772]/45 shadow-sm'
                            : 'bg-white border-gray-200/80 shadow-sm hover:border-[#10d772]/50'
                    }`}
                >
                    {homePlace && onConfigurePlace && (
                        <button
                            type="button"
                            onClick={() => onConfigurePlace('home')}
                            aria-label="Editar morada de Casa"
                            className="absolute top-2 right-2 w-5 h-5 rounded-full bg-white/90 text-gray-500 hover:text-[#101b0d] flex items-center justify-center shadow-sm z-10"
                        >
                            <Pencil size={10} />
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => handleQuickPlaceClick('home', homePlace)}
                        className="flex-1 flex flex-col justify-between text-left active:scale-[0.98] transition-transform min-w-0"
                    >
                        <span
                            className={`w-7 h-7 sm:w-8 sm:h-8 rounded-xl flex items-center justify-center shrink-0 ${
                                homePlace ? 'bg-[#101b0d] text-[#10d772]' : 'bg-[#f7f8f6] text-[#101b0d]'
                            }`}
                        >
                            <HomeIcon size={14} />
                        </span>
                        <div className="mt-1 sm:mt-1.5 min-w-0">
                            <p className="text-[12px] sm:text-[12.5px] font-extrabold text-[#101b0d] leading-tight truncate">
                                Casa
                            </p>
                            <p className="text-[10px] font-semibold text-gray-500 truncate mt-0.5">
                                {homePlace ? homePlace.address.split(',')[0] : 'Definir'}
                            </p>
                        </div>
                    </button>
                </div>

                {/* Card 2: Trabalho */}
                <div
                    className={`relative rounded-[20px] p-2 sm:p-3 flex flex-col justify-between min-h-[68px] sm:min-h-[82px] transition-all border ${
                        workPlace
                            ? 'bg-[#10d772]/15 border-[#10d772]/45 shadow-sm'
                            : 'bg-white border-gray-200/80 shadow-sm hover:border-[#10d772]/50'
                    }`}
                >
                    {workPlace && onConfigurePlace && (
                        <button
                            type="button"
                            onClick={() => onConfigurePlace('work')}
                            aria-label="Editar morada do Trabalho"
                            className="absolute top-2 right-2 w-5 h-5 rounded-full bg-white/90 text-gray-500 hover:text-[#101b0d] flex items-center justify-center shadow-sm z-10"
                        >
                            <Pencil size={10} />
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => handleQuickPlaceClick('work', workPlace)}
                        className="flex-1 flex flex-col justify-between text-left active:scale-[0.98] transition-transform min-w-0"
                    >
                        <span
                            className={`w-7 h-7 sm:w-8 sm:h-8 rounded-xl flex items-center justify-center shrink-0 ${
                                workPlace ? 'bg-[#101b0d] text-[#10d772]' : 'bg-[#f7f8f6] text-[#101b0d]'
                            }`}
                        >
                            <Briefcase size={14} />
                        </span>
                        <div className="mt-1 sm:mt-1.5 min-w-0">
                            <p className="text-[12px] sm:text-[12.5px] font-extrabold text-[#101b0d] leading-tight truncate">
                                Trabalho
                            </p>
                            <p className="text-[10px] font-semibold text-gray-500 truncate mt-0.5">
                                {workPlace ? workPlace.address.split(',')[0] : 'Definir'}
                            </p>
                        </div>
                    </button>
                </div>

                {/* Card 3: Melhorar Mapa */}
                <button
                    type="button"
                    onClick={() => navigate('/passenger/improve-map')}
                    className="rounded-[20px] p-2 sm:p-3 bg-[#101b0d] hover:bg-black text-white flex flex-col justify-between min-h-[68px] sm:min-h-[82px] shadow-sm text-left active:scale-[0.98] transition-all min-w-0"
                >
                    <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-white/15 text-[#10d772] flex items-center justify-center shrink-0">
                        <MapPinned size={14} />
                    </span>
                    <div className="mt-1 sm:mt-1.5 min-w-0">
                        <p className="text-[12px] sm:text-[12.5px] font-extrabold leading-tight truncate">
                            Melhorar
                        </p>
                        <p className="text-[10px] font-semibold text-[#10d772] truncate mt-0.5">
                            Mapa e locais
                        </p>
                    </div>
                </button>
            </div>
        </section>
    );

    const renderServiceSection = () => (
        <section className="space-y-1.5 sm:space-y-2" aria-label="Escolha como quer viajar">
            <h2 className="text-[13px] sm:text-[13.5px] font-extrabold text-[#101b0d] px-0.5">
                Escolha como quer viajar
            </h2>
            <ServiceGrid
                onSelectService={onServiceSelect}
                selectedService={selectedService}
            />
        </section>
    );

    const renderPromoBanner = () => (
        <section aria-label="Envios e entregas eLift">
            <motion.button
                type="button"
                whileTap={{ scale: 0.99 }}
                onClick={() => onServiceSelect('carga')}
                className="w-full rounded-[22px] sm:rounded-[24px] bg-gradient-to-br from-[#edf7f0] via-[#e6f5eb] to-[#dcf2e3] border border-[#10d772]/35 p-2.5 sm:p-4 shadow-sm hover:border-[#10d772] transition-all flex items-center justify-between gap-2.5 text-left overflow-hidden"
            >
                <div className="flex-1 min-w-0">
                    <h3 className="text-[13px] sm:text-[15px] font-black text-[#101b0d] leading-[1.2] tracking-tight">
                        Transporte qualquer coisa para onde quiser
                    </h3>
                    <p className="text-[10px] sm:text-[11.5px] font-semibold text-[#101b0d]/70 mt-0.5 sm:mt-1 leading-snug">
                        Txopela, Bike ou Carga para envios e encomendas
                    </p>
                    <span className="mt-1.5 sm:mt-2 inline-flex items-center gap-1.5 text-[10.5px] sm:text-[11px] font-extrabold text-[#0a9e52]">
                        <span>Enviar agora</span>
                        <span className="w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-[#10d772] text-[#101b0d] flex items-center justify-center shadow-sm">
                            <ArrowRight size={10} strokeWidth={2.6} />
                        </span>
                    </span>
                </div>

                <div className="w-[116px] sm:w-[156px] md:w-[178px] lg:w-[196px] shrink-0 flex items-center justify-end -mr-0.5">
                    <img
                        src={bannerVehiclesImg}
                        alt="Frota 3D eLift Txopela, Bike e Carga"
                        className="w-full h-auto max-h-[66px] sm:max-h-[92px] md:max-h-[104px] object-contain select-none"
                    />
                </div>
            </motion.button>
        </section>
    );

    const renderRecentTripsCard = (extraClass = '') => {
        const latestTrip = recentTrips[0] || null;
        return (
            <div className={`bg-white rounded-[22px] border border-gray-200/80 shadow-sm p-4 flex flex-col justify-between gap-3 ${extraClass}`}>
                <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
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
                    <div className="bg-[#f7f8f6] rounded-2xl p-2.5 px-3 flex items-center justify-between gap-2.5">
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
                            className="px-3 py-1.5 rounded-full bg-[#10d772] hover:bg-[#0ec267] text-[#101b0d] text-[11px] font-extrabold shrink-0 active:scale-95 transition-transform"
                        >
                            Repetir
                        </button>
                    </div>
                ) : (
                    <div className="bg-[#f7f8f6] rounded-2xl p-2.5 px-3 flex items-center justify-between gap-2.5">
                        <p className="text-[11.5px] font-semibold text-gray-500 leading-snug">
                            As suas viagens concluídas aparecerão aqui para repetir num toque.
                        </p>
                        <button
                            type="button"
                            onClick={onRequestClick}
                            className="px-3 py-1.5 rounded-full bg-[#101b0d] text-white text-[11px] font-bold shrink-0 active:scale-95 transition-transform"
                        >
                            Pedir agora
                        </button>
                    </div>
                )}
            </div>
        );
    };

    const renderWalletPromoCard = (extraClass = '') => (
        <div className={`bg-white rounded-[22px] border border-gray-200/80 shadow-sm p-4 flex flex-col justify-between gap-3 ${extraClass}`}>
            <div className="flex items-center justify-between gap-2">
                <h3 className="text-[13.5px] font-extrabold text-[#101b0d]">Carteira & Promoções</h3>
                <span className="text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-[#10d772]/15 text-[#0a9e52]">
                    Dinheiro activo
                </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
                <button
                    type="button"
                    onClick={() => navigate('/passenger/wallet')}
                    className="rounded-2xl bg-[#f7f8f6] hover:bg-[#edf7f0] border border-transparent hover:border-[#10d772]/40 p-2.5 text-left transition-all active:scale-[0.98]"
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
                    className="rounded-2xl bg-[#f7f8f6] hover:bg-[#edf7f0] border border-transparent hover:border-[#10d772]/40 p-2.5 text-left transition-all active:scale-[0.98]"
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
        <div className={`bg-[#101b0d] text-white rounded-[22px] p-4 shadow-sm flex flex-col justify-between gap-3 ${extraClass}`}>
            <div className="flex items-start justify-between gap-2">
                <div>
                    <h3 className="text-[13.5px] font-extrabold leading-tight">Segurança & Apoio</h3>
                    <p className="text-[11px] font-medium text-white/70 mt-0.5 leading-snug">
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
                    className="py-2 px-3 rounded-full bg-white/15 hover:bg-white/20 text-white text-[11px] font-bold inline-flex items-center gap-1.5 shrink-0 active:scale-95 transition-transform"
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
                {/* Web Top Header Navigation */}
                <header className="w-full bg-white/95 backdrop-blur-md border-b border-gray-200/80 px-6 py-3 shrink-0 z-20">
                    <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
                        <button
                            type="button"
                            onClick={() => navigate('/home')}
                            aria-label="Início eLift"
                            className="shrink-0 focus:outline-none"
                        >
                            <Logo showRegisteredMark={false} className="h-7" />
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
                                                ? 'bg-[#10d772]/20 text-[#101b0d] font-extrabold'
                                                : 'text-gray-500 hover:text-[#101b0d] hover:bg-[#f7f8f6] font-semibold'
                                        }`}
                                    >
                                        <Icon
                                            size={16}
                                            strokeWidth={isActive ? 2.4 : 2}
                                            className={isActive ? 'text-[#0a9e52]' : 'text-current'}
                                        />
                                        <span>{item.label}</span>
                                    </button>
                                );
                            })}
                        </nav>

                        <div className="flex items-center gap-3 shrink-0">
                            {renderAvatarButton('w-10 h-10')}
                        </div>
                    </div>
                </header>

                {/* Balanced 2-Row Web Home Body (Centered vertically when extra height exists) */}
                <div className="flex-1 overflow-y-auto overscroll-contain px-6 py-6 xl:py-8 flex flex-col">
                    <div className="w-full max-w-5xl mx-auto my-auto space-y-6">
                        <PwaInstallPromptBanner />

                        <div className="grid grid-cols-12 gap-8 items-start">
                            {/* Left Column: Saudação + Origem/Destino + Os seus locais */}
                            <div className="col-span-5 space-y-5">
                                <div>
                                    <h1 className="text-[30px] xl:text-[34px] font-black tracking-tight text-[#101b0d] leading-[1.08]">
                                        {greetingPrefix},
                                        <span className="block truncate">{firstName}</span>
                                    </h1>
                                </div>

                                {renderLocationInputs()}
                                {renderSavedPlacesRow()}
                            </div>

                            {/* Right Column: Escolha como quer viajar (Bento Grid intacto) + Banner */}
                            <div className="col-span-7 space-y-5">
                                {renderServiceSection()}
                                {renderPromoBanner()}
                            </div>
                        </div>

                        {/* Secondary Contextual Row: fills lower desktop canvas with real utility */}
                        <section aria-label="Actividade recente e atalhos da conta" className="grid grid-cols-12 gap-5 pt-1">
                            {renderRecentTripsCard('col-span-5')}
                            {renderWalletPromoCard('col-span-4')}
                            {renderSafetySupportCard('col-span-3')}
                        </section>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="flex flex-col bg-[#f7f8f6] h-full w-full overflow-hidden">
            {/* Scrollable Mobile / Tablet Body */}
            <div className="flex-1 overflow-y-auto overscroll-contain no-scrollbar px-4 sm:px-5 pt-[max(10px,env(safe-area-inset-top))] md:pt-5 pb-3">
                <div className="w-full max-w-[540px] md:max-w-2xl mx-auto flex flex-col gap-2 sm:gap-3 md:gap-4">
                    {/* 1. Compact Logo + Proportional Saudação + Avatar */}
                    <header className="flex items-start justify-between gap-3 pt-0.5">
                        <div className="min-w-0 flex-1">
                            <Logo showRegisteredMark={false} className="h-[20px] sm:h-6" />
                            <h1 className="mt-1 sm:mt-1.5 text-[20px] sm:text-[24px] font-black tracking-tight text-[#101b0d] leading-[1.06]">
                                {greetingPrefix},
                                <span className="block truncate">{firstName}</span>
                            </h1>
                        </div>

                        <div className="pt-0.5 shrink-0">
                            {renderAvatarButton('w-10 h-10 sm:w-12 sm:h-12')}
                        </div>
                    </header>

                    <PwaInstallPromptBanner />

                    {/* 2. Frase condicional + 2 Pills de Origem (GPS) / Destino */}
                    {renderLocationInputs()}

                    {/* 3. Os seus locais imediatamente abaixo dos inputs */}
                    {renderSavedPlacesRow()}

                    {/* 4. Escolha como quer viajar (ServiceGrid intacto por Lei) */}
                    {renderServiceSection()}

                    {/* 5. Banner inferior de Envios / Carga com arte 3D oficial */}
                    {renderPromoBanner()}

                    {/* 6A. Mobile (< 768px): Gatilho compacto com seta triangular para revelar sem scroll inicial */}
                    <div className="md:hidden">
                        <button
                            type="button"
                            onClick={handleToggleMobileMore}
                            aria-expanded={showMoreMobile}
                            aria-controls="mobile-home-more-panel"
                            className="w-full flex items-center justify-between gap-3 rounded-[18px] bg-white/95 hover:bg-white border border-gray-200/80 px-3.5 py-2 shadow-sm transition-all active:scale-[0.99]"
                        >
                            <div className="min-w-0 text-left">
                                <p className="text-[11.5px] font-extrabold text-[#101b0d] leading-tight truncate">
                                    {showMoreMobile ? 'Ocultar opções da conta' : 'Mais opções: viagens recentes e carteira'}
                                </p>
                            </div>
                            <span className="w-6 h-6 rounded-full bg-[#10d772]/15 text-[#0a9e52] flex items-center justify-center shrink-0">
                                <svg
                                    viewBox="0 0 12 8"
                                    className={`w-2.5 h-2 fill-current transition-transform duration-200 ${showMoreMobile ? 'rotate-180' : ''}`}
                                    aria-hidden="true"
                                >
                                    <path d="M6 7.5L0.6 1.3C0.2 0.8 0.5 0.2 1.1 0.2H10.9C11.5 0.2 11.8 0.8 11.4 1.3L6 7.5Z" />
                                </svg>
                            </span>
                        </button>

                        <AnimatePresence initial={false}>
                            {showMoreMobile && (
                                <motion.div
                                    id="mobile-home-more-panel"
                                    ref={mobileExpandedRef}
                                    initial={{ opacity: 0, height: 0 }}
                                    animate={{ opacity: 1, height: 'auto' }}
                                    exit={{ opacity: 0, height: 0 }}
                                    transition={{ duration: 0.22 }}
                                    className="overflow-hidden"
                                >
                                    <div className="pt-2.5 space-y-2.5 pb-1">
                                        {renderRecentTripsCard()}
                                        {renderWalletPromoCard()}
                                        {renderSafetySupportCard()}
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>

                    {/* 6B. Tablet (768px-1023px): Painéis já abertos naturalmente para eliminar o espaço inferior */}
                    <section
                        aria-label="Actividade recente e atalhos da conta"
                        className="hidden md:grid md:grid-cols-2 md:gap-3.5 pt-1"
                    >
                        {renderRecentTripsCard('md:col-span-2')}
                        {renderWalletPromoCard()}
                        {renderSafetySupportCard()}
                    </section>
                </div>
            </div>

            {/* Bottom Navbar Fixed inside Screen 1 container (Mobile / Tablet only) */}
            <PassengerBottomNav mode="contained" />
        </div>
    );
};
