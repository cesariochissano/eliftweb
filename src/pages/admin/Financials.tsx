import { useEffect, useMemo, useState } from 'react';
import {
    Activity,
    AlertTriangle,
    ArrowDownRight,
    ArrowUpRight,
    Download,
    PieChart,
    TrendingUp,
} from 'lucide-react';
import { Button } from '../../components/ui/button';
import { InlineFeedbackBanner } from '../../components/ui/confirm-dialog';
import { supabase } from '../../lib/supabase';
import { formatMzn, isTripWithinPeriod } from '../../services/fleet-core';
import { formatSupabaseError } from '../../services/trip-dispatch-core';
import { parseTripMoney } from '../../services/trip-request.validation';
import type { FinancialPeriodFilter } from '../../types/fleet';

interface AdminTripRow {
    id: string;
    price: number | string | null;
    status: string;
    created_at: string;
    completed_at: string | null;
}

interface AdminTxRow {
    id: string;
    amount: number | string;
    type: string;
    description: string | null;
    created_at: string;
    driverName: string;
}

interface NegativeWalletSummary {
    count: number;
    totalDebt: number;
}

const PERIOD_OPTIONS: Array<{ id: FinancialPeriodFilter; label: string }> = [
    { id: 'today', label: 'Hoje' },
    { id: '7d', label: '7 Dias' },
    { id: '30d', label: '30 Dias' },
    { id: 'all', label: 'Tudo' },
];

