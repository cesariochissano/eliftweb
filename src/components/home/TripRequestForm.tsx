import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Clock, Wallet, Banknote, Navigation, Bookmark, Home as HomeIcon, Briefcase, MapPin, Trash2, Ticket, X } from 'lucide-react';
import DestinationHeader from './DestinationHeader';
import { useTripStore } from '../../stores/useTripStore';
import { EliftIntelligence } from '../../lib/elift-intelligence';
import { GeoService } from '../../services/geo.service';
import { Skeleton } from '../ui/skeleton';

// Assets
import car3d from '../../assets/3d/car_3d.png';
import bike3d from '../../assets/3d/bike_3d.png';
import tuktuk3d from '../../assets/3d/tuktuk_3d.png';
import truck3d from '../../assets/3d/truck_3d.png';

interface TripRequestFormProps {
    userName: string;
    greeting: string;
    userAvatar: string | null;
    currentAddress: string;
    onMenuClick: () => void;
    setDestination: (dest: { lat: number, lng: number, address: string } | null) => void;
    setPickup: (pickup: { lat: number, lng: number, address: string } | null) => void;
    onUseCurrentGps?: () => void;
    hasCurrentGps?: boolean;
    pickup: { lat: number, lng: number, address: string } | null;
    destination: { lat: number, lng: number, address: string } | null;
    activeInput: 'pickup' | 'destination' | null;
    setActiveInput: (val: 'pickup' | 'destination' | null) => void;
    initialService?: string;
    currentSnapIndex?: number;
}

const SERVICES = [
    { id: 'drive', title: 'Lift Drive', desc: 'Viagem confortável para o dia a dia' },
    { id: 'txopela', title: 'Lift Txopela', desc: 'Rápido e económico na cidade' },
    { id: 'bike', title: 'Lift Bike', desc: 'Ágil para evitar trânsito' },
    { id: 'carga', title: 'Lift Carga', desc: 'Para mercadorias médias e pesadas' },
];

const getAddressSafe = (location: any): string => {
    if (!location) return '';
    if (typeof location === 'string') return location;
    return location.address || '';
};

