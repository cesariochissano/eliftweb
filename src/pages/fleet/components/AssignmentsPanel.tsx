import { useMemo, useState } from 'react';
import { Calendar, Car, History, Link as LinkIcon, Plus, User, X } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { ELIFT_SERVICES, getDriverFullName, normalizeEliftServiceType } from '../../../services/fleet-core';
import { FleetService } from '../../../services/fleet.service';
import type {
    FleetAssignmentRecord,
    FleetDriverRow,
    FleetRecord,
    FleetVehicleRecord,
} from '../../../types/fleet';
import { FleetConfirmDialog, FleetFeedbackBanner } from './FleetConfirmDialog';

interface AssignmentsPanelProps {
    fleet: FleetRecord;
    drivers: FleetDriverRow[];
    vehicles: FleetVehicleRecord[];
    assignments: FleetAssignmentRecord[];
    onRefresh: () => Promise<void> | void;
}

export default function AssignmentsPanel({
    fleet,
    drivers,
    vehicles,
    assignments,
    onRefresh,
}: AssignmentsPanelProps) {
    const [tab, setTab] = useState<'ACTIVE' | 'HISTORY'>('ACTIVE');
    const [selectedDriverId, setSelectedDriverId] = useState('');
    const [selectedVehicleId, setSelectedVehicleId] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [endingAssignment, setEndingAssignment] = useState<FleetAssignmentRecord | null>(null);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

    const activeAssignments = useMemo(
        () => assignments.filter((a) => a.status === 'ACTIVE'),
        [assignments]
    );
    const endedAssignments = useMemo(
        () => assignments.filter((a) => a.status === 'ENDED'),
        [assignments]
    );

    const assignedDriverIds = useMemo(
        () => new Set(activeAssignments.map((a) => a.driver_id)),
        [activeAssignments]
    );
    const assignedVehicleIds = useMemo(
        () => new Set(activeAssignments.map((a) => a.vehicle_id)),
        [activeAssignments]
    );

    const availableDrivers = useMemo(
        () =>
            drivers.filter(
                (d) =>
                    d.fleet_membership_status === 'ACTIVE' &&
                    !assignedDriverIds.has(d.id)
            ),
        [drivers, assignedDriverIds]
    );

    const availableVehicles = useMemo(
        () =>
            vehicles.filter(
                (v) => v.status === 'ACTIVE' && !assignedVehicleIds.has(v.id)
            ),
        [vehicles, assignedVehicleIds]
    );

    const driverById = useMemo(() => {
        const m = new Map<string, FleetDriverRow>();
        for (const d of drivers) m.set(d.id, d);
        return m;
    }, [drivers]);

    const vehicleById = useMemo(() => {
        const m = new Map<string, FleetVehicleRecord>();
        for (const v of vehicles) m.set(v.id, v);
        return m;
    }, [vehicles]);

    const handleCreateAssignment = async () => {
        if (!selectedDriverId || !selectedVehicleId || submitting) return;
        setSubmitting(true);
        setFeedback(null);
        try {
            await FleetService.assignVehicleToDriver(fleet.id, selectedDriverId, selectedVehicleId);
            setSelectedDriverId('');
            setSelectedVehicleId('');
            setFeedback({
                type: 'ok',
                text: 'Viatura atribuída e categoria do motorista sincronizada no sistema.',
            });
            await onRefresh();
        } catch (err) {
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Erro ao atribuir viatura.',
            });
        } finally {
            setSubmitting(false);
        }
    };

    const handleEndAssignment = async () => {
        if (!endingAssignment) return;
        setSubmitting(true);
        setFeedback(null);
        try {
            await FleetService.endVehicleAssignment(endingAssignment.id);
            setEndingAssignment(null);
            setFeedback({ type: 'ok', text: 'Atribuição encerrada. Viatura e motorista libertados.' });
            await onRefresh();
        } catch (err) {
            setEndingAssignment(null);
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Não foi possível encerrar a atribuição.',
            });
        } finally {
            setSubmitting(false);
        }
    };

    const visibleList = tab === 'ACTIVE' ? activeAssignments : endedAssignments;

    return (
        <div className="space-y-5">
            <FleetFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

            {/* Create 1:1 Assignment Card */}
            <div className="bg-white rounded-3xl p-5 border border-gray-200/80 shadow-sm space-y-4">
                <div className="flex items-center justify-between gap-2">
                    <div>
                        <h3 className="font-extrabold text-base text-[#101b0d] flex items-center gap-2">
                            <Plus size={18} className="text-[#0a9e52]" />
                            Nova Atribuição 1:1
                        </h3>
                        <p className="text-xs text-gray-500 mt-0.5">
                            Apenas motoristas activos sem viatura e viaturas activas disponíveis são elegíveis.
                        </p>
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                    <div>
                        <label className="text-[11px] font-extrabold uppercase tracking-wider text-gray-500 block mb-1.5">
                            Motorista livre ({availableDrivers.length})
                        </label>
                        <select
                            value={selectedDriverId}
                            onChange={(e) => setSelectedDriverId(e.target.value)}
                            className="w-full h-12 rounded-2xl bg-[#f7f8f6] border border-gray-200 px-3.5 text-sm font-bold text-[#101b0d] outline-none"
                        >
                            <option value="">Seleccionar motorista…</option>
                            {availableDrivers.map((d) => (
                                <option key={d.id} value={d.id}>
                                    {getDriverFullName(d)} ({ELIFT_SERVICES[normalizeEliftServiceType(d.service_type)].shortLabel})
                                </option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label className="text-[11px] font-extrabold uppercase tracking-wider text-gray-500 block mb-1.5">
                            Viatura livre ({availableVehicles.length})
                        </label>
                        <select
                            value={selectedVehicleId}
                            onChange={(e) => setSelectedVehicleId(e.target.value)}
                            className="w-full h-12 rounded-2xl bg-[#f7f8f6] border border-gray-200 px-3.5 text-sm font-bold text-[#101b0d] outline-none"
                        >
                            <option value="">Seleccionar viatura…</option>
                            {availableVehicles.map((v) => (
                                <option key={v.id} value={v.id}>
                                    {v.plate} — {[v.make, v.model].filter(Boolean).join(' ')} ({ELIFT_SERVICES[normalizeEliftServiceType(v.service_type)].shortLabel})
                                </option>
                            ))}
                        </select>
                    </div>

                    <Button
                        type="button"
                        disabled={!selectedDriverId || !selectedVehicleId || submitting}
                        onClick={() => void handleCreateAssignment()}
                        className="h-12 rounded-2xl bg-[#101b0d] hover:bg-black text-white font-extrabold"
                    >
                        {submitting ? 'A vincular…' : 'Confirmar Atribuição'}
                    </Button>
                </div>
            </div>

            {/* Active / History Tabs */}
            <div className="flex items-center gap-2">
                <button
                    type="button"
                    onClick={() => setTab('ACTIVE')}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-extrabold transition-all ${
                        tab === 'ACTIVE'
                            ? 'bg-[#101b0d] text-white'
                            : 'bg-white border border-gray-200 text-gray-600'
                    }`}
                >
                    <LinkIcon size={13} /> Activas ({activeAssignments.length})
                </button>
                <button
                    type="button"
                    onClick={() => setTab('HISTORY')}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-extrabold transition-all ${
                        tab === 'HISTORY'
                            ? 'bg-[#101b0d] text-white'
                            : 'bg-white border border-gray-200 text-gray-600'
                    }`}
                >
                    <History size={13} /> Histórico ({endedAssignments.length})
                </button>
            </div>

            {visibleList.length === 0 ? (
                <div className="bg-white rounded-3xl border border-dashed border-gray-200 p-10 text-center space-y-2">
                    <LinkIcon size={28} className="mx-auto text-gray-300" />
                    <p className="font-extrabold text-[#101b0d] text-sm">
                        {tab === 'ACTIVE'
                            ? 'Nenhuma atribuição activa neste momento.'
                            : 'Ainda não existe histórico de atribuições encerradas.'}
                    </p>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {visibleList.map((a) => {
                        const driverRow = driverById.get(a.driver_id);
                        const driverName = driverRow
                            ? getDriverFullName(driverRow)
                            : [a.driver_profile?.first_name, a.driver_profile?.last_name]
                                  .filter(Boolean)
                                  .join(' ') || `Motorista ${a.driver_id.slice(0, 6)}`;
                        const vehicle = vehicleById.get(a.vehicle_id) ?? a.vehicle;
                        const svcLabel = ELIFT_SERVICES[normalizeEliftServiceType(vehicle?.service_type)].label;

                        return (
                            <div
                                key={a.id}
                                className="bg-white rounded-3xl p-5 border border-gray-200/80 shadow-sm relative overflow-hidden space-y-4"
                            >
                                <div
                                    className={`absolute top-0 left-0 w-1.5 h-full ${
                                        a.status === 'ACTIVE' ? 'bg-[#10d772]' : 'bg-gray-200'
                                    }`}
                                />
                                <div className="flex items-start justify-between gap-2 pl-2">
                                    <div>
                                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400 flex items-center gap-1">
                                            <User size={12} /> Motorista
                                        </span>
                                        <p className="font-extrabold text-sm text-[#101b0d] mt-0.5">{driverName}</p>
                                    </div>
                                    {a.status === 'ACTIVE' ? (
                                        <button
                                            type="button"
                                            onClick={() => setEndingAssignment(a)}
                                            aria-label="Encerrar atribuição"
                                            className="w-8 h-8 rounded-full bg-red-50 text-red-600 hover:bg-red-100 flex items-center justify-center shrink-0"
                                        >
                                            <X size={15} />
                                        </button>
                                    ) : (
                                        <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-gray-100 text-gray-500">
                                            Encerrada
                                        </span>
                                    )}
                                </div>

                                <div className="pl-2 space-y-2.5">
                                    <div className="bg-[#f7f8f6] rounded-2xl p-3">
                                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400 flex items-center gap-1">
                                            <Car size={12} /> Viatura
                                        </span>
                                        <div className="flex items-center justify-between gap-2 mt-1">
                                            <span className="font-bold text-sm text-[#101b0d] truncate">
                                                {[vehicle?.make, vehicle?.model].filter(Boolean).join(' ') || 'Viatura'}
                                            </span>
                                            <span className="font-mono text-[11px] font-black bg-[#101b0d] text-white px-2 py-0.5 rounded-md shrink-0">
                                                {vehicle?.plate ?? '—'}
                                            </span>
                                        </div>
                                        <span className="text-[11px] text-gray-500 block mt-0.5">{svcLabel}</span>
                                    </div>

                                    <div className="text-[11px] font-semibold text-gray-500 flex items-center gap-1.5">
                                        <Calendar size={12} />
                                        <span>
                                            Início: {new Date(a.started_at).toLocaleDateString('pt-MZ')}
                                            {a.ended_at
                                                ? ` · Fim: ${new Date(a.ended_at).toLocaleDateString('pt-MZ')}`
                                                : ''}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            <FleetConfirmDialog
                open={Boolean(endingAssignment)}
                title="Encerrar atribuição de viatura"
                description="O motorista deixará de estar vinculado a esta viatura e ambos ficarão disponíveis para novas atribuições."
                confirmLabel="Encerrar Atribuição"
                loading={submitting}
                onConfirm={() => void handleEndAssignment()}
                onCancel={() => setEndingAssignment(null)}
            />
        </div>
    );
}
