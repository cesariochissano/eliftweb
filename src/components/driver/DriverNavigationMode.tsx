import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
    MessageSquare,
    Navigation,
    AlertTriangle,
    User,
    Phone,
    Shield,
    Volume2,
    VolumeX,
    ArrowUp,
    CornerUpLeft,
    CornerUpRight,
    RotateCw,
    RotateCcw,
    MapPin,
    ExternalLink,
    Clock,
    Star,
    Lock,
    X,
} from 'lucide-react';
import type { TripDetails } from '../../types/trip';
import { EliftIntelligence } from '../../lib/elift-intelligence';
import { UnifiedBottomSheet } from '../ui/unified-bottom-sheet';
import type { ManeuverKind, NavigationProgress } from '../../services/navigation-routing.service';

interface DriverNavigationModeProps {
    trip: TripDetails;
    status: 'ACCEPTED' | 'ARRIVED' | 'IN_PROGRESS';
    isActionLoading?: boolean;
    actionError?: string | null;
    passengerName?: string;
    passengerPhone?: string | null;
    passengerRating?: number | null;
    passengerRatingCount?: number | null;
    unreadMessagesCount?: number;
    navigationProgress?: NavigationProgress | null;
    voiceEnabled?: boolean;
    onToggleVoice?: () => void;
    onAction: (action: string, payload?: unknown) => Promise<void> | void;
    onNavigate: () => void;
    isDesktop?: boolean;
}

const CANCEL_REASONS = [
    'Passageiro não apareceu',
    'Morada de recolha inacessível',
    'Problema mecânico com a viatura',
];

function renderManeuverIcon(kind?: ManeuverKind) {
    switch (kind) {
        case 'left':
            return <CornerUpLeft size={20} className="text-[#10d772]" />;
        case 'right':
            return <CornerUpRight size={20} className="text-[#10d772]" />;
        case 'roundabout':
            return <RotateCw size={20} className="text-[#10d772]" />;
        case 'uturn':
            return <RotateCcw size={20} className="text-[#10d772]" />;
        case 'arrive':
            return <MapPin size={20} className="text-[#10d772]" />;
        default:
            return <ArrowUp size={20} className="text-[#10d772]" />;
    }
}

function formatShortMeters(meters: number): string {
    if (!Number.isFinite(meters) || meters <= 0) return 'Agora';
    if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
    const rounded = Math.max(10, Math.round(meters / 10) * 10);
    return `${rounded} m`;
}

