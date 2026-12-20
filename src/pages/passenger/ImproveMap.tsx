import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
    ArrowLeft,
    ChevronRight,
    ChevronLeft,
    Trophy,
    MapPinned,
    Edit3,
    Home,
    Navigation,
    AlertTriangle,
    MessageSquare,
    LocateFixed,
    Search,
    CheckCircle2,
    Clock,
    XCircle,
    Info,
    Bookmark,
} from 'lucide-react';
import Map from '../../components/map/Map';
import { MapErrorBoundary } from '../../components/map/MapErrorBoundary';
import { MyPrivatePlacesSection } from '../../components/map/MyPrivatePlacesSection';
import { useGeolocation } from '../../hooks/useGeolocation';
import { GeoService, type LocationResult } from '../../services/geo.service';
import {
    CONTRIBUTION_ACTIONS,
    OBJECT_SUBTYPES,
    PLACE_CATEGORIES,
    ROAD_ISSUE_TYPES,
    type ContributionType,
} from '../../services/map-contributions.validation';
import {
    MapContributionsService,
    type MapContributionRow,
    type MapContributionStats,
} from '../../services/map-contributions.service';
import car3d from '../../assets/3d/car_3d.png';
import { resolveHorizontalSwipeDelta, stepCarouselIndex } from '../../lib/carousel-helpers';

const ACTION_ICONS: Record<ContributionType, typeof MapPinned> = {
    add_place: MapPinned,
    edit_place: Edit3,
    edit_address: Home,
    add_object: Navigation,
    road_issue: AlertTriangle,
    comment: MessageSquare,
};

const SLIDES = [
    {
        id: 'trips',
        title: 'PODES TORNAR AS VIAGENS AINDA MELHORES',
        subtitle: 'Adicione restaurantes, farmácias, paragens e referências reais de Moçambique.',
    },
    {
        id: 'map',
        title: 'COMEÇA A MELHORAR O MAPA',
        subtitle: 'Cada contributo segue critérios claros e entra no mapa oficial após revisão.',
    },
    {
        id: 'specialist',
        title: 'TORNA-TE UM ESPECIALISTA DA CIDADE APÓS 20 MELHORIAS',
        subtitle: 'Acompanhe os seus contributos aprovados e desbloqueie o distintivo oficial eLift.',
    },
] as const;

