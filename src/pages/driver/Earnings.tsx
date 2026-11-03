import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeft, Info, TrendingUp, Wallet } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/button';
import { supabase } from '../../lib/supabase';

interface CompletedTrip {
    id: string;
    price: number | string | null;
    created_at: string;
}

export default function DriverEarnings() {
    const navigate = useNavigate();
    const [loading, setLoading] = useState(true);
    const [walletBalance, setWalletBalance] = useState<number | null>(null);
    const [walletError, setWalletError] = useState(false);
    const [stats, setStats] = useState({ today: 0, week: 0, tripsToday: 0 });
    const [recentTrips, setRecentTrips] = useState<CompletedTrip[]>([]);
    const [showPaymentNotice, setShowPaymentNotice] = useState(false);

    useEffect(() => {
        let active = true;

        const fetchData = async () => {
            try {
                const { data: { user } } = await supabase.auth.getUser();
                if (!user) return;

                const [walletResult, tripsResult] = await Promise.all([
                    supabase
                        .from('driver_wallets')
                        .select('balance')
                        .eq('driver_id', user.id)
                        .maybeSingle(),
                    supabase
                        .from('trips')
                        .select('id, price, created_at')
                        .eq('driver_id', user.id)
                        .eq('status', 'COMPLETED')
                        .order('created_at', { ascending: false })
                ]);

                if (!active) return;
                if (walletResult.error) {
                    setWalletError(true);
                } else {
                    setWalletBalance(walletResult.data?.balance ?? 0);
                }

                if (tripsResult.error) throw tripsResult.error;
                const trips = (tripsResult.data ?? []) as CompletedTrip[];
                const dayStart = new Date();
                dayStart.setHours(0, 0, 0, 0);
                const weekStart = new Date();
                weekStart.setDate(weekStart.getDate() - 6);
                weekStart.setHours(0, 0, 0, 0);

                let today = 0;
                let week = 0;
                let tripsToday = 0;
                for (const trip of trips) {
                    const price = Number(String(trip.price ?? 0).replace(/[^\d.-]/g, '')) || 0;
                    const date = new Date(trip.created_at);
                    if (date >= dayStart) {
                        today += price;
                        tripsToday += 1;
                    }
                    if (date >= weekStart) week += price;
                }

                setStats({ today, week, tripsToday });
                setRecentTrips(trips.slice(0, 10));
            } catch (error) {
                console.error('Falha ao carregar ganhos do motorista:', error);
            } finally {
                if (active) setLoading(false);
            }
        };

        void fetchData();
        return () => { active = false; };
    }, []);

    const isNegative = (walletBalance ?? 0) < 0;

    return (
        <div className="min-h-screen bg-gray-50 flex flex-col font-sans">
            <header className="bg-white p-4 pt-safe shadow-sm flex items-center gap-4 sticky top-0 z-10">
                <Button variant="ghost" size="icon" onClick={() => navigate(-1)}>
                    <ArrowLeft size={24} />
                </Button>
                <h1 className="text-xl font-bold">Ganhos & Carteira</h1>
            </header>

            <main className="flex-1 p-4 pb-safe space-y-6">
                <section className={`rounded-3xl p-6 text-white shadow-xl relative overflow-hidden ${isNegative ? 'bg-red-600' : 'bg-[#101b0d]'}`}>
                    <div className="absolute top-0 right-0 p-8 opacity-10"><Wallet size={120} /></div>
                    <div className="relative z-10">
                        <div className="flex items-center gap-2 mb-2">
                            <span className="text-white/80 font-medium text-sm uppercase tracking-wider">Saldo da Carteira</span>
                            <Info size={14} className="text-white/50" />
                        </div>
                        <div className="text-4xl font-black mb-6 flex items-baseline gap-1">
                            {walletBalance === null
                                ? '—'
                                : walletBalance.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })}
                            <span className="text-lg font-medium opacity-70">MT</span>
                        </div>
                        {walletError && (
                            <p role="alert" className="mb-4 text-sm text-white">
                                Não foi possível consultar o saldo. Tente novamente mais tarde.
                            </p>
                        )}
                        {isNegative && (
                            <div className="bg-white/20 backdrop-blur-md rounded-xl p-3 mb-4 flex items-start gap-3">
                                <AlertTriangle size={24} className="text-yellow-300 shrink-0" />
                                <p className="text-sm text-white/90">
                                    O saldo está negativo. Os pagamentos de carteira estão temporariamente indisponíveis.
                                </p>
                            </div>
                        )}
                        <div className="flex gap-3">
                            <Button className="flex-1 bg-[#3ae012] text-black hover:bg-[#32c910] font-bold border-0" onClick={() => setShowPaymentNotice(true)}>
                                {isNegative ? 'Pagar Dívida' : 'Adicionar Fundos'}
                            </Button>
                            <Button variant="outline" className="flex-1 border-white/20 text-white hover:bg-white/10 hover:text-white font-bold" disabled>
                                Levantar
                            </Button>
                        </div>
                    </div>
                </section>

                <section className="grid grid-cols-2 gap-4">
                    <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm">
                        <div className="text-xs text-gray-500 font-bold uppercase mb-1">Ganho Hoje</div>
                        <div className="text-2xl font-black text-gray-900">{stats.today.toLocaleString('pt-MZ')} MT</div>
                        <div className="text-xs text-green-600 font-medium mt-1 flex items-center gap-1">
                            <TrendingUp size={12} /> {stats.tripsToday} viagens
                        </div>
                    </div>
                    <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm">
                        <div className="text-xs text-gray-500 font-bold uppercase mb-1">Últimos 7 dias</div>
                        <div className="text-2xl font-black text-gray-900">{stats.week.toLocaleString('pt-MZ')} MT</div>
                    </div>
                </section>

                <section>
                    <h2 className="font-bold text-gray-900 mb-4 px-1 text-lg">Viagens concluídas</h2>
                    {loading ? (
                        <div className="flex justify-center py-8"><div className="animate-spin w-8 h-8 border-4 border-[#3ae012] border-t-transparent rounded-full" /></div>
                    ) : recentTrips.length === 0 ? (
                        <p className="rounded-2xl bg-white p-6 text-center text-sm text-gray-500">Ainda não há viagens concluídas.</p>
                    ) : (
                        <div className="space-y-3">
                            {recentTrips.map((trip) => (
                                <article key={trip.id} className="flex items-center justify-between rounded-2xl bg-white p-4 shadow-sm">
                                    <div>
                                        <p className="font-bold text-gray-900">Viagem concluída</p>
                                        <p className="text-xs text-gray-400">
                                            {new Date(trip.created_at).toLocaleString('pt-MZ')} · {trip.id.slice(0, 6)}
                                        </p>
                                    </div>
                                    <span className="font-bold text-gray-900">
                                        {Number(String(trip.price ?? 0).replace(/[^\d.-]/g, '') || 0).toLocaleString('pt-MZ')} MT
                                    </span>
                                </article>
                            ))}
                        </div>
                    )}
                </section>
            </main>

            {showPaymentNotice && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
                    <section role="dialog" aria-modal="true" aria-labelledby="driver-payment-title" className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
                        <div className="mb-4 flex items-center gap-3 text-amber-700">
                            <AlertTriangle aria-hidden="true" />
                            <h2 id="driver-payment-title" className="text-xl font-bold text-gray-900">Carregamentos temporariamente indisponíveis</h2>
                        </div>
                        <p className="mb-6 text-sm leading-relaxed text-gray-600">
                            O pagamento só será activado após confirmação segura no servidor. Nenhum valor foi cobrado ou adicionado à carteira.
                        </p>
                        <Button className="w-full" onClick={() => setShowPaymentNotice(false)}>Fechar</Button>
                    </section>
                </div>
            )}
        </div>
    );
}