export function DriverNavigationMode({
    trip,
    status,
    isActionLoading = false,
    actionError,
    passengerName = 'Passageiro',
    passengerPhone,
    passengerRating = null,
    passengerRatingCount = null,
    unreadMessagesCount = 0,
    navigationProgress = null,
    voiceEnabled = true,
    onToggleVoice,
    onAction,
    onNavigate,
    isDesktop = false,
}: DriverNavigationModeProps) {
    const [snapIndex, setSnapIndex] = useState(0);
    const [showCancelOptions, setShowCancelOptions] = useState(false);
    const [isPinModalOpen, setIsPinModalOpen] = useState(false);
    const [pinInput, setPinInput] = useState('');
    const [pinError, setPinError] = useState<string | null>(null);
    const [verifyingPin, setVerifyingPin] = useState(false);
    const cancelSectionRef = useRef<HTMLDivElement | null>(null);
    const errorRef = useRef<HTMLParagraphElement | null>(null);
    const [arrivedTimer, setArrivedTimer] = useState<{ tripId: string; seconds: number }>({
        tripId: trip.id,
        seconds: 0,
    });
    const isInProgress = status === 'IN_PROGRESS';
    const isArrived = status === 'ARRIVED';
    const passengerRatingDisplay = EliftIntelligence.formatUserRatingDisplay(passengerRating, passengerRatingCount);

    useEffect(() => {
        if (!isArrived) {
            setIsPinModalOpen(false);
            setPinInput('');
            setPinError(null);
        }
    }, [isArrived]);

    const handleConfirmPinStart = async () => {
        const cleanPin = pinInput.replace(/\D/g, '').slice(0, 4);
        if (cleanPin.length !== 4) {
            setPinError('Introduza os 4 dígitos informados pelo passageiro.');
            return;
        }
        setVerifyingPin(true);
        setPinError(null);
        try {
            await onAction('start', cleanPin);
        } catch (err) {
            setPinError(err instanceof Error ? err.message : 'Código PIN incorrecto.');
        } finally {
            setVerifyingPin(false);
        }
    };

    useEffect(() => {
        if (!showCancelOptions) return;
        const timer = window.setTimeout(() => {
            cancelSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, 180);
        return () => window.clearTimeout(timer);
    }, [showCancelOptions]);

    useEffect(() => {
        if (!actionError) return;
        const timer = window.setTimeout(() => {
            errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, 180);
        return () => window.clearTimeout(timer);
    }, [actionError]);

    useEffect(() => {
        if (!isArrived) return;
        const timerId = window.setInterval(() => {
            setArrivedTimer((prev) =>
                prev.tripId === trip.id
                    ? { tripId: trip.id, seconds: prev.seconds + 1 }
                    : { tripId: trip.id, seconds: 1 }
            );
        }, 1000);
        return () => window.clearInterval(timerId);
    }, [isArrived, trip.id]);

    const arrivedSeconds = isArrived && arrivedTimer.tripId === trip.id ? arrivedTimer.seconds : 0;

    const currentInstruction =
        isArrived
            ? `Aguarde ${passengerName.split(' ')[0]} no ponto de recolha`
            : navigationProgress?.currentStep?.instruction
                || (isInProgress ? `Siga até ${trip.destination.split(',')[0]}` : `Siga até ${trip.origin.split(',')[0]}`);

    const distanceChip = isArrived
        ? `${Math.floor(arrivedSeconds / 60)}:${String(arrivedSeconds % 60).padStart(2, '0')}`
        : navigationProgress
            ? formatShortMeters(navigationProgress.distanceToNextManeuverMeters)
            : (isInProgress ? trip.distance : 'Rota');

    const etaMeta = navigationProgress
        ? `~${navigationProgress.remainingMinutes} min • ${navigationProgress.remainingDistanceKm.toFixed(1)} km`
        : (isInProgress ? `${trip.duration} • ${trip.distance}` : 'Até à recolha');

    const topDirectionBanner = (
        <div className="bg-white/95 backdrop-blur-md border border-gray-200/90 text-[#101b0d] px-3.5 py-2.5 rounded-2xl shadow-lg flex items-center justify-between gap-2.5 w-full">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div className="w-10 h-10 bg-[#101b0d] rounded-xl flex items-center justify-center shrink-0">
                    {isArrived ? <Clock size={18} className="text-[#10d772]" /> : renderManeuverIcon(navigationProgress?.currentStep?.maneuverKind)}
                </div>
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                        <span className="text-[11px] font-black uppercase tracking-wider text-[#0a9e52]">
                            {distanceChip}
                        </span>
                        <span className="text-[10px] font-bold text-gray-400">•</span>
                        <span className="text-[11px] font-semibold text-gray-500 truncate">{etaMeta}</span>
                    </div>
                    <h3 className="font-extrabold text-xs sm:text-sm text-[#101b0d] line-clamp-2 leading-snug mt-0.5">
                        {currentInstruction}
                    </h3>
                </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
                {onToggleVoice && (
                    <button
                        type="button"
                        onClick={onToggleVoice}
                        aria-label={voiceEnabled ? 'Silenciar guia de voz' : 'Activar guia de voz'}
                        title={voiceEnabled ? 'Guia de voz activa' : 'Guia de voz em silêncio'}
                        className={`w-9 h-9 rounded-xl border flex items-center justify-center transition-colors ${
                            voiceEnabled
                                ? 'bg-[#10d772]/15 border-[#10d772]/40 text-[#0a9e52]'
                                : 'bg-gray-100 border-gray-200 text-gray-400'
                        }`}
                    >
                        {voiceEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
                    </button>
                )}
                <button
                    type="button"
                    onClick={onNavigate}
                    title="Abrir no Google Maps"
                    aria-label="Abrir no Google Maps"
                    className="h-9 px-2.5 rounded-xl bg-[#f7f8f6] hover:bg-gray-100 border border-gray-200 text-[#101b0d] text-xs font-extrabold flex items-center gap-1 shrink-0"
                >
                    <Navigation size={13} className="text-[#0a9e52]" />
                    <span className="hidden xs:inline">Maps</span>
                    <ExternalLink size={11} className="text-gray-400" />
                </button>
            </div>
        </div>
    );

    const sheetInner = (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-white">
            {/* Passenger Bar */}
            <div className="shrink-0 px-4 pt-2 pb-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 bg-[#f7f8f6] rounded-full flex items-center justify-center shrink-0 border border-gray-200">
                        <User size={20} className="text-[#101b0d]" />
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2">
                            <h3 className="font-extrabold text-base text-[#101b0d] truncate">{passengerName}</h3>
                            <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#101b0d] bg-[#f7f8f6] border border-gray-200/80 px-2 py-0.5 rounded-full shrink-0">
                                <Star size={11} className={passengerRatingDisplay.isNew ? 'text-gray-400' : 'fill-[#10d772] text-[#10d772]'} />
                                {passengerRatingDisplay.label}
                            </span>
                            <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-[#10d772]/15 text-[#0a9e52] shrink-0">
                                {status === 'ACCEPTED' ? 'A caminho' : status === 'ARRIVED' ? 'No local' : 'Em viagem'}
                            </span>
                        </div>
                        <p className="text-xs font-semibold text-gray-500 truncate mt-0.5">
                            {trip.price > 0 ? `${trip.price.toLocaleString('pt-MZ')} MT • Dinheiro` : 'Dinheiro'}
                        </p>
                    </div>
                </div>

                <div className="flex gap-2 shrink-0">
                    {passengerPhone && (
                        <a
                            href={`tel:${passengerPhone}`}
                            aria-label="Ligar ao passageiro"
                            className="w-10 h-10 bg-[#10d772]/15 text-[#0a9e52] rounded-xl flex items-center justify-center active:scale-95 transition-transform"
                        >
                            <Phone size={18} />
                        </a>
                    )}
                    <button
                        type="button"
                        onClick={() => onAction('chat')}
                        aria-label="Abrir conversa com passageiro"
                        className="relative w-10 h-10 bg-[#f7f8f6] border border-gray-200/80 text-[#101b0d] rounded-xl flex items-center justify-center active:scale-95 transition-transform"
                    >
                        <MessageSquare size={18} />
                        {unreadMessagesCount > 0 && (
                            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#10d772] text-[#101b0d] text-[10px] font-black flex items-center justify-center">
                                {unreadMessagesCount}
                            </span>
                        )}
                    </button>
                </div>
            </div>

            {/* Address + Stops Summary */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar px-4 space-y-2.5 pb-2">
                <div className="rounded-2xl bg-[#f7f8f6] border border-gray-200/70 px-3 py-2.5 space-y-1.5">
                    <div className="flex items-start gap-2">
                        <span className="w-2 h-2 rounded-full bg-[#10d772] mt-1.5 shrink-0" />
                        <p className="text-xs font-semibold text-gray-700 line-clamp-1">
                            <span className="text-gray-400 font-bold uppercase mr-1">De:</span>
                            {trip.origin}
                        </p>
                    </div>
                    {Array.isArray(trip.stops) && trip.stops.map((stop, idx) => (
                        <div key={`stop-${idx}`} className="flex items-start gap-2">
                            <span className="w-2 h-2 rounded-full bg-amber-500 mt-1.5 shrink-0" />
                            <p className="text-xs font-semibold text-amber-800 line-clamp-1">
                                <span className="font-bold uppercase mr-1">Paragem {idx + 1}:</span>
                                {String(stop?.address || '')}
                            </p>
                        </div>
                    ))}
                    <div className="flex items-start gap-2">
                        <span className="w-2 h-2 rounded-[2px] bg-[#101b0d] mt-1.5 shrink-0" />
                        <p className="text-xs font-semibold text-[#101b0d] line-clamp-2">
                            <span className="text-gray-400 font-bold uppercase mr-1">Para:</span>
                            {trip.destination}
                        </p>
                    </div>
                    {(trip.guestName || trip.notes) && (
                        <div className="pt-1.5 border-t border-gray-200/70 space-y-1 text-[11px]">
                            {trip.guestName && (
                                <p className="font-bold text-[#0a9e52]">
                                    Passageiro terceiro: {trip.guestName}{trip.guestPhone ? ` (${trip.guestPhone})` : ''}
                                </p>
                            )}
                            {trip.notes && (
                                <p className="font-medium text-gray-600">Nota: {trip.notes}</p>
                            )}
                        </div>
                    )}
                </div>

                {status === 'ARRIVED' && (
                    <div className="space-y-2">
                        <div className="rounded-xl bg-[#10d772]/10 border border-[#10d772]/35 px-3 py-2 flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-lg bg-[#101b0d] text-[#10d772] flex items-center justify-center shrink-0">
                                <Lock size={14} />
                            </div>
                            <div className="min-w-0">
                                <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#0a9e52]">
                                    Verificação de embarque
                                </p>
                                <p className="text-xs font-semibold text-[#101b0d]">
                                    Solicite o PIN de 4 dígitos ao passageiro ao clicar em Iniciar Viagem.
                                </p>
                            </div>
                        </div>
                        <div className="rounded-xl bg-amber-50 border border-amber-200/70 px-3 py-2 flex items-center justify-between text-xs">
                            <span className="font-bold text-amber-900">
                                {arrivedSeconds <= 120 ? 'Tempo de espera gratuito (até 2 min)' : 'Tempo de espera excedido (1 MT/min)'}
                            </span>
                            <span className="font-mono font-extrabold text-amber-800">{distanceChip}</span>
                        </div>
                    </div>
                )}

                {actionError && (
                    <p ref={errorRef} role="alert" className="text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                        {actionError}
                    </p>
                )}

                {showCancelOptions ? (
                    <div ref={cancelSectionRef} className="rounded-2xl bg-red-50/70 border border-red-200 p-3 space-y-2">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-extrabold text-red-700">Motivo do cancelamento</span>
                            <button
                                type="button"
                                onClick={() => {
                                    setShowCancelOptions(false);
                                    setSnapIndex(0);
                                }}
                                className="text-xs font-bold text-gray-500 hover:text-gray-800"
                            >
                                Fechar
                            </button>
                        </div>
                        <div className="flex flex-col gap-1.5">
                            {CANCEL_REASONS.map((reason) => (
                                <button
                                    key={reason}
                                    type="button"
                                    disabled={isActionLoading}
                                    onClick={() => {
                                        setShowCancelOptions(false);
                                        setSnapIndex(0);
                                        onAction('cancel', reason);
                                    }}
                                    className="w-full text-left px-3 py-2 rounded-xl bg-white border border-red-200/70 text-xs font-bold text-red-700 hover:bg-red-100"
                                >
                                    {reason}
                                </button>
                            ))}
                        </div>
                    </div>
                ) : (
                    <div className="grid grid-cols-2 gap-2.5 pt-0.5">
                        <button
                            type="button"
                            disabled={isActionLoading}
                            onClick={() => {
                                setShowCancelOptions(true);
                                setSnapIndex(1);
                            }}
                            className="h-10 rounded-xl bg-[#f7f8f6] hover:bg-red-50 text-red-600 font-bold text-xs flex items-center justify-center gap-1.5 border border-gray-200/80 disabled:opacity-60"
                        >
                            <AlertTriangle size={14} />
                            Cancelar viagem
                        </button>
                        <button
                            type="button"
                            onClick={() => void onAction('sos')}
                            className="h-10 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 font-bold text-xs flex items-center justify-center gap-1.5 border border-red-100"
                        >
                            <Shield size={14} />
                            SOS · 112
                        </button>
                    </div>
                )}
            </div>

            {/* Sticky Primary Action CTA */}
            <div className="shrink-0 px-4 pt-2 pb-[max(12px,env(safe-area-inset-bottom))] border-t border-gray-100 bg-white">
                <button
                    type="button"
                    disabled={isActionLoading}
                    onClick={() => {
                        if (status === 'ACCEPTED') void onAction('arrive');
                        else if (status === 'ARRIVED') {
                            setPinError(null);
                            setPinInput('');
                            setIsPinModalOpen(true);
                        }
                        else if (status === 'IN_PROGRESS') void onAction('complete');
                    }}
                    className={`
                        h-[52px] py-3.5 w-full rounded-full font-extrabold text-white text-base shadow-lg
                        active:scale-[0.99] transition-all flex items-center justify-center gap-2
                        disabled:opacity-60 disabled:cursor-not-allowed
                        ${status === 'ACCEPTED'
                            ? 'bg-[#101b0d] hover:bg-black'
                            : status === 'ARRIVED'
                                ? 'bg-[#0a9e52] hover:bg-[#088a47]'
                                : 'bg-[#101b0d] hover:bg-black'}
                    `}
                >
                    {isActionLoading
                        ? 'A actualizar…'
                        : status === 'ACCEPTED'
                            ? 'Confirmar Chegada'
                            : status === 'ARRIVED'
                                ? 'Iniciar Viagem'
                                : 'Finalizar Viagem'}
                </button>
            </div>
        </div>
    );

    const pinModal = isPinModalOpen && (
        <div className="fixed inset-0 z-[2100] flex items-end sm:items-center justify-center">
            <div
                className="absolute inset-0 bg-black/55 backdrop-blur-sm"
                onClick={() => !verifyingPin && setIsPinModalOpen(false)}
            />
            <div className="relative z-10 w-full sm:max-w-sm bg-white rounded-t-[2rem] sm:rounded-3xl p-6 pb-[max(24px,env(safe-area-inset-bottom))] shadow-2xl space-y-4">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-full bg-[#10d772]/15 text-[#0a9e52] flex items-center justify-center">
                            <Lock size={18} />
                        </div>
                        <div>
                            <h3 className="font-black text-base text-[#101b0d]">PIN de Embarque</h3>
                            <p className="text-xs text-gray-500">Peça o código de 4 dígitos a {passengerName.split(' ')[0]}</p>
                        </div>
                    </div>
                    <button
                        type="button"
                        disabled={verifyingPin}
                        onClick={() => setIsPinModalOpen(false)}
                        aria-label="Fechar janela de PIN"
                        className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-500"
                    >
                        <X size={16} />
                    </button>
                </div>

                <div>
                    <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={4}
                        autoFocus
                        placeholder="0000"
                        value={pinInput}
                        onChange={(e) => {
                            setPinError(null);
                            setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4));
                        }}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' && pinInput.length === 4) {
                                void handleConfirmPinStart();
                            }
                        }}
                        className="w-full h-14 text-center font-mono font-black text-2xl tracking-[0.5em] rounded-2xl bg-[#f7f8f6] border-2 border-gray-200 focus:border-[#10d772] focus:bg-white outline-none text-[#101b0d]"
                    />
                    {pinError && (
                        <p role="alert" className="text-xs font-bold text-red-600 mt-2 text-center">
                            {pinError}
                        </p>
                    )}
                </div>

                <button
                    type="button"
                    disabled={verifyingPin || pinInput.length !== 4}
                    onClick={() => void handleConfirmPinStart()}
                    className="w-full h-[52px] rounded-2xl bg-[#0a9e52] hover:bg-[#088a47] text-white font-extrabold text-sm shadow-lg disabled:opacity-50 transition-all"
                >
                    {verifyingPin ? 'A validar PIN...' : 'Confirmar PIN e Iniciar Viagem'}
                </button>
            </div>
        </div>
    );

    const modalPortal = typeof document !== 'undefined' && pinModal
        ? createPortal(pinModal, document.body)
        : pinModal;

    if (isDesktop) {
        return (
            <>
                <div className="flex-1 min-h-0 flex flex-col bg-white">
                    <div className="px-4 pt-2 pb-1 shrink-0">{topDirectionBanner}</div>
                    {sheetInner}
                </div>
                {modalPortal}
            </>
        );
    }

    return (
        <>
            <div className="fixed top-[max(68px,calc(56px+env(safe-area-inset-top)))] left-3 right-14 z-[650] pointer-events-none flex justify-center">
                <div className="pointer-events-auto max-w-lg w-full">{topDirectionBanner}</div>
            </div>

            <UnifiedBottomSheet
                snapPoints={[245, 450]}
                currentIndex={actionError ? 1 : snapIndex}
                onSnapChange={setSnapIndex}
                className="z-[1100] md:max-w-[540px] md:mx-auto"
            >
                {sheetInner}
            </UnifiedBottomSheet>
            {modalPortal}
        </>
    );
}
