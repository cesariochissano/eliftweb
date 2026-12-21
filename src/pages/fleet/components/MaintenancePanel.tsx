import React, { useMemo, useState } from 'react';
import { Calendar, CheckCircle2, Edit, Plus, Trash2, Wrench, X } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { formatMzn } from '../../../services/fleet-core';
import { FleetService } from '../../../services/fleet.service';
import type {
    FleetMaintenanceCategory,
    FleetMaintenanceRecord,
    FleetMaintenanceStatus,
    FleetRecord,
    FleetVehicleRecord,
} from '../../../types/fleet';
import { FleetConfirmDialog, FleetFeedbackBanner } from './FleetConfirmDialog';

interface MaintenancePanelProps {
    fleet: FleetRecord;
    vehicles: FleetVehicleRecord[];
    maintenance: FleetMaintenanceRecord[];
    onRefresh: () => Promise<void> | void;
}

const CATEGORY_LABEL: Record<FleetMaintenanceCategory, string> = {
    PREVENTIVE: 'Preventiva',
    CORRECTIVE: 'Correctiva / Avaria',
    INSPECTION: 'Inspecção',
    INSURANCE: 'Seguro',
    TIRES: 'Pneus',
    OTHER: 'Outro',
};

const STATUS_BADGE: Record<FleetMaintenanceStatus, { label: string; className: string }> = {
    SCHEDULED: { label: 'Agendada', className: 'bg-blue-50 text-blue-700' },
    IN_PROGRESS: { label: 'Em Oficina', className: 'bg-amber-50 text-amber-700' },
    DONE: { label: 'Concluída', className: 'bg-[#10d772]/15 text-[#0a9e52]' },
    CANCELLED: { label: 'Cancelada', className: 'bg-gray-100 text-gray-500' },
};

