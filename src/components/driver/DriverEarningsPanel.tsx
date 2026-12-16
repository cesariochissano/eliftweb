import { useEffect, useState } from 'react';
import { AlertTriangle, Info, TrendingUp, Wallet } from 'lucide-react';
import { Button } from '../ui/button';
import { supabase } from '../../lib/supabase';
import { parseTripMoney } from '../../services/trip-request.validation';
import { useDriverStore } from '../../stores/useDriverStore';
import GamificationWidget from '../../pages/driver/components/GamificationWidget';

interface CompletedTripRow {
    id: string;
    price: number | string | null;
    origin_address?: string | null;
    destination_address?: string | null;
    service_type?: string | null;
    created_at: string;
}

export function DriverEarningsPanel() {
    const { metrics, fetchMetrics } = useDriverStore();
    const [loading, setLoading] = useState(true);
    const [walletBalance, setWalletBalance] = useState<number | null>(null);
    const [walletError, setWalletError] = useState(false);
    const [stats, setStats] = useState({ today: 0, week: 0, tripsToday: 0 });
    const [recentTrips, setRecentTrips] = useState<CompletedTripRow[]>([]);
    const [showPaymentNotice, setShowPaymentNotice] = useState(false);

    useEffect(() => {
        let active = true;

        const fetchData = async () => {
            try {
                const { data: { user } } = await supabase.auth.getUser();
                if (!user) return;

                void fetchMetrics();

                const [walletResult, tripsResult] = await Promise.all([
                    supabase
                        .from('driver_wallets')
                        .select('balance')
                        .eq('driver_id', user.id)
                        .maybeSingle(),
                    supabase
                        .from('trips')
                        .select('id, price, origin_address, destination_address, service_type, created_at')
                        .eq('driver_id', user.id)
                        .eq('status', 'COMPLETED')
                        .order('created_at', { ascending: false }),
                ]);

                if (!active) return;

                if (walletResult.error) {
                    setWalletError(true);
                } else {
                    setWalletBalance(typeof walletResult.data?.balance === 'number' ? walletResult.data.balance : 0);
                }

                if (tripsResult.error) throw tripsResult.error;
                const trips = (tripsResult.data ?? []) as CompletedTripRow[];
                const dayStart = new Date();
                dayStart.setHours(0, 0, 0, 0);
                const weekStart = new Date();
                weekStart.setDate(weekStart.getDate() - 6);
                weekStart.setHours(0, 0, 0, 0);

                let today = 0;
                let week = 0;
                let tripsToday = 0;
                for (const trip of trips) {
                    const price = parseTripMoney(trip.price);
                    const safePrice = Number.isFinite(price) && price > 0 ? price : 0;
                    const date = new Date(trip.created_at);
                    if (!Number.isNaN(date.getTime())) {
                        if (date >= dayStart) {
                            today += safePrice;
                            tripsToday += 1;
                        }
                        if (date >= weekStart) week += safePrice;
                    }
                }

                setStats({ today: Math.round(today), week: Math.round(week), tripsToday });
                setRecentTrips(trips.slice(0, 12));
            } catch (error) {
                console.error('Falha ao carregar ganhos do motorista:', error);
            } finally {
                if (active) setLoading(false);
            }
        };

        void fetchData();
        return () => {
            active = false;
        };
    }, [fetchMetrics]);

    const isNegative = (walletBalance ?? 0) < 0;

    return (
        <div className="space-y-5">
            {/* Wallet Balance Card */}
            <section className={`rounded-3xl p-5 shadow-md border relative overflow-hidden ${isNegative ? 'bg-red-50 border-red-200 text-red-950' : 'bg-[#101b0d] border-[#101b0d] text-white'}`}>
                <div className="absolute top-0 right-0 p-6 opacity-10">
                    <Wallet size={96} />
                </div>
                <div className="relative z-10">
                    <div className="flex items-center gap-2 mb-1.5">
                        <span className={`font-extrabold text-[11px] uppercase tracking-wider ${isNegative ? 'text-red-700' : 'text-gray-300'}`}>
                            Saldo da Carteira Motorista
                        </span>
                        <Info size={13} className={isNegative ? 'text-red-500' : 'text-gray-400'} />
                    </div>
                    <div className="text-3xl sm:text-4xl font-black mb-4 flex items-baseline gap-1.5">
                        {walletBalance === null
                            ? '—'
                            : walletBalance.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}
                        <span className="text-base font-bold opacity-70">MT</span>
                    </div>
                    {walletError && (
                        <p role="alert" className="mb-3 text-xs font-semibold text-amber-200">
                            Não foi possível consultar o saldo neste momento.
                        </p>
                    )}
                    {isNegative && (
                        <div className="bg-red-100 rounded-xl p-3 mb-4 flex items-start gap-2.5 text-red-900">
                            <AlertTriangle size={18} className="shrink-0 mt-0.5" />
                            <p className="text-xs font-medium leading-relaxed">
                                Saldo negativo. A liquidação electrónica será activada com confirmação no servidor.
                            </p>
                        </div>
                    )}
                    <div className="flex gap-2.5">
                        <Button
                            className="flex-1 bg-[#10d772] text-[#101b0d] hover:bg-[#0ec266] font-extrabold border-0 rounded-2xl h-11"
                            onClick={() => setShowPaymentNotice(true)}
                        >
                            {isNegative ? 'Liquidar Saldo' : 'Adicionar Fundos'}
                        </Button>
                        <Button
                            variant="outline"
                            className={`flex-1 font-bold rounded-2xl h-11 ${isNegative ? 'border-red-300 text-red-700' : 'border-white/25 text-white bg-white/5 hover:bg-white/10 hover:text-white'}`}
                            disabled
                        >
                            Levantar
                        </Button>
                    </div>
                </div>
            </section>

            {/* Real Earnings Today & Week */}
            <section className="grid grid-cols-2 gap-3">
                <div className="bg-white p-4 rounded-3xl border border-gray-200/80 shadow-sm">
                    <div className="text-[11px] text-gray-400 font-extrabold uppercase tracking-wider">Ganho Hoje</div>
                    <div className="text-2xl font-black text-[#101b0d] mt-1">{stats.today.toLocaleString('pt-MZ')} MT</div>
                    <div className="text-xs text-[#0a9e52] font-bold mt-1 flex items-center gap-1">
                        <TrendingUp size={13} /> {stats.tripsToday} {stats.tripsToday === 1 ? 'viagem' : 'viagens'}
                    </div>
                </div>
                <div className="bg-white p-4 rounded-3xl border border-gray-200/80 shadow-sm">
                    <div className="text-[11px] text-gray-400 font-extrabold uppercase tracking-wider">Últimos 7 dias</div>
                    <div className="text-2xl font-black text-[#101b0d] mt-1">{stats.week.toLocaleString('pt-MZ')} MT</div>
                    <div className="text-xs text-gray-500 font-medium mt-1">
                        Total conta: {metrics.totalTrips} corridas
                    </div>
                </div>
            </section>

            {/* Real Level & Performance Widget */}
            <GamificationWidget
                totalTrips={metrics.totalTrips}
                tripsToday={stats.tripsToday}
                earningsToday={stats.today}
                rating={metrics.rating}
                acceptanceRate={metrics.acceptanceRate}
            />

            {/* Completed Trips History */}
            <section className="space-y-3">
                <h2 className="font-extrabold text-[#101b0d] text-base px-1">Viagens concluídas recentes</h2>
                {loading ? (
                    <div className="flex justify-center py-6">
                        <div className="animate-spin w-7 h-7 border-4 border-[#10d772] border-t-transparent rounded-full" />
                    </div>
                ) : recentTrips.length === 0 ? (
                    <div className="rounded-3xl bg-white border border-gray-200/80 p-6 text-center text-sm text-gray-500 font-medium">
                        Ainda não concluiu viagens nesta conta.
                    </div>
                ) : (
                    <div className="space-y-2.5">
                        {recentTrips.map((trip) => {
                            const amount = parseTripMoney(trip.price);
                            const safeAmount = Number.isFinite(amount) && amount > 0 ? amount : 0;
                            const routeTitle = trip.destination_address
                                ? trip.destination_address.split(',')[0]
                                : 'Viagem concluída';
                            return (
                                <article
                                    key={trip.id}
                                    className="flex items-center justify-between gap-3 rounded-2xl bg-white border border-gray-200/75 p-3.5 shadow-sm"
                                >
                                    <div className="min-w-0">
                                        <p className="font-bold text-sm text-[#101b0d] truncate">{routeTitle}</p>
                                        <p className="text-[11px] text-gray-500 truncate mt-0.5">
                                            {trip.origin_address ? `${trip.origin_address.split(',')[0]} · ` : ''}
                                            {new Date(trip.created_at).toLocaleString('pt-MZ')}
                                        </p>
                                    </div>
                                    <span className="font-black text-sm text-[#0a9e52] shrink-0">
                                        {safeAmount.toLocaleString('pt-MZ')} MT
                                    </span>
                                </article>
                            );
                        })}
                    </div>
                )}
            </section>

            {showPaymentNotice && (
                <div className="fixed inset-0 z-[1300] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
                    <section role="dialog" aria-modal="true" aria-labelledby="driver-payment-title" className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl border border-gray-200">
                        <div className="mb-3 flex items-center gap-3 text-amber-700">
                            <AlertTriangle aria-hidden="true" />
                            <h2 id="driver-payment-title" className="text-lg font-extrabold text-[#101b0d]">
                                Movimentos electrónicos em breve
                            </h2>
                        </div>
                        <p className="mb-5 text-sm leading-relaxed text-gray-600">
                            Carregamentos e levantamentos serão activados apenas após validação segura no servidor. As viagens actuais funcionam em Dinheiro directo.
                        </p>
                        <Button className="w-full bg-[#101b0d] text-white rounded-2xl h-11 font-bold" onClick={() => setShowPaymentNotice(false)}>
                            Entendido
                        </Button>
                    </section>
                </div>
            )}
        </div>
    );
}
