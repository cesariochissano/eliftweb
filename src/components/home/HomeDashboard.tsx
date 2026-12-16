import React, { useMemo } from 'react';
import {
    Search,
    Clock,
    Home as HomeIcon,
    Briefcase,
    MapPin,
    ChevronRight,
    Navigation,
    RotateCcw,
    MapPinned,
    Pencil
} from 'lucide-react';
import { motion } from 'framer-motion';
import { Logo } from '../ui/logo';
import { ServiceGrid } from './ServiceGrid';
import { PassengerBottomNav } from '../navigation/PassengerBottomNav';
import { PwaInstallPromptBanner } from '../pwa/PwaInstallPromptBanner';
import Map from '../map/Map';
import { MapErrorBoundary } from '../map/MapErrorBoundary';
import { GeoService } from '../../services/geo.service';
import type { SavedPlace } from '../../types/trip';

interface OnlineDriverCoord {
    id: string;
    lat: number;
    lng: number;
    bearing?: number;
    serviceType?: 'drive' | 'bike' | 'txopela' | 'carga';
}

interface HomeDashboardProps {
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
    savedPlaces?: SavedPlace[];
    selectedService?: string;
    onlineDrivers?: OnlineDriverCoord[];
    isDesktop?: boolean;
}

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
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
    savedPlaces = [],
    selectedService = 'drive',
    onlineDrivers = [],
    isDesktop = false,
}) => {
    const homePlace = savedPlaces.find((p) => p.type === 'home') || null;
    const workPlace = savedPlaces.find((p) => p.type === 'work') || null;
    const extraPlaces = savedPlaces.filter((p) => p.type !== 'home' && p.type !== 'work');

    const shortLocationLabel = useMemo(() => {
        if (geolocationError) return 'Activar GPS';
        if (isGeolocationLoading && !userCoords) return 'A localizar...';
        const firstPart = currentAddress.split(',')[0]?.trim();
        return firstPart || 'Maputo';
    }, [currentAddress, geolocationError, isGeolocationLoading, userCoords]);

    const nearbySummary = useMemo(() => {
        if (onlineDrivers.length === 0) {
            return {
                hasDrivers: false,
                text: geolocationError ? 'Active o GPS para estimar distância' : 'Sem veículos livres próximos',
            };
        }
        if (userCoords && GeoService.isValidCoordinates(userCoords.lat, userCoords.lng)) {
            let minKm = Infinity;
            for (const d of onlineDrivers) {
                if (GeoService.isValidCoordinates(d.lat, d.lng)) {
                    const km = GeoService.calculateHaversineKm(userCoords.lat, userCoords.lng, d.lat, d.lng);
                    if (km < minKm) minKm = km;
                }
            }
            if (Number.isFinite(minKm) && minKm <= 30) {
                const etaMin = Math.max(2, Math.min(25, Math.round((minKm / 26) * 60)));
                return {
                    hasDrivers: true,
                    text: `~${etaMin} min • ${onlineDrivers.length} ${onlineDrivers.length === 1 ? 'próximo' : 'próximos'}`,
                };
            }
        }
        return {
            hasDrivers: true,
            text: `${onlineDrivers.length} ${onlineDrivers.length === 1 ? 'motorista online' : 'motoristas online'}`,
        };
    }, [onlineDrivers, userCoords, geolocationError]);

    const handleGpsPillClick = () => {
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

    return (
        <div className="flex flex-col bg-[#f7f8f6] h-full w-full overflow-hidden">
            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto overscroll-contain no-scrollbar px-4 sm:px-5 pt-[max(14px,env(safe-area-inset-top))] pb-4">
                <div className="w-full max-w-[540px] mx-auto flex flex-col gap-4">
                    {/* Top Row: eLift Logo + GPS Location Pill */}
                    <header className="flex items-center justify-between gap-3 pt-1">
                        <Logo className="h-7 shrink-0" />

                        <button
                            type="button"
                            onClick={handleGpsPillClick}
                            title={geolocationError ? 'Tentar obter GPS novamente' : `Partida: ${currentAddress}`}
                            aria-label={geolocationError ? 'Activar GPS' : `Localização actual: ${shortLocationLabel}`}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border shadow-sm transition-all active:scale-95 max-w-[195px] ${
                                geolocationError
                                    ? 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                                    : 'bg-white border-gray-200/80 text-[#101b0d] hover:border-[#10d772]'
                            }`}
                        >
                            {geolocationError ? (
                                <RotateCcw size={13} className="shrink-0 text-amber-600" />
                            ) : (
                                <Navigation size={13} className="shrink-0 text-[#10d772] fill-[#10d772]/20" />
                            )}
                            <span className="truncate">{shortLocationLabel}</span>
                        </button>
                    </header>

                    <PwaInstallPromptBanner />

                    {/* Headline + Search Input */}
                    <section className="space-y-2.5">
                        <h1 className="text-[25px] sm:text-[27px] font-extrabold tracking-tight text-[#101b0d] leading-tight">
                            Para onde vai?
                        </h1>

                        <motion.button
                            type="button"
                            whileTap={{ scale: 0.99 }}
                            onClick={onRequestClick}
                            className="w-full bg-white rounded-2xl border border-gray-200/90 shadow-sm px-3.5 py-3 flex items-center gap-3 hover:border-[#10d772] transition-colors text-left"
                        >
                            <span className="w-8 h-8 rounded-full bg-[#10d772]/15 flex items-center justify-center shrink-0">
                                <Search size={17} className="text-[#101b0d]" strokeWidth={2.5} />
                            </span>
                            <span className="flex-1 text-[15px] font-semibold text-gray-500 truncate">
                                Inserir destino
                            </span>
                            <span className="inline-flex items-center gap-1 bg-[#f7f8f6] border border-gray-200/80 px-2.5 py-1 rounded-full text-[11px] font-bold text-[#101b0d] shrink-0">
                                <Clock size={12} className="text-[#10d772]" />
                                Agora
                            </span>
                        </motion.button>
                    </section>

                    {/* Saved Places: Casa & Trabalho */}
                    <section className="space-y-2" aria-label="Locais guardados">
                        <div className="grid grid-cols-2 gap-2.5">
                            <div className="bg-white rounded-2xl border border-gray-200/75 p-2 sm:p-2.5 flex items-center gap-1.5 shadow-sm hover:border-[#10d772]/60 transition-all min-w-0">
                                <button
                                    type="button"
                                    onClick={() => handleQuickPlaceClick('home', homePlace)}
                                    className="flex items-center gap-2.5 flex-1 min-w-0 text-left active:scale-[0.98] transition-transform py-0.5"
                                >
                                    <span className="w-9 h-9 rounded-xl bg-[#f7f8f6] flex items-center justify-center shrink-0">
                                        <HomeIcon
                                            size={17}
                                            className={homePlace ? 'text-[#10d772]' : 'text-[#101b0d]'}
                                        />
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        <p className="text-xs font-extrabold text-[#101b0d] leading-tight">Casa</p>
                                        <p className="text-[11px] font-medium text-gray-500 truncate mt-0.5">
                                            {homePlace ? homePlace.address.split(',')[0] : 'Definir morada'}
                                        </p>
                                    </div>
                                </button>
                                {homePlace && onConfigurePlace ? (
                                    <button
                                        type="button"
                                        onClick={() => onConfigurePlace('home')}
                                        aria-label="Editar morada de Casa"
                                        title="Alterar morada de Casa"
                                        className="p-1.5 rounded-lg text-gray-400 hover:text-[#101b0d] hover:bg-gray-100 shrink-0 transition-colors"
                                    >
                                        <Pencil size={13} />
                                    </button>
                                ) : (
                                    <ChevronRight size={15} className="text-gray-300 shrink-0" />
                                )}
                            </div>

                            <div className="bg-white rounded-2xl border border-gray-200/75 p-2 sm:p-2.5 flex items-center gap-1.5 shadow-sm hover:border-[#10d772]/60 transition-all min-w-0">
                                <button
                                    type="button"
                                    onClick={() => handleQuickPlaceClick('work', workPlace)}
                                    className="flex items-center gap-2.5 flex-1 min-w-0 text-left active:scale-[0.98] transition-transform py-0.5"
                                >
                                    <span className="w-9 h-9 rounded-xl bg-[#f7f8f6] flex items-center justify-center shrink-0">
                                        <Briefcase
                                            size={17}
                                            className={workPlace ? 'text-[#10d772]' : 'text-[#101b0d]'}
                                        />
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        <p className="text-xs font-extrabold text-[#101b0d] leading-tight">Trabalho</p>
                                        <p className="text-[11px] font-medium text-gray-500 truncate mt-0.5">
                                            {workPlace ? workPlace.address.split(',')[0] : 'Definir morada'}
                                        </p>
                                    </div>
                                </button>
                                {workPlace && onConfigurePlace ? (
                                    <button
                                        type="button"
                                        onClick={() => onConfigurePlace('work')}
                                        aria-label="Editar morada do Trabalho"
                                        title="Alterar morada do Trabalho"
                                        className="p-1.5 rounded-lg text-gray-400 hover:text-[#101b0d] hover:bg-gray-100 shrink-0 transition-colors"
                                    >
                                        <Pencil size={13} />
                                    </button>
                                ) : (
                                    <ChevronRight size={15} className="text-gray-300 shrink-0" />
                                )}
                            </div>
                        </div>

                        {extraPlaces.length > 0 && onSavedPlaceSelect && (
                            <div className="flex gap-2 overflow-x-auto no-scrollbar pt-0.5">
                                {extraPlaces.map((place) => (
                                    <button
                                        key={place.id}
                                        type="button"
                                        onClick={() => onSavedPlaceSelect(place)}
                                        className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-gray-200/80 shadow-sm text-xs font-bold text-[#101b0d] hover:border-[#10d772]"
                                    >
                                        <MapPin size={12} className="text-[#10d772]" />
                                        <span>{place.name}</span>
                                    </button>
                                ))}
                            </div>
                        )}
                    </section>

                    {/* 4 Bento 3D Service Cards */}
                    <section aria-label="Categorias de viagem">
                        <ServiceGrid
                            onSelectService={onServiceSelect}
                            selectedService={selectedService}
                        />
                    </section>

                    {/* Perto de si + Mini-Mapa */}
                    <section className="space-y-2 pb-1" aria-label="Perto de si">
                        <div className="flex items-center justify-between gap-2 px-0.5">
                            <h2 className="text-[15px] font-extrabold text-[#101b0d]">Perto de si</h2>
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-600">
                                <span
                                    className={`w-2 h-2 rounded-full ${
                                        nearbySummary.hasDrivers ? 'bg-[#10d772]' : 'bg-gray-400'
                                    }`}
                                />
                                {nearbySummary.text}
                            </span>
                        </div>

                        {isDesktop ? (
                            <div className="bg-white rounded-2xl border border-gray-200/80 p-3.5 shadow-sm flex items-center justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                    <div className="w-10 h-10 rounded-xl bg-[#10d772]/15 flex items-center justify-center shrink-0">
                                        <MapPinned size={19} className="text-[#0a9e52]" />
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-xs font-bold text-[#101b0d] truncate">
                                            Mapa ao vivo à direita
                                        </p>
                                        <p className="text-[11px] text-gray-500 truncate">
                                            {nearbySummary.text}
                                        </p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={onRequestClick}
                                    className="px-3 py-2 rounded-xl bg-[#101b0d] text-white text-xs font-bold hover:bg-black transition-colors shrink-0"
                                >
                                    Escolher destino
                                </button>
                            </div>
                        ) : (
                            <div className="relative h-[188px] xs:h-[205px] w-full rounded-[22px] overflow-hidden border border-gray-200/80 shadow-sm bg-[#eef1ed]">
                                <MapErrorBoundary compact>
                                    <Map
                                        previewMode
                                        userLocation={userCoords}
                                        otherDrivers={onlineDrivers}
                                        tripStatus="IDLE"
                                    />
                                </MapErrorBoundary>

                                {/* Non-blocking pill: Está aqui + posição actual */}
                                <div className="pointer-events-none absolute top-3 left-3 z-[400] max-w-[72%] inline-flex items-center gap-1.5 bg-white/95 backdrop-blur-sm px-2.5 py-1 rounded-full shadow-sm border border-gray-200/70">
                                    <span className={`w-2 h-2 rounded-full shrink-0 ${userCoords ? 'bg-[#10d772]' : 'bg-amber-400 animate-pulse'}`} />
                                    <span className="text-[11px] font-bold text-[#101b0d] truncate">
                                        {userCoords
                                            ? `Está aqui${shortLocationLabel && shortLocationLabel !== 'Maputo' ? ` · ${shortLocationLabel}` : ''}`
                                            : geolocationError
                                                ? 'Active o GPS'
                                                : 'A localizar...'}
                                    </span>
                                </div>

                                {/* Interactive overlay trigger to pick on map */}
                                <button
                                    type="button"
                                    onClick={onRequestClick}
                                    aria-label="Abrir pesquisa e definir destino no mapa"
                                    className="absolute inset-0 z-[390] bg-transparent"
                                />
                                <button
                                    type="button"
                                    onClick={onRequestClick}
                                    className="absolute bottom-3 right-3 z-[400] inline-flex items-center gap-1.5 bg-white/95 backdrop-blur-sm border border-gray-200/80 shadow-md rounded-full px-3.5 py-1.5 text-xs font-extrabold text-[#101b0d] hover:border-[#10d772] active:scale-95 transition-all"
                                >
                                    <MapPinned size={13} className="text-[#10d772]" />
                                    <span>Definir no mapa</span>
                                </button>
                            </div>
                        )}
                    </section>
                </div>
            </div>

            {/* Bottom Navbar Fixed inside Screen 1 container */}
            <PassengerBottomNav mode="contained" />
        </div>
    );
};