export default function AdminFinancials() {
    const [period, setPeriod] = useState<FinancialPeriodFilter>('30d');
    const [trips, setTrips] = useState<AdminTripRow[]>([]);
    const [transactions, setTransactions] = useState<AdminTxRow[]>([]);
    const [negativeWallets, setNegativeWallets] = useState<NegativeWalletSummary>({ count: 0, totalDebt: 0 });
    const [loading, setLoading] = useState(true);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

    useEffect(() => {
        let active = true;
        const load = async () => {
            setLoading(true);
            try {
                const [tripsRes, txRes, walletsRes] = await Promise.all([
                    supabase
                        .from('trips')
                        .select('id, price, status, created_at, completed_at')
                        .eq('status', 'COMPLETED')
                        .order('created_at', { ascending: false })
                        .limit(1000),
                    supabase
                        .from('transactions')
                        .select('id, driver_id, amount, type, description, created_at')
                        .order('created_at', { ascending: false })
                        .limit(500),
                    supabase.from('driver_wallets').select('balance').lt('balance', 0),
                ]);

                if (!active) return;

                if (tripsRes.error) throw tripsRes.error;
                if (txRes.error) throw txRes.error;

                const rawTx = (txRes.data ?? []) as Array<Record<string, unknown>>;
                const driverIds = Array.from(
                    new Set(
                        rawTx
                            .map((r) => (typeof r.driver_id === 'string' ? r.driver_id : null))
                            .filter((id): id is string => Boolean(id))
                    )
                );
                const profileMap = new Map<string, string>();
                if (driverIds.length > 0) {
                    const { data: profilesData } = await supabase
                        .from('profiles')
                        .select('id, first_name, last_name')
                        .in('id', driverIds);
                    for (const p of (profilesData ?? []) as Array<{
                        id: string;
                        first_name: string | null;
                        last_name: string | null;
                    }>) {
                        const fullName = [p.first_name, p.last_name].filter(Boolean).join(' ').trim();
                        if (fullName) profileMap.set(p.id, fullName);
                    }
                }

                const mappedTx: AdminTxRow[] = rawTx.map((row) => {
                    const driverId = typeof row.driver_id === 'string' ? row.driver_id : '';
                    return {
                        id: String(row.id),
                        amount: (row.amount ?? 0) as number | string,
                        type: String(row.type ?? 'CREDIT'),
                        description: typeof row.description === 'string' ? row.description : null,
                        created_at: String(row.created_at ?? ''),
                        driverName: profileMap.get(driverId) || 'Motorista eLift',
                    };
                });

                const negRows = (walletsRes.data ?? []) as Array<{ balance: number | string | null }>;
                const totalDebt = negRows.reduce((acc, w) => {
                    const val = parseTripMoney(w.balance);
                    return acc + (Number.isFinite(val) && val < 0 ? Math.abs(val) : 0);
                }, 0);

                setTrips((tripsRes.data ?? []) as AdminTripRow[]);
                setTransactions(mappedTx);
                setNegativeWallets({ count: negRows.length, totalDebt: Math.round(totalDebt) });
            } catch (err) {
                if (active) {
                    setFeedback({
                        type: 'error',
                        text: formatSupabaseError(err, 'Erro ao processar dados financeiros globais.'),
                    });
                }
            } finally {
                if (active) setLoading(false);
            }
        };

        void load();
        return () => {
            active = false;
        };
    }, []);

    const stats = useMemo(() => {
        const periodTrips = trips.filter((t) => isTripWithinPeriod(t, period));
        const totalGross = periodTrips.reduce((acc, t) => {
            const val = parseTripMoney(t.price);
            return acc + (Number.isFinite(val) && val > 0 ? val : 0);
        }, 0);

        const periodTx = transactions.filter((tx) =>
            isTripWithinPeriod({ created_at: tx.created_at, completed_at: null }, period)
        );
        const totalPlatformProfit = Math.abs(
            periodTx
                .filter((tx) => tx.type === 'DEBIT')
                .reduce((acc, tx) => {
                    const val = parseTripMoney(tx.amount);
                    return acc + (Number.isFinite(val) ? val : 0);
                }, 0)
        );

        const netDriversAndFleets = Math.max(0, totalGross - totalPlatformProfit);
        const platformSharePct =
            totalGross > 0 ? Number(((totalPlatformProfit / totalGross) * 100).toFixed(1)) : 0;

        return {
            tripCount: periodTrips.length,
            totalGross: Math.round(totalGross),
            totalPlatformProfit: Math.round(totalPlatformProfit),
            netDriversAndFleets: Math.round(netDriversAndFleets),
            platformSharePct,
            periodTx,
            visibleTx: periodTx.slice(0, 20),
        };
    }, [trips, transactions, period]);

    const handleExportCsv = () => {
        const headers = ['Data', 'Entidade', 'Tipo', 'Descrição', 'Valor (MT)'];
        const lines = stats.periodTx.map((tx) => {
            const val = parseTripMoney(tx.amount);
            return [
                new Date(tx.created_at).toISOString(),
                tx.driverName,
                tx.type,
                tx.description || 'Movimento',
                Number.isFinite(val) ? val : 0,
            ]
                .map((c) => `"${String(c).replace(/"/g, '""')}"`)
                .join(',');
        });
        const csv = [headers.join(','), ...lines].join('\n');
        const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `elift-admin-financeiro-${period}.csv`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        setFeedback({ type: 'ok', text: 'Relatório financeiro CSV exportado.' });
    };

    return (
        <div className="space-y-6">
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-black text-[#101b0d] tracking-tight">Financeiro Global</h1>
                    <p className="text-sm text-gray-500">
                        Volume bruto de viagens concluídas em MT, comissões registadas e carteiras em aberto.
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1 bg-white border border-gray-200/80 rounded-full p-1">
                        {PERIOD_OPTIONS.map((opt) => (
                            <button
                                key={opt.id}
                                type="button"
                                onClick={() => setPeriod(opt.id)}
                                className={`px-3 py-1.5 rounded-full text-xs font-extrabold transition-all ${
                                    period === opt.id ? 'bg-[#101b0d] text-white' : 'text-gray-600'
                                }`}
                            >
                                {opt.label}
                            </button>
                        ))}
                    </div>
                    <Button
                        type="button"
                        size="sm"
                        onClick={handleExportCsv}
                        className="h-10 rounded-full bg-[#101b0d] hover:bg-black text-white font-extrabold text-xs px-4"
                    >
                        <Download size={14} className="mr-1.5 text-[#10d772]" /> Exportar CSV
                    </Button>
                </div>
            </header>

            <InlineFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

            {/* 4 Real KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white p-5 rounded-3xl border border-gray-200/80 shadow-sm">
                    <div className="text-gray-500 text-[10px] font-extrabold uppercase tracking-wider mb-1">
                        Volume Bruto ({stats.tripCount} vgs)
                    </div>
                    <div className="text-2xl font-black text-[#101b0d] tabular-nums">{formatMzn(stats.totalGross)}</div>
                    <div className="text-xs text-gray-500 mt-1.5">Soma real de corridas concluídas</div>
                </div>

                <div className="bg-[#101b0d] text-white p-5 rounded-3xl shadow-xl">
                    <div className="text-gray-400 text-[10px] font-extrabold uppercase tracking-wider mb-1">
                        Comissões Registadas (DEBIT)
                    </div>
                    <div className="text-2xl font-black text-[#10d772] tabular-nums">
                        {formatMzn(stats.totalPlatformProfit)}
                    </div>
                    <div className="flex items-center gap-1 text-[#10d772] text-xs font-bold mt-1.5">
                        <TrendingUp size={13} /> {stats.platformSharePct}% sobre o bruto do período
                    </div>
                </div>

                <div className="bg-white p-5 rounded-3xl border border-gray-200/80 shadow-sm">
                    <div className="text-gray-500 text-[10px] font-extrabold uppercase tracking-wider mb-1">
                        Líquido Motoristas / Frotas
                    </div>
                    <div className="text-2xl font-black text-[#101b0d] tabular-nums">
                        {formatMzn(stats.netDriversAndFleets)}
                    </div>
                    <div className="text-xs text-gray-500 mt-1.5">Bruto menos débitos registados</div>
                </div>

                <div className="bg-white p-5 rounded-3xl border border-gray-200/80 shadow-sm">
                    <div className="text-gray-500 text-[10px] font-extrabold uppercase tracking-wider mb-1">
                        Carteiras em Dívida
                    </div>
                    <div className="text-2xl font-black text-amber-600 tabular-nums">
                        {formatMzn(negativeWallets.totalDebt)}
                    </div>
                    <div className="text-xs text-gray-500 mt-1.5">
                        {negativeWallets.count} {negativeWallets.count === 1 ? 'motorista com saldo negativo' : 'motoristas com saldo negativo'}
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Recent Transactions */}
                <div className="lg:col-span-2 space-y-3">
                    <h2 className="text-base font-extrabold text-[#101b0d] flex items-center gap-2">
                        <Activity className="text-[#0a9e52]" size={18} /> Movimentos Recentes ({stats.visibleTx.length})
                    </h2>

                    <div className="bg-white rounded-3xl border border-gray-200/80 shadow-sm overflow-hidden">
                        {loading ? (
                            <div className="p-12 text-center text-sm text-gray-400">A carregar movimentos…</div>
                        ) : stats.visibleTx.length === 0 ? (
                            <div className="p-12 text-center text-sm text-gray-500">
                                Sem transacções registadas no período seleccionado.
                            </div>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left">
                                    <thead className="bg-[#f7f8f6] border-b border-gray-100 text-[10px] font-extrabold text-gray-500 uppercase tracking-wider">
                                        <tr>
                                            <th className="p-4">Data</th>
                                            <th className="p-4">Entidade</th>
                                            <th className="p-4">Tipo</th>
                                            <th className="p-4 text-right">Valor</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100 text-sm">
                                        {stats.visibleTx.map((tx) => {
                                            const val = parseTripMoney(tx.amount);
                                            const safeVal = Number.isFinite(val) ? val : 0;
                                            const isCredit = tx.type === 'CREDIT';
                                            return (
                                                <tr key={tx.id} className="hover:bg-[#f7f8f6]/60">
                                                    <td className="p-4 text-xs text-gray-500">
                                                        {new Date(tx.created_at).toLocaleDateString('pt-MZ')}
                                                    </td>
                                                    <td className="p-4">
                                                        <div className="text-xs font-extrabold text-[#101b0d]">
                                                            {tx.driverName}
                                                        </div>
                                                        <div className="text-[11px] text-gray-400">
                                                            {tx.description || tx.id.slice(0, 8)}
                                                        </div>
                                                    </td>
                                                    <td className="p-4">
                                                        <span
                                                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                                                                isCredit
                                                                    ? 'bg-[#10d772]/15 text-[#0a9e52]'
                                                                    : 'bg-red-50 text-red-700'
                                                            }`}
                                                        >
                                                            {tx.type}
                                                        </span>
                                                    </td>
                                                    <td
                                                        className={`p-4 text-right font-black tabular-nums ${
                                                            safeVal < 0 ? 'text-red-600' : 'text-[#0a9e52]'
                                                        }`}
                                                    >
                                                        {safeVal > 0 ? '+' : ''}
                                                        {formatMzn(safeVal)}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>

                {/* Real Operational Financial Notes */}
                <div className="space-y-3">
                    <h2 className="text-base font-extrabold text-[#101b0d] flex items-center gap-2">
                        <PieChart className="text-[#0a9e52]" size={18} /> Estado de Carteiras
                    </h2>

                    <div className="bg-white rounded-3xl border border-gray-200/80 p-5 shadow-sm space-y-4">
                        <div className="bg-[#f7f8f6] rounded-2xl p-4 space-y-1">
                            <p className="text-xs font-extrabold text-[#101b0d] flex items-center gap-1.5">
                                <ArrowUpRight size={14} className="text-[#0a9e52]" /> Operação actual: Dinheiro (CASH)
                            </p>
                            <p className="text-xs text-gray-600 leading-relaxed">
                                Os totais de volume bruto são calculados directamente a partir das viagens concluídas e comissões registadas no período seleccionado.
                            </p>
                        </div>

                        {negativeWallets.count > 0 ? (
                            <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex gap-3">
                                <AlertTriangle className="text-amber-600 shrink-0" size={19} />
                                <div>
                                    <p className="text-xs font-extrabold text-amber-900">
                                        {negativeWallets.count} carteira(s) com saldo devedor
                                    </p>
                                    <p className="text-[11px] text-amber-800 mt-0.5">
                                        Total acumulado por regularizar: {formatMzn(negativeWallets.totalDebt)}.
                                    </p>
                                </div>
                            </div>
                        ) : (
                            <div className="p-4 bg-[#10d772]/10 border border-[#10d772]/30 rounded-2xl flex gap-3">
                                <ArrowDownRight className="text-[#0a9e52] shrink-0" size={19} />
                                <p className="text-xs font-bold text-[#101b0d]">
                                    Nenhuma carteira de motorista com saldo negativo neste momento.
                                </p>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
