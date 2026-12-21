import React, { useMemo, useState } from 'react';
import {
    ArrowDownRight,
    ArrowUpRight,
    Banknote,
    CheckCircle2,
    DollarSign,
    Download,
    Plus,
    Settings,
    ShieldCheck,
    Trash2,
    TrendingUp,
    User,
    Wrench,
    X,
} from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import {
    buildFleetFinancialCsv,
    computeFleetFinancialSummary,
    formatMzn,
    getDriverFullName,
} from '../../../services/fleet-core';
import { FleetService } from '../../../services/fleet.service';
import type {
    FinancialPeriodFilter,
    FleetAssignmentRecord,
    FleetDriverRow,
    FleetMaintenanceRecord,
    FleetRecord,
    FleetSettlementRecord,
    FleetTransactionRecord,
    FleetTripRecord,
    FleetVehicleRecord,
    SettlementDirection,
    SettlementMethod,
} from '../../../types/fleet';
import { FleetConfirmDialog, FleetFeedbackBanner } from './FleetConfirmDialog';

interface FinancialsPanelProps {
    fleet: FleetRecord;
    drivers: FleetDriverRow[];
    vehicles: FleetVehicleRecord[];
    assignments: FleetAssignmentRecord[];
    trips: FleetTripRecord[];
    transactions: FleetTransactionRecord[];
    maintenance: FleetMaintenanceRecord[];
    settlements: FleetSettlementRecord[];
    onFleetUpdated: (fleet: FleetRecord) => void;
    onRefresh: () => Promise<void> | void;
}

const PERIOD_LABELS: Array<{ id: FinancialPeriodFilter; label: string }> = [
    { id: 'today', label: 'Hoje' },
    { id: '7d', label: '7 Dias' },
    { id: '30d', label: '30 Dias' },
    { id: 'all', label: 'Tudo' },
];

const METHOD_LABEL: Record<SettlementMethod, string> = {
    CASH: 'Dinheiro',
    MPESA: 'M-Pesa',
    EMOLA: 'e-Mola',
    BANK_TRANSFER: 'Transferência',
    OTHER: 'Outro',
};