export function TripRequestForm({
    currentAddress,
    setDestination,
    setPickup,
    onUseCurrentGps,
    hasCurrentGps = false,
    pickup,
    destination,
    activeInput,
    setActiveInput,
    initialService = 'drive',
    currentSnapIndex = 0
}: TripRequestFormProps & { onInputFocus?: () => void }) {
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
    const [selectedService, setSelectedService] = useState(initialService);
    const [searchQuery, setSearchQuery] = useState('');
    const [suggestions, setSuggestions] = useState<Array<{ lat: number; lng: number; address: string }>>([]);
    const [isSearchingPlaces, setIsSearchingPlaces] = useState(false);
    const [savingLabel, setSavingLabel] = useState<'home' | 'work' | null>(null);
    const [orderSummary, setOrderSummary] = useState<{
        price: number;
        originalPrice: number;
        distance: number;
        duration: number;
        serviceId: string;
        routeSource: 'osrm' | 'fallback';
    } | null>(null);
    const [prices, setPrices] = useState<Record<string, { final: number; original: number }>>({});
    const [isCalculating, setIsCalculating] = useState(false);

    useEffect(() => {
        setSelectedService(initialService);
    }, [initialService]);

    // Debounced GeoSearch with AbortController
    useEffect(() => {
        if (!activeInput) {
            setSuggestions([]);
            setIsSearchingPlaces(false);
            return;
        }

        const trimmed = searchQuery.trim();
        if (trimmed.length < 3 || trimmed === 'Sua localização atual') {
            setSuggestions([]);
            setIsSearchingPlaces(false);
            return;
        }

        const controller = new AbortController();
        setIsSearchingPlaces(true);
        const debounceId = window.setTimeout(async () => {
            try {
                const results = await GeoService.searchPlaces(trimmed, controller.signal);
                setSuggestions(results);
            } catch (err: any) {
                if (err?.name !== 'AbortError') {
                    setSuggestions([]);
                }
            } finally {
                if (!controller.signal.aborted) {
                    setIsSearchingPlaces(false);
                }
            }
        }, 350);

        return () => {
            window.clearTimeout(debounceId);
            controller.abort();
        };
    }, [searchQuery, activeInput]);

    const handleSelectPlace = (place: { lat: number; lng: number; address: string }) => {
        if (activeInput === 'pickup') {
            setPickup(place);
        } else {
            setDestination(place);
        }
        setSearchQuery('');
        setSuggestions([]);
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

        try {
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
                destLng: destination.lng
            });
        } catch (error) {
            const message = error instanceof Error ? error.message : '';
            const isSafeValidationMessage = /^(Seleccione|Não foi possível validar|A tarifa|A distância|O serviço|Pagamento pela carteira)/.test(message);
            setRequestError(isSafeValidationMessage
                ? message
                : 'Não foi possível pedir a viagem. Verifique a ligação e tente novamente.');
        }
    };

    // Route & Fare Quote Effect (OSRM real route distance/duration with transparent fallback)
    useEffect(() => {
        if (!pickup || !destination || !GeoService.isValidCoordinates(pickup.lat, pickup.lng) || !GeoService.isValidCoordinates(destination.lat, destination.lng)) {
            setPrices({});
            setOrderSummary(null);
            setIsCalculating(false);
            return;
        }

        const controller = new AbortController();
        setIsCalculating(true);

        const computeQuote = async () => {
            const estimate = await GeoService.getRouteEstimate(pickup, destination, controller.signal);
            if (controller.signal.aborted) return;

            const newPrices: Record<string, { final: number; original: number }> = {};
            let currentSummary: typeof orderSummary = null;

            SERVICES.forEach((service) => {
                const original = EliftIntelligence.calculatePrice({
                    distanceKm: estimate.distanceKm,
                    durationMin: estimate.durationMin,
                    serviceType: service.id,
                    basePrice: 0
                });
                const final = EliftIntelligence.applyPromoDiscount(original, activePromo);
                newPrices[service.id] = { final, original };

                if (service.id === selectedService) {
                    currentSummary = {
                        price: final,
                        originalPrice: original,
                        distance: estimate.distanceKm,
                        duration: estimate.durationMin,
                        serviceId: selectedService,
                        routeSource: estimate.source
                    };
                }
            });

            setPrices(newPrices);
            setOrderSummary(currentSummary);
            setIsCalculating(false);
        };

        void computeQuote();
        return () => controller.abort();
    }, [pickup?.lat, pickup?.lng, destination?.lat, destination?.lng, selectedService, activePromo]);

    const handleQuickSaveDestination = async (type: 'home' | 'work') => {
        if (!destination) return;
        setSavingLabel(type);
        try {
            await savePlace({
                name: type === 'home' ? 'Casa' : 'Trabalho',
                address: destination.address,
                lat: destination.lat,
                lng: destination.lng,
                type
            });
        } finally {
            setSavingLabel(null);
        }
    };

    const isSearchOpen = !destination || activeInput !== null;
    const isExpanded = currentSnapIndex === 1;
    const alreadySavedDestination = destination && savedPlaces.some(
        (p) => Math.abs(p.lat - destination.lat) < 0.0002 && Math.abs(p.lng - destination.lng) < 0.0002
    );

    const filteredSavedPlaces = savedPlaces.filter((place) => {
        const q = searchQuery.trim().toLowerCase();
        if (!q || q === 'sua localização atual') return true;
        return place.name.toLowerCase().includes(q) || place.address.toLowerCase().includes(q);
    });

    return (
        <div className="flex flex-col h-full relative">
            {/* 1. HEADER SECTION */}
            <div className="px-6 pt-2 pb-2 transition-all duration-300">
                {isSearchOpen ? (
                    <div className="flex flex-col gap-3">
                        {/* Origin Input */}
                        <div className="relative">
                            <div className="absolute left-4 top-1/2 -translate-y-1/2 z-10">
                                <div className="w-2 h-2 rounded-full bg-gray-400 shadow-[0_0_0_2px_white]" />
                            </div>
                            <input
                                type="text"
                                placeholder="Local de partida"
                                className={`w-full h-14 pl-12 pr-10 bg-gray-50 rounded-2xl text-[16px] font-medium placeholder:text-gray-400 border transition-all outline-none ${activeInput === 'pickup' ? 'border-[#10d772] bg-white ring-4 ring-[#10d772]/10' : 'border-transparent hover:bg-gray-100'}`}
                                value={activeInput === 'pickup' ? searchQuery : getAddressSafe(pickup)}
                                onFocus={() => {
                                    setActiveInput('pickup');
                                    const currentAddr = getAddressSafe(pickup);
                                    setSearchQuery(currentAddr === 'Sua localização atual' ? '' : currentAddr);
                                }}
                                onChange={(e) => setSearchQuery(e.target.value)}
                            />
                            {activeInput === 'pickup' && searchQuery && (
                                <button
                                    type="button"
                                    onClick={() => setSearchQuery('')}
                                    aria-label="Limpar partida"
                                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-gray-400 hover:text-gray-700"
                                >
                                    <X size={16} />
                                </button>
                            )}
                        </div>

                        {/* Destination Input */}
                        <div className="relative">
                            <div className="absolute left-4 top-1/2 -translate-y-1/2 z-10">
                                <div className="w-2 h-2 rounded-full bg-[#10d772] shadow-[0_0_0_2px_white]" />
                            </div>
                            <input
                                type="text"
                                placeholder="Para onde vamos?"
                                className={`w-full h-14 pl-12 pr-10 bg-gray-50 rounded-2xl text-[16px] font-medium placeholder:text-gray-400 border transition-all outline-none ${activeInput === 'destination' ? 'border-[#10d772] bg-white ring-4 ring-[#10d772]/10' : 'border-transparent hover:bg-gray-100'}`}
                                value={activeInput === 'destination' ? searchQuery : getAddressSafe(destination)}
                                onFocus={() => {
                                    setActiveInput('destination');
                                    setSearchQuery(getAddressSafe(destination));
                                }}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                autoFocus={activeInput === 'destination'}
                            />
                            {activeInput === 'destination' && searchQuery && (
                                <button
                                    type="button"
                                    onClick={() => setSearchQuery('')}
                                    aria-label="Limpar destino"
                                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-gray-400 hover:text-gray-700"
                                >
                                    <X size={16} />
                                </button>
                            )}
                        </div>

                        {destination && activeInput && (
                            <button
                                type="button"
                                onClick={() => {
                                    setActiveInput(null);
                                    setSearchQuery('');
                                }}
                                className="self-end text-xs font-bold text-gray-500 hover:text-black px-2 py-1"
                            >
                                Cancelar edição
                            </button>
                        )}
                    </div>
                ) : (
                    <DestinationHeader
                        origin={pickup?.address || currentAddress}
                        destination={destination.address}
                        onEditOrigin={() => {
                            const currentAddr = getAddressSafe(pickup);
                            setSearchQuery(currentAddr === 'Sua localização atual' ? '' : currentAddr);
                            setRequestError(null);
                            setActiveInput('pickup');
                        }}
                        onEditDestination={() => {
                            setSearchQuery(getAddressSafe(destination));
                            setRequestError(null);
                            setActiveInput('destination');
                        }}
                    />
                )}
            </div>

            {/* 2. SEARCH PANEL (When searching or editing origin/destination) */}
            {isSearchOpen && (
                <div className="px-6 flex-1 overflow-y-auto pb-8">
                    <div className="flex flex-col gap-2 pt-2">
                        {activeInput === 'pickup' && hasCurrentGps && onUseCurrentGps && (
                            <button
                                type="button"
                                onClick={() => {
                                    onUseCurrentGps();
                                    setSearchQuery('');
                                    setSuggestions([]);
                                }}
                                className="flex items-center gap-3 p-3 rounded-2xl bg-green-50/70 border border-green-100 hover:bg-green-50 text-left transition-colors"
                            >
                                <div className="w-10 h-10 rounded-full bg-[#10d772]/20 flex items-center justify-center text-[#0b9b52] shrink-0">
                                    <Navigation size={18} />
                                </div>
                                <div>
                                    <p className="font-bold text-sm text-[#101b0d]">Usar localização atual (GPS)</p>
                                    <p className="text-xs text-gray-500">Definir partida pela posição do dispositivo</p>
                                </div>
                            </button>
                        )}

                        {/* Saved Places Section */}
                        {filteredSavedPlaces.length > 0 && (
                            <div className="mt-1">
                                <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400 px-1 mb-1">
                                    Locais guardados
                                </p>
                                {filteredSavedPlaces.map((place) => (
                                    <div
                                        key={place.id}
                                        className="flex items-center justify-between gap-2 p-3 hover:bg-gray-50 rounded-xl transition-colors"
                                    >
                                        <button
                                            type="button"
                                            onClick={() => handleSelectPlace({
                                                lat: place.lat,
                                                lng: place.lng,
                                                address: place.address
                                            })}
                                            className="flex items-center gap-3 flex-1 min-w-0 text-left"
                                        >
                                            <div className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center text-gray-700 shrink-0">
                                                {place.type === 'home' ? <HomeIcon size={16} /> : place.type === 'work' ? <Briefcase size={16} /> : <MapPin size={16} />}
                                            </div>
                                            <div className="min-w-0">
                                                <p className="font-bold text-sm text-gray-900 truncate">{place.name}</p>
                                                <p className="text-xs text-gray-500 truncate">{place.address}</p>
                                            </div>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => void deleteSavedPlace(place.id)}
                                            aria-label={`Remover ${place.name}`}
                                            className="p-2 text-gray-300 hover:text-red-500 transition-colors shrink-0"
                                        >
                                            <Trash2 size={15} />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}

                        {/* Search Suggestions */}
                        {isSearchingPlaces && (
                            <div className="py-4 text-center text-xs text-gray-500 font-medium">
                                A procurar moradas em Moçambique...
                            </div>
                        )}

                        {!isSearchingPlaces && suggestions.length > 0 && (
                            <div className="mt-1">
                                <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400 px-1 mb-1">
                                    Sugestões
                                </p>
                                {suggestions.map((item, idx) => (
                                    <button
                                        type="button"
                                        key={`${item.lat}-${item.lng}-${idx}`}
                                        className="w-full flex items-center gap-4 p-3 hover:bg-gray-50 rounded-xl cursor-pointer active:scale-[0.99] transition-transform text-left"
                                        onClick={() => handleSelectPlace(item)}
                                    >
                                        <div className="w-10 h-10 rounded-full bg-gray-100 flex items-center justify-center text-gray-500 shrink-0">
                                            <MapPin size={18} />
                                        </div>
                                        <div className="flex-1 border-b border-gray-100 pb-3 min-w-0">
                                            <h4 className="font-bold text-gray-900 text-fluid-body truncate">{item.address.split(',')[0]}</h4>
                                            <p className="text-xs text-gray-500 line-clamp-1">{item.address}</p>
                                        </div>
                                    </button>
                                ))}
                            </div>
                        )}

                        {!isSearchingPlaces && searchQuery.trim().length >= 3 && suggestions.length === 0 && (
                            <p className="py-4 text-center text-xs text-gray-400">
                                Nenhum endereço encontrado. Pode também tocar directamente no mapa.
                            </p>
                        )}

                        {searchQuery.trim().length < 3 && (
                            <p className="py-3 text-center text-xs text-gray-400">
                                Digite pelo menos 3 letras ou toque no mapa para escolher {activeInput === 'pickup' ? 'a partida' : 'o destino'}.
                            </p>
                        )}
                    </div>
                </div>
            )}

            {/* 3. QUOTE & CONFIRM VIEW */}
            {!isSearchOpen && destination && (
                <div className="flex-1 px-4 pb-safe-bottom">
                    <div className="animate-in fade-in slide-in-from-bottom-8 duration-500 pt-1">
                        {/* Distance & Duration Badge + Save Shortcut */}
                        <div className="flex flex-wrap items-center justify-center gap-2 mb-3">
                            {orderSummary && (
                                <span className="text-xs font-semibold text-gray-600 bg-gray-100 px-3 py-1 rounded-full flex items-center gap-1">
                                    <Clock size={12} />
                                    {orderSummary.distance.toFixed(1)} km • ~{orderSummary.duration} min
                                </span>
                            )}
                            {!alreadySavedDestination && (
                                <div className="flex items-center gap-1">
                                    <button
                                        type="button"
                                        disabled={savingLabel !== null}
                                        onClick={() => void handleQuickSaveDestination('home')}
                                        className="text-[11px] font-bold text-gray-600 bg-gray-100 hover:bg-green-50 hover:text-[#0b9b52] px-2.5 py-1 rounded-full flex items-center gap-1 transition-colors"
                                    >
                                        <Bookmark size={11} />
                                        {savingLabel === 'home' ? 'A guardar...' : 'Guardar Casa'}
                                    </button>
                                    <button
                                        type="button"
                                        disabled={savingLabel !== null}
                                        onClick={() => void handleQuickSaveDestination('work')}
                                        className="text-[11px] font-bold text-gray-600 bg-gray-100 hover:bg-green-50 hover:text-[#0b9b52] px-2.5 py-1 rounded-full flex items-center gap-1 transition-colors"
                                    >
                                        <Briefcase size={11} />
                                        {savingLabel === 'work' ? 'A guardar...' : 'Trabalho'}
                                    </button>
                                </div>
                            )}
                        </div>

                        {/* Active Promo Chip */}
                        <div className="flex items-center justify-between px-1 mb-3">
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
                                    className="text-xs font-bold text-[#0b9b52] hover:underline flex items-center gap-1.5 mx-auto"
                                >
                                    <Ticket size={13} /> Tem um código promocional?
                                </button>
                            )}
                        </div>

                        {/* Horizontal Service Carousel */}
                        <div className="flex overflow-x-auto no-scrollbar gap-3 pb-4 -mx-4 px-4 snap-x snap-mandatory">
                            {SERVICES.map(s => {
                                const priceObj = prices[s.id];
                                const isSelected = selectedService === s.id;
                                return (
                                    <motion.div
                                        key={s.id}
                                        onClick={() => setSelectedService(s.id)}
                                        initial={false}
                                        animate={{
                                            scale: isSelected ? 1.04 : 1,
                                            borderColor: isSelected ? '#10d772' : '#e5e7eb',
                                            backgroundColor: '#ffffff'
                                        }}
                                        whileTap={{ scale: 0.95 }}
                                        transition={{ type: "spring", stiffness: 400, damping: 25 }}
                                        className={`snap-center shrink-0 w-[112px] flex flex-col items-center justify-between p-3 rounded-2xl border-2 transition-colors cursor-pointer relative overflow-hidden ${!isSelected ? 'border-gray-100' : 'shadow-xl shadow-green-900/10'}`}
                                    >
                                        {isSelected && (
                                            <motion.div
                                                layoutId="activeGlow"
                                                className="absolute inset-0 bg-gradient-to-b from-green-50/50 to-transparent z-0"
                                            />
                                        )}
                                        {isSelected && (
                                            <div className="absolute top-3 right-3 w-2 h-2 bg-[#10d772] rounded-full shadow-sm z-10" />
                                        )}

                                        <div className="h-14 w-full flex items-center justify-center mb-2 z-10">
                                            {s.id === 'drive' && <img src={car3d} alt={s.title} className="w-full h-full object-contain drop-shadow-md" />}
                                            {s.id === 'txopela' && <img src={tuktuk3d} alt={s.title} className="w-full h-full object-contain drop-shadow-md" />}
                                            {s.id === 'bike' && <img src={bike3d} alt={s.title} className="w-full h-full object-contain drop-shadow-md" />}
                                            {s.id === 'carga' && <img src={truck3d} alt={s.title} className="w-full h-full object-contain drop-shadow-md" />}
                                        </div>

                                        <div className="flex flex-col items-center gap-0.5 w-full z-10">
                                            <span className="text-xs font-bold text-gray-700">{s.title}</span>
                                            {isCalculating ? (
                                                <Skeleton className="h-4 w-16 bg-gray-100 rounded-full mt-1" />
                                            ) : (
                                                <>
                                                    <span className={`text-sm font-black ${isSelected ? 'text-gray-900' : 'text-gray-400'}`}>
                                                        {priceObj ? `${priceObj.final} MT` : '--- MT'}
                                                    </span>
                                                    {priceObj && priceObj.final < priceObj.original && (
                                                        <span className="text-[10px] text-gray-400 line-through">
                                                            {priceObj.original} MT
                                                        </span>
                                                    )}
                                                </>
                                            )}
                                        </div>
                                    </motion.div>
                                );
                            })}
                        </div>

                        {/* Payment & Confirm */}
                        <div className="flex flex-col gap-4 mt-1 mb-2">
                            <div className="flex gap-3">
                                <div className="flex-1 h-12 flex items-center justify-center gap-2 rounded-xl border-2 bg-[#101b0d] text-white border-[#101b0d] shadow-md">
                                    <Banknote className="w-4 h-4 text-[#10d772]" />
                                    <span className="font-bold text-sm">Dinheiro</span>
                                </div>
                                <button
                                    type="button"
                                    disabled
                                    title="Pagamento pela carteira temporariamente indisponível"
                                    className="flex-1 h-12 flex items-center justify-center gap-2 rounded-xl border-2 border-gray-100 bg-gray-50 text-gray-300 cursor-not-allowed"
                                >
                                    <Wallet className="w-4 h-4 text-gray-300" />
                                    <span className="font-bold text-sm">Carteira indisponível</span>
                                </button>
                            </div>

                            {requestError && (
                                <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                                    {requestError}
                                </p>
                            )}

                            <button
                                type="button"
                                className="w-full h-14 bg-black text-white rounded-2xl font-bold text-lg shadow-xl shadow-black/10 active:scale-95 transition-all flex items-center justify-center relative overflow-hidden disabled:opacity-50"
                                onClick={() => void handleRequest()}
                                disabled={!orderSummary || isCalculating || isActionLoading}
                            >
                                <span className="relative z-10 flex items-center gap-2">
                                    {isActionLoading ? (
                                        <Clock className="animate-spin w-6 h-6" />
                                    ) : (
                                        <>
                                            Confirmar {SERVICES.find(s => s.id === selectedService)?.title}
                                            {orderSummary ? ` • ${orderSummary.price} MT` : ''}
                                        </>
                                    )}
                                </span>
                            </button>
                        </div>

                        {/* Expanded Service Details */}
                        {isExpanded && orderSummary && (
                            <div className="mt-4 pt-4 border-t border-gray-100 text-xs text-gray-500 space-y-2">
                                <p className="font-bold text-gray-800 uppercase tracking-wider text-[10px]">Resumo da viagem</p>
                                <div className="flex justify-between">
                                    <span>Serviço seleccionado</span>
                                    <span className="font-semibold text-gray-900">{SERVICES.find(s => s.id === selectedService)?.title}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span>Cálculo de rota</span>
                                    <span className="font-semibold text-gray-900">
                                        {orderSummary.routeSource === 'osrm' ? 'Trajeto rodoviário real' : 'Estimativa de distância'}
                                    </span>
                                </div>
                                <div className="flex justify-between">
                                    <span>Pagamento</span>
                                    <span className="font-semibold text-gray-900">Dinheiro no fim da viagem</span>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
