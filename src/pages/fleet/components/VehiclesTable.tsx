import React, { useMemo, useState } from 'react';
import {
    AlertTriangle,
    CalendarClock,
    Car,
    CheckCircle2,
    Edit,
    Plus,
    Search,
    Trash2,
    Wrench,
    X,
} from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { ELIFT_SERVICES, getDriverFullName, normalizeEliftServiceType } from '../../../services/fleet-core';
import { FleetService } from '../../../services/fleet.service';
import type {
    EliftServiceType,
    FleetAssignmentRecord,
    FleetDriverRow,
    FleetGarageRecord,
    FleetRecord,
    FleetVehicleRecord,
    FleetViewId,
    VehicleStatus,
} from '../../../types/fleet';
import { FleetConfirmDialog, FleetFeedbackBanner } from './FleetConfirmDialog';
import car3d from '../../../assets/3d/car_3d.png';
import bike3d from '../../../assets/3d/bike_3d.png';
import tuktuk3d from '../../../assets/3d/tuktuk_3d.png';
import truck3d from '../../../assets/3d/truck_3d.png';

const SERVICE_IMAGES: Record<EliftServiceType, string> = {
    drive: car3d,
    txopela: tuktuk3d,
    bike: bike3d,
    carga: truck3d,
};

const VEHICLE_STATUS_BADGE: Record<VehicleStatus, { label: string; className: string }> = {
    ACTIVE: { label: 'Activa', className: 'bg-[#10d772]/15 text-[#0a9e52]' },
    MAINTENANCE: { label: 'Manutenção', className: 'bg-amber-50 text-amber-700' },
    INACTIVE: { label: 'Inactiva', className: 'bg-gray-100 text-gray-600' },
};

interface VehiclesTableProps {
    fleet: FleetRecord;
    vehicles: FleetVehicleRecord[];
    assignments: FleetAssignmentRecord[];
    drivers: FleetDriverRow[];
    garages: FleetGarageRecord[];
    onRefresh: () => Promise<void> | void;
    onNavigateToView?: (view: FleetViewId) => void;
}

interface VehicleFormState {
    plate: string;
    make: string;
    model: string;
    year: string;
    color: string;
    service_type: EliftServiceType;
    status: VehicleStatus;
    insurance_expires_at: string;
    inspection_expires_at: string;
    garage_id: string;
    notes: string;
}

function getDefaultFormState(): VehicleFormState {
    return {
        plate: '',
        make: '',
        model: '',
        year: String(new Date().getFullYear()),
        color: '',
        service_type: 'drive',
        status: 'ACTIVE',
        insurance_expires_at: '',
        inspection_expires_at: '',
        garage_id: '',
        notes: '',
    };
}

function isExpiringSoon(dateIso: string | null): 'expired' | 'soon' | null {
    if (!dateIso) return null;
    const target = new Date(dateIso);
    if (Number.isNaN(target.getTime())) return null;
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    if (target < now) return 'expired';
    const limit = new Date(now);
    limit.setDate(limit.getDate() + 30);
    return target <= limit ? 'soon' : null;
}

