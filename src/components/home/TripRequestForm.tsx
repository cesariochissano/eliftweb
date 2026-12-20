import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
    ArrowLeft,
    Clock,
    Wallet,
    Banknote,
    Navigation,
    Bookmark,
    Home as HomeIcon,
    Briefcase,
    MapPin,
    Trash2,
    Ticket,
    X,
    ChevronDown,
    ChevronUp,
    AlertCircle,
    MapPinned,
    Plus,
    Check,
    RotateCcw,
    Store,
    Lock,
    Users,
    Phone,
} from 'lucide-react';
import DestinationHeader from './DestinationHeader';
import { useTripStore } from '../../stores/useTripStore';
import { EliftIntelligence } from '../../lib/elift-intelligence';
import { normalizeGuestPhone } from '../../services/trip-request.validation';
import {
    GeoService,
    formatSavedPlaceDisplayAddress,
    type LocationResult,
} from '../../services/geo.service';
import { createMapboxSessionToken } from '../../services/mapbox.service';
import { normalizeSearchText } from '../../services/mz-places.data';
import { Skeleton } from '../ui/skeleton';

import car3d from '../../assets/3d/car_3d.png';
import bike3d from '../../assets/3d/bike_3d.png';
import tuktuk3d from '../../assets/3d/tuktuk_3d.png';
import truck3d from '../../assets/3d/truck_3d.png';

interface GuestRiderDraft {
    enabled: boolean;
    name: string;
    phone: string;
    notes: string;
}

interface TripRequestFormProps {
    userName?: string;
    greeting?: string;
    userAvatar?: string | null;
    currentAddress: string;
    onMenuClick?: () => void;
    setDestination: (dest: { lat: number; lng: number; address: string } | null) => void;
    setPickup: (pickup: { lat: number; lng: number; address: string } | null) => void;
    onUseCurrentGps?: () => void;
    onBackToHome?: () => void;
    hasCurrentGps?: boolean;
    pickup: { lat: number; lng: number; address: string } | null;
    destination: { lat: number; lng: number; address: string } | null;
    activeInput: 'pickup' | 'destination' | null;
    setActiveInput: (val: 'pickup' | 'destination' | null) => void;
    initialService?: string;
    currentSnapIndex?: number;
    userCoords?: { lat: number; lng: number } | null;
    configuringPlaceSlot?: 'home' | 'work' | null;
    onPlaceSlotSaved?: () => void;
    mapPickTarget?: 'pickup' | 'destination' | null;
    mapPickPreview?: { lat: number; lng: number; address: string; isResolving?: boolean } | null;
    mapPickSuggestedName?: string;
    onStartMapPick?: (target: 'pickup' | 'destination', suggestedName?: string) => void;
    onConfirmMapPick?: (options?: { customName?: string; savePrivatePlace?: boolean }) => Promise<void> | void;
    onCancelMapPick?: () => void;
    onRequestSheetExpand?: (expanded: boolean) => void;
    guestRider?: GuestRiderDraft;
    onGuestRiderChange?: (next: GuestRiderDraft) => void;
}

interface ServiceOption {
    id: 'drive' | 'txopela' | 'bike' | 'carga';
    title: string;
    desc: string;
    badge?: string;
    image: string;
}

const SERVICES: ServiceOption[] = [
    { id: 'drive', title: 'Lift Drive', desc: '4 lugares • Ar condicionado', badge: 'CONFORTO', image: car3d },
    { id: 'txopela', title: 'Lift Txopela', desc: 'Rápido e económico na cidade', image: tuktuk3d },
    { id: 'bike', title: 'Lift Bike', desc: 'Ágil para evitar trânsito', image: bike3d },
    { id: 'carga', title: 'Lift Carga', desc: 'Mercadorias e mudanças', badge: 'NOVO', image: truck3d },
];

const getAddressSafe = (location: { address?: string } | string | null | undefined): string => {
    if (!location) return '';
    if (typeof location === 'string') return location;
    return location.address || '';
};

const formatSuggestionTitle = (rawTitle: string): string => {
    const trimmed = rawTitle.trim();
    if (!trimmed) return rawTitle;
    return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
};

const formatSuggestionDistance = (distanceKm?: number): string | null => {
    if (typeof distanceKm !== 'number' || !Number.isFinite(distanceKm) || distanceKm < 0) {
        return null;
    }
    if (distanceKm < 1) {
        const meters = Math.max(50, Math.round((distanceKm * 1000) / 10) * 10);
        return `${meters} m`;
    }
    return `${distanceKm.toFixed(1)} km`;
};