export default function FinancialsPanel({
    fleet,
    drivers,
    vehicles,
    assignments,
    trips,
    transactions,
    maintenance,
    settlements,
    onFleetUpdated,
    onRefresh,
}: FinancialsPanelProps) {
    const [period, setPeriod] = useState<FinancialPeriodFilter>('30d');
    const [commRate, setCommRate] = useState<string>(String(fleet.owner_commission_rate ?? 10));
    const [savingRate, setSavingRate] = useState(false);
    const [showAllTx, setShowAllTx] = useState(false);
    const [settlementModalOpen, setSettlementModalOpen] = useState(false);
    const [settlementDriverId, setSettlementDriverId] = useState('');
    const [settlementDirection, setSettlementDirection] = useState<SettlementDirection>('FLEET_TO_DRIVER');
    const [settlementAmount, setSettlementAmount] = useState('');
    const [settlementMethod, setSettlementMethod] = useState<SettlementMethod>('CASH');
    const [settlementRef, setSettlementRef] = useState('');
    const [settlementNotes, setSettlementNotes] = useState('');
    const [savingSettlement, setSavingSettlement] = useState(false);
    const [deletingSettlement, setDeletingSettlement] = useState<FleetSettlementRecord | null>(null);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
    const [settlementModalError, setSettlementModalError] = useState<string | null>(null);

    const summary = useMemo(
        () =>
            computeFleetFinancialSummary({
                fleet,
                drivers,
                vehicles,
                assignments,
                trips,
                maintenance,
                settlements,
                period,
            }),
        [fleet, drivers, vehicles, assignments, trips, maintenance, settlements, period]
    );

    const driverNameMap = useMemo(() => {
        const m = new Map<string, string>();
        for (const d of drivers) m.set(d.id, getDriverFullName(d));
        return m;
    }, [drivers]);

    const handleUpdateRate = async () => {
        const numericRate = Number(commRate);
        if (!Number.isFinite(numericRate) || numericRate < 0 || numericRate > 60) {
            setFeedback({ type: 'error', text: 'Indique uma taxa válida entre 0% e 60%.' });
            return;
        }
        setSavingRate(true);
        setFeedback(null);
        try {
            const updated = await FleetService.updateFleetSettings(fleet.id, {
                owner_commission_rate: numericRate,
            });
            onFleetUpdated(updated);
            setFeedback({ type: 'ok', text: `Taxa da frota actualizada para ${numericRate}%.` });
        } catch (err) {
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Não foi possível guardar a comissão.',
            });
        } finally {
            setSavingRate(false);
        }
    };

    const handleExportCsv = () => {
        const csv = buildFleetFinancialCsv(summary);
        const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `elift-frota-${fleet.name.toLowerCase().replace(/[^a-z0-9]+/gi, '-')}-${period}.csv`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        setFeedback({ type: 'ok', text: 'Relatório CSV exportado com sucesso.' });
    };

    const handleRecordSettlement = async (e: React.FormEvent) => {
        e.preventDefault();
        const amount = Number(settlementAmount);
        if (!settlementDriverId || !Number.isFinite(amount) || amount <= 0) {
            const msg = 'Seleccione o motorista e indique um valor superior a 0 MT.';
            setSettlementModalError(msg);
            setFeedback({ type: 'error', text: msg });
            return;
        }
        setSavingSettlement(true);
        setFeedback(null);
        setSettlementModalError(null);
        try {
            await FleetService.recordSettlement(fleet.id, {
                driver_id: settlementDriverId,
                direction: settlementDirection,
                amount_mzn: amount,
                payment_method: settlementMethod,
                reference: settlementRef,
                notes: settlementNotes,
            });
            setSettlementModalOpen(false);
            setSettlementModalError(null);
            setSettlementAmount('');
            setSettlementRef('');
            setSettlementNotes('');
            setFeedback({ type: 'ok', text: 'Acerto financeiro registado no histórico da frota.' });
            await onRefresh();
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'Erro ao registar acerto.';
            setSettlementModalError(msg);
            setFeedback({
                type: 'error',
                text: msg,
            });
        } finally {
            setSavingSettlement(false);
        }
    };

    const handleConfirmDeleteSettlement = async () => {
        if (!deletingSettlement) return;
        setSavingSettlement(true);
        setFeedback(null);
        try {
            await FleetService.deleteSettlement(deletingSettlement.id);
            setDeletingSettlement(null);
            setFeedback({ type: 'ok', text: 'Registo de acerto eliminado.' });
            await onRefresh();
        } catch (err) {
            setDeletingSettlement(null);
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Erro ao remover registo.',
            });
        } finally {
            setSavingSettlement(false);
        }
    };

    const visibleTransactions = showAllTx ? transactions : transactions.slice(0, 6);

    return (
        <div className="space-y-6">
            <FleetFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

            {/* Period Filter & Export Row */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {PERIOD_LABELS.map((p) => (
                        <button
                            key={p.id}
                            type="button"
                            onClick={() => setPeriod(p.id)}
                            className={`px-4 py-2 rounded-full text-xs font-extrabold whitespace-nowrap transition-all ${
                                period === p.id
                                    ? 'bg-[#101b0d] text-white'
                                    : 'bg-white border border-gray-200/80 text-gray-600'
                            }`}
                        >
                            {p.label}
                        </button>
                    ))}
                </div>

                <div className="flex items-center gap-2">
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                            setSettlementDriverId(drivers[0]?.id ?? '');
                            setSettlementModalError(null);
                            setSettlementModalOpen(true);
                        }}
                        disabled={drivers.length === 0}
                        className="h-10 rounded-full border-gray-200 bg-white font-extrabold text-xs px-4"
                    >
                        <Plus size={15} className="mr-1 text-[#0a9e52]" /> Registar Acerto
                    </Button>
                    <Button
                        type="button"
                        size="sm"
                        onClick={handleExportCsv}
                        className="h-10 rounded-full bg-[#101b0d] hover:bg-black text-white font-extrabold text-xs px-4"
                    >
                        <Download size={15} className="mr-1.5 text-[#10d772]" /> Exportar CSV
                    </Button>
                </div>
            </div>

            {/* 4 Financial KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white p-5 rounded-3xl border border-gray-200/80 shadow-sm">
                    <div className="flex justify-between items-start mb-3">
                        <div className="w-10 h-10 bg-[#f7f8f6] rounded-2xl flex items-center justify-center text-[#101b0d]">
                            <TrendingUp size={19} />
                        </div>
                        <span className="text-[10px] font-extrabold text-gray-500 bg-[#f7f8f6] px-2.5 py-1 rounded-full">
                            BRUTO ({summary.tripCount} vgs)
                        </span>
                    </div>
                    <div className="text-2xl font-black text-[#101b0d] tabular-nums">{formatMzn(summary.totalGross)}</div>
                    <div className="text-xs text-gray-500 mt-1">Volume total concluído no período</div>
                </div>

                <div className="bg-white p-5 rounded-3xl border border-gray-200/80 shadow-sm">
                    <div className="flex justify-between items-start mb-3">
                        <div className="w-10 h-10 bg-red-50 rounded-2xl flex items-center justify-center text-red-600">
                            <ShieldCheck size={19} />
                        </div>
                        <span className="text-[10px] font-extrabold text-red-600 bg-red-50 px-2.5 py-1 rounded-full">
                            PLATAFORMA ({summary.totalGross > 0 ? Math.round((summary.platformTake / summary.totalGross) * 100) : 18}%)
                        </span>
                    </div>
                    <div className="text-2xl font-black text-[#101b0d] tabular-nums">{formatMzn(summary.platformTake)}</div>
                    <div className="text-xs text-gray-500 mt-1">Taxa de serviço eLift calculada</div>
                </div>

                <div className="bg-[#101b0d] p-5 rounded-3xl shadow-xl text-white">
                    <div className="flex justify-between items-start mb-3">
                        <div className="w-10 h-10 bg-[#10d772]/20 rounded-2xl flex items-center justify-center text-[#10d772]">
                            <DollarSign size={19} />
                        </div>
                        <span className="text-[10px] font-extrabold text-[#10d772] bg-white/10 px-2.5 py-1 rounded-full">
                            LUCRO FROTA
                        </span>
                    </div>
                    <div className="text-2xl font-black text-[#10d772] tabular-nums">{formatMzn(summary.fleetTake)}</div>
                    <div className="text-xs text-gray-400 mt-1">
                        Após manutenção ({formatMzn(summary.maintenanceCost)}):{' '}
                        <strong className="text-white tabular-nums">{formatMzn(summary.netAfterMaintenance)}</strong>
                    </div>
                </div>

                <div className="bg-white p-5 rounded-3xl border border-gray-200/80 shadow-sm">
                    <div className="flex justify-between items-start mb-3">
                        <div className="w-10 h-10 bg-[#10d772]/15 rounded-2xl flex items-center justify-center text-[#0a9e52]">
                            <User size={19} />
                        </div>
                        <span className="text-[10px] font-extrabold text-[#0a9e52] bg-[#10d772]/15 px-2.5 py-1 rounded-full">
                            MOTORISTAS
                        </span>
                    </div>
                    <div className="text-2xl font-black text-[#101b0d] tabular-nums">{formatMzn(summary.driverTake)}</div>
                    <div className="text-xs text-gray-500 mt-1">
                        {fleet.type === 'CORPORATE'
                            ? 'Regime corporativo: 0 MT (salário externo)'
                            : `Retenção frota de ${fleet.owner_commission_rate}% aplicada`}
                    </div>
                </div>
            </div>

            {/* Per-driver breakdown */}
            <div className="bg-white rounded-3xl border border-gray-200/80 shadow-sm overflow-hidden">
                <div className="p-5 border-b border-gray-100 flex items-center justify-between gap-2">
                    <div>
                        <h3 className="font-extrabold text-base text-[#101b0d]">Apuramento por Motorista</h3>
                        <p className="text-xs text-gray-500">
                            Divisão contabilística real por condutor e acertos manuais acumulados.
                        </p>
                    </div>
                </div>
                {summary.byDriver.length === 0 ? (
                    <div className="p-8 text-center text-sm text-gray-500">
                        Sem motoristas vinculados ou viagens no período seleccionado.
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left">
                            <thead className="bg-[#f7f8f6] text-[11px] uppercase tracking-wider text-gray-500 font-extrabold border-b border-gray-100">
                                <tr>
                                    <th className="px-5 py-3">Motorista</th>
                                    <th className="px-4 py-3 text-center">Viagens</th>
                                    <th className="px-4 py-3 text-right">Bruto</th>
                                    <th className="px-4 py-3 text-right">Parte Frota</th>
                                    <th className="px-4 py-3 text-right">Parte Condutor</th>
                                    <th className="px-5 py-3 text-right">Acertos Registados</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100 text-sm">
                                {summary.byDriver.map((d) => (
                                    <tr key={d.driverId} className="hover:bg-[#f7f8f6]/60">
                                        <td className="px-5 py-3 font-bold text-[#101b0d]">{d.driverName}</td>
                                        <td className="px-4 py-3 text-center tabular-nums font-bold">{d.tripsCount}</td>
                                        <td className="px-4 py-3 text-right tabular-nums font-bold">
                                            {formatMzn(d.grossMzn)}
                                        </td>
                                        <td className="px-4 py-3 text-right tabular-nums font-extrabold text-[#0a9e52]">
                                            {formatMzn(d.fleetTakeMzn)}
                                        </td>
                                        <td className="px-4 py-3 text-right tabular-nums font-bold text-gray-700">
                                            {formatMzn(d.driverTakeMzn)}
                                        </td>
                                        <td className="px-5 py-3 text-right tabular-nums text-xs">
                                            {d.settledToDriverMzn > 0 || d.settledFromDriverMzn > 0 ? (
                                                <div className="font-bold">
                                                    {d.settledToDriverMzn > 0 && (
                                                        <span className="text-[#0a9e52] block">
                                                            Pago: {formatMzn(d.settledToDriverMzn)}
                                                        </span>
                                                    )}
                                                    {d.settledFromDriverMzn > 0 && (
                                                        <span className="text-[#101b0d] block">
                                                            Recebido: {formatMzn(d.settledFromDriverMzn)}
                                                        </span>
                                                    )}
                                                </div>
                                            ) : (
                                                <span className="text-gray-400">—</span>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                {/* Settlements + Platform Transactions */}
                <div className="lg:col-span-2 space-y-5">
                    <div className="bg-white rounded-3xl border border-gray-200/80 shadow-sm overflow-hidden">
                        <div className="p-5 border-b border-gray-100 flex items-center justify-between gap-2">
                            <div>
                                <h3 className="font-extrabold text-base text-[#101b0d]">Acertos &amp; Repasses Manuais</h3>
                                <p className="text-xs text-gray-500">
                                    Controlo de acertos em dinheiro, M-Pesa, e-Mola ou transferência com motoristas.
                                </p>
                            </div>
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={drivers.length === 0}
                                onClick={() => {
                                    setSettlementDriverId(drivers[0]?.id ?? '');
                                    setSettlementModalOpen(true);
                                }}
                                className="rounded-full text-xs font-extrabold"
                            >
                                + Registar
                            </Button>
                        </div>
                        <div className="divide-y divide-gray-100">
                            {settlements.length === 0 ? (
                                <div className="p-8 text-center text-sm text-gray-500">
                                    Ainda não existem acertos registados.
                                </div>
                            ) : (
                                settlements.map((s) => (
                                    <div key={s.id} className="p-4 flex items-center justify-between gap-3">
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div
                                                className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                                                    s.direction === 'DRIVER_TO_FLEET'
                                                        ? 'bg-[#10d772]/15 text-[#0a9e52]'
                                                        : 'bg-[#101b0d] text-white'
                                                }`}
                                            >
                                                <Banknote size={18} />
                                            </div>
                                            <div className="min-w-0">
                                                <p className="font-extrabold text-sm text-[#101b0d] truncate">
                                                    {driverNameMap.get(s.driver_id) || 'Motorista'} ·{' '}
                                                    {s.direction === 'DRIVER_TO_FLEET'
                                                        ? 'Motorista entregou à frota'
                                                        : 'Frota pagou ao motorista'}
                                                </p>
                                                <p className="text-xs text-gray-500">
                                                    {METHOD_LABEL[s.payment_method]} ·{' '}
                                                    {new Date(s.settled_at).toLocaleDateString('pt-MZ')}
                                                    {s.reference ? ` · Ref: ${s.reference}` : ''}
                                                </p>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0">
                                            <span className="font-black text-sm text-[#101b0d] tabular-nums">
                                                {formatMzn(s.amount_mzn)}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => setDeletingSettlement(s)}
                                                aria-label="Eliminar acerto"
                                                className="w-8 h-8 rounded-full bg-red-50 text-red-600 hover:bg-red-100 flex items-center justify-center"
                                            >
                                                <Trash2 size={14} />
                                            </button>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>

                    <div className="bg-white rounded-3xl border border-gray-200/80 shadow-sm overflow-hidden">
                        <div className="p-5 border-b border-gray-100 flex justify-between items-center">
                            <h3 className="font-extrabold text-base text-[#101b0d]">Transacções da Plataforma</h3>
                            {transactions.length > 6 && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => setShowAllTx((v) => !v)}
                                    className="text-xs font-extrabold text-[#0a9e52]"
                                >
                                    {showAllTx ? 'Ver menos' : `Ver todas (${transactions.length})`}
                                </Button>
                            )}
                        </div>
                        <div className="divide-y divide-gray-100">
                            {visibleTransactions.length === 0 ? (
                                <div className="p-8 text-center text-gray-500 text-sm">
                                    Sem transacções de carteira associadas à frota neste momento.
                                </div>
                            ) : (
                                visibleTransactions.map((tx) => {
                                    const amount = Number.parseFloat(
                                        String(tx.amount ?? '0').replace(/[^0-9.-]+/g, '')
                                    );
                                    const safeAmount = Number.isFinite(amount) ? amount : 0;
                                    const isCredit = tx.type === 'CREDIT';
                                    return (
                                        <div key={tx.id} className="p-4 flex items-center justify-between gap-3">
                                            <div className="flex items-center gap-3 min-w-0">
                                                <div
                                                    className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                                                        isCredit
                                                            ? 'bg-[#10d772]/15 text-[#0a9e52]'
                                                            : 'bg-red-50 text-red-600'
                                                    }`}
                                                >
                                                    {isCredit ? (
                                                        <ArrowUpRight size={18} />
                                                    ) : (
                                                        <ArrowDownRight size={18} />
                                                    )}
                                                </div>
                                                <div className="min-w-0">
                                                    <div className="text-sm font-bold text-[#101b0d] truncate">
                                                        {tx.description || 'Movimento eLift'}
                                                    </div>
                                                    <div className="text-[11px] text-gray-500">
                                                        {new Date(tx.created_at).toLocaleString('pt-MZ')}
                                                    </div>
                                                </div>
                                            </div>
                                            <div
                                                className={`text-sm font-black tabular-nums shrink-0 ${
                                                    isCredit ? 'text-[#0a9e52]' : 'text-red-600'
                                                }`}
                                            >
                                                {isCredit ? '+' : '-'}
                                                {formatMzn(Math.abs(safeAmount))}
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>
                </div>

                {/* Commission & Model Column */}
                <div className="space-y-5">
                    {fleet.type === 'INDIVIDUAL' ? (
                        <div className="bg-white p-5 rounded-3xl border border-gray-200/80 shadow-sm space-y-4">
                            <div className="flex items-center gap-2">
                                <div className="w-9 h-9 rounded-xl bg-[#101b0d] text-[#10d772] flex items-center justify-center">
                                    <Settings size={17} />
                                </div>
                                <div>
                                    <h3 className="font-extrabold text-sm text-[#101b0d]">Configurar Comissão</h3>
                                    <p className="text-[11px] text-gray-500">Frota Individual</p>
                                </div>
                            </div>
                            <p className="text-xs text-gray-600 leading-relaxed">
                                Defina a percentagem retida pela frota sobre o valor bruto de cada corrida realizada pelos motoristas parceiros.
                            </p>
                            <div className="flex items-center justify-between bg-[#f7f8f6] rounded-2xl p-3.5">
                                <span className="text-sm font-bold text-[#101b0d]">Taxa da Frota</span>
                                <div className="bg-white border border-gray-200 rounded-xl px-3 py-1.5 flex items-center gap-1.5">
                                    <input
                                        type="number"
                                        min={0}
                                        max={60}
                                        value={commRate}
                                        onChange={(e) => setCommRate(e.target.value)}
                                        className="w-12 text-center font-black outline-none bg-transparent tabular-nums"
                                    />
                                    <span className="text-xs font-bold text-gray-400">%</span>
                                </div>
                            </div>
                            <Button
                                type="button"
                                className="w-full h-12 rounded-2xl bg-[#101b0d] hover:bg-black text-white font-extrabold"
                                onClick={() => void handleUpdateRate()}
                                disabled={savingRate}
                            >
                                {savingRate ? 'A guardar…' : 'Guardar Taxa'}
                            </Button>
                        </div>
                    ) : (
                        <div className="bg-white p-5 rounded-3xl border border-gray-200/80 shadow-sm space-y-2">
                            <div className="flex items-center gap-2 font-extrabold text-sm text-[#101b0d]">
                                <CheckCircle2 size={17} className="text-[#0a9e52]" />
                                Modelo Corporativo Activo
                            </div>
                            <p className="text-xs text-gray-600 leading-relaxed">
                                Após a taxa da plataforma eLift, toda a receita líquida reverte para a conta da empresa; os motoristas operam sob vencimento externo.
                            </p>
                        </div>
                    )}

                    <div className="bg-[#101b0d] text-white p-5 rounded-3xl shadow-lg space-y-3">
                        <div className="flex items-center gap-2 text-[#10d772] font-extrabold text-xs uppercase tracking-wider">
                            <Wrench size={14} /> Saúde Financeira Líquida
                        </div>
                        <p className="text-2xl font-black tabular-nums">{formatMzn(summary.netAfterMaintenance)}</p>
                        <p className="text-xs text-gray-300 leading-relaxed">
                            Resultado da parte da frota após deduzir despesas de manutenção concluídas e em curso ({formatMzn(summary.maintenanceCost)}).
                        </p>
                    </div>
                </div>
            </div>

            {/* Record Settlement Modal */}
            {settlementModalOpen && (
                <div
                    className="fixed inset-0 z-[110] bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
                    role="dialog"
                    aria-modal="true"
                >
                    <form
                        onSubmit={handleRecordSettlement}
                        className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-4 shadow-2xl"
                    >
                        <div className="flex items-center justify-between">
                            <h3 className="text-lg font-black text-[#101b0d]">Registar Acerto Financeiro</h3>
                            <button
                                type="button"
                                onClick={() => setSettlementModalOpen(false)}
                                className="w-9 h-9 rounded-full bg-[#f7f8f6] flex items-center justify-center text-gray-500"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        {settlementModalError && (
                            <FleetFeedbackBanner
                                feedback={{ type: 'error', text: settlementModalError }}
                                onDismiss={() => setSettlementModalError(null)}
                            />
                        )}

                        <div>
                            <label className="text-xs font-bold text-[#101b0d] block mb-1">Motorista *</label>
                            <select
                                value={settlementDriverId}
                                onChange={(e) => setSettlementDriverId(e.target.value)}
                                required
                                className="w-full h-11 rounded-2xl bg-[#f7f8f6] border border-gray-200 px-3.5 text-sm font-bold text-[#101b0d] outline-none"
                            >
                                <option value="">Seleccionar motorista…</option>
                                {drivers.map((d) => (
                                    <option key={d.id} value={d.id}>
                                        {getDriverFullName(d)}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                            <button
                                type="button"
                                onClick={() => setSettlementDirection('FLEET_TO_DRIVER')}
                                className={`p-3 rounded-2xl border-2 text-xs font-extrabold text-left ${
                                    settlementDirection === 'FLEET_TO_DRIVER'
                                        ? 'border-[#10d772] bg-[#10d772]/10 text-[#101b0d]'
                                        : 'border-gray-200 text-gray-600'
                                }`}
                            >
                                Frota → Motorista
                                <span className="block font-medium text-[11px] text-gray-500 mt-0.5">
                                    Pagamento / Repasse
                                </span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setSettlementDirection('DRIVER_TO_FLEET')}
                                className={`p-3 rounded-2xl border-2 text-xs font-extrabold text-left ${
                                    settlementDirection === 'DRIVER_TO_FLEET'
                                        ? 'border-[#10d772] bg-[#10d772]/10 text-[#101b0d]'
                                        : 'border-gray-200 text-gray-600'
                                }`}
                            >
                                Motorista → Frota
                                <span className="block font-medium text-[11px] text-gray-500 mt-0.5">
                                    Entrega de receitas
                                </span>
                            </button>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="text-xs font-bold text-[#101b0d] block mb-1">Valor (MT) *</label>
                                <Input
                                    type="number"
                                    min={1}
                                    value={settlementAmount}
                                    onChange={(e) => setSettlementAmount(e.target.value)}
                                    placeholder="1500"
                                    required
                                    className="h-11 rounded-2xl bg-[#f7f8f6] tabular-nums"
                                />
                            </div>
                            <div>
                                <label className="text-xs font-bold text-[#101b0d] block mb-1">Método</label>
                                <select
                                    value={settlementMethod}
                                    onChange={(e) => setSettlementMethod(e.target.value as SettlementMethod)}
                                    className="w-full h-11 rounded-2xl bg-[#f7f8f6] border border-gray-200 px-3 text-sm font-bold text-[#101b0d] outline-none"
                                >
                                    <option value="CASH">Dinheiro</option>
                                    <option value="MPESA">M-Pesa</option>
                                    <option value="EMOLA">e-Mola</option>
                                    <option value="BANK_TRANSFER">Transferência</option>
                                    <option value="OTHER">Outro</option>
                                </select>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="text-xs font-bold text-[#101b0d] block mb-1">Referência (opcional)</label>
                                <Input
                                    value={settlementRef}
                                    onChange={(e) => setSettlementRef(e.target.value)}
                                    placeholder="Comprovativo / recibo"
                                    className="h-11 rounded-2xl bg-[#f7f8f6]"
                                />
                            </div>
                            <div>
                                <label className="text-xs font-bold text-[#101b0d] block mb-1">Observações</label>
                                <Input
                                    value={settlementNotes}
                                    onChange={(e) => setSettlementNotes(e.target.value)}
                                    placeholder="Fecho semanal"
                                    className="h-11 rounded-2xl bg-[#f7f8f6]"
                                />
                            </div>
                        </div>

                        <div className="flex gap-2.5 pt-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setSettlementModalOpen(false)}
                                className="flex-1 h-12 rounded-2xl font-bold"
                            >
                                Cancelar
                            </Button>
                            <Button
                                type="submit"
                                disabled={savingSettlement}
                                className="flex-1 h-12 rounded-2xl bg-[#101b0d] hover:bg-black text-white font-extrabold"
                            >
                                {savingSettlement ? 'A registar…' : 'Guardar Acerto'}
                            </Button>
                        </div>
                    </form>
                </div>
            )}

            <FleetConfirmDialog
                open={Boolean(deletingSettlement)}
                title="Eliminar registo de acerto"
                description="Tem a certeza de que pretende remover este registo manual do histórico financeiro?"
                confirmLabel="Eliminar"
                loading={savingSettlement}
                onConfirm={() => void handleConfirmDeleteSettlement()}
                onCancel={() => setDeletingSettlement(null)}
            />
        </div>
    );
}