export default function VehiclesTable({
    fleet,
    vehicles,
    assignments,
    drivers,
    garages,
    onRefresh,
    onNavigateToView,
}: VehiclesTableProps) {
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState<'ALL' | VehicleStatus>('ALL');
    const [modalOpen, setModalOpen] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [form, setForm] = useState<VehicleFormState>(getDefaultFormState);
    const [saving, setSaving] = useState(false);
    const [deletingVehicle, setDeletingVehicle] = useState<FleetVehicleRecord | null>(null);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
    const [modalError, setModalError] = useState<string | null>(null);

    const driverById = useMemo(() => {
        const m = new Map<string, FleetDriverRow>();
        for (const d of drivers) m.set(d.id, d);
        return m;
    }, [drivers]);

    const activeAssignmentByVehicle = useMemo(() => {
        const m = new Map<string, FleetAssignmentRecord>();
        for (const a of assignments) {
            if (a.status === 'ACTIVE') m.set(a.vehicle_id, a);
        }
        return m;
    }, [assignments]);

    const garageById = useMemo(() => {
        const m = new Map<string, FleetGarageRecord>();
        for (const g of garages) m.set(g.id, g);
        return m;
    }, [garages]);

    const filteredVehicles = useMemo(() => {
        const q = search.trim().toLowerCase();
        return vehicles.filter((v) => {
            if (statusFilter !== 'ALL' && v.status !== statusFilter) return false;
            if (!q) return true;
            return (
                v.plate.toLowerCase().includes(q) ||
                v.model.toLowerCase().includes(q) ||
                (v.make ?? '').toLowerCase().includes(q)
            );
        });
    }, [vehicles, search, statusFilter]);

    const openCreateModal = () => {
        setEditingId(null);
        setForm(getDefaultFormState());
        setModalError(null);
        setModalOpen(true);
    };

    const openEditModal = (v: FleetVehicleRecord) => {
        setEditingId(v.id);
        setForm({
            plate: v.plate,
            make: v.make ?? '',
            model: v.model,
            year: v.year ? String(v.year) : '',
            color: v.color ?? '',
            service_type: normalizeEliftServiceType(v.service_type),
            status: v.status,
            insurance_expires_at: v.insurance_expires_at ?? '',
            inspection_expires_at: v.inspection_expires_at ?? '',
            garage_id: v.garage_id ?? '',
            notes: v.notes ?? '',
        });
        setModalError(null);
        setModalOpen(true);
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (saving) return;
        setSaving(true);
        setFeedback(null);
        setModalError(null);

        try {
            const parsedYear = form.year.trim() ? Number.parseInt(form.year, 10) : null;
            await FleetService.upsertVehicle(
                fleet.id,
                {
                    plate: form.plate,
                    make: form.make,
                    model: form.model,
                    year: parsedYear && Number.isFinite(parsedYear) ? parsedYear : null,
                    color: form.color,
                    service_type: form.service_type,
                    status: form.status,
                    insurance_expires_at: form.insurance_expires_at || null,
                    inspection_expires_at: form.inspection_expires_at || null,
                    garage_id: form.garage_id || null,
                    notes: form.notes,
                },
                editingId ?? undefined
            );
            setModalOpen(false);
            setModalError(null);
            setFeedback({
                type: 'ok',
                text: editingId ? 'Viatura actualizada com sucesso.' : 'Viatura adicionada à frota.',
            });
            await onRefresh();
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'Erro ao guardar viatura.';
            setModalError(msg);
            setFeedback({
                type: 'error',
                text: msg,
            });
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteConfirm = async () => {
        if (!deletingVehicle) return;
        setSaving(true);
        setFeedback(null);
        try {
            await FleetService.deleteVehicle(deletingVehicle.id);
            setDeletingVehicle(null);
            setFeedback({ type: 'ok', text: 'Viatura removida da frota.' });
            await onRefresh();
        } catch (err) {
            setDeletingVehicle(null);
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Não foi possível remover a viatura.',
            });
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="space-y-4">
            <FleetFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-1 flex-col sm:flex-row sm:items-center gap-2.5">
                    <div className="relative flex-1 max-w-md">
                        <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                        <input
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Procurar por matrícula, marca ou modelo…"
                            className="w-full h-11 bg-white border border-gray-200/80 rounded-2xl pl-10 pr-4 text-sm outline-none focus:border-[#10d772]"
                        />
                    </div>
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                        {(
                            [
                                { id: 'ALL', label: `Todas (${vehicles.length})` },
                                {
                                    id: 'ACTIVE',
                                    label: `Activas (${vehicles.filter((v) => v.status === 'ACTIVE').length})`,
                                },
                                {
                                    id: 'MAINTENANCE',
                                    label: `Manutenção (${vehicles.filter((v) => v.status === 'MAINTENANCE').length})`,
                                },
                                {
                                    id: 'INACTIVE',
                                    label: `Inactivas (${vehicles.filter((v) => v.status === 'INACTIVE').length})`,
                                },
                            ] as const
                        ).map((tab) => (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setStatusFilter(tab.id)}
                                className={`px-3 py-2 rounded-full text-xs font-extrabold whitespace-nowrap transition-all ${
                                    statusFilter === tab.id
                                        ? 'bg-[#101b0d] text-white'
                                        : 'bg-white border border-gray-200/80 text-gray-600'
                                }`}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>
                </div>

                <Button
                    type="button"
                    onClick={openCreateModal}
                    className="h-11 rounded-full bg-[#101b0d] hover:bg-black text-white font-extrabold px-5 shrink-0"
                >
                    <Plus size={17} className="mr-1.5 text-[#10d772]" /> Adicionar Viatura
                </Button>
            </div>

            {filteredVehicles.length === 0 ? (
                <div className="bg-white rounded-3xl border border-dashed border-gray-200 p-10 text-center space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-[#f7f8f6] text-gray-400 flex items-center justify-center mx-auto">
                        <Car size={22} />
                    </div>
                    <div>
                        <p className="font-extrabold text-[#101b0d]">
                            {vehicles.length === 0 ? 'Ainda sem viaturas na frota' : 'Nenhuma viatura encontrada'}
                        </p>
                        <p className="text-xs text-gray-500 mt-1">
                            Registe carros, txopelas, motorizadas ou carrinhas alinhadas com os serviços eLift.
                        </p>
                    </div>
                    {vehicles.length === 0 && (
                        <Button
                            type="button"
                            onClick={openCreateModal}
                            className="rounded-full bg-[#101b0d] text-white font-extrabold px-5"
                        >
                            Registar Primeira Viatura
                        </Button>
                    )}
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {filteredVehicles.map((v) => {
                        const serviceType = normalizeEliftServiceType(v.service_type);
                        const serviceMeta = ELIFT_SERVICES[serviceType];
                        const statusMeta = VEHICLE_STATUS_BADGE[v.status];
                        const assignment = activeAssignmentByVehicle.get(v.id);
                        const assignedDriver = assignment ? driverById.get(assignment.driver_id) : null;
                        const garage = v.garage_id ? garageById.get(v.garage_id) : null;
                        const insuranceState = isExpiringSoon(v.insurance_expires_at);
                        const inspectionState = isExpiringSoon(v.inspection_expires_at);

                        return (
                            <div
                                key={v.id}
                                className="bg-white rounded-3xl p-4 sm:p-5 border border-gray-200/80 shadow-sm flex flex-col justify-between gap-4"
                            >
                                <div className="space-y-3">
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div className="w-14 h-12 rounded-2xl bg-[#f7f8f6] border border-gray-200/70 flex items-center justify-center p-1 shrink-0">
                                                <img
                                                    src={SERVICE_IMAGES[serviceType]}
                                                    alt={serviceMeta.label}
                                                    className="w-full h-full object-contain"
                                                />
                                            </div>
                                            <div className="min-w-0">
                                                <span className="inline-block font-mono text-[11px] font-black bg-[#101b0d] text-white px-2.5 py-0.5 rounded-lg">
                                                    {v.plate}
                                                </span>
                                                <h3 className="font-extrabold text-sm text-[#101b0d] truncate mt-1">
                                                    {[v.make, v.model].filter(Boolean).join(' ')}
                                                    {v.year ? ` (${v.year})` : ''}
                                                </h3>
                                            </div>
                                        </div>
                                        <span
                                            className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase shrink-0 ${statusMeta.className}`}
                                        >
                                            {statusMeta.label}
                                        </span>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                                        <span className="px-2.5 py-0.5 rounded-full bg-[#f7f8f6] text-[#101b0d]">
                                            {serviceMeta.label}
                                        </span>
                                        {v.color && (
                                            <span className="px-2.5 py-0.5 rounded-full bg-[#f7f8f6] text-gray-600">
                                                {v.color}
                                            </span>
                                        )}
                                        {garage && (
                                            <span className="px-2.5 py-0.5 rounded-full bg-[#f7f8f6] text-gray-600">
                                                Base: {garage.name}
                                            </span>
                                        )}
                                    </div>

                                    {(insuranceState || inspectionState) && (
                                        <div className="rounded-2xl bg-red-50/80 border border-red-200/70 px-3 py-2 text-[11px] font-bold text-red-700 flex items-center gap-1.5">
                                            <AlertTriangle size={13} className="shrink-0" />
                                            <span>
                                                {insuranceState === 'expired' || inspectionState === 'expired'
                                                    ? 'Seguro ou inspecção caducada'
                                                    : 'Seguro ou inspecção vence em menos de 30 dias'}
                                            </span>
                                        </div>
                                    )}
                                </div>

                                <div className="pt-3 border-t border-gray-100 flex items-center justify-between gap-2">
                                    {assignedDriver ? (
                                        <div className="flex items-center gap-1.5 text-xs font-bold text-[#0a9e52] min-w-0">
                                            <CheckCircle2 size={14} className="shrink-0" />
                                            <span className="truncate">{getDriverFullName(assignedDriver)}</span>
                                        </div>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => onNavigateToView?.('assignments')}
                                            className="text-xs font-extrabold text-[#101b0d] hover:text-[#0a9e52]"
                                        >
                                            Sem condutor · Atribuir →
                                        </button>
                                    )}

                                    <div className="flex items-center gap-1 shrink-0">
                                        <button
                                            type="button"
                                            onClick={() => openEditModal(v)}
                                            aria-label={`Editar viatura ${v.plate}`}
                                            className="w-8 h-8 rounded-full bg-[#f7f8f6] hover:bg-gray-200 flex items-center justify-center text-gray-600"
                                        >
                                            <Edit size={14} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setDeletingVehicle(v)}
                                            aria-label={`Remover viatura ${v.plate}`}
                                            className="w-8 h-8 rounded-full bg-red-50 hover:bg-red-100 flex items-center justify-center text-red-600"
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

            {/* Add / Edit Modal */}
            {modalOpen && (
                <div
                    className="fixed inset-0 z-[110] bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
                    role="dialog"
                    aria-modal="true"
                >
                    <form
                        onSubmit={handleSave}
                        className="bg-white w-full sm:max-w-xl rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 max-h-[90dvh] overflow-y-auto space-y-5 shadow-2xl"
                    >
                        <div className="flex items-center justify-between">
                            <h3 className="text-lg font-black text-[#101b0d]">
                                {editingId ? 'Editar Viatura' : 'Nova Viatura eLift'}
                            </h3>
                            <button
                                type="button"
                                onClick={() => setModalOpen(false)}
                                aria-label="Fechar formulário"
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
                            <label className="text-[11px] font-extrabold uppercase tracking-wider text-gray-500 block mb-2">
                                Categoria eLift *
                            </label>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                {(Object.keys(ELIFT_SERVICES) as EliftServiceType[]).map((svcKey) => {
                                    const svc = ELIFT_SERVICES[svcKey];
                                    const active = form.service_type === svcKey;
                                    return (
                                        <button
                                            key={svcKey}
                                            type="button"
                                            onClick={() => setForm((f) => ({ ...f, service_type: svcKey }))}
                                            className={`p-2.5 rounded-2xl border-2 text-center transition-all ${
                                                active
                                                    ? 'border-[#10d772] bg-[#10d772]/10'
                                                    : 'border-gray-200/80 bg-[#f7f8f6]'
                                            }`}
                                        >
                                            <img
                                                src={SERVICE_IMAGES[svcKey]}
                                                alt={svc.label}
                                                className="w-12 h-8 object-contain mx-auto mb-1"
                                            />
                                            <span className="text-[11px] font-extrabold text-[#101b0d] block">
                                                {svc.label}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="text-xs font-bold text-[#101b0d] block mb-1">Matrícula *</label>
                                <Input
                                    value={form.plate}
                                    onChange={(e) => setForm((f) => ({ ...f, plate: e.target.value.toUpperCase() }))}
                                    placeholder="MPM 123 MC"
                                    required
                                    className="h-11 rounded-2xl bg-[#f7f8f6] uppercase font-mono"
                                />
                            </div>
                            <div>
                                <label className="text-xs font-bold text-[#101b0d] block mb-1">Estado Operacional</label>
                                <select
                                    value={form.status}
                                    onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as VehicleStatus }))}
                                    className="w-full h-11 rounded-2xl bg-[#f7f8f6] border border-gray-200 px-3.5 text-sm font-bold text-[#101b0d] outline-none"
                                >
                                    <option value="ACTIVE">Activa (Disponível)</option>
                                    <option value="MAINTENANCE">Em Manutenção</option>
                                    <option value="INACTIVE">Inactiva</option>
                                </select>
                            </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                            <div className="col-span-1 sm:col-span-1">
                                <label className="text-xs font-bold text-[#101b0d] block mb-1">Marca</label>
                                <Input
                                    value={form.make}
                                    onChange={(e) => setForm((f) => ({ ...f, make: e.target.value }))}
                                    placeholder="Toyota"
                                    className="h-11 rounded-2xl bg-[#f7f8f6]"
                                />
                            </div>
                            <div className="col-span-1 sm:col-span-1">
                                <label className="text-xs font-bold text-[#101b0d] block mb-1">Modelo *</label>
                                <Input
                                    value={form.model}
                                    onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))}
                                    placeholder="Ractis"
                                    required
                                    className="h-11 rounded-2xl bg-[#f7f8f6]"
                                />
                            </div>
                            <div>
                                <label className="text-xs font-bold text-[#101b0d] block mb-1">Ano</label>
                                <Input
                                    type="number"
                                    value={form.year}
                                    onChange={(e) => setForm((f) => ({ ...f, year: e.target.value }))}
                                    placeholder="2020"
                                    className="h-11 rounded-2xl bg-[#f7f8f6] tabular-nums"
                                />
                            </div>
                            <div>
                                <label className="text-xs font-bold text-[#101b0d] block mb-1">Cor</label>
                                <Input
                                    value={form.color}
                                    onChange={(e) => setForm((f) => ({ ...f, color: e.target.value }))}
                                    placeholder="Branco"
                                    className="h-11 rounded-2xl bg-[#f7f8f6]"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                                <label className="text-xs font-bold text-[#101b0d] flex items-center gap-1 mb-1">
                                    <CalendarClock size={12} /> Validade Seguro
                                </label>
                                <Input
                                    type="date"
                                    value={form.insurance_expires_at}
                                    onChange={(e) => setForm((f) => ({ ...f, insurance_expires_at: e.target.value }))}
                                    className="h-11 rounded-2xl bg-[#f7f8f6]"
                                />
                            </div>
                            <div>
                                <label className="text-xs font-bold text-[#101b0d] flex items-center gap-1 mb-1">
                                    <Wrench size={12} /> Validade Inspecção
                                </label>
                                <Input
                                    type="date"
                                    value={form.inspection_expires_at}
                                    onChange={(e) => setForm((f) => ({ ...f, inspection_expires_at: e.target.value }))}
                                    className="h-11 rounded-2xl bg-[#f7f8f6]"
                                />
                            </div>
                            <div>
                                <label className="text-xs font-bold text-[#101b0d] block mb-1">Garagem / Base</label>
                                <select
                                    value={form.garage_id}
                                    onChange={(e) => setForm((f) => ({ ...f, garage_id: e.target.value }))}
                                    className="w-full h-11 rounded-2xl bg-[#f7f8f6] border border-gray-200 px-3 text-sm font-semibold text-[#101b0d] outline-none"
                                >
                                    <option value="">Sem base associada</option>
                                    {garages.map((g) => (
                                        <option key={g.id} value={g.id}>
                                            {g.name}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        <div>
                            <label className="text-xs font-bold text-[#101b0d] block mb-1">
                                Notas internas (opcional)
                            </label>
                            <Input
                                value={form.notes}
                                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                                placeholder="Ex: Seguro contra todos os riscos, GPS instalado"
                                className="h-11 rounded-2xl bg-[#f7f8f6]"
                            />
                        </div>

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
                                {saving ? 'A guardar…' : editingId ? 'Guardar Alterações' : 'Registar Viatura'}
                            </Button>
                        </div>
                    </form>
                </div>
            )}

            <FleetConfirmDialog
                open={Boolean(deletingVehicle)}
                title="Remover viatura da frota"
                description={`Tem a certeza de que pretende eliminar a viatura ${deletingVehicle?.plate ?? ''}? Esta acção só deve ser feita se não existirem atribuições ou registos activos.`}
                confirmLabel="Remover viatura"
                loading={saving}
                onConfirm={() => void handleDeleteConfirm()}
                onCancel={() => setDeletingVehicle(null)}
            />
        </div>
    );
}