export function TripRequestForm({
    currentAddress,
    setDestination,
    setPickup,
    onUseCurrentGps,
    onBackToHome,
    hasCurrentGps = false,
    pickup,
    destination,
    activeInput,
    setActiveInput,
    initialService = 'drive',
    currentSnapIndex = 0,
    userCoords = null,
    configuringPlaceSlot = null,
    onPlaceSlotSaved,
    mapPickTarget = null,
    mapPickPreview = null,
    mapPickSuggestedName = '',
    onStartMapPick,
    onConfirmMapPick,
    onCancelMapPick,
    onRequestSheetExpand,
    guestRider = { enabled: false, name: '', phone: '', notes: '' },
    onGuestRiderChange,
}: TripRequestFormProps) {
    const navigate = useNavigate();
    const {
        requestTrip,
        activePromo,
        setActivePromo,
        savedPlaces,
        savePlace,
        deleteSavedPlace,
        isActionLoading
    } = useTripStore();

    const [selectedPaymentMethod] = useState<'CASH'>('CASH');
    const [requestError, setRequestError] = useState<string | null>(null);
    const [searchError, setSearchError] = useState<string | null>(null);
    const [placeActionError, setPlaceActionError] = useState<string | null>(null);
    const [selectedService, setSelectedService] = useState(initialService);
    const [searchQuery, setSearchQuery] = useState('');
    const [searchRetryTick, setSearchRetryTick] = useState(0);
    const [suggestions, setSuggestions] = useState<LocationResult[]>([]);
    const [isSearchingPlaces, setIsSearchingPlaces] = useState(false);
    const [isResolvingSelection, setIsResolvingSelection] = useState(false);
    const [savingLabel, setSavingLabel] = useState<'home' | 'work' | 'other' | null>(null);
    const [showCustomFavoriteInput, setShowCustomFavoriteInput] = useState(false);
    const [customFavoriteName, setCustomFavoriteName] = useState('');
    const [customMapPlaceName, setCustomMapPlaceName] = useState('');
    const [saveMapPlacePrivate, setSaveMapPlacePrivate] = useState(false);
    const [isConfirmingMapPick, setIsConfirmingMapPick] = useState(false);
    const [showFareDetails, setShowFareDetails] = useState(false);
    const [showGuestForm, setShowGuestForm] = useState(false);
    const mapboxSessionRef = useRef<string>(createMapboxSessionToken());
    const userCoordsRef = useRef<{ lat: number; lng: number } | null>(userCoords);
    userCoordsRef.current = userCoords;
    const [routeQuote, setRouteQuote] = useState<{
        originLat: number;
        originLng: number;
        destLat: number;
        destLng: number;
        distanceKm: number;
        durationMin: number;
        source: 'mapbox' | 'osrm' | 'fallback';
    } | null>(null);
    const routeQuoteRef = useRef(routeQuote);
    routeQuoteRef.current = routeQuote;

    useEffect(() => {
        if (!mapPickTarget) {
            setCustomMapPlaceName('');
            setSaveMapPlacePrivate(false);
            setIsConfirmingMapPick(false);
            return;
        }
        const clean = mapPickSuggestedName.trim();
        setCustomMapPlaceName(clean);
        setSaveMapPlacePrivate(clean.length >= 2 && !configuringPlaceSlot);
    }, [mapPickTarget, mapPickSuggestedName, configuringPlaceSlot]);
    const [isCalculating, setIsCalculating] = useState(false);
    const customFavoriteRef = useRef<HTMLDivElement | null>(null);
    const fareDetailsRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        if (!showCustomFavoriteInput) return;
        const timer = window.setTimeout(() => {
            customFavoriteRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, 180);
        return () => window.clearTimeout(timer);
    }, [showCustomFavoriteInput]);

    useEffect(() => {
        if (!showFareDetails) return;
        const timer = window.setTimeout(() => {
            fareDetailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, 180);
        return () => window.clearTimeout(timer);
    }, [showFareDetails]);

    useEffect(() => {
        setSelectedService(initialService);
    }, [initialService]);

    // Debounced GeoSearch with AbortController (2+ chars, proximity bias)
    useEffect(() => {
        if (!activeInput || mapPickTarget) {
            return;
        }

        const trimmed = searchQuery.trim();
        if (trimmed.length < 2 || trimmed === 'Sua localização atual') {
            return;
        }

        const controller = new AbortController();
        const debounceId = window.setTimeout(async () => {
            setIsSearchingPlaces(true);
            setSearchError(null);
            try {
                const results = await GeoService.searchPlaces(trimmed, controller.signal, userCoordsRef.current, {
                    sessionToken: mapboxSessionRef.current,
                });
                if (!controller.signal.aborted) {
                    setSuggestions(results);
                }
            } catch (err: unknown) {
                if (!(err instanceof Error && err.name === 'AbortError') && !controller.signal.aborted) {
                    setSearchError('Não foi possível pesquisar endereços. Verifique a ligação e tente novamente.');
                }
            } finally {
                if (!controller.signal.aborted) {
                    setIsSearchingPlaces(false);
                }
            }
        }, 320);

        return () => {
            window.clearTimeout(debounceId);
            controller.abort();
        };
    }, [searchQuery, activeInput, mapPickTarget, searchRetryTick]);

    const handleSearchQueryChange = (value: string) => {
        setSearchQuery(value);
        setSearchError(null);
        setPlaceActionError(null);
        if (value.trim().length < 2) {
            setSuggestions([]);
            setIsSearchingPlaces(false);
            mapboxSessionRef.current = createMapboxSessionToken();
        }
    };

    const handleSelectPlace = async (item: LocationResult | { lat: number; lng: number; address: string }) => {
        setPlaceActionError(null);
        setIsResolvingSelection(true);
        let place: { lat: number; lng: number; address: string };

        try {
            if (item.lat !== null && item.lng !== null && GeoService.isValidCoordinates(item.lat, item.lng)) {
                place = { lat: item.lat, lng: item.lng, address: item.address };
            } else {
                const resolved = await GeoService.resolveLocationSelection(item as LocationResult);
                if (!resolved || !GeoService.isValidCoordinates(resolved.lat, resolved.lng)) {
                    setPlaceActionError('Não foi possível obter a localização exacta deste local. Marque directamente no mapa.');
                    return;
                }
                place = { lat: resolved.lat, lng: resolved.lng, address: resolved.address };
            }
        } finally {
            setIsResolvingSelection(false);
        }

        mapboxSessionRef.current = createMapboxSessionToken();

        if (configuringPlaceSlot) {
            setSavingLabel(configuringPlaceSlot);
            try {
                await savePlace({
                    name: configuringPlaceSlot === 'home' ? 'Casa' : 'Trabalho',
                    address: place.address,
                    lat: place.lat,
                    lng: place.lng,
                    type: configuringPlaceSlot,
                });
                setSearchQuery('');
                setSuggestions([]);
                setSearchError(null);
                setActiveInput(null);
                onPlaceSlotSaved?.();
            } catch {
                setPlaceActionError('Não foi possível guardar este local. Tente novamente.');
            } finally {
                setSavingLabel(null);
            }
            return;
        }

        if (activeInput === 'pickup') {
            setPickup(place);
        } else {
            setDestination(place);
        }
        setSearchQuery('');
        setSuggestions([]);
        setSearchError(null);
        setActiveInput(null);
        setRequestError(null);
    };

    const handleRequest = async () => {
        if (!pickup || !destination || !orderSummary) return;
        setRequestError(null);
        if (
            !GeoService.isValidCoordinates(pickup.lat, pickup.lng)
            || !GeoService.isValidCoordinates(destination.lat, destination.lng)
        ) {
            setRequestError('Não foi possível validar a localização. Seleccione novamente a origem e o destino.');
            return;
        }

        if (guestRider.enabled) {
            if (guestRider.name.trim().length < 2) {
                setRequestError('Indique o nome de quem vai viajar (mín. 2 caracteres).');
                setShowGuestForm(true);
                onRequestSheetExpand?.(true);
                return;
            }
            if (!normalizeGuestPhone(guestRider.phone)) {
                setRequestError('Indique um número de telemóvel válido para o passageiro (+258 8X XXX XXXX).');
                setShowGuestForm(true);
                onRequestSheetExpand?.(true);
                return;
            }
        }

        try {
            const normalizedGuestPhone = guestRider.enabled ? normalizeGuestPhone(guestRider.phone) ?? undefined : undefined;
            await requestTrip({
                serviceId: orderSummary.serviceId,
                origin: pickup.address,
                destination: destination.address,
                price: orderSummary.originalPrice,
                distance: `${orderSummary.distance.toFixed(1)} km`,
                duration: `${orderSummary.duration} min`,
                paymentMethod: selectedPaymentMethod,
                originLat: pickup.lat,
                originLng: pickup.lng,
                destLat: destination.lat,
                destLng: destination.lng,
                ...(guestRider.enabled
                    ? {
                        guestName: guestRider.name.trim(),
                        guestPhone: normalizedGuestPhone,
                        notes: guestRider.notes.trim() || undefined,
                    }
                    : {}),
            });
        } catch (error) {
            const message = error instanceof Error ? error.message : '';
            const isSafeValidationMessage = /^(Seleccione|Não foi possível validar|A tarifa|A distância|O serviço|Pagamento pela carteira|Indique |A nota de recolha)/.test(message);
            setRequestError(isSafeValidationMessage
                ? message
                : 'Não foi possível pedir a viagem. Verifique a ligação e tente novamente.');
        }
    };

    // Route & Fare Quote Effect
    const pickupLat = pickup?.lat ?? null;
    const pickupLng = pickup?.lng ?? null;
    const destLat = destination?.lat ?? null;
    const destLng = destination?.lng ?? null;
    const hasValidRouteCoords =
        pickupLat !== null
        && pickupLng !== null
        && destLat !== null
        && destLng !== null
        && GeoService.isValidCoordinates(pickupLat, pickupLng)
        && GeoService.isValidCoordinates(destLat, destLng);

    useEffect(() => {
        if (!hasValidRouteCoords || pickupLat === null || pickupLng === null || destLat === null || destLng === null) {
            return;
        }

        const existingQuote = routeQuoteRef.current;
        const originMovedKm = existingQuote
            ? GeoService.calculateHaversineKm(existingQuote.originLat, existingQuote.originLng, pickupLat, pickupLng)
            : Number.POSITIVE_INFINITY;
        const destMovedKm = existingQuote
            ? GeoService.calculateHaversineKm(existingQuote.destLat, existingQuote.destLng, destLat, destLng)
            : Number.POSITIVE_INFINITY;

        // Ignore micro-oscillations (< 80m) from live GPS ticks so prices never jitter/flicker
        if (existingQuote && originMovedKm < 0.08 && destMovedKm < 0.02) {
            return;
        }

        const controller = new AbortController();

        const computeQuote = async () => {
            const shouldShowSkeleton = !existingQuote || destMovedKm >= 0.08 || originMovedKm >= 0.25;
            if (shouldShowSkeleton) {
                setIsCalculating(true);
            }
            try {
                const estimate = await GeoService.getRouteEstimate(
                    { lat: pickupLat, lng: pickupLng },
                    { lat: destLat, lng: destLng },
                    controller.signal
                );
                if (controller.signal.aborted) return;

                setRouteQuote({
                    originLat: pickupLat,
                    originLng: pickupLng,
                    destLat,
                    destLng,
                    distanceKm: estimate.distanceKm,
                    durationMin: estimate.durationMin,
                    source: estimate.source,
                });
            } finally {
                if (!controller.signal.aborted) {
                    setIsCalculating(false);
                }
            }
        };

        void computeQuote();
        return () => controller.abort();
    }, [hasValidRouteCoords, pickupLat, pickupLng, destLat, destLng]);

    const { prices, orderSummary } = useMemo(() => {
        if (!hasValidRouteCoords || !routeQuote) {
            return {
                prices: {} as Record<string, { final: number; original: number }>,
                orderSummary: null as {
                    price: number;
                    originalPrice: number;
                    distance: number;
                    duration: number;
                    serviceId: string;
                    routeSource: 'mapbox' | 'osrm' | 'fallback';
                } | null,
            };
        }

        const nextPrices: Record<string, { final: number; original: number }> = {};
        let nextSummary: {
            price: number;
            originalPrice: number;
            distance: number;
            duration: number;
            serviceId: string;
            routeSource: 'mapbox' | 'osrm' | 'fallback';
        } | null = null;

        SERVICES.forEach((service) => {
            const original = EliftIntelligence.calculatePrice({
                distanceKm: routeQuote.distanceKm,
                durationMin: routeQuote.durationMin,
                serviceType: service.id,
                basePrice: 0,
            });
            const final = EliftIntelligence.applyPromoDiscount(original, activePromo);
            nextPrices[service.id] = { final, original };

            if (service.id === selectedService) {
                nextSummary = {
                    price: final,
                    originalPrice: original,
                    distance: routeQuote.distanceKm,
                    duration: routeQuote.durationMin,
                    serviceId: selectedService,
                    routeSource: routeQuote.source,
                };
            }
        });

        return { prices: nextPrices, orderSummary: nextSummary };
    }, [hasValidRouteCoords, routeQuote, activePromo, selectedService]);

    const handleQuickSaveDestination = async (type: 'home' | 'work' | 'other', customName?: string) => {
        if (!destination) return;
        const resolvedName = type === 'home'
            ? 'Casa'
            : type === 'work'
                ? 'Trabalho'
                : (customName?.trim() || destination.address.split(',')[0] || 'Favorito');
        setSavingLabel(type);
        setPlaceActionError(null);
        try {
            await savePlace({
                name: resolvedName,
                address: destination.address,
                lat: destination.lat,
                lng: destination.lng,
                type
            });
            if (type === 'other') {
                setShowCustomFavoriteInput(false);
                setCustomFavoriteName('');
            }
        } catch {
            setPlaceActionError('Não foi possível guardar este local. Tente novamente.');
        } finally {
            setSavingLabel(null);
        }
    };

    const handleDeleteSavedPlace = async (id: string) => {
        setPlaceActionError(null);
        try {
            await deleteSavedPlace(id);
        } catch {
            setPlaceActionError('Não foi possível remover o local guardado.');
        }
    };

    const isSearchOpen = Boolean(configuringPlaceSlot) || !destination || activeInput !== null;
    const isExpanded = showFareDetails || currentSnapIndex === 1;
    const alreadySavedDestination = destination && savedPlaces.some(
        (p) => Math.abs(p.lat - destination.lat) < 0.0002 && Math.abs(p.lng - destination.lng) < 0.0002
    );

    const filteredSavedPlaces = savedPlaces.filter((place) => {
        const q = normalizeSearchText(searchQuery);
        if (!q || q === 'sua localizacao atual') return true;
        const tokens = q.split(/\s+/).filter(Boolean);
        const haystack = normalizeSearchText(`${place.name} ${place.address}`);
        return tokens.every((tok) => haystack.includes(tok));
    });

    const displayedOrderSummary = hasValidRouteCoords ? orderSummary : null;
    const displayedPrices = hasValidRouteCoords ? prices : {};
    const selectedServiceMeta = SERVICES.find((s) => s.id === selectedService);

    if (mapPickTarget) {
        const label = configuringPlaceSlot === 'home'
            ? 'Casa'
            : configuringPlaceSlot === 'work'
                ? 'Trabalho'
                : mapPickTarget === 'pickup'
                    ? 'Partida'
                    : 'Destino';

        return (
            <div className="flex flex-col flex-1 min-h-0 justify-between bg-white px-4 sm:px-5 pt-2 pb-[max(14px,env(safe-area-inset-bottom))] gap-3">
                <div className="flex items-center justify-between gap-2">
                    <button
                        type="button"
                        onClick={onCancelMapPick}
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-600 hover:text-[#101b0d]"
                    >
                        <ArrowLeft size={16} />
                        <span>Voltar à pesquisa</span>
                    </button>
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#0a9e52] bg-[#10d772]/15 px-2.5 py-0.5 rounded-full">
                        {label} no mapa
                    </span>
                </div>

                <div className="rounded-2xl bg-[#f7f8f6] border border-gray-200/80 px-3.5 py-2.5 flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-[#10d772]/20 text-[#0a9e52] flex items-center justify-center shrink-0">
                        <MapPinned size={16} />
                    </div>
                    <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                            {mapPickPreview ? 'Local selecionado' : 'Toque no mapa para posicionar'}
                        </p>
                        <p className="text-xs sm:text-sm font-bold text-[#101b0d] line-clamp-2 mt-0.5">
                            {mapPickPreview
                                ? (mapPickPreview.isResolving ? 'A obter morada completa…' : mapPickPreview.address)
                                : 'Clique ou toque no ponto pretendido'}
                        </p>
                    </div>
                </div>

                {!configuringPlaceSlot && (
                    <div className="space-y-2">
                        <div>
                            <label htmlFor="custom-map-place-name" className="block text-[11px] font-bold text-gray-500 mb-1">
                                Nome do local (visível só para si)
                            </label>
                            <input
                                id="custom-map-place-name"
                                type="text"
                                value={customMapPlaceName}
                                onFocus={() => onRequestSheetExpand?.(true)}
                                onBlur={() => onRequestSheetExpand?.(false)}
                                onChange={(e) => {
                                    const next = e.target.value;
                                    setCustomMapPlaceName(next);
                                    if (next.trim().length >= 2 && !saveMapPlacePrivate && mapPickSuggestedName) {
                                        setSaveMapPlacePrivate(true);
                                    }
                                }}
                                placeholder="Ex.: Buraco da Velha, Casa da Tia, Portão Azul"
                                className="w-full h-10 rounded-xl border border-gray-200 px-3 text-sm font-medium text-[#101b0d] outline-none focus:border-[#10d772]"
                            />
                        </div>
                        {customMapPlaceName.trim().length >= 2 && (
                            <label className="flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    checked={saveMapPlacePrivate}
                                    onChange={(e) => setSaveMapPlacePrivate(e.target.checked)}
                                    className="w-4 h-4 rounded accent-[#10d772]"
                                />
                                <Lock size={12} className="text-gray-400 shrink-0" />
                                <span>Guardar nos Meus Locais para pesquisar depois</span>
                            </label>
                        )}
                    </div>
                )}

                <button
                    type="button"
                    disabled={!mapPickPreview || Boolean(mapPickPreview.isResolving) || savingLabel !== null || isConfirmingMapPick}
                    onClick={async () => {
                        if (!onConfirmMapPick) return;
                        setIsConfirmingMapPick(true);
                        try {
                            await onConfirmMapPick({
                                customName: customMapPlaceName,
                                savePrivatePlace: saveMapPlacePrivate,
                            });
                        } finally {
                            setIsConfirmingMapPick(false);
                        }
                    }}
                    className="w-full h-11 rounded-2xl bg-[#101b0d] hover:bg-black text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-md disabled:opacity-45 shrink-0"
                >
                    <Check size={16} className="text-[#10d772]" />
                    <span>{savingLabel || isConfirmingMapPick ? 'A guardar…' : `Confirmar ${label}`}</span>
                </button>
            </div>
        );
    }

    const renderGuestRiderEditor = (darkSurface: boolean) => {
        if (!guestRider.enabled || !showGuestForm || !onGuestRiderChange) return null;
        const wrapClass = darkSurface
            ? 'rounded-2xl bg-white/10 border border-white/15 p-3 space-y-2'
            : 'rounded-2xl bg-[#f7f8f6] border border-gray-200/80 p-3 space-y-2';
        const inputClass = darkSurface
            ? 'w-full h-10 rounded-xl bg-white px-3 text-xs font-semibold text-[#101b0d] placeholder:text-gray-400 outline-none focus:ring-2 focus:ring-[#10d772]'
            : 'w-full h-10 rounded-xl bg-white border border-gray-200 px-3 text-xs font-semibold text-[#101b0d] placeholder:text-gray-400 outline-none focus:border-[#10d772]';
        return (
            <div className={wrapClass}>
                <div className="flex items-center justify-between gap-2">
                    <span className={`text-[11px] font-extrabold uppercase tracking-wider ${darkSurface ? 'text-[#10d772]' : 'text-[#0a9e52]'}`}>
                        Dados de quem vai viajar
                    </span>
                    <button
                        type="button"
                        onClick={() => {
                            onGuestRiderChange({ enabled: false, name: '', phone: '', notes: '' });
                            setShowGuestForm(false);
                        }}
                        className={`text-[11px] font-bold underline ${darkSurface ? 'text-gray-300 hover:text-white' : 'text-gray-500 hover:text-red-600'}`}
                    >
                        Cancelar terceiro
                    </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                        type="text"
                        value={guestRider.name}
                        onChange={(e) => onGuestRiderChange({ ...guestRider, name: e.target.value })}
                        placeholder="Nome do passageiro *"
                        className={inputClass}
                    />
                    <div className="relative">
                        <Phone size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                        <input
                            type="tel"
                            inputMode="tel"
                            value={guestRider.phone}
                            onChange={(e) => onGuestRiderChange({ ...guestRider, phone: e.target.value })}
                            placeholder="Telemóvel (+258 84...)"
                            className={`${inputClass} pl-8`}
                        />
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <input
                        type="text"
                        maxLength={160}
                        value={guestRider.notes}
                        onChange={(e) => onGuestRiderChange({ ...guestRider, notes: e.target.value })}
                        placeholder="Nota curta para o motorista (ex.: camisola azul)"
                        className={`${inputClass} flex-1`}
                    />
                    <button
                        type="button"
                        onClick={() => setShowGuestForm(false)}
                        className={`shrink-0 h-10 px-3 rounded-xl text-xs font-extrabold ${
                            darkSurface ? 'bg-[#10d772] text-[#101b0d]' : 'bg-[#101b0d] text-white'
                        }`}
                    >
                        Pronto
                    </button>
                </div>
            </div>
        );
    };

    const toggleGuestRider = () => {
        if (!onGuestRiderChange) return;
        if (!guestRider.enabled) {
            onGuestRiderChange({ ...guestRider, enabled: true });
            setShowGuestForm(true);
            onRequestSheetExpand?.(true);
        } else {
            const nextOpen = !showGuestForm;
            setShowGuestForm(nextOpen);
            onRequestSheetExpand?.(nextOpen);
        }
    };

    return (
        <div className={`flex flex-col flex-1 min-h-0 overflow-hidden ${isSearchOpen ? 'bg-[#f7f8f6]' : 'bg-white'}`}>
            {/* 1. HEADER SECTION */}
            <div className={isSearchOpen ? 'shrink-0 bg-[#101b0d] text-white px-4 sm:px-5 pt-[max(14px,env(safe-area-inset-top))] lg:pt-4 pb-5 rounded-b-[2rem] shadow-lg' : 'shrink-0 px-4 sm:px-5 pt-2 pb-1.5'}>
                {isSearchOpen ? (
                    <div className="flex flex-col gap-3">
                        <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (configuringPlaceSlot) {
                                            onPlaceSlotSaved?.();
                                        } else if (destination && activeInput) {
                                            setActiveInput(null);
                                            handleSearchQueryChange('');
                                        } else if (onBackToHome) {
                                            onBackToHome();
                                        }
                                    }}
                                    aria-label="Voltar"
                                    className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 transition-colors"
                                >
                                    <ArrowLeft size={19} />
                                </button>
                                <div className="min-w-0">
                                    <h1 className="text-base font-extrabold text-white tracking-tight truncate">
                                        {configuringPlaceSlot === 'home'
                                            ? 'Definir Casa'
                                            : configuringPlaceSlot === 'work'
                                                ? 'Definir Trabalho'
                                                : activeInput === 'pickup'
                                                    ? 'Definir partida'
                                                    : destination && activeInput
                                                        ? 'Alterar rota'
                                                        : 'Para onde quer ir?'}
                                    </h1>
                                </div>
                            </div>

                            {!configuringPlaceSlot && onGuestRiderChange && (
                                <button
                                    type="button"
                                    onClick={toggleGuestRider}
                                    className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-extrabold transition-colors ${
                                        guestRider.enabled
                                            ? 'bg-[#10d772] text-[#101b0d]'
                                            : 'bg-white/10 text-gray-200 hover:bg-white/20'
                                    }`}
                                >
                                    <Users size={12} />
                                    <span className="truncate max-w-[110px]">
                                        {guestRider.enabled
                                            ? `Para ${guestRider.name.trim() ? guestRider.name.trim().split(' ')[0] : 'outro'}`
                                            : 'Para mim'}
                                    </span>
                                </button>
                            )}
                        </div>

                        {renderGuestRiderEditor(true)}

                        {/* Origin Input (hidden when setting Casa/Trabalho) */}
                        {!configuringPlaceSlot && (
                            <div className="relative">
                                <div className="absolute left-4 top-1/2 -translate-y-1/2 z-10">
                                    <div className="w-3 h-3 rounded-full bg-[#10d772] ring-4 ring-[#10d772]/25" />
                                </div>
                                <input
                                    type="text"
                                    placeholder="Local de partida"
                                    className={`w-full h-12 pl-11 pr-10 bg-white text-[#101b0d] rounded-full text-[15px] font-semibold placeholder:text-gray-400 transition-all outline-none ${
                                        activeInput === 'pickup'
                                            ? 'ring-2 ring-[#10d772]'
                                            : 'opacity-95 hover:opacity-100'
                                    }`}
                                    value={activeInput === 'pickup' ? searchQuery : getAddressSafe(pickup)}
                                    onFocus={(e) => {
                                        setActiveInput('pickup');
                                        const currentAddr = getAddressSafe(pickup);
                                        handleSearchQueryChange(currentAddr === 'Sua localização atual' ? '' : currentAddr);
                                        window.requestAnimationFrame(() => e.target?.select?.());
                                    }}
                                    onChange={(e) => handleSearchQueryChange(e.target.value)}
                                />
                                {activeInput === 'pickup' && searchQuery && (
                                    <button
                                        type="button"
                                        onClick={() => handleSearchQueryChange('')}
                                        aria-label="Limpar partida"
                                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-gray-400 hover:text-[#101b0d]"
                                    >
                                        <X size={16} />
                                    </button>
                                )}
                            </div>
                        )}

                        {/* Destination Input */}
                        <div className="relative">
                            <div className="absolute left-4 top-1/2 -translate-y-1/2 z-10">
                                <div className="w-3 h-3 rounded-full bg-[#101b0d] ring-4 ring-black/10" />
                            </div>
                            <input
                                type="text"
                                placeholder={
                                    configuringPlaceSlot === 'home'
                                        ? 'Pesquisar endereço de Casa'
                                        : configuringPlaceSlot === 'work'
                                            ? 'Pesquisar endereço do Trabalho'
                                            : 'Inserir destino (ex.: Polana, UEM, Baixa...)'
                                }
                                className={`w-full h-12 pl-11 pr-10 bg-white text-[#101b0d] rounded-full text-[15px] font-semibold placeholder:text-gray-400 transition-all outline-none ${
                                    activeInput === 'destination'
                                        ? 'ring-2 ring-[#10d772]'
                                        : 'opacity-95 hover:opacity-100'
                                }`}
                                value={activeInput === 'destination' ? searchQuery : getAddressSafe(destination)}
                                onFocus={(e) => {
                                    setActiveInput('destination');
                                    handleSearchQueryChange(configuringPlaceSlot ? '' : getAddressSafe(destination));
                                    window.requestAnimationFrame(() => e.target?.select?.());
                                }}
                                onChange={(e) => handleSearchQueryChange(e.target.value)}
                                autoFocus={activeInput === 'destination' || Boolean(configuringPlaceSlot)}
                            />
                            {activeInput === 'destination' && searchQuery && (
                                <button
                                    type="button"
                                    onClick={() => handleSearchQueryChange('')}
                                    aria-label="Limpar destino"
                                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-gray-400 hover:text-[#101b0d]"
                                >
                                    <X size={16} />
                                </button>
                            )}
                        </div>
                    </div>
                ) : (
                    <>
                        <div className="hidden lg:block">
                            <div className="flex items-center justify-between mb-2">
                                {onBackToHome && (
                                    <button
                                        type="button"
                                        onClick={onBackToHome}
                                        className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-600 hover:text-[#101b0d]"
                                    >
                                        <ArrowLeft size={15} />
                                        <span>Início</span>
                                    </button>
                                )}
                                {displayedOrderSummary && (
                                    <span className="text-xs font-bold text-[#0a9e52] bg-[#10d772]/15 px-2.5 py-0.5 rounded-full">
                                        {displayedOrderSummary.distance.toFixed(1)} km • ~{displayedOrderSummary.duration} min
                                    </span>
                                )}
                            </div>
                            <DestinationHeader
                                origin={pickup?.address || currentAddress}
                                destination={destination.address}
                                onEditOrigin={() => {
                                    const currentAddr = getAddressSafe(pickup);
                                    handleSearchQueryChange(currentAddr === 'Sua localização atual' ? '' : currentAddr);
                                    setRequestError(null);
                                    setActiveInput('pickup');
                                }}
                                onEditDestination={() => {
                                    handleSearchQueryChange(getAddressSafe(destination));
                                    setRequestError(null);
                                    setActiveInput('destination');
                                }}
                            />
                        </div>

                        <div className="flex items-start justify-between gap-2 pt-0.5">
                            <div>
                                <h2 className="text-lg sm:text-xl font-extrabold text-[#101b0d] tracking-tight leading-tight">
                                    Escolha a sua viagem
                                </h2>
                                <p className="text-[11px] sm:text-xs font-medium text-gray-500 mt-0.5">
                                    Preços apresentados antes de confirmar
                                </p>
                            </div>
                            {displayedOrderSummary && (
                                <span className="lg:hidden shrink-0 text-[11px] font-bold text-[#0a9e52] bg-[#10d772]/15 px-2.5 py-1 rounded-full">
                                    {displayedOrderSummary.distance.toFixed(1)} km • ~{displayedOrderSummary.duration} min
                                </span>
                            )}
                        </div>
                    </>
                )}
            </div>

            {placeActionError && (
                <div role="alert" className="shrink-0 mx-4 mb-2 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-semibold text-amber-800 flex items-center gap-2">
                    <AlertCircle size={14} className="shrink-0" />
                    <span>{placeActionError}</span>
                </div>
            )}

            {/* 2. SEARCH PANEL */}
            {isSearchOpen && (
                <div className="px-4 sm:px-5 pt-4 flex-1 min-h-0 overflow-y-auto overscroll-contain pb-[max(20px,env(safe-area-inset-bottom))]">
                    <div className="flex flex-col gap-2.5">
                        {onStartMapPick && (
                            <button
                                type="button"
                                onClick={() => onStartMapPick(
                                    activeInput || 'destination',
                                    searchQuery.trim() !== 'Sua localização atual' ? searchQuery.trim() : ''
                                )}
                                className="flex items-center gap-3 p-3.5 rounded-3xl bg-white border border-gray-200/80 shadow-sm hover:border-[#10d772] text-left transition-colors"
                            >
                                <div className="w-10 h-10 rounded-full bg-white border border-gray-200/80 flex items-center justify-center text-[#101b0d] shrink-0">
                                    <MapPinned size={18} className="text-[#0a9e52]" />
                                </div>
                                <div className="min-w-0 flex-1">
                                    <p className="font-bold text-sm text-[#101b0d]">
                                        {searchQuery.trim().length >= 2 && searchQuery.trim() !== 'Sua localização atual'
                                            ? `Marcar "${searchQuery.trim()}" no mapa`
                                            : 'Escolher no mapa'}
                                    </p>
                                    <p className="text-xs text-gray-500">
                                        {searchQuery.trim().length >= 2 && searchQuery.trim() !== 'Sua localização atual'
                                            ? 'Toque no ponto exacto e guarde nos Meus Locais'
                                            : 'Marcar exactamente o local com um toque e nome'}
                                    </p>
                                </div>
                            </button>
                        )}

                        {activeInput === 'pickup' && hasCurrentGps && onUseCurrentGps && !configuringPlaceSlot && (
                            <button
                                type="button"
                                onClick={() => {
                                    onUseCurrentGps();
                                    handleSearchQueryChange('');
                                }}
                                className="flex items-center gap-3 p-3 rounded-2xl bg-green-50/70 border border-green-100 hover:bg-green-50 text-left transition-colors"
                            >
                                <div className="w-10 h-10 rounded-full bg-[#10d772]/20 flex items-center justify-center text-[#0b9b52] shrink-0">
                                    <Navigation size={18} />
                                </div>
                                <div>
                                    <p className="font-bold text-sm text-[#101b0d]">Usar localização actual (GPS)</p>
                                    <p className="text-xs text-gray-500">Definir partida pela posição do dispositivo</p>
                                </div>
                            </button>
                        )}

                                {!configuringPlaceSlot && filteredSavedPlaces.length > 0 && (
                            <div className="mt-1">
                                <div className="flex items-center justify-between px-1 mb-1">
                                    <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                                        Meus Locais (Privado)
                                    </p>
                                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-gray-400">
                                        <Lock size={10} /> Só para si
                                    </span>
                                </div>
                                {filteredSavedPlaces.map((place) => (
                                    <div
                                        key={place.id}
                                        className="flex items-center justify-between gap-2 p-2.5 hover:bg-gray-50 rounded-xl transition-colors"
                                    >
                                        <button
                                            type="button"
                                            disabled={isResolvingSelection}
                                            onClick={() => void handleSelectPlace({
                                                lat: place.lat,
                                                lng: place.lng,
                                                address: formatSavedPlaceDisplayAddress(place.name, place.address)
                                            })}
                                            className="flex items-center gap-3 flex-1 min-w-0 text-left disabled:opacity-50"
                                        >
                                            <div className="w-9 h-9 rounded-full bg-[#10d772]/15 flex items-center justify-center text-[#0a9e52] shrink-0">
                                                {place.type === 'home' ? <HomeIcon size={16} /> : place.type === 'work' ? <Briefcase size={16} /> : <MapPin size={16} />}
                                            </div>
                                            <div className="min-w-0">
                                                <p className="font-bold text-sm text-gray-900 truncate">{place.name}</p>
                                                <p className="text-xs text-gray-500 line-clamp-2">{place.address}</p>
                                            </div>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => void handleDeleteSavedPlace(place.id)}
                                            aria-label={`Remover ${place.name}`}
                                            className="p-2 text-gray-300 hover:text-red-500 transition-colors shrink-0"
                                        >
                                            <Trash2 size={15} />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}

                        {isSearchingPlaces && suggestions.length === 0 && (
                            <div className="py-4 text-center text-xs text-gray-500 font-medium">
                                A procurar moradas em Moçambique...
                            </div>
                        )}

                        {searchError && (
                            <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-3 py-2.5 text-xs font-semibold text-red-700 flex items-center justify-between gap-2">
                                <span>{searchError}</span>
                                <button
                                    type="button"
                                    onClick={() => setSearchRetryTick((t) => t + 1)}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-red-200 text-red-700 font-bold shrink-0 hover:bg-red-100"
                                >
                                    <RotateCcw size={12} />
                                    Tentar novamente
                                </button>
                            </div>
                        )}

                        {!searchError && suggestions.length > 0 && (
                            <div className="mt-1">
                                <div className="flex items-center justify-between px-1 mb-1">
                                    <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                                        Sugestões em Moçambique
                                    </p>
                                    {isSearchingPlaces && (
                                        <span className="text-[10px] font-semibold text-[#0a9e52]">
                                            A actualizar...
                                        </span>
                                    )}
                                </div>
                                {suggestions.map((item, idx) => {
                                    const isPoi = item.placeKind === 'poi' || item.source === 'catalog' || item.source === 'mz-catalog';
                                    const distanceLabel = formatSuggestionDistance(item.distanceKm);
                                    const displayTitle = formatSuggestionTitle(item.title || item.address.split(',')[0]);
                                    return (
                                        <button
                                            type="button"
                                            disabled={isResolvingSelection}
                                            key={`${item.mapboxId || `${item.lat}-${item.lng}`}-${idx}`}
                                            className="w-full flex items-center gap-3.5 p-2.5 hover:bg-gray-50 rounded-xl cursor-pointer active:scale-[0.99] transition-transform text-left disabled:opacity-50"
                                            onClick={() => void handleSelectPlace(item)}
                                        >
                                            <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                                                isPoi ? 'bg-[#10d772]/15 text-[#0a9e52]' : 'bg-gray-100 text-gray-500'
                                            }`}>
                                                {isPoi ? <Store size={16} /> : <MapPin size={17} />}
                                            </div>
                                            <div className="flex-1 border-b border-gray-100 pb-2.5 min-w-0 flex items-center justify-between gap-2">
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center gap-1.5 min-w-0">
                                                        <h4 className="font-bold text-gray-900 text-sm truncate">
                                                            {displayTitle}
                                                        </h4>
                                                        {item.source === 'catalog' && (
                                                            <span className="shrink-0 text-[9px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#10d772]/15 text-[#0a9e52]">
                                                                eLift
                                                            </span>
                                                        )}
                                                    </div>
                                                    <p className="text-xs text-gray-500 line-clamp-2">
                                                        {item.subtitle || item.address}
                                                    </p>
                                                </div>
                                                {distanceLabel && (
                                                    <span className="shrink-0 text-[11px] font-bold text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full">
                                                        {distanceLabel}
                                                    </span>
                                                )}
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        )}

                        {!isSearchingPlaces && !searchError && searchQuery.trim().length >= 2 && suggestions.length === 0 && (
                            <div className="py-4 px-3 rounded-2xl bg-[#f7f8f6] border border-dashed border-gray-200 text-center space-y-2">
                                <p className="text-xs font-semibold text-gray-600">
                                    &ldquo;{searchQuery.trim()}&rdquo; ainda não aparece na pesquisa pública.
                                </p>
                                <p className="text-[11px] text-gray-400">
                                    Use o botão &ldquo;Marcar &lsquo;{searchQuery.trim()}&rsquo; no mapa&rdquo; acima para posicioná-lo e guardar nos Meus Locais.
                                </p>
                            </div>
                        )}

                        {searchQuery.trim().length < 2 && (
                            <p className="py-3 text-center text-xs text-gray-400">
                                Digite pelo menos 2 letras ou escolha directamente no mapa.
                            </p>
                        )}
                    </div>
                </div>
            )}

            {/* 3. SCREEN 2: VERTICAL CHOICE LIST (SCROLLABLE) + PINNED CTA FOOTER */}
            {!isSearchOpen && destination && (
                <>
                    <div className="flex-1 min-h-0 px-4 sm:px-5 py-1.5 overflow-y-auto overscroll-contain no-scrollbar space-y-2.5">
                        {/* Guest Rider Selector + Save shortcut chips */}
                        {onGuestRiderChange && (
                            <div className="space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                    <button
                                        type="button"
                                        onClick={toggleGuestRider}
                                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-extrabold transition-colors border ${
                                            guestRider.enabled
                                                ? 'bg-[#101b0d] text-[#10d772] border-[#101b0d]'
                                                : 'bg-[#f7f8f6] text-[#101b0d] border-gray-200/80 hover:border-[#10d772]'
                                        }`}
                                    >
                                        <Users size={12} />
                                        {guestRider.enabled
                                            ? `Viagem para: ${guestRider.name.trim() || 'Outra pessoa'} (Editar)`
                                            : 'Para mim • Pedir para outra pessoa'}
                                    </button>
                                </div>
                                {renderGuestRiderEditor(false)}
                            </div>
                        )}

                        {!alreadySavedDestination && (
                            <div className="space-y-1.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <button
                                        type="button"
                                        disabled={savingLabel !== null}
                                        onClick={() => void handleQuickSaveDestination('home')}
                                        className="text-[11px] font-bold text-gray-600 bg-gray-100 hover:bg-[#10d772]/15 hover:text-[#0a9e52] px-2.5 py-1 rounded-full flex items-center gap-1 transition-colors"
                                    >
                                        <Bookmark size={11} />
                                        {savingLabel === 'home' ? 'A guardar...' : 'Guardar como Casa'}
                                    </button>
                                    <button
                                        type="button"
                                        disabled={savingLabel !== null}
                                        onClick={() => void handleQuickSaveDestination('work')}
                                        className="text-[11px] font-bold text-gray-600 bg-gray-100 hover:bg-[#10d772]/15 hover:text-[#0a9e52] px-2.5 py-1 rounded-full flex items-center gap-1 transition-colors"
                                    >
                                        <Briefcase size={11} />
                                        {savingLabel === 'work' ? 'A guardar...' : 'Guardar Trabalho'}
                                    </button>
                                    <button
                                        type="button"
                                        disabled={savingLabel !== null}
                                        onClick={() => {
                                            const next = !showCustomFavoriteInput;
                                            setShowCustomFavoriteInput(next);
                                            onRequestSheetExpand?.(next);
                                        }}
                                        className="text-[11px] font-bold text-gray-600 bg-gray-100 hover:bg-[#10d772]/15 hover:text-[#0a9e52] px-2.5 py-1 rounded-full flex items-center gap-1 transition-colors"
                                    >
                                        <Plus size={11} />
                                        Favorito
                                    </button>
                                </div>
                                {showCustomFavoriteInput && (
                                    <div ref={customFavoriteRef} className="flex items-center gap-2">
                                        <input
                                            type="text"
                                            value={customFavoriteName}
                                            onChange={(e) => setCustomFavoriteName(e.target.value)}
                                            placeholder="Ex: Faculdade, Ginásio, Clínica"
                                            className="flex-1 h-8 rounded-xl border border-gray-200 px-3 text-xs font-medium outline-none focus:border-[#10d772]"
                                        />
                                        <button
                                            type="button"
                                            disabled={!customFavoriteName.trim() || savingLabel !== null}
                                            onClick={() => void handleQuickSaveDestination('other', customFavoriteName)}
                                            className="h-8 px-3 rounded-xl bg-[#101b0d] text-white text-xs font-bold disabled:opacity-45"
                                        >
                                            Guardar
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Vertical Service List */}
                        <div className="space-y-2" role="radiogroup" aria-label="Opções de Lift">
                            {SERVICES.map((service) => {
                                const priceObj = displayedPrices[service.id];
                                const isSelected = selectedService === service.id;
                                return (
                                    <motion.button
                                        key={service.id}
                                        type="button"
                                        role="radio"
                                        aria-checked={isSelected}
                                        whileTap={{ scale: 0.99 }}
                                        onClick={() => setSelectedService(service.id)}
                                        className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-2xl border-2 transition-all text-left ${
                                            isSelected
                                                ? 'border-[#10d772] bg-[#10d772]/[0.06] shadow-sm'
                                                : 'border-gray-100 bg-white hover:border-gray-200'
                                        }`}
                                    >
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div className="w-[52px] h-9 flex items-center justify-center shrink-0">
                                                <img
                                                    src={service.image}
                                                    alt={service.title}
                                                    className="max-h-full max-w-full object-contain drop-shadow-sm"
                                                />
                                            </div>
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-1.5">
                                                    <span className="font-extrabold text-sm text-[#101b0d]">
                                                        {service.title}
                                                    </span>
                                                    {service.badge && (
                                                        <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-[#10d772]/20 text-[#0a9e52]">
                                                            {service.badge}
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="text-xs font-medium text-gray-500 truncate mt-0.5">
                                                    {displayedOrderSummary
                                                        ? `~${displayedOrderSummary.duration} min • ${service.desc}`
                                                        : service.desc}
                                                </p>
                                            </div>
                                        </div>

                                        <div className="text-right shrink-0">
                                            {isCalculating && !priceObj ? (
                                                <Skeleton className="h-5 w-14 rounded-md" />
                                            ) : (
                                                <>
                                                    <span className={`text-[15px] font-black ${isSelected ? 'text-[#101b0d]' : 'text-gray-700'}`}>
                                                        {priceObj ? `${priceObj.final} MT` : '--- MT'}
                                                    </span>
                                                    {priceObj && priceObj.final < priceObj.original && (
                                                        <span className="block text-[11px] text-gray-400 line-through">
                                                            {priceObj.original} MT
                                                        </span>
                                                    )}
                                                </>
                                            )}
                                        </div>
                                    </motion.button>
                                );
                            })}
                        </div>

                        {/* Expandable Fare Details */}
                        {displayedOrderSummary && (
                            <div className="border-t border-gray-100 pt-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        const next = !showFareDetails;
                                        setShowFareDetails(next);
                                        onRequestSheetExpand?.(next);
                                    }}
                                    className="w-full flex items-center justify-between py-1 text-xs font-bold text-gray-600 hover:text-[#101b0d]"
                                >
                                    <span>Ver detalhes da tarifa</span>
                                    {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                                </button>
                                {isExpanded && (
                                    <div ref={fareDetailsRef} className="mt-1.5 rounded-xl bg-gray-50 p-2.5 text-xs text-gray-600 space-y-1.5">
                                        <div className="flex justify-between">
                                            <span>Serviço seleccionado</span>
                                            <span className="font-bold text-[#101b0d]">{selectedServiceMeta?.title}</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span>Distância e tempo</span>
                                            <span className="font-bold text-[#101b0d]">
                                                {displayedOrderSummary.distance.toFixed(1)} km • ~{displayedOrderSummary.duration} min
                                            </span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span>Cálculo de rota</span>
                                            <span className="font-semibold text-[#101b0d]">
                                                {displayedOrderSummary.routeSource !== 'fallback' ? 'Trajeto rodoviário real' : 'Estimativa directa'}
                                            </span>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Promo Row */}
                        <div className="pb-1">
                            {activePromo ? (
                                <div className="flex items-center justify-between w-full rounded-xl bg-green-50 border border-green-200 px-3 py-2 text-xs">
                                    <span className="font-bold text-green-800 flex items-center gap-1.5">
                                        <Ticket size={14} />
                                        Promo {activePromo.code} ({activePromo.type === 'PERCENT' ? `-${activePromo.value}%` : `-${activePromo.value} MT`})
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setActivePromo(null)}
                                        className="text-green-700 font-bold hover:underline"
                                    >
                                        Remover
                                    </button>
                                </div>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => navigate('/passenger/promotions')}
                                    className="text-xs font-bold text-[#0a9e52] hover:underline flex items-center gap-1.5"
                                >
                                    <Ticket size={13} /> Tem um código promocional?
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Sticky Bottom Action Bar (Never clipped!) */}
                    <div className="shrink-0 border-t border-gray-100 bg-white px-4 sm:px-5 pt-2.5 pb-[max(12px,env(safe-area-inset-bottom))] space-y-2">
                        <div className="flex items-center justify-between rounded-xl border border-gray-200/80 bg-gray-50/70 px-3 py-2">
                            <div className="flex items-center gap-2.5">
                                <div className="w-7 h-7 rounded-lg bg-[#101b0d] flex items-center justify-center shrink-0">
                                    <Banknote className="w-3.5 h-3.5 text-[#10d772]" />
                                </div>
                                <div className="min-w-0">
                                    <p className="text-xs font-extrabold text-[#101b0d] leading-none">Dinheiro</p>
                                    <p className="text-[10px] text-gray-500 mt-0.5 truncate">Pagamento directo ao motorista</p>
                                </div>
                            </div>
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-gray-400 bg-white border border-gray-200/70 px-2 py-0.5 rounded-full shrink-0">
                                <Wallet size={10} />
                                Carteira em breve
                            </span>
                        </div>

                        {requestError && (
                            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                                {requestError}
                            </p>
                        )}

                        <button
                            type="button"
                            className="w-full h-12 bg-[#101b0d] hover:bg-black text-white rounded-full font-bold text-[15px] shadow-md active:scale-[0.99] transition-all flex items-center justify-center disabled:opacity-50 tabular-nums-elift"
                            onClick={() => void handleRequest()}
                            disabled={!displayedOrderSummary || isCalculating || isActionLoading}
                        >
                            {isActionLoading ? (
                                <Clock className="animate-spin w-5 h-5" />
                            ) : (
                                <>
                                    Confirmar {selectedServiceMeta?.title}
                                    {displayedOrderSummary ? ` • ${displayedOrderSummary.price} MT` : ''}
                                </>
                            )}
                        </button>
                    </div>
                </>
            )}
        </div>
    );
}