export default function MaintenancePanel({
    fleet,
    vehicles,
    maintenance,
    onRefresh,
}: MaintenancePanelProps) {
    const [statusFilter, setStatusFilter] = useState<'ALL' | FleetMaintenanceStatus>('ALL');
    const [modalOpen, setModalOpen] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [vehicleId, setVehicleId] = useState('');
    const [title, setTitle] = useState('');
    const [category, setCategory] = useState<FleetMaintenanceCategory>('PREVENTIVE');
    const [status, setStatus] = useState<FleetMaintenanceStatus>('SCHEDULED');
    const [costMzn, setCostMzn] = useState('0');
    const [odometerKm, setOdometerKm] = useState('');
    const [scheduledDate, setScheduledDate] = useState('');
    const [notes, setNotes] = useState('');
    const [syncVehicleStatus, setSyncVehicleStatus] = useState(true);
    const [saving, setSaving] = useState(false);
    const [deletingItem, setDeletingItem] = useState<FleetMaintenanceRecord | null>(null);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
    const [modalError, setModalError] = useState<string | null>(null);

    const vehicleById = useMemo(() => {
        const m = new Map<string, FleetVehicleRecord>();
        for (const v of vehicles) m.set(v.id, v);
        return m;
    }, [vehicles]);

    const filteredList = useMemo(
        () => maintenance.filter((m) => statusFilter === 'ALL' || m.status === statusFilter),
        [maintenance, statusFilter]
    );

    const totalCost = useMemo(
        () =>
            maintenance
                .filter((m) => m.status === 'DONE' || m.status === 'IN_PROGRESS')
                .reduce((acc, m) => acc + Number(m.cost_mzn || 0), 0),
        [maintenance]
    );

    const openCreate = () => {
        setEditingId(null);
        setVehicleId(vehicles[0]?.id ?? '');
        setTitle('');
        setCategory('PREVENTIVE');
        setStatus('SCHEDULED');
        setCostMzn('0');
        setOdometerKm('');
        setScheduledDate('');
        setNotes('');
        setSyncVehicleStatus(true);
        setModalError(null);
        setModalOpen(true);
    };

    const openEdit = (m: FleetMaintenanceRecord) => {
        setEditingId(m.id);
        setVehicleId(m.vehicle_id);
        setTitle(m.title);
        setCategory(m.category);
        setStatus(m.status);
        setCostMzn(String(m.cost_mzn ?? 0));
        setOdometerKm(m.odometer_km !== null ? String(m.odometer_km) : '');
        setScheduledDate(m.scheduled_date ?? '');
        setNotes(m.notes ?? '');
        setSyncVehicleStatus(true);
        setModalError(null);
        setModalOpen(true);
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!vehicleId || !title.trim() || saving) return;
        setSaving(true);
        setFeedback(null);
        setModalError(null);
        try {
            const parsedOdo = odometerKm.trim() ? Number.parseInt(odometerKm, 10) : null;
            await FleetService.upsertMaintenance(
                fleet.id,
                {
                    vehicle_id: vehicleId,
                    title,
                    category,
                    status,
                    cost_mzn: Number(costMzn) || 0,
                    odometer_km: parsedOdo && Number.isFinite(parsedOdo) ? parsedOdo : null,
                    scheduled_date: scheduledDate || null,
                    notes,
                    syncVehicleStatus,
                },
                editingId ?? undefined
            );
            setModalOpen(false);
            setModalError(null);
            setFeedback({
                type: 'ok',
                text: editingId ? 'Manutenção actualizada.' : 'Ordem de manutenção registada.',
            });
            await onRefresh();
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'Erro ao guardar manutenção.';
            setModalError(msg);
            setFeedback({
                type: 'error',
                text: msg,
            });
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async () => {
        if (!deletingItem) return;
        setSaving(true);
        setFeedback(null);
        try {
            await FleetService.deleteMaintenance(deletingItem.id);
            setDeletingItem(null);
            setFeedback({ type: 'ok', text: 'Registo de manutenção removido.' });
            await onRefresh();
        } catch (err) {
            setDeletingItem(null);
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Não foi possível remover o registo.',
            });
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="space-y-5">
            <FleetFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

            {/* Top Summary & Action */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-[#101b0d] text-white rounded-3xl p-4 sm:p-5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                        Custo de Manutenção
                    </p>
                    <p className="text-2xl font-black text-[#10d772] tabular-nums mt-1">
                        {formatMzn(totalCost)}
                    </p>
                    <p className="text-[11px] text-gray-400 mt-0.5">Ordens concluídas e em oficina</p>
                </div>
                <div className="bg-white rounded-3xl p-4 sm:p-5 border border-gray-200/80">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">Em Oficina Agora</p>
                    <p className="text-2xl font-black text-[#101b0d] tabular-nums mt-1">
                        {maintenance.filter((m) => m.status === 'IN_PROGRESS').length}
                    </p>
                    <p className="text-[11px] text-gray-500 mt-0.5">
                        {vehicles.filter((v) => v.status === 'MAINTENANCE').length} viaturas indisponíveis
                    </p>
                </div>
                <div className="bg-white rounded-3xl p-4 sm:p-5 border border-gray-200/80 flex items-center justify-between gap-3">
                    <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">Agendadas</p>
                        <p className="text-2xl font-black text-[#101b0d] tabular-nums mt-1">
                            {maintenance.filter((m) => m.status === 'SCHEDULED').length}
                        </p>
                    </div>
                    <Button
                        type="button"
                        disabled={vehicles.length === 0}
                        onClick={openCreate}
                        className="rounded-full bg-[#101b0d] hover:bg-black text-white font-extrabold px-4 h-11"
                    >
                        <Plus size={16} className="mr-1 text-[#10d772]" /> Nova Ordem
                    </Button>
                </div>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {(
                    [
                        { id: 'ALL', label: `Todas (${maintenance.length})` },
                        { id: 'IN_PROGRESS', label: 'Em Oficina' },
                        { id: 'SCHEDULED', label: 'Agendadas' },
                        { id: 'DONE', label: 'Concluídas' },
                    ] as const
                ).map((t) => (
                    <button
                        key={t.id}
                        type="button"
                        onClick={() => setStatusFilter(t.id)}
                        className={`px-3.5 py-2 rounded-full text-xs font-extrabold whitespace-nowrap transition-all ${
                            statusFilter === t.id
                                ? 'bg-[#101b0d] text-white'
                                : 'bg-white border border-gray-200/80 text-gray-600'
                        }`}
                    >
                        {t.label}
                    </button>
                ))}
            </div>

            {filteredList.length === 0 ? (
                <div className="bg-white rounded-3xl border border-dashed border-gray-200 p-10 text-center space-y-2">
                    <Wrench size={28} className="mx-auto text-gray-300" />
                    <p className="font-extrabold text-sm text-[#101b0d]">
                        {vehicles.length === 0
                            ? 'Registe primeiro uma viatura antes de abrir ordens de manutenção.'
                            : 'Nenhum registo de manutenção neste filtro.'}
                    </p>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {filteredList.map((m) => {
                        const vehicle = vehicleById.get(m.vehicle_id);
                        const statusMeta = STATUS_BADGE[m.status];
                        return (
                            <div
                                key={m.id}
                                className="bg-white rounded-3xl p-5 border border-gray-200/80 shadow-sm space-y-3"
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                        <span className="inline-block font-mono text-[11px] font-black bg-[#101b0d] text-white px-2.5 py-0.5 rounded-lg mb-1">
                                            {vehicle?.plate ?? 'Viatura'}
                                        </span>
                                        <h4 className="font-extrabold text-base text-[#101b0d] truncate">
                                            {m.title}
                                        </h4>
                                        <p className="text-xs text-gray-500">
                                            {CATEGORY_LABEL[m.category]}
                                            {m.odometer_km ? ` · ${m.odometer_km.toLocaleString('pt-MZ')} km` : ''}
                                        </p>
                                    </div>
                                    <span className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase shrink-0 ${statusMeta.className}`}>
                                        {statusMeta.label}
                                    </span>
                                </div>

                                {m.notes && <p className="text-xs text-gray-600 bg-[#f7f8f6] rounded-2xl p-3">{m.notes}</p>}

                                <div className="pt-2 border-t border-gray-100 flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-3 text-xs">
                                        <span className="font-black text-[#101b0d] tabular-nums">
                                            {formatMzn(m.cost_mzn)}
                                        </span>
                                        {m.scheduled_date && (
                                            <span className="text-gray-500 flex items-center gap-1">
                                                <Calendar size={12} />
                                                {new Date(m.scheduled_date).toLocaleDateString('pt-MZ')}
                                            </span>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-1">
                                        <button
                                            type="button"
                                            onClick={() => openEdit(m)}
                                            aria-label="Editar manutenção"
                                            className="w-8 h-8 rounded-full bg-[#f7f8f6] text-gray-600 hover:bg-gray-200 flex items-center justify-center"
                                        >
                                            <Edit size={14} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setDeletingItem(m)}
                                            aria-label="Remover manutenção"
                                            className="w-8 h-8 rounded-full bg-red-50 text-red-600 hover:bg-red-100 flex items-center justify-center"
                                        >
                                            <Trash2 size={14} />
                                        </button>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Create/Edit Modal */}
            {modalOpen && (
                <div
                    className="fixed inset-0 z-[110] bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
                    role="dialog"
                    aria-modal="true"
                >
                    <form
                        onSubmit={handleSave}
                        className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 max-h-[90dvh] overflow-y-auto space-y-4 shadow-2xl"
                    >
                        <div className="flex items-center justify-between">
                            <h3 className="text-lg font-black text-[#101b0d]">
                                {editingId ? 'Editar Manutenção' : 'Registar Manutenção'}
                            </h3>
                            <button
                                type="button"
                                onClick={() => setModalOpen(false)}
                                className="w-9 h-9 rounded-full bg-[#f7f8f6] flex items-center justify-center text-gray-500"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        {modalError && (
                            <FleetFeedbackBanner
                                feedback={{ type: 'error', text: modalError }}
                                onDismiss={() => setModalError(null)}
                            />
                        )}

                        <div>
                            <label className="text-xs font-bold text-[#101b0d] block mb-1">Viatura *</label>
                            <select
                                value={vehicleId}
                                onChange={(e) => setVehicleId(e.target.value)}
                                required
                                className="w-full h-11 rounded-2xl bg-[#f7f8f6] border border-gray-200 px-3.5 text-sm font-bold text-[#101b0d] outline-none"
                            >
                                {vehicles.map((v) => (
                                    <option key={v.id} value={v.id}>
                                        {v.plate} — {[v.make, v.model].filter(Boolean).join(' ')}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label className="text-xs font-bold text-[#101b0d] block mb-1">Título / Descrição *</label>
                            <Input
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                placeholder="Ex: Mudança de óleo e filtros"
                                required
                                className="h-11 rounded-2xl bg-[#f7f8f6]"
                            />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="text-xs font-bold text-[#101b0d] block mb-1">Categoria</label>
                                <select
                                    value={category}
                                    onChange={(e) => setCategory(e.target.value as FleetMaintenanceCategory)}
                                    className="w-full h-11 rounded-2xl bg-[#f7f8f6] border border-gray-200 px-3 text-sm font-bold outline-none"
                                >
                                    {(Object.keys(CATEGORY_LABEL) as FleetMaintenanceCategory[]).map((k) => (
                                        <option key={k} value={k}>
                                            {CATEGORY_LABEL[k]}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="text-xs font-bold text-[#101b0d] block mb-1">Estado</label>
                                <select
                                    value={status}
                                    onChange={(e) => setStatus(e.target.value as FleetMaintenanceStatus)}
                                    className="w-full h-11 rounded-2xl bg-[#f7f8f6] border border-gray-200 px-3 text-sm font-bold outline-none"
                                >
                                    <option value="SCHEDULED">Agendada</option>
                                    <option value="IN_PROGRESS">Em Oficina</option>
                                    <option value="DONE">Concluída</option>
                                    <option value="CANCELLED">Cancelada</option>
                                </select>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                                <label className="text-xs font-bold text-[#101b0d] block mb-1">Custo (MT)</label>
                                <Input
                                    type="number"
                                    min={0}
                                    value={costMzn}
                                    onChange={(e) => setCostMzn(e.target.value)}
                                    className="h-11 rounded-2xl bg-[#f7f8f6] tabular-nums"
                                />
                            </div>
                            <div>
                                <label className="text-xs font-bold text-[#101b0d] block mb-1">Odómetro (km)</label>
                                <Input
                                    type="number"
                                    min={0}
                                    value={odometerKm}
                                    onChange={(e) => setOdometerKm(e.target.value)}
                                    placeholder="84000"
                                    className="h-11 rounded-2xl bg-[#f7f8f6] tabular-nums"
                                />
                            </div>
                            <div>
                                <label className="text-xs font-bold text-[#101b0d] block mb-1">Data prevista</label>
                                <Input
                                    type="date"
                                    value={scheduledDate}
                                    onChange={(e) => setScheduledDate(e.target.value)}
                                    className="h-11 rounded-2xl bg-[#f7f8f6]"
                                />
                            </div>
                        </div>

                        <div>
                            <label className="text-xs font-bold text-[#101b0d] block mb-1">Notas da oficina</label>
                            <Input
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                placeholder="Peças substituídas ou oficina responsável"
                                className="h-11 rounded-2xl bg-[#f7f8f6]"
                            />
                        </div>

                        <label className="flex items-start gap-2.5 p-3 rounded-2xl bg-[#f7f8f6] text-xs cursor-pointer">
                            <input
                                type="checkbox"
                                checked={syncVehicleStatus}
                                onChange={(e) => setSyncVehicleStatus(e.target.checked)}
                                className="mt-0.5 h-4 w-4 accent-[#101b0d]"
                            />
                            <span className="font-semibold text-[#101b0d]">
                                <CheckCircle2 size={12} className="inline mr-1 text-[#0a9e52]" />
                                Alternar estado da viatura automaticamente (Em Manutenção quando em oficina; regressa a Activa apenas se estava em manutenção)
                            </span>
                        </label>

                        <div className="flex gap-2.5 pt-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setModalOpen(false)}
                                className="flex-1 h-12 rounded-2xl font-bold"
                            >
                                Cancelar
                            </Button>
                            <Button
                                type="submit"
                                disabled={saving}
                                className="flex-1 h-12 rounded-2xl bg-[#101b0d] hover:bg-black text-white font-extrabold"
                            >
                                {saving ? 'A guardar…' : 'Guardar Ordem'}
                            </Button>
                        </div>
                    </form>
                </div>
            )}

            <FleetConfirmDialog
                open={Boolean(deletingItem)}
                title="Remover registo de manutenção"
                description={`Pretende eliminar "${deletingItem?.title ?? ''}" do histórico de manutenção?`}
                confirmLabel="Remover"
                loading={saving}
                onConfirm={() => void handleDelete()}
                onCancel={() => setDeletingItem(null)}
            />
        </div>
    );
}
