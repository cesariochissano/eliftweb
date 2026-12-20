import { useMemo, useState } from 'react';
import {
    BadgeCheck,
    Car,
    Check,
    Clock,
    Phone,
    Search,
    ShieldAlert,
    Star,
    UserMinus,
    Users,
    X,
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '../../../components/ui/avatar';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import {
    computeFleetFinancialSummary,
    ELIFT_SERVICES,
    formatMzn,
    getDriverFullName,
    getDriverInitials,
    isDriverHeartbeatOnline,
    normalizeMembershipStatus,
} from '../../../services/fleet-core';
import { FleetService } from '../../../services/fleet.service';
import type {
    FleetAssignmentRecord,
    FleetDriverPerformance,
    FleetDriverRow,
    FleetRecord,
    FleetSettlementRecord,
    FleetTripRecord,
    FleetVehicleRecord,
    FleetViewId,
} from '../../../types/fleet';
import { FleetConfirmDialog, FleetFeedbackBanner } from './FleetConfirmDialog';

interface DriversTableProps {
    fleet: FleetRecord;
    drivers: FleetDriverRow[];
    vehicles: FleetVehicleRecord[];
    assignments: FleetAssignmentRecord[];
    trips: FleetTripRecord[];
    settlements: FleetSettlementRecord[];
    limit?: number;
    compactOverview?: boolean;
    onRefresh: () => Promise<void> | void;
    onNavigateToView?: (view: FleetViewId) => void;
}

type DriverFilter = 'all' | 'online' | 'pending' | 'unassigned';

const DOC_STATUS_LABELS: Record<string, { label: string; className: string }> = {
    APPROVED: { label: 'Aprovado', className: 'bg-[#10d772]/15 text-[#0a9e52]' },
    PENDING: { label: 'Em análise', className: 'bg-amber-50 text-amber-700 border-amber-200' },
    REJECTED: { label: 'Rejeitado', className: 'bg-red-50 text-red-700 border-red-200' },
    INCOMPLETE: { label: 'Incompleto', className: 'bg-gray-100 text-gray-600' },
};

export default function DriversTable({
    fleet,
    drivers,
    vehicles,
    assignments,
    trips,
    settlements,
    limit,
    compactOverview = false,
    onRefresh,
    onNavigateToView,
}: DriversTableProps) {
    const isCorporate = fleet.type === 'CORPORATE';
    const [search, setSearch] = useState('');
    const [filter, setFilter] = useState<DriverFilter>('all');
    const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);
    const [busyId, setBusyId] = useState<string | null>(null);
    const [confirmRemoveDriver, setConfirmRemoveDriver] = useState<{ id: string; name: string } | null>(null);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

    const summaryAll = useMemo(
        () =>
            computeFleetFinancialSummary({
                fleet,
                drivers,
                vehicles,
                assignments,
                trips,
                settlements,
                period: 'all',
            }),
        [fleet, drivers, vehicles, assignments, trips, settlements]
    );

    const summaryToday = useMemo(
        () =>
            computeFleetFinancialSummary({
                fleet,
                drivers,
                vehicles,
                assignments,
                trips,
                settlements,
                period: 'today',
            }),
        [fleet, drivers, vehicles, assignments, trips, settlements]
    );

    const todayByDriverId = useMemo(() => {
        const map = new Map<string, FleetDriverPerformance>();
        for (const row of summaryToday.byDriver) map.set(row.driverId, row);
        return map;
    }, [summaryToday.byDriver]);

    const rawById = useMemo(() => {
        const map = new Map<string, FleetDriverRow>();
        for (const d of drivers) map.set(d.id, d);
        return map;
    }, [drivers]);

    const pendingDrivers = useMemo(
        () =>
            drivers.filter(
                (d) => normalizeMembershipStatus(d.fleet_membership_status) === 'PENDING'
            ),
        [drivers]
    );

    const filteredRows = useMemo(() => {
        const q = search.trim().toLowerCase();
        const rows = summaryAll.byDriver.filter((item) => {
            if (filter === 'online' && !item.isFreshOnline) return false;
            if (filter === 'pending' && item.membershipStatus !== 'PENDING') return false;
            if (filter === 'unassigned' && item.assignedVehiclePlate) return false;
            if (!q) return true;
            return (
                item.driverName.toLowerCase().includes(q) ||
                item.phone.toLowerCase().includes(q) ||
                (item.assignedVehiclePlate ?? '').toLowerCase().includes(q)
            );
        });
        return typeof limit === 'number' ? rows.slice(0, limit) : rows;
    }, [summaryAll.byDriver, search, filter, limit]);

    const selectedDriver = selectedDriverId ? rawById.get(selectedDriverId) ?? null : null;
    const selectedPerf = selectedDriverId
        ? summaryAll.byDriver.find((d) => d.driverId === selectedDriverId) ?? null
        : null;
    const selectedTodayPerf = selectedDriverId ? todayByDriverId.get(selectedDriverId) ?? null : null;

    const handleApproveMembership = async (driverId: string, name: string) => {
        setBusyId(driverId);
        setFeedback(null);
        try {
            await FleetService.updateDriverMembershipStatus(driverId, 'ACTIVE');
            setFeedback({ type: 'ok', text: `${name} aprovado(a) na frota.` });
            await onRefresh();
        } catch (err) {
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Erro ao aprovar motorista.',
            });
        } finally {
            setBusyId(null);
        }
    };

    const handleConfirmRemove = async () => {
        if (!confirmRemoveDriver) return;
        setBusyId(confirmRemoveDriver.id);
        setFeedback(null);
        try {
            await FleetService.removeDriverFromFleet(fleet.id, confirmRemoveDriver.id);
            setFeedback({
                type: 'ok',
                text: `${confirmRemoveDriver.name} desvinculado(a) da frota com segurança.`,
            });
            setConfirmRemoveDriver(null);
            if (selectedDriverId === confirmRemoveDriver.id) setSelectedDriverId(null);
            await onRefresh();
        } catch (err) {
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Não foi possível desvincular o motorista.',
            });
        } finally {
            setBusyId(null);
        }
    };

    const handleToggleSalaried = async (driver: FleetDriverRow) => {
        setBusyId(driver.id);
        setFeedback(null);
        try {
            await FleetService.updateDriverSalaried(driver.id, !driver.is_salaried);
            setFeedback({
                type: 'ok',
                text: !driver.is_salaried
                    ? 'Motorista marcado como salariado fixo.'
                    : 'Motorista alterado para comissão variável.',
            });
            await onRefresh();
        } catch (err) {
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Não foi possível alterar o regime.',
            });
        } finally {
            setBusyId(null);
        }
    };

    return (
        <div className="space-y-4">
            <FleetFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

            {!compactOverview && pendingDrivers.length > 0 && (
                <div className="bg-amber-50/90 border border-amber-200 rounded-3xl p-4 space-y-3">
                    <div className="flex items-center gap-2 text-amber-900 font-extrabold text-sm">
                        <Clock size={17} />
                        <span>
                            {pendingDrivers.length}{' '}
                            {pendingDrivers.length === 1
                                ? 'motorista aguarda aprovação de entrada'
                                : 'motoristas aguardam aprovação de entrada'}
                        </span>
                    </div>
                    <div className="space-y-2">
                        {pendingDrivers.map((d) => {
                            const fullName = getDriverFullName(d);
                            return (
                                <div
                                    key={d.id}
                                    className="bg-white rounded-2xl p-3 border border-amber-200/70 flex flex-wrap items-center justify-between gap-3"
                                >
                                    <div className="flex items-center gap-3 min-w-0">
                                        <Avatar className="h-9 w-9 border border-amber-200">
                                            <AvatarImage src={d.profiles?.avatar_url || ''} />
                                            <AvatarFallback className="bg-[#101b0d] text-[#10d772] text-xs font-black">
                                                {getDriverInitials(d)}
                                            </AvatarFallback>
                                        </Avatar>
                                        <div className="min-w-0">
                                            <p className="font-extrabold text-sm text-[#101b0d] truncate">{fullName}</p>
                                            <p className="text-xs text-gray-500">{d.profiles?.phone || 'Sem telefone'}</p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            disabled={busyId === d.id}
                                            onClick={() => setConfirmRemoveDriver({ id: d.id, name: fullName })}
                                            className="rounded-xl border-red-200 text-red-600 hover:bg-red-50 h-9 px-3 text-xs font-bold"
                                        >
                                            <X size={14} className="mr-1" /> Recusar
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            disabled={busyId === d.id}
                                            onClick={() => void handleApproveMembership(d.id, fullName)}
                                            className="rounded-xl bg-[#101b0d] hover:bg-black text-white h-9 px-3.5 text-xs font-extrabold"
                                        >
                                            <Check size={14} className="mr-1 text-[#10d772]" /> Aceitar
                                        </Button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {!compactOverview && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="relative flex-1 max-w-md">
                        <Search
                            size={16}
                            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
                        />
                        <input
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Procurar motorista, telemóvel ou matrícula…"
                            className="w-full h-11 bg-white border border-gray-200/80 rounded-2xl pl-10 pr-4 text-sm outline-none focus:border-[#10d772]"
                        />
                    </div>
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                        {(
                            [
                                { id: 'all', label: `Todos (${drivers.length})` },
                                {
                                    id: 'online',
                                    label: `Online (${drivers.filter((d) => isDriverHeartbeatOnline(d.is_online, d.last_seen)).length})`,
                                },
                                ...(pendingDrivers.length > 0
                                    ? [{ id: 'pending' as const, label: `Pendentes (${pendingDrivers.length})` }]
                                    : []),
                                { id: 'unassigned', label: 'Sem viatura' },
                            ] as Array<{ id: DriverFilter; label: string }>
                        ).map((chip) => (
                            <button
                                key={chip.id}
                                type="button"
                                onClick={() => setFilter(chip.id)}
                                className={`px-3.5 py-2 rounded-full text-xs font-extrabold whitespace-nowrap transition-all ${
                                    filter === chip.id
                                        ? 'bg-[#101b0d] text-white'
                                        : 'bg-white border border-gray-200/80 text-gray-600 hover:border-gray-300'
                                }`}
                            >
                                {chip.label}
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {filteredRows.length === 0 ? (
                <div className="bg-white rounded-3xl border border-dashed border-gray-200 p-8 sm:p-10 text-center space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-[#f7f8f6] text-gray-400 flex items-center justify-center mx-auto">
                        <Users size={22} />
                    </div>
                    <div>
                        <p className="font-extrabold text-[#101b0d] text-base">
                            {drivers.length === 0
                                ? 'Nenhum motorista vinculado à frota'
                                : 'Nenhum motorista corresponde ao filtro'}
                        </p>
                        <p className="text-xs text-gray-500 mt-1 max-w-sm mx-auto">
                            {drivers.length === 0
                                ? `Partilhe o código ${fleet.invite_code || 'da frota'} com os seus motoristas para vincularem as contas em Conta > Gestão de Frota.`
                                : 'Ajuste o termo de pesquisa ou limpe o filtro activo.'}
                        </p>
                    </div>
                </div>
            ) : (
                <>
                    {/* Mobile Cards */}
                    <div className="md:hidden space-y-3">
                        {filteredRows.map((item) => {
                            const todayPerf = todayByDriverId.get(item.driverId);
                            const docMeta = DOC_STATUS_LABELS[item.documentStatus] ?? DOC_STATUS_LABELS.INCOMPLETE;
                            const serviceLabel = ELIFT_SERVICES[item.serviceType].label;
                            return (
                                <button
                                    key={item.driverId}
                                    type="button"
                                    onClick={() => !compactOverview && setSelectedDriverId(item.driverId)}
                                    className="w-full text-left bg-white rounded-3xl p-4 border border-gray-200/80 shadow-sm active:scale-[0.99] transition-all space-y-3"
                                >
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="flex items-center gap-3 min-w-0">
                                            <Avatar className="h-11 w-11 border border-gray-200 shrink-0">
                                                <AvatarImage src={item.avatarUrl || ''} />
                                                <AvatarFallback className="bg-[#101b0d] text-[#10d772] text-xs font-black">
                                                    {item.driverName
                                                        .split(' ')
                                                        .slice(0, 2)
                                                        .map((p) => p.charAt(0))
                                                        .join('')
                                                        .toUpperCase()}
                                                </AvatarFallback>
                                            </Avatar>
                                            <div className="min-w-0">
                                                <p className="font-extrabold text-sm text-[#101b0d] truncate">
                                                    {item.driverName}
                                                </p>
                                                <p className="text-xs text-gray-500 mt-0.5 truncate">
                                                    {item.phone} · {serviceLabel}
                                                </p>
                                            </div>
                                        </div>
                                        <Badge
                                            variant={item.isFreshOnline ? 'success' : 'outline'}
                                            className={
                                                item.isFreshOnline
                                                    ? 'bg-[#10d772]/15 text-[#0a9e52] shrink-0'
                                                    : 'bg-gray-100 text-gray-500 border-transparent shrink-0'
                                            }
                                        >
                                            {item.isFreshOnline ? 'Online' : 'Offline'}
                                        </Badge>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                                        <span className={`px-2.5 py-0.5 rounded-full ${docMeta.className}`}>
                                            Docs: {docMeta.label}
                                        </span>
                                        {item.assignedVehiclePlate ? (
                                            <span className="px-2.5 py-0.5 rounded-full bg-[#101b0d] text-white font-mono">
                                                {item.assignedVehiclePlate}
                                            </span>
                                        ) : (
                                            <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700">
                                                Sem viatura
                                            </span>
                                        )}
                                        <span className="ml-auto inline-flex items-center gap-1 text-[#101b0d] tabular-nums">
                                            <Star
                                                size={12}
                                                className={
                                                    item.rating
                                                        ? 'text-[#10d772] fill-[#10d772]'
                                                        : 'text-gray-300'
                                                }
                                            />
                                            {item.rating !== null ? item.rating.toFixed(1) : 'Novo'}
                                        </span>
                                    </div>

                                    <div className="pt-2.5 border-t border-gray-100 flex items-center justify-between text-xs">
                                        <span className="text-gray-500 font-medium">
                                            Hoje: <strong className="text-[#101b0d] tabular-nums">{todayPerf?.tripsTodayCount ?? 0}</strong> viagens
                                        </span>
                                        <span className="font-black text-[#101b0d] tabular-nums">
                                            {isCorporate
                                                ? `${item.tripsCount} total`
                                                : formatMzn(todayPerf?.grossMzn ?? 0)}
                                        </span>
                                    </div>
                                </button>
                            );
                        })}
                    </div>

                    {/* Desktop Table */}
                    <div className="hidden md:block bg-white rounded-3xl border border-gray-200/80 shadow-sm overflow-hidden">
                        <div className="overflow-x-auto">
                            <table className="w-full text-left">
                                <thead className="bg-[#f7f8f6] text-[11px] uppercase tracking-wider text-gray-500 font-extrabold border-b border-gray-200/70">
                                    <tr>
                                        <th className="px-5 py-3.5">Motorista</th>
                                        <th className="px-4 py-3.5">Estado</th>
                                        <th className="px-4 py-3.5">Viatura / Serviço</th>
                                        <th className="px-4 py-3.5">Documentos</th>
                                        <th className="px-4 py-3.5 text-center">Avaliação</th>
                                        <th className="px-5 py-3.5 text-right">
                                            {isCorporate ? 'Viagens (Hoje / Total)' : 'Bruto Hoje / Total'}
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                    {filteredRows.map((item) => {
                                        const rawDriver = rawById.get(item.driverId);
                                        const todayPerf = todayByDriverId.get(item.driverId);
                                        const docMeta =
                                            DOC_STATUS_LABELS[item.documentStatus] ?? DOC_STATUS_LABELS.INCOMPLETE;
                                        return (
                                            <tr
                                                key={item.driverId}
                                                onClick={() => !compactOverview && setSelectedDriverId(item.driverId)}
                                                className={`transition-colors ${
                                                    compactOverview ? '' : 'hover:bg-[#f7f8f6]/70 cursor-pointer'
                                                }`}
                                            >
                                                <td className="px-5 py-3.5">
                                                    <div className="flex items-center gap-3">
                                                        <Avatar className="h-9 w-9 border border-gray-200">
                                                            <AvatarImage src={item.avatarUrl || ''} />
                                                            <AvatarFallback className="bg-[#101b0d] text-[#10d772] text-xs font-black">
                                                                {rawDriver ? getDriverInitials(rawDriver) : 'EL'}
                                                            </AvatarFallback>
                                                        </Avatar>
                                                        <div>
                                                            <div className="font-bold text-sm text-[#101b0d] flex items-center gap-1.5">
                                                                {item.driverName}
                                                                {item.membershipStatus === 'PENDING' && (
                                                                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-extrabold">
                                                                        Pendente
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div className="text-xs text-gray-500 flex items-center gap-1">
                                                                <Phone size={11} /> {item.phone}
                                                            </div>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-3.5">
                                                    <Badge
                                                        variant={item.isFreshOnline ? 'success' : 'outline'}
                                                        className={
                                                            item.isFreshOnline
                                                                ? 'bg-[#10d772]/15 text-[#0a9e52]'
                                                                : 'bg-gray-100 text-gray-500 border-transparent'
                                                        }
                                                    >
                                                        {item.isFreshOnline ? 'Online' : 'Offline'}
                                                    </Badge>
                                                </td>
                                                <td className="px-4 py-3.5">
                                                    {item.assignedVehiclePlate ? (
                                                        <div>
                                                            <span className="text-xs font-mono font-extrabold bg-[#101b0d] text-white px-2 py-0.5 rounded-md">
                                                                {item.assignedVehiclePlate}
                                                            </span>
                                                            <span className="block text-[11px] text-gray-500 mt-0.5">
                                                                {ELIFT_SERVICES[item.serviceType].label}
                                                            </span>
                                                        </div>
                                                    ) : (
                                                        <span className="text-xs text-amber-700 font-semibold">
                                                            Sem viatura · {ELIFT_SERVICES[item.serviceType].shortLabel}
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="px-4 py-3.5">
                                                    <span
                                                        className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${docMeta.className}`}
                                                    >
                                                        {docMeta.label}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-3.5 text-center">
                                                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[#101b0d] tabular-nums">
                                                        <Star
                                                            size={13}
                                                            className={
                                                                item.rating
                                                                    ? 'text-[#10d772] fill-[#10d772]'
                                                                    : 'text-gray-300'
                                                            }
                                                        />
                                                        {item.rating !== null ? item.rating.toFixed(1) : '—'}
                                                    </span>
                                                </td>
                                                <td className="px-5 py-3.5 text-right tabular-nums">
                                                    {isCorporate ? (
                                                        <div>
                                                            <span className="font-black text-sm text-[#101b0d]">
                                                                {todayPerf?.tripsTodayCount ?? 0} hoje
                                                            </span>
                                                            <span className="block text-[11px] text-gray-500">
                                                                {item.tripsCount} concluídas
                                                            </span>
                                                        </div>
                                                    ) : (
                                                        <div>
                                                            <span className="font-black text-sm text-[#101b0d]">
                                                                {formatMzn(todayPerf?.grossMzn ?? 0)}
                                                            </span>
                                                            <span className="block text-[11px] text-gray-500">
                                                                Total: {formatMzn(item.grossMzn)}
                                                            </span>
                                                        </div>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </>
            )}

            {/* Driver Detail Sheet / Modal */}
            {selectedDriver && selectedPerf && (
                <div
                    className="fixed inset-0 z-[110] bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
                    role="dialog"
                    aria-modal="true"
                >
                    <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 max-h-[88dvh] overflow-y-auto space-y-5 shadow-2xl">
                        <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                                <Avatar className="h-12 w-12 border-2 border-[#10d772]">
                                    <AvatarImage src={selectedDriver.profiles?.avatar_url || ''} />
                                    <AvatarFallback className="bg-[#101b0d] text-[#10d772] font-black">
                                        {getDriverInitials(selectedDriver)}
                                    </AvatarFallback>
                                </Avatar>
                                <div className="min-w-0">
                                    <h3 className="text-lg font-black text-[#101b0d] truncate">
                                        {selectedPerf.driverName}
                                    </h3>
                                    <p className="text-xs text-gray-500">{selectedPerf.phone}</p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setSelectedDriverId(null)}
                                aria-label="Fechar detalhes"
                                className="w-9 h-9 rounded-full bg-[#f7f8f6] flex items-center justify-center text-gray-500 hover:text-[#101b0d]"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <div className="grid grid-cols-3 gap-2.5">
                            <div className="bg-[#f7f8f6] rounded-2xl p-3">
                                <p className="text-[10px] font-bold uppercase text-gray-500">Hoje</p>
                                <p className="text-sm font-black text-[#101b0d] tabular-nums mt-0.5">
                                    {selectedTodayPerf?.tripsTodayCount ?? 0} vgs
                                </p>
                            </div>
                            <div className="bg-[#f7f8f6] rounded-2xl p-3">
                                <p className="text-[10px] font-bold uppercase text-gray-500">Total Bruto</p>
                                <p className="text-sm font-black text-[#101b0d] tabular-nums mt-0.5">
                                    {formatMzn(selectedPerf.grossMzn)}
                                </p>
                            </div>
                            <div className="bg-[#f7f8f6] rounded-2xl p-3">
                                <p className="text-[10px] font-bold uppercase text-gray-500">Avaliação</p>
                                <p className="text-sm font-black text-[#101b0d] tabular-nums mt-0.5">
                                    {selectedPerf.rating !== null ? `${selectedPerf.rating.toFixed(1)} ★` : 'Sem notas'}
                                </p>
                            </div>
                        </div>

                        <div className="bg-[#f7f8f6] rounded-2xl p-4 space-y-2.5">
                            <div className="flex items-center justify-between text-xs">
                                <span className="font-bold text-gray-500 flex items-center gap-1.5">
                                    <Car size={14} /> Viatura atribuída
                                </span>
                                {selectedPerf.assignedVehiclePlate ? (
                                    <span className="font-extrabold text-[#101b0d]">
                                        {selectedPerf.assignedVehicleLabel} ({selectedPerf.assignedVehiclePlate})
                                    </span>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSelectedDriverId(null);
                                            onNavigateToView?.('assignments');
                                        }}
                                        className="font-extrabold text-[#0a9e52] hover:underline"
                                    >
                                        Atribuir agora →
                                    </button>
                                )}
                            </div>
                            <div className="flex items-center justify-between text-xs">
                                <span className="font-bold text-gray-500 flex items-center gap-1.5">
                                    <BadgeCheck size={14} /> Documentação
                                </span>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSelectedDriverId(null);
                                        onNavigateToView?.('documents');
                                    }}
                                    className="font-extrabold text-[#101b0d] hover:underline"
                                >
                                    {(DOC_STATUS_LABELS[selectedPerf.documentStatus] ?? DOC_STATUS_LABELS.INCOMPLETE).label} →
                                </button>
                            </div>
                        </div>

                        {selectedDriver.fleet_doc_note && (
                            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 text-xs text-amber-900 flex items-start gap-2">
                                <ShieldAlert size={15} className="shrink-0 mt-0.5" />
                                <span>
                                    <strong>Nota documental:</strong> {selectedDriver.fleet_doc_note}
                                </span>
                            </div>
                        )}

                        {isCorporate && (
                            <div className="flex items-center justify-between bg-white border border-gray-200 rounded-2xl p-3.5">
                                <div>
                                    <p className="text-sm font-bold text-[#101b0d]">Regime Salariado</p>
                                    <p className="text-xs text-gray-500">
                                        {selectedDriver.is_salaried
                                            ? 'Salário fixo fora da plataforma'
                                            : 'Comissão variável activa'}
                                    </p>
                                </div>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={busyId === selectedDriver.id}
                                    onClick={() => void handleToggleSalaried(selectedDriver)}
                                    className="rounded-xl font-bold text-xs"
                                >
                                    {selectedDriver.is_salaried ? 'Passar a %' : 'Marcar Salariado'}
                                </Button>
                            </div>
                        )}

                        <div className="pt-2 border-t border-gray-100 flex flex-wrap gap-2.5">
                            {selectedPerf.membershipStatus === 'PENDING' && (
                                <Button
                                    type="button"
                                    disabled={busyId === selectedDriver.id}
                                    onClick={() =>
                                        void handleApproveMembership(selectedDriver.id, selectedPerf.driverName)
                                    }
                                    className="flex-1 h-12 rounded-2xl bg-[#101b0d] hover:bg-black text-white font-extrabold"
                                >
                                    <Check size={16} className="mr-1.5 text-[#10d772]" /> Aceitar na Frota
                                </Button>
                            )}
                            <Button
                                type="button"
                                variant="outline"
                                disabled={busyId === selectedDriver.id}
                                onClick={() =>
                                    setConfirmRemoveDriver({
                                        id: selectedDriver.id,
                                        name: selectedPerf.driverName,
                                    })
                                }
                                className="flex-1 h-12 rounded-2xl border-red-200 text-red-600 hover:bg-red-50 font-bold"
                            >
                                <UserMinus size={16} className="mr-1.5" /> Desvincular da Frota
                            </Button>
                        </div>
                    </div>
                </div>
            )}

            <FleetConfirmDialog
                open={Boolean(confirmRemoveDriver)}
                title="Desvincular motorista da frota"
                description={`Tem a certeza de que pretende desvincular ${confirmRemoveDriver?.name ?? 'este motorista'}? Qualquer atribuição de viatura activa será encerrada automaticamente.`}
                confirmLabel="Sim, desvincular"
                loading={Boolean(confirmRemoveDriver && busyId === confirmRemoveDriver.id)}
                onConfirm={() => void handleConfirmRemove()}
                onCancel={() => setConfirmRemoveDriver(null)}
            />
        </div>
    );
}
