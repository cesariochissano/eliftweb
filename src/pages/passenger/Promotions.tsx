import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    AlertCircle,
    Award,
    CheckCircle2,
    ChevronRight,
    MapPinned,
    Sparkles,
    Ticket,
    X,
} from 'lucide-react';
import { useTripStore } from '../../stores/useTripStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { supabase } from '../../lib/supabase';
import { validateAndFetchPromoCode } from '../../services/promo.service';
import { computePassengerLoyaltyProgress } from '../../services/gamification-core';
import { ReferralCard } from '../../components/gamification/ReferralCard';
import { Button } from '../../components/ui/button';
import { MobilePageShell } from '../../components/navigation/MobilePageShell';

export default function Promotions() {
    const navigate = useNavigate();
    const userId = useAuthStore((s) => s.user?.id);
    const { activePromo, setActivePromo } = useTripStore();
    const [code, setCode] = useState('');
    const [status, setStatus] = useState<'idle' | 'validating' | 'success' | 'error'>('idle');
    const [message, setMessage] = useState('');
    const [completedTrips, setCompletedTrips] = useState(0);
    const [approvedMapPlaces, setApprovedMapPlaces] = useState(0);

    useEffect(() => {
        if (!userId) return;
        let active = true;
        void Promise.all([
            supabase
                .from('trips')
                .select('id', { count: 'exact', head: true })
                .eq('passenger_id', userId)
                .eq('status', 'COMPLETED'),
            supabase
                .from('map_contributions')
                .select('id', { count: 'exact', head: true })
                .eq('user_id', userId)
                .eq('status', 'APPROVED'),
        ]).then(([tripsRes, mapRes]) => {
            if (!active) return;
            setCompletedTrips(typeof tripsRes.count === 'number' ? tripsRes.count : 0);
            setApprovedMapPlaces(typeof mapRes.count === 'number' ? mapRes.count : 0);
        });
        return () => {
            active = false;
        };
    }, [userId]);

    const loyalty = computePassengerLoyaltyProgress(completedTrips, 5);

    const handleApply = async () => {
        const normalizedCode = code.trim().toUpperCase();
        if (!normalizedCode) return;
        setStatus('validating');
        setMessage('');

        try {
            const result = await validateAndFetchPromoCode(normalizedCode);
            if (!result.ok) {
                setStatus('error');
                setMessage(result.message);
                return;
            }

            setStatus('success');
            setMessage(result.message);
            setActivePromo(result.promo);

            window.setTimeout(() => {
                navigate(-1);
            }, 900);
        } catch (err) {
            console.error(err);
            setStatus('error');
            setMessage('Erro ao verificar código.');
        }
    };

    return (
        <MobilePageShell title="Promoções & Recompensas" maxWidthClass="max-w-md">
            <div className="space-y-5 pt-2">
                {activePromo && (
                    <div className="flex items-center justify-between gap-3 rounded-3xl border border-green-200 bg-green-50 p-4">
                        <div className="min-w-0">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-green-700">
                                Promoção activa
                            </p>
                            <p className="font-bold text-gray-900 truncate">
                                {activePromo.code} •{' '}
                                {activePromo.type === 'PERCENT'
                                    ? `-${activePromo.value}%`
                                    : `-${activePromo.value} MT`}
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => setActivePromo(null)}
                            aria-label="Remover promoção activa"
                            className="p-2 rounded-full text-green-700 hover:bg-green-100"
                        >
                            <X size={18} />
                        </button>
                    </div>
                )}

                {/* Promo Code Input Card */}
                <section className="bg-white rounded-3xl border border-gray-200/80 shadow-sm p-5 space-y-4">
                    <div className="text-center space-y-1.5">
                        <div className="w-14 h-14 bg-[#10d772]/15 rounded-2xl flex items-center justify-center mx-auto">
                            <Ticket size={26} className="text-[#0a9e52]" />
                        </div>
                        <h2 className="text-lg font-extrabold text-[#101b0d]">Tem um código promocional?</h2>
                        <p className="text-gray-500 text-xs">
                            Insira o código para aplicar desconto imediato na sua próxima viagem.
                        </p>
                    </div>

                    <input
                        type="text"
                        value={code}
                        onChange={(e) => {
                            setCode(e.target.value.toUpperCase());
                            setStatus('idle');
                            setMessage('');
                        }}
                        placeholder="Inserir código"
                        className="w-full h-13 py-3 bg-[#f7f8f6] border border-gray-200/80 focus:border-[#10d772] focus:bg-white rounded-full px-5 font-bold text-center text-base uppercase outline-none transition-all tracking-widest"
                    />

                    {status === 'error' && (
                        <div
                            role="alert"
                            className="flex items-center gap-2 text-red-600 bg-red-50 p-3 rounded-xl text-xs font-semibold"
                        >
                            <AlertCircle size={15} className="shrink-0" />
                            {message}
                        </div>
                    )}

                    {status === 'success' && (
                        <div
                            role="status"
                            className="flex items-center gap-2 text-green-700 bg-green-50 p-3 rounded-xl text-xs font-semibold"
                        >
                            <CheckCircle2 size={15} className="shrink-0" />
                            {message}
                        </div>
                    )}

                    <Button
                        className="w-full h-12 rounded-full bg-[#101b0d] text-white hover:bg-black font-extrabold shadow-md text-sm"
                        onClick={() => void handleApply()}
                        disabled={!code.trim() || status === 'validating' || status === 'success'}
                    >
                        {status === 'validating' ? 'A verificar…' : 'Aplicar Código'}
                    </Button>
                </section>

                {/* Passenger Loyalty Progress (X of 5 trips) */}
                <section className="bg-[#101b0d] text-white rounded-3xl p-5 shadow-md space-y-3">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                            <div className="w-9 h-9 rounded-2xl bg-[#10d772]/20 text-[#10d772] flex items-center justify-center shrink-0">
                                <Sparkles size={18} />
                            </div>
                            <div>
                                <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#10d772]">
                                    Cartão Fidelidade eLift
                                </p>
                                <h3 className="font-black text-sm">
                                    {loyalty.currentInCycle} de {loyalty.cycleSize} viagens no ciclo
                                </h3>
                            </div>
                        </div>
                        {loyalty.rewardsUnlockedCount > 0 && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#10d772]/20 text-[#10d772] text-[10px] font-black">
                                <Award size={11} /> {loyalty.rewardsUnlockedCount} ciclo(s)
                            </span>
                        )}
                    </div>

                    <div className="grid grid-cols-5 gap-2">
                        {Array.from({ length: loyalty.cycleSize }).map((_, idx) => {
                            const filled = idx < loyalty.currentInCycle;
                            return (
                                <div
                                    key={idx}
                                    className={`h-8 rounded-xl flex items-center justify-center text-xs font-black border ${
                                        filled
                                            ? 'bg-[#10d772] text-[#101b0d] border-[#10d772]'
                                            : 'bg-white/5 text-gray-400 border-white/10'
                                    }`}
                                >
                                    {filled ? '✓' : idx + 1}
                                </div>
                            );
                        })}
                    </div>

                    <p className="text-xs text-gray-300 leading-snug">
                        Faltam <strong className="text-[#10d772]">{loyalty.remainingForNextReward}</strong>{' '}
                        {loyalty.remainingForNextReward === 1 ? 'viagem concluída' : 'viagens concluídas'} para completar este ciclo de recompensas.
                    </p>
                </section>

                {/* Referral Card */}
                <ReferralCard role="passenger" />

                {/* Especialista da Cidade (Melhorar o Mapa) */}
                <button
                    type="button"
                    onClick={() => navigate('/improve-map')}
                    className="w-full bg-white rounded-3xl p-4 border border-gray-200/80 shadow-sm flex items-center justify-between gap-3 text-left hover:border-[#10d772] transition-colors"
                >
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-2xl bg-[#10d772]/15 text-[#0a9e52] flex items-center justify-center shrink-0">
                            <MapPinned size={19} />
                        </div>
                        <div className="min-w-0">
                            <p className="text-sm font-extrabold text-[#101b0d]">
                                Especialista da Cidade ({Math.min(20, approvedMapPlaces)}/20)
                            </p>
                            <p className="text-xs text-gray-500">
                                Ajude a mapear bairros e locais de Moçambique para ganhar destaque e recompensas.
                            </p>
                        </div>
                    </div>
                    <ChevronRight size={17} className="text-gray-400 shrink-0" />
                </button>
            </div>
        </MobilePageShell>
    );
}