export default function ImproveMap() {
    const navigate = useNavigate();
    const location = useLocation();
    const openMyPlacesInitial = Boolean((location.state as { openMyPlaces?: boolean } | null)?.openMyPlaces);
    const { latitude, longitude } = useGeolocation(true);
    const userCoords = useMemo(
        () =>
            typeof latitude === 'number'
            && typeof longitude === 'number'
            && GeoService.isValidCoordinates(latitude, longitude)
                ? { lat: latitude, lng: longitude }
                : null,
        [latitude, longitude]
    );

    const [slideIndex, setSlideIndex] = useState(0);
    const [carouselPausedUntilMs, setCarouselPausedUntilMs] = useState(0);
    const touchStartRef = useRef<{ x: number; y: number } | null>(null);
    const [selectedAction, setSelectedAction] = useState<ContributionType | null>(null);
    const [showMyPlaces, setShowMyPlaces] = useState(openMyPlacesInitial);
    const [stats, setStats] = useState<MapContributionStats>({
        totalSubmitted: 0,
        approvedCount: 0,
        pendingCount: 0,
        rejectedCount: 0,
        isCitySpecialist: false,
    });
    const [myContributions, setMyContributions] = useState<MapContributionRow[]>([]);
    const [loadingData, setLoadingData] = useState(true);

    // Form state
    const [pickedCoords, setPickedCoords] = useState<{ lat: number; lng: number } | null>(null);
    const [title, setTitle] = useState('');
    const [category, setCategory] = useState('restaurant');
    const [objectSubtype, setObjectSubtype] = useState('');
    const [addressDetails, setAddressDetails] = useState('');
    const [bairro, setBairro] = useState('');
    const [city, setCity] = useState('Maputo');
    const [openingHours, setOpeningHours] = useState('');
    const [notes, setNotes] = useState('');
    const [targetPlaceId, setTargetPlaceId] = useState<string | null>(null);

    // Quick jump search on map
    const [mapSearchQuery, setMapSearchQuery] = useState('');
    const [mapSearchResults, setMapSearchResults] = useState<LocationResult[]>([]);
    const [isSearchingJump, setIsSearchingJump] = useState(false);

    const [submitting, setSubmitting] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);
    const [successMessage, setSuccessMessage] = useState<string | null>(null);

    const refreshData = async () => {
        setLoadingData(true);
        try {
            const [s, list] = await Promise.all([
                MapContributionsService.getMyStats(),
                MapContributionsService.getMyContributions(),
            ]);
            setStats(s);
            setMyContributions(list);
        } finally {
            setLoadingData(false);
        }
    };

    useEffect(() => {
        void refreshData();
    }, []);

    useEffect(() => {
        if (selectedAction || showMyPlaces) return;
        const timer = window.setInterval(() => {
            if (Date.now() < carouselPausedUntilMs) return;
            setSlideIndex((i) => stepCarouselIndex(i, 1, SLIDES.length));
        }, 5000);
        return () => window.clearInterval(timer);
    }, [selectedAction, showMyPlaces, carouselPausedUntilMs]);

    const goToSlide = (nextIdx: number) => {
        setCarouselPausedUntilMs(Date.now() + 7000);
        setSlideIndex(nextIdx);
    };

    useEffect(() => {
        if (!pickedCoords && userCoords) {
            setPickedCoords(userCoords);
        }
    }, [pickedCoords, userCoords]);

    useEffect(() => {
        const trimmed = mapSearchQuery.trim();
        if (trimmed.length < 2) {
            setMapSearchResults([]);
            return;
        }
        const controller = new AbortController();
        const id = window.setTimeout(async () => {
            setIsSearchingJump(true);
            try {
                const res = await GeoService.searchPlaces(trimmed, controller.signal, userCoords);
                if (!controller.signal.aborted) {
                    setMapSearchResults(res.slice(0, 5));
                }
            } catch {
                if (!controller.signal.aborted) setMapSearchResults([]);
            } finally {
                if (!controller.signal.aborted) setIsSearchingJump(false);
            }
        }, 350);
        return () => {
            window.clearTimeout(id);
            controller.abort();
        };
    }, [mapSearchQuery, userCoords]);

    const openActionForm = (type: ContributionType) => {
        setSelectedAction(type);
        setFormError(null);
        setSuccessMessage(null);
        setTitle('');
        setCategory(type === 'add_object' ? 'transport' : 'restaurant');
        setObjectSubtype(type === 'add_object' ? OBJECT_SUBTYPES[0] : type === 'road_issue' ? ROAD_ISSUE_TYPES[0] : '');
        setAddressDetails('');
        setBairro('');
        setOpeningHours('');
        setNotes('');
        setTargetPlaceId(null);
        setMapSearchQuery('');
        setMapSearchResults([]);
        if (!pickedCoords) {
            setPickedCoords(userCoords || { lat: -25.9692, lng: 32.5732 });
        }
    };

    const handleMapTap = async (lat: number, lng: number) => {
        setPickedCoords({ lat, lng });
        setFormError(null);
        const resolved = await GeoService.reverseGeocode(lat, lng);
        if (resolved && !resolved.startsWith('Local (')) {
            setAddressDetails((prev) => (prev.trim() ? prev : resolved));
        }
    };

    const handleJumpPick = async (item: LocationResult) => {
        const resolved = await GeoService.resolveLocationSelection(item);
        if (!resolved) return;
        setPickedCoords({ lat: resolved.lat, lng: resolved.lng });
        if (selectedAction === 'edit_place' || selectedAction === 'edit_address') {
            setTitle((prev) => (prev.trim() ? prev : resolved.title));
        }
        setAddressDetails(resolved.address);
        setMapSearchQuery('');
        setMapSearchResults([]);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedAction) return;
        setFormError(null);
        setSuccessMessage(null);
        setSubmitting(true);

        try {
            await MapContributionsService.submitContribution({
                contributionType: selectedAction,
                title,
                category: selectedAction === 'add_place' || selectedAction === 'edit_place' ? category : null,
                objectSubtype: selectedAction === 'add_object' || selectedAction === 'road_issue' ? objectSubtype : null,
                addressDetails,
                bairro,
                city,
                openingHours,
                notes,
                lat: pickedCoords?.lat ?? null,
                lng: pickedCoords?.lng ?? null,
                targetPlaceId,
            });
            setSuccessMessage('Melhoria enviada com sucesso! Entrou em revisão para publicação no catálogo oficial do eLift.');
            setSelectedAction(null);
            await refreshData();
        } catch (err: unknown) {
            setFormError(err instanceof Error ? err.message : 'Não foi possível enviar a melhoria.');
        } finally {
            setSubmitting(false);
        }
    };

    const selectedMeta = CONTRIBUTION_ACTIONS.find((a) => a.type === selectedAction) || null;
    const progressPercent = Math.min(100, Math.round((stats.approvedCount / 20) * 100));

    return (
        <div className="h-dvh w-full bg-white flex flex-col overflow-hidden font-sans">
            {/* TOP HERO: Pure eLift Black fixed at top with swipeable 3-slide carousel */}
            <header className="shrink-0 bg-black text-white pt-[max(12px,env(safe-area-inset-top))] pb-9 px-5 relative overflow-hidden z-10">
                <div className="flex items-center justify-between max-w-xl mx-auto">
                    <button
                        type="button"
                        onClick={() => {
                            if (selectedAction) setSelectedAction(null);
                            else if (showMyPlaces) setShowMyPlaces(false);
                            else navigate(-1);
                        }}
                        aria-label="Voltar"
                        className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
                    >
                        <ArrowLeft size={20} />
                    </button>

                    {!selectedAction && !showMyPlaces ? (
                        <div className="flex items-center gap-1.5" role="tablist" aria-label="Destaques de melhoria do mapa">
                            {SLIDES.map((s, idx) => (
                                <button
                                    key={s.id}
                                    type="button"
                                    onClick={() => goToSlide(idx)}
                                    aria-label={`Slide ${idx + 1}`}
                                    className={`h-2 rounded-full transition-all ${
                                        slideIndex === idx ? 'w-5 bg-[#10d772]' : 'w-2 bg-white/35'
                                    }`}
                                />
                            ))}
                        </div>
                    ) : (
                        <span className="text-xs font-extrabold uppercase tracking-wider text-[#10d772]">
                            {showMyPlaces ? 'Meus Locais' : 'Melhorar o Mapa'}
                        </span>
                    )}

                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-extrabold">
                        <Trophy size={13} className="text-[#10d772]" />
                        <span>{stats.approvedCount}/20</span>
                    </div>
                </div>

                {!selectedAction && !showMyPlaces ? (
                    <div
                        className="max-w-xl mx-auto mt-4 flex flex-col items-center text-center touch-pan-y select-none"
                        onTouchStart={(e) => {
                            const touch = e.touches[0];
                            if (touch) {
                                touchStartRef.current = { x: touch.clientX, y: touch.clientY };
                                setCarouselPausedUntilMs(Date.now() + 7000);
                            }
                        }}
                        onTouchEnd={(e) => {
                            const start = touchStartRef.current;
                            touchStartRef.current = null;
                            const touch = e.changedTouches[0];
                            if (!start || !touch) return;
                            const delta = resolveHorizontalSwipeDelta(
                                start.x,
                                start.y,
                                touch.clientX,
                                touch.clientY
                            );
                            if (delta !== 0) {
                                goToSlide(stepCarouselIndex(slideIndex, delta, SLIDES.length));
                            }
                        }}
                    >
                        <div className="flex items-center justify-between w-full gap-2">
                            <button
                                type="button"
                                onClick={() => goToSlide(stepCarouselIndex(slideIndex, -1, SLIDES.length))}
                                aria-label="Slide anterior"
                                className="p-1.5 rounded-full text-white/50 hover:text-white hover:bg-white/10 shrink-0"
                            >
                                <ChevronLeft size={18} />
                            </button>

                            <AnimatePresence mode="wait">
                                <motion.div
                                    key={SLIDES[slideIndex].id}
                                    initial={{ opacity: 0, x: 18 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    exit={{ opacity: 0, x: -18 }}
                                    transition={{ duration: 0.22 }}
                                    className="flex-1 min-w-0"
                                >
                                    <h1 className="text-xl sm:text-2xl font-black tracking-tight uppercase leading-tight">
                                        {SLIDES[slideIndex].title}
                                    </h1>
                                    <p className="text-xs sm:text-sm text-gray-300 mt-1.5 max-w-md mx-auto">
                                        {SLIDES[slideIndex].subtitle}
                                    </p>
                                </motion.div>
                            </AnimatePresence>

                            <button
                                type="button"
                                onClick={() => goToSlide(stepCarouselIndex(slideIndex, 1, SLIDES.length))}
                                aria-label="Próximo slide"
                                className="p-1.5 rounded-full text-white/50 hover:text-white hover:bg-white/10 shrink-0"
                            >
                                <ChevronRight size={18} />
                            </button>
                        </div>

                        <AnimatePresence mode="wait">
                            <motion.div
                                key={`art-${SLIDES[slideIndex].id}`}
                                initial={{ opacity: 0, scale: 0.96 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0, scale: 0.96 }}
                                transition={{ duration: 0.22 }}
                                className="mt-3.5 h-24 flex items-center justify-center w-full"
                            >
                                {slideIndex === 0 && (
                                    <img
                                        src={car3d}
                                        alt="Veículo eLift"
                                        className="h-24 w-auto object-contain drop-shadow-[0_12px_20px_rgba(16,215,114,0.25)]"
                                    />
                                )}
                                {slideIndex === 1 && (
                                    <div className="w-20 h-20 rounded-3xl bg-white/10 border border-[#10d772]/40 flex items-center justify-center shadow-lg">
                                        <MapPinned size={40} className="text-[#10d772]" />
                                    </div>
                                )}
                                {slideIndex === 2 && (
                                    <div className="w-full max-w-xs space-y-2">
                                        <div className="flex items-center justify-center gap-2 text-[#10d772]">
                                            <Trophy size={28} />
                                            <span className="text-sm font-black uppercase">
                                                {stats.isCitySpecialist
                                                    ? 'Especialista da Cidade!'
                                                    : `Faltam ${Math.max(0, 20 - stats.approvedCount)} melhorias`}
                                            </span>
                                        </div>
                                        <div className="w-full h-2.5 rounded-full bg-white/15 overflow-hidden">
                                            <div
                                                className="h-full bg-[#10d772] transition-all duration-500"
                                                style={{ width: `${progressPercent}%` }}
                                            />
                                        </div>
                                    </div>
                                )}
                            </motion.div>
                        </AnimatePresence>
                    </div>
                ) : showMyPlaces ? (
                    <div className="max-w-xl mx-auto mt-4">
                        <h1 className="text-xl font-black tracking-tight">Meus Locais (Privados)</h1>
                        <p className="text-xs text-gray-300 mt-0.5">
                            Adicione, edite ou remova a sua Casa, Trabalho e outros pontos pessoais.
                        </p>
                    </div>
                ) : (
                    <div className="max-w-xl mx-auto mt-4">
                        <h1 className="text-xl font-black tracking-tight">{selectedMeta?.title}</h1>
                        <p className="text-xs text-gray-300 mt-0.5">{selectedMeta?.subtitle}</p>
                    </div>
                )}
            </header>

            {/* BOTTOM WHITE ROUNDED SHEET BODY (ONLY SCROLLABLE AREA) */}
            <main className="flex-1 min-h-0 overflow-y-auto overscroll-contain bg-white rounded-t-[28px] -mt-5 relative z-20 px-4 sm:px-6 pt-4 pb-[max(24px,env(safe-area-inset-bottom))]">
                <div className="max-w-xl mx-auto space-y-5">
                    {successMessage && (
                        <div className="rounded-2xl bg-green-50 border border-green-200 px-4 py-3 text-xs sm:text-sm font-semibold text-green-800 flex items-start gap-2.5">
                            <CheckCircle2 size={18} className="text-[#0a9e52] shrink-0 mt-0.5" />
                            <span>{successMessage}</span>
                        </div>
                    )}

                    {showMyPlaces ? (
                        <MyPrivatePlacesSection userCoords={userCoords} onBack={() => setShowMyPlaces(false)} />
                    ) : !selectedAction ? (
                        <>
                            {/* 6 Yango-style Contribution Options + Meus Locais Privados */}
                            <section aria-label="Opções de melhoria do mapa" className="divide-y divide-gray-100">
                                {CONTRIBUTION_ACTIONS.map((action) => {
                                    const Icon = ACTION_ICONS[action.type];
                                    return (
                                        <button
                                            key={action.type}
                                            type="button"
                                            onClick={() => openActionForm(action.type)}
                                            className="w-full flex items-center justify-between gap-3.5 py-3.5 hover:bg-gray-50/80 rounded-2xl px-2 transition-colors text-left"
                                        >
                                            <div className="flex items-center gap-3.5 min-w-0">
                                                <div className="w-11 h-11 rounded-full bg-[#f7f8f6] border border-gray-200/70 flex items-center justify-center shrink-0 text-[#0a9e52]">
                                                    <Icon size={20} />
                                                </div>
                                                <div className="min-w-0">
                                                    <p className="font-extrabold text-[15px] text-[#101b0d] leading-snug">
                                                        {action.title}
                                                    </p>
                                                    <p className="text-xs text-gray-500 truncate mt-0.5">
                                                        {action.subtitle}
                                                    </p>
                                                </div>
                                            </div>
                                            <ChevronRight size={18} className="text-gray-300 shrink-0" />
                                        </button>
                                    );
                                })}

                                <button
                                    type="button"
                                    onClick={() => setShowMyPlaces(true)}
                                    className="w-full flex items-center justify-between gap-3.5 py-3.5 hover:bg-gray-50/80 rounded-2xl px-2 transition-colors text-left"
                                >
                                    <div className="flex items-center gap-3.5 min-w-0">
                                        <div className="w-11 h-11 rounded-full bg-[#101b0d] flex items-center justify-center shrink-0 text-[#10d772]">
                                            <Bookmark size={19} />
                                        </div>
                                        <div className="min-w-0">
                                            <p className="font-extrabold text-[15px] text-[#101b0d] leading-snug">
                                                Meus locais (privados)
                                            </p>
                                            <p className="text-xs text-gray-500 truncate mt-0.5">
                                                Gerir Casa, Trabalho e favoritos guardados só para si
                                            </p>
                                        </div>
                                    </div>
                                    <ChevronRight size={18} className="text-gray-300 shrink-0" />
                                </button>
                            </section>

                            {/* User contribution history */}
                            <section className="pt-2 space-y-2.5" aria-label="As minhas melhorias">
                                <div className="flex items-center justify-between">
                                    <h2 className="text-xs font-extrabold uppercase tracking-wider text-gray-400">
                                        As minhas contribuições
                                    </h2>
                                    <span className="text-[11px] font-bold text-gray-500">
                                        {stats.pendingCount} em revisão • {stats.approvedCount} aprovadas
                                    </span>
                                </div>

                                {loadingData ? (
                                    <p className="text-xs text-gray-400 py-3">A carregar histórico...</p>
                                ) : myContributions.length === 0 ? (
                                    <div className="rounded-2xl bg-[#f7f8f6] border border-gray-200/70 p-4 text-xs text-gray-500">
                                        Ainda não enviou melhorias. Escolha uma opção acima para ajudar o eLift a mapear melhor Moçambique.
                                    </div>
                                ) : (
                                    <div className="space-y-2">
                                        {myContributions.slice(0, 8).map((item) => (
                                            <div
                                                key={item.id}
                                                className="rounded-2xl border border-gray-100 bg-[#f7f8f6]/70 px-3.5 py-2.5 flex items-center justify-between gap-3"
                                            >
                                                <div className="min-w-0">
                                                    <p className="text-sm font-bold text-[#101b0d] truncate">{item.title}</p>
                                                    <p className="text-[11px] text-gray-500 truncate">
                                                        {item.bairro || item.address_details || item.city || 'Moçambique'}
                                                    </p>
                                                    {item.status === 'rejected' && item.rejection_reason && (
                                                        <p className="text-[11px] text-red-600 mt-0.5">Motivo: {item.rejection_reason}</p>
                                                    )}
                                                </div>
                                                <span
                                                    className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                                                        item.status === 'approved'
                                                            ? 'bg-green-100 text-green-800'
                                                            : item.status === 'rejected'
                                                                ? 'bg-red-100 text-red-700'
                                                                : 'bg-amber-100 text-amber-800'
                                                    }`}
                                                >
                                                    {item.status === 'approved' ? (
                                                        <><CheckCircle2 size={11} /> Aprovado</>
                                                    ) : item.status === 'rejected' ? (
                                                        <><XCircle size={11} /> Recusado</>
                                                    ) : (
                                                        <><Clock size={11} /> Em revisão</>
                                                    )}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </section>
                        </>
                    ) : (
                        <form onSubmit={handleSubmit} className="space-y-4">
                            {/* Required criteria notice */}
                            <div className="rounded-2xl bg-[#10d772]/10 border border-[#10d772]/30 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-[#101b0d]">
                                <Info size={16} className="text-[#0a9e52] shrink-0 mt-0.5" />
                                <div>
                                    <p className="font-extrabold">Critério para aprovação pública</p>
                                    <p className="text-gray-700 mt-0.5">{selectedMeta?.criterionHint}</p>
                                </div>
                            </div>

                            {/* Quick jump search on map */}
                            <div className="space-y-1.5">
                                <label className="block text-xs font-bold text-gray-600">
                                    Centrar mapa rapidamente (opcional)
                                </label>
                                <div className="relative">
                                    <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                                    <input
                                        type="text"
                                        value={mapSearchQuery}
                                        onChange={(e) => setMapSearchQuery(e.target.value)}
                                        placeholder="Ex.: Matola 700, Polana, Av. Eduardo Mondlane..."
                                        className="w-full h-10 pl-9 pr-3 rounded-xl border border-gray-200 bg-[#f7f8f6] text-xs font-medium outline-none focus:border-[#10d772] focus:bg-white"
                                    />
                                </div>
                                {isSearchingJump && (
                                    <p className="text-[11px] text-gray-400">A procurar zona...</p>
                                )}
                                {mapSearchResults.length > 0 && (
                                    <div className="rounded-xl border border-gray-200 bg-white divide-y divide-gray-100 shadow-sm max-h-40 overflow-y-auto">
                                        {mapSearchResults.map((res, idx) => (
                                            <button
                                                key={`${res.title}-${idx}`}
                                                type="button"
                                                onClick={() => void handleJumpPick(res)}
                                                className="w-full text-left px-3 py-2 hover:bg-gray-50 text-xs"
                                            >
                                                <p className="font-bold text-[#101b0d] truncate">{res.title || res.address}</p>
                                                <p className="text-[11px] text-gray-500 truncate">{res.subtitle || res.address}</p>
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* Interactive Pin Map */}
                            <div className="space-y-1.5">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-bold text-gray-700">Posição exacta no mapa *</span>
                                    {userCoords && (
                                        <button
                                            type="button"
                                            onClick={() => void handleMapTap(userCoords.lat, userCoords.lng)}
                                            className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0a9e52] hover:underline"
                                        >
                                            <LocateFixed size={12} /> Usar o meu GPS
                                        </button>
                                    )}
                                </div>
                                <div className="h-52 sm:h-60 w-full rounded-2xl overflow-hidden border border-gray-200 relative bg-[#eef1ed]">
                                    <MapErrorBoundary compact>
                                        <Map
                                            userLocation={userCoords}
                                            pickingLocation={pickedCoords}
                                            onMapClick={(lat, lng) => void handleMapTap(lat, lng)}
                                            tripStatus="IDLE"
                                        />
                                    </MapErrorBoundary>
                                    <div className="pointer-events-none absolute bottom-2 left-2 right-2 z-[400] flex justify-center">
                                        <span className="bg-black/80 text-white text-[11px] font-bold px-3 py-1 rounded-full shadow">
                                            {pickedCoords
                                                ? `Pino: ${pickedCoords.lat.toFixed(5)}, ${pickedCoords.lng.toFixed(5)} (toque para mover)`
                                                : 'Toque no mapa para colocar o pino'}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            {/* Form Fields */}
                            <div>
                                <label className="block text-xs font-bold text-gray-700 mb-1">
                                    {selectedAction === 'add_place'
                                        ? 'Nome oficial / popular do local *'
                                        : selectedAction === 'edit_address'
                                            ? 'Rua, quarteirão ou edifício *'
                                            : selectedAction === 'road_issue'
                                                ? 'Via ou zona afectada *'
                                                : 'Título / Nome identificável *'}
                                </label>
                                <input
                                    type="text"
                                    required
                                    value={title}
                                    onChange={(e) => setTitle(e.target.value)}
                                    placeholder={
                                        selectedAction === 'add_place'
                                            ? 'Ex.: Restaurante Buraco da Velha'
                                            : selectedAction === 'add_object'
                                                ? 'Ex.: Paragem Matola 700'
                                                : 'Escreva com clareza'
                                    }
                                    className="w-full h-11 rounded-xl border border-gray-200 px-3 text-sm font-medium outline-none focus:border-[#10d772]"
                                />
                            </div>

                            {(selectedAction === 'add_place' || selectedAction === 'edit_place') && (
                                <div>
                                    <label className="block text-xs font-bold text-gray-700 mb-1">
                                        Categoria *
                                    </label>
                                    <select
                                        value={category}
                                        onChange={(e) => setCategory(e.target.value)}
                                        className="w-full h-11 rounded-xl border border-gray-200 px-3 text-sm font-medium bg-white outline-none focus:border-[#10d772]"
                                    >
                                        {PLACE_CATEGORIES.map((cat) => (
                                            <option key={cat.id} value={cat.id}>{cat.label}</option>
                                        ))}
                                    </select>
                                </div>
                            )}

                            {(selectedAction === 'add_object' || selectedAction === 'road_issue') && (
                                <div>
                                    <label className="block text-xs font-bold text-gray-700 mb-1">
                                        {selectedAction === 'add_object' ? 'Tipo de objecto *' : 'Tipo de problema *'}
                                    </label>
                                    <select
                                        value={objectSubtype}
                                        onChange={(e) => setObjectSubtype(e.target.value)}
                                        className="w-full h-11 rounded-xl border border-gray-200 px-3 text-sm font-medium bg-white outline-none focus:border-[#10d772]"
                                    >
                                        {(selectedAction === 'add_object' ? OBJECT_SUBTYPES : ROAD_ISSUE_TYPES).map((opt) => (
                                            <option key={opt} value={opt}>{opt}</option>
                                        ))}
                                    </select>
                                </div>
                            )}

                            <div className="grid grid-cols-2 gap-2.5">
                                <div>
                                    <label className="block text-xs font-bold text-gray-700 mb-1">Bairro / Zona</label>
                                    <input
                                        type="text"
                                        value={bairro}
                                        onChange={(e) => setBairro(e.target.value)}
                                        placeholder="Ex.: Hanhane / Polana"
                                        className="w-full h-10 rounded-xl border border-gray-200 px-3 text-sm outline-none focus:border-[#10d772]"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-gray-700 mb-1">Cidade</label>
                                    <input
                                        type="text"
                                        value={city}
                                        onChange={(e) => setCity(e.target.value)}
                                        placeholder="Maputo / Matola"
                                        className="w-full h-10 rounded-xl border border-gray-200 px-3 text-sm outline-none focus:border-[#10d772]"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-gray-700 mb-1">
                                    Morada / Ponto de referência próximo
                                </label>
                                <input
                                    type="text"
                                    value={addressDetails}
                                    onChange={(e) => setAddressDetails(e.target.value)}
                                    placeholder="Ex.: EN4, junto à paragem..."
                                    className="w-full h-10 rounded-xl border border-gray-200 px-3 text-sm outline-none focus:border-[#10d772]"
                                />
                            </div>

                            {(selectedAction === 'add_place' || selectedAction === 'edit_place') && (
                                <div>
                                    <label className="block text-xs font-bold text-gray-700 mb-1">
                                        Horário de funcionamento (opcional)
                                    </label>
                                    <input
                                        type="text"
                                        value={openingHours}
                                        onChange={(e) => setOpeningHours(e.target.value)}
                                        placeholder="Ex.: Seg-Dom 07:30 - 22:00"
                                        className="w-full h-10 rounded-xl border border-gray-200 px-3 text-sm outline-none focus:border-[#10d772]"
                                    />
                                </div>
                            )}

                            <div>
                                <label className="block text-xs font-bold text-gray-700 mb-1">
                                    {selectedAction === 'comment' || selectedAction === 'edit_place'
                                        ? 'Observações / Detalhes *'
                                        : 'Observações (opcional)'}
                                </label>
                                <textarea
                                    rows={3}
                                    value={notes}
                                    onChange={(e) => setNotes(e.target.value)}
                                    placeholder="Ajude o motorista ou a equipa a confirmar exactamente o ponto."
                                    className="w-full rounded-xl border border-gray-200 p-3 text-sm outline-none focus:border-[#10d772] resize-none"
                                />
                            </div>

                            {formError && (
                                <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-red-700">
                                    {formError}
                                </div>
                            )}

                            <div className="flex gap-2.5 pt-1">
                                <button
                                    type="button"
                                    onClick={() => setSelectedAction(null)}
                                    className="h-12 px-4 rounded-2xl border border-gray-200 text-sm font-bold text-gray-700 hover:bg-gray-50"
                                >
                                    Cancelar
                                </button>
                                <button
                                    type="submit"
                                    disabled={submitting}
                                    className="flex-1 h-12 rounded-2xl bg-[#101b0d] hover:bg-black text-white text-sm font-extrabold shadow-md disabled:opacity-50"
                                >
                                    {submitting ? 'A enviar...' : 'Enviar melhoria'}
                                </button>
                            </div>
                        </form>
                    )}
                </div>
            </main>
        </div>
    );
}
