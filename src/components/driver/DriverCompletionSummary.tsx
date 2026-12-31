import { useState } from 'react';
import { CheckCircle2, Banknote, ArrowRight } from 'lucide-react';
import type { TripDetails } from '../../types/trip';
import { EliftIntelligence } from '../../lib/elift-intelligence';
import { StarRatingSelector } from '../ui/StarRatingSelector';

interface DriverCompletionSummaryProps {
    trip: TripDetails;
    passengerName?: string;
    driverRating?: number | null;
    tripsToday?: number;
    isFleetDriver?: boolean;
    onRatePassenger?: (rating: number) => Promise<void>;
    onFinish: () => void;
    isDesktop?: boolean;
}

export function DriverCompletionSummary({
    trip,
    passengerName = 'Passageiro',
    driverRating = 5.0,
    tripsToday = 1,
    isFleetDriver = false,
    onRatePassenger,
    onFinish,
    isDesktop = false,
}: DriverCompletionSummaryProps) {
    const [selectedRating, setSelectedRating] = useState<number>(0);
    const [hasSubmittedRating, setHasSubmittedRating] = useState(false);
    const [submitting, setSubmitting] = useState(false);

    const tripPrice = Number.isFinite(trip.price) && trip.price > 0 ? trip.price : 0;
    const waitCost = Number(trip.waitingTimeCost || 0);
    const stopAdjust = Number(trip.routeAdjustmentCost || 0);
    const grossTotal = tripPrice + waitCost + stopAdjust;

    const commissionInfo = EliftIntelligence.calculateCommissionRate({
        driverRating: driverRating ?? 5.0,
        tripsToday,
        isFleetDriver,
        cancelRate: 0,
        serviceType: trip.serviceId,
    });
    const commission = Math.round(grossTotal * commissionInfo.rate);
    const driverNet = Math.max(0, grossTotal - commission);

    const handleCompleteAction = async () => {
        if (submitting) return;
        setSubmitting(true);
        try {
            if (onRatePassenger && selectedRating >= 1 && !hasSubmittedRating) {
                await onRatePassenger(selectedRating);
                setHasSubmittedRating(true);
            }
        } catch (err) {
            console.warn('Could not submit passenger rating:', err);
        } finally {
            setSubmitting(false);
            onFinish();
        }
    };

    const content = (
        <div className="bg-white rounded-t-[2rem] lg:rounded-none shadow-2xl lg:shadow-none border-t border-gray-200/80 lg:border-0 px-5 pt-5 pb-[max(20px,env(safe-area-inset-bottom))] flex flex-col gap-4 w-full max-w-[540px] mx-auto">
            <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[#10d772]/15 text-[#0a9e52] flex items-center justify-center shrink-0">
                    <CheckCircle2 size={24} />
                </div>
                <div>
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#0a9e52]">
                        Viagem Concluída
                    </p>
                    <h2 className="text-xl font-black text-[#101b0d] leading-tight">
                        Receba {grossTotal.toLocaleString('pt-MZ')} MT
                    </h2>
                </div>
            </div>

            <div className="rounded-2xl bg-[#f7f8f6] border border-gray-200/80 p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                    <span className="text-gray-500 font-semibold flex items-center gap-1.5">
                        <Banknote size={14} className="text-[#0a9e52]" />
                        Método de cobrança
                    </span>
                    <span className="font-extrabold text-[#101b0d]">Dinheiro (no acto)</span>
                </div>
                <div className="flex items-center justify-between">
                    <span className="text-gray-500 font-semibold">
                        Comissão eLift ({commissionInfo.ratePct}% · {commissionInfo.modeLabel})
                    </span>
                    <span className="font-bold text-gray-700">-{commission.toLocaleString('pt-MZ')} MT</span>
                </div>
                <div className="border-t border-gray-200/80 pt-2 flex items-center justify-between text-sm">
                    <span className="font-extrabold text-[#101b0d]">Valor líquido estimado</span>
                    <span className="font-black text-[#0a9e52]">{driverNet.toLocaleString('pt-MZ')} MT</span>
                </div>
            </div>

            <div className="rounded-2xl border border-gray-200/80 p-3.5 text-center space-y-2">
                <p className="text-xs font-extrabold text-[#101b0d]">
                    Como foi a viagem com {passengerName}?
                </p>
                <StarRatingSelector
                    value={selectedRating}
                    onChange={setSelectedRating}
                    size={26}
                    disabled={submitting}
                    labelPrefix="Avaliar passageiro com"
                />
                <p className="text-[11px] text-gray-400">
                    {selectedRating > 0
                        ? `${selectedRating} de 5 estrelas selecionadas`
                        : 'Toque nas estrelas para avaliar (opcional)'}
                </p>
            </div>

            <button
                type="button"
                disabled={submitting}
                onClick={() => void handleCompleteAction()}
                className="w-full h-[52px] py-3.5 rounded-full bg-[#101b0d] hover:bg-black text-white font-extrabold text-sm shadow-lg flex items-center justify-center gap-2 active:scale-[0.99] transition-all disabled:opacity-60"
            >
                <span>
                    {submitting
                        ? 'A finalizar…'
                        : selectedRating > 0
                            ? 'Enviar avaliação e voltar ao Radar'
                            : 'Concluir e Voltar ao Radar'}
                </span>
                <ArrowRight size={17} className="text-[#10d772]" />
            </button>
        </div>
    );

    if (isDesktop) {
        return <div className="flex-1 min-h-0 flex flex-col justify-center bg-white">{content}</div>;
    }

    return (
        <div className="fixed inset-x-0 bottom-0 z-[1100] pointer-events-auto">
            {content}
        </div>
    );
}
