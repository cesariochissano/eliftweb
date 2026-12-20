import { useState, useEffect, useRef } from 'react';
import { Navigation, User, Car } from 'lucide-react';
import type { TripDetails } from '../../types/trip';
import { UnifiedBottomSheet } from '../ui/unified-bottom-sheet';

interface DriverRequestCardProps {
    trip: TripDetails;
    onAccept: () => void;
    onReject: () => void;
    isLoading?: boolean;
    errorMessage?: string | null;
    offerExpiresAt?: string | null;
    pickupDistanceLabel?: string | null;
    isDesktop?: boolean;
}

const DEFAULT_OFFER_SECONDS = 20;

const SERVICE_NAMES: Record<string, string> = {
    drive: 'Lift Drive',
    txopela: 'Lift Txopela',
    bike: 'Lift Bike',
    carga: 'Lift Carga',
};

const computeRemainingSeconds = (offerExpiresAt?: string | null): number => {
    if (!offerExpiresAt) return DEFAULT_OFFER_SECONDS;
    const ms = Date.parse(offerExpiresAt) - Date.now();
    if (!Number.isFinite(ms)) return DEFAULT_OFFER_SECONDS;
    return Math.max(1, Math.min(30, Math.ceil(ms / 1000)));
};

export function DriverRequestCard({
    trip,
    onAccept,
    onReject,
    isLoading = false,
    errorMessage,
    offerExpiresAt,
    pickupDistanceLabel,
    isDesktop = false,
}: DriverRequestCardProps) {
    const [timeLeft, setTimeLeft] = useState<number>(() => computeRemainingSeconds(offerExpiresAt));
    const [snapIndex, setSnapIndex] = useState(0);
    const onRejectRef = useRef(onReject);
    const errorRef = useRef<HTMLParagraphElement | null>(null);

    useEffect(() => {
        if (!errorMessage) return;
        const timer = window.setTimeout(() => {
            errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, 180);
        return () => window.clearTimeout(timer);
    }, [errorMessage]);

    useEffect(() => {
        onRejectRef.current = onReject;
    }, [onReject]);

    useEffect(() => {
        const deadlineMs = offerExpiresAt && Number.isFinite(Date.parse(offerExpiresAt))
            ? Date.parse(offerExpiresAt)
            : Date.now() + DEFAULT_OFFER_SECONDS * 1000;

        let rejected = false;
        const tick = () => {
            const remaining = Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000));
            setTimeLeft(remaining);
            if (remaining <= 0 && !rejected) {
                rejected = true;
                window.clearInterval(interval);
                onRejectRef.current();
            }
        };

        const interval = window.setInterval(tick, 500);
        return () => window.clearInterval(interval);
    }, [trip.id, offerExpiresAt]);

    const hasValidPrice = Number.isFinite(trip.price) && trip.price > 0;
    const serviceLabel = SERVICE_NAMES[trip.serviceId || 'drive'] || 'Lift Drive';

    const cardContent = (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-white">
            {/* Sticky Top Offer Header */}
            <div className="shrink-0 mx-4 mt-1 bg-[#101b0d] text-white px-4 py-3 rounded-2xl flex justify-between items-center shadow-sm">
                <div className="flex items-center gap-2 min-w-0">
                    <span className="animate-pulse w-2.5 h-2.5 bg-[#10d772] rounded-full shrink-0" />
                    <span className="font-extrabold text-sm sm:text-base truncate">Nova Solicitação</span>
                    <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-[#10d772]/20 text-[#10d772] shrink-0">
                        <Car size={10} />
                        {serviceLabel}
                    </span>
                </div>
                <div className="font-mono font-extrabold text-lg text-[#10d772] shrink-0 ml-2">
                    {timeLeft}s
                </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar px-4 py-3 space-y-3">
                {/* Price & Distance */}
                <div className="flex justify-between items-end gap-2">
                    <div>
                        <span className="text-gray-400 text-[11px] font-extrabold uppercase tracking-wider block">
                            Ganho estimado ({trip.paymentMethod === 'WALLET' ? 'Carteira' : 'Dinheiro'})
                        </span>
                        <span className="text-3xl font-black text-[#101b0d] leading-tight">
                            {hasValidPrice ? `${trip.price.toLocaleString('pt-MZ')} MT` : 'A calcular'}
                        </span>
                    </div>
                    <div className="flex flex-col items-end shrink-0 gap-1">
                        {pickupDistanceLabel && (
                            <span className="bg-[#10d772]/15 text-[#0a9e52] px-2.5 py-0.5 rounded-full text-[11px] font-extrabold">
                                Recolha a {pickupDistanceLabel}
                            </span>
                        )}
                        <div className="flex items-center gap-1.5">
                            {trip.distance !== '—' && (
                                <span className="bg-gray-100 px-2.5 py-0.5 rounded-full text-xs font-extrabold text-[#101b0d]">
                                    {trip.distance}
                                </span>
                            )}
                            {trip.duration !== '—' && (
                                <span className="text-xs font-semibold text-gray-500">~{trip.duration}</span>
                            )}
                        </div>
                    </div>
                </div>

                {/* Route Timeline */}
                <div className="relative pl-5 py-1 flex flex-col gap-3 bg-[#f7f8f6] rounded-2xl p-3 border border-gray-200/70">
                    <div className="relative">
                        <div className="absolute -left-3.5 top-1 w-2.5 h-2.5 bg-[#10d772] rounded-full ring-2 ring-white" />
                        <h4 className="font-bold text-[#101b0d] text-[11px] uppercase tracking-wider">Recolha</h4>
                        <p className="text-sm font-semibold text-gray-700 line-clamp-2">{trip.origin}</p>
                    </div>

                    <div className="relative">
                        <div className="absolute -left-3.5 top-1 w-2.5 h-2.5 bg-[#101b0d] rounded-[2px] ring-2 ring-white" />
                        <h4 className="font-bold text-[#101b0d] text-[11px] uppercase tracking-wider">Destino</h4>
                        <p className="text-sm font-semibold text-gray-700 line-clamp-2">{trip.destination}</p>
                    </div>
                </div>

                {/* Passenger Mini Info */}
                <div className="bg-[#f7f8f6] px-3 py-2.5 rounded-xl border border-gray-200/70 space-y-1.5">
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 bg-white border border-gray-200 rounded-full flex items-center justify-center text-gray-600 shrink-0">
                            <User size={18} />
                        </div>
                        <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-extrabold text-sm text-[#101b0d] truncate">
                                    {trip.guestName || trip.passengerName || 'Passageiro eLift'}
                                </span>
                                {trip.guestName && (
                                    <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-[#10d772]/15 text-[#0a9e52]">
                                        Pedido para terceiro
                                    </span>
                                )}
                            </div>
                            <span className="text-[11px] font-medium text-gray-500 block truncate">
                                {trip.guestPhone
                                    ? `Contacto na recolha: ${trip.guestPhone}`
                                    : 'Oferta sequencial directa para si'}
                            </span>
                        </div>
                    </div>
                    {trip.notes && (
                        <p className="text-[11px] font-semibold text-[#101b0d] bg-white rounded-lg px-2.5 py-1.5 border border-gray-200/70">
                            Nota: {trip.notes}
                        </p>
                    )}
                </div>

                {errorMessage && (
                    <p ref={errorRef} role="alert" className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2.5">
                        {errorMessage}
                    </p>
                )}
            </div>

            {/* Sticky Actions Footer */}
            <div className="shrink-0 px-4 pt-2.5 pb-[max(12px,env(safe-area-inset-bottom))] border-t border-gray-100 bg-white grid grid-cols-[1fr_2fr] gap-3">
                <button
                    type="button"
                    onClick={onReject}
                    disabled={isLoading}
                    className="h-12 rounded-full bg-gray-100 font-bold text-sm text-gray-700 hover:bg-gray-200 active:scale-95 transition-all disabled:opacity-60"
                >
                    Ignorar
                </button>

                <button
                    type="button"
                    onClick={onAccept}
                    disabled={isLoading}
                    className="h-12 rounded-full bg-[#101b0d] hover:bg-black text-white font-extrabold text-base shadow-lg active:scale-95 transition-all flex items-center justify-center gap-2 disabled:opacity-60"
                >
                    {isLoading ? 'A ACEITAR…' : 'ACEITAR'}
                    <Navigation size={18} className="text-[#10d772]" />
                </button>
            </div>
        </div>
    );

    if (isDesktop) {
        return <div className="flex-1 min-h-0 flex flex-col bg-white pt-2">{cardContent}</div>;
    }

    return (
        <UnifiedBottomSheet
            snapPoints={[360, 0.82]}
            currentIndex={errorMessage ? 1 : snapIndex}
            onSnapChange={setSnapIndex}
            className="z-[1100] md:max-w-[540px] md:mx-auto"
        >
            {cardContent}
        </UnifiedBottomSheet>
    );
}
