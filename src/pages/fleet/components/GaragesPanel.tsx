import React, { useMemo, useState } from 'react';
import { Car, Edit, MapPin, Phone, Plus, Trash2, Warehouse, X } from 'lucide-react';
import MapComponent from '../../../components/map/Map';
import { MapErrorBoundary } from '../../../components/map/MapErrorBoundary';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { FleetService } from '../../../services/fleet.service';
import type { FleetGarageRecord, FleetRecord, FleetVehicleRecord } from '../../../types/fleet';
import { FleetConfirmDialog, FleetFeedbackBanner } from './FleetConfirmDialog';

interface GaragesPanelProps {
    fleet: FleetRecord;
    garages: FleetGarageRecord[];
    vehicles: FleetVehicleRecord[];
    onRefresh: () => Promise<void> | void;
}

export default function GaragesPanel({ fleet, garages, vehicles, onRefresh }: GaragesPanelProps) {
    const [modalOpen, setModalOpen] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [name, setName] = useState('');
    const [neighborhood, setNeighborhood] = useState('');
    const [address, setAddress] = useState('');
    const [capacity, setCapacity] = useState('10');
    const [contactPhone, setContactPhone] = useState('');
    const [isActive, setIsActive] = useState(true);
    const [pickedCoord, setPickedCoord] = useState<{ lat: number; lng: number } | null>(null);
    const [saving, setSaving] = useState(false);
    const [deletingGarage, setDeletingGarage] = useState<FleetGarageRecord | null>(null);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
    const [modalError, setModalError] = useState<string | null>(null);

    const vehiclesCountByGarage = useMemo(() => {
        const counts = new Map<string, number>();
        for (const v of vehicles) {
            if (v.garage_id) {
                counts.set(v.garage_id, (counts.get(v.garage_id) ?? 0) + 1);
            }
        }
        return counts;
    }, [vehicles]);

    const openCreate = () => {
        setEditingId(null);
        setName('');
        setNeighborhood('');
        setAddress('');
        setCapacity('10');
        setContactPhone(fleet.phone ?? '');
        setIsActive(true);
        setPickedCoord(null);
        setModalError(null);
        setModalOpen(true);
    };

    const openEdit = (g: FleetGarageRecord) => {
        setEditingId(g.id);
        setName(g.name);
        setNeighborhood(g.neighborhood ?? '');
        setAddress(g.address ?? '');
        setCapacity(String(g.capacity ?? 10));
        setContactPhone(g.contact_phone ?? '');
        setIsActive(g.is_active);
        setPickedCoord(
            typeof g.lat === 'number' && typeof g.lng === 'number'
                ? { lat: g.lat, lng: g.lng }
                : null
        );
        setModalError(null);
        setModalOpen(true);
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!name.trim() || saving) return;
        setSaving(true);
        setFeedback(null);
        setModalError(null);
        try {
            await FleetService.upsertGarage(
                fleet.id,
                {
                    name,
                    neighborhood,
                    address,
                    capacity: Math.max(1, Number.parseInt(capacity, 10) || 10),
                    contact_phone: contactPhone,
                    is_active: isActive,
                    lat: pickedCoord?.lat ?? null,
                    lng: pickedCoord?.lng ?? null,
                },
                editingId ?? undefined
            );
            setModalOpen(false);
            setModalError(null);
            setFeedback({
                type: 'ok',
                text: editingId ? 'Garagem actualizada.' : 'Garagem registada na frota.',
            });
            await onRefresh();
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'Erro ao guardar garagem.';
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
        if (!deletingGarage) return;
        setSaving(true);
        setFeedback(null);
        try {
            await FleetService.deleteGarage(deletingGarage.id);
            setDeletingGarage(null);
            setFeedback({ type: 'ok', text: 'Garagem removida.' });
            await onRefresh();
        } catch (err) {
            setDeletingGarage(null);
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Não foi possível remover a garagem.',
            });
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="space-y-5">
            <FleetFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white rounded-3xl p-5 border border-gray-200/80 shadow-sm">
                <div>
                    <h3 className="font-extrabold text-base text-[#101b0d] flex items-center gap-2">
                        <Warehouse size={18} className="text-[#0a9e52]" />
                        Bases &amp; Parques Operacionais
                    </h3>
                    <p className="text-xs text-gray-500 mt-0.5">
                        Organize pontos de recolha, estacionamento nocturno e capacidade por zona.
                    </p>
                </div>
                <Button
                    type="button"
                    onClick={openCreate}
                    className="h-11 rounded-full bg-[#101b0d] hover:bg-black text-white font-extrabold px-5 shrink-0"
                >
                    <Plus size={16} className="mr-1.5 text-[#10d772]" /> Nova Garagem
                </Button>
            </div>

            {garages.length === 0 ? (
                <div className="bg-white rounded-3xl border border-dashed border-gray-200 p-10 text-center space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-[#f7f8f6] text-gray-400 flex items-center justify-center mx-auto">
                        <Warehouse size={22} />
                    </div>
                    <div>
                        <p className="font-extrabold text-[#101b0d]">Nenhuma garagem ou base configurada</p>
                        <p className="text-xs text-gray-500 mt-1">
                            Adicione um parque operacional para alocar viaturas e visualizar no mapa da frota.
                        </p>
                    </div>
                    <Button
                        type="button"
                        onClick={openCreate}
                        className="rounded-full bg-[#101b0d] text-white font-extrabold px-5"
                    >
                        Adicionar Primeira Base
                    </Button>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {garages.map((g) => {
                        const parkedCount = vehiclesCountByGarage.get(g.id) ?? 0;
                        const occupancyPct = Math.min(100, Math.round((parkedCount / Math.max(1, g.capacity)) * 100));

                        return (
                            <div
                                key={g.id}
                                className="bg-white rounded-3xl p-5 border border-gray-200/80 shadow-sm space-y-4 flex flex-col justify-between"
                            >
                                <div className="space-y-2.5">
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <h4 className="font-extrabold text-base text-[#101b0d] truncate">
                                                {g.name}
                                            </h4>
                                            <p className="text-xs text-gray-500 truncate">
                                                {[g.neighborhood, g.address].filter(Boolean).join(' · ') || 'Endereço não definido'}
                                            </p>
                                        </div>
                                        <span
                                            className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase shrink-0 ${
                                                g.is_active
                                                    ? 'bg-[#10d772]/15 text-[#0a9e52]'
                                                    : 'bg-gray-100 text-gray-500'
                                            }`}
                                        >
                                            {g.is_active ? 'Activa' : 'Inactiva'}
                                        </span>
                                    </div>

                                    <div className="bg-[#f7f8f6] rounded-2xl p-3 space-y-1.5">
                                        <div className="flex items-center justify-between text-xs">
                                            <span className="font-bold text-gray-600 flex items-center gap-1">
                                                <Car size={13} /> Ocupação
                                            </span>
                                            <span className="font-black text-[#101b0d] tabular-nums">
                                                {parkedCount} / {g.capacity} vagas
                                            </span>
                                        </div>
                                        <div className="w-full h-2 rounded-full bg-gray-200 overflow-hidden">
                                            <div
                                                className="h-full bg-[#10d772] rounded-full transition-all"
                                                style={{ width: `${occupancyPct}%` }}
                                            />
                                        </div>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500">
                                        {g.contact_phone && (
                                            <span className="flex items-center gap-1">
                                                <Phone size={12} /> {g.contact_phone}
                                            </span>
                                        )}
                                        {g.lat !== null && g.lng !== null && (
                                            <span className="flex items-center gap-1 text-[#0a9e52] font-bold">
                                                <MapPin size={12} /> GPS marcado
                                            </span>
                                        )}
                                    </div>
                                </div>

                                <div className="pt-2 border-t border-gray-100 flex justify-end gap-1.5">
                                    <button
                                        type="button"
                                        onClick={() => openEdit(g)}
                                        aria-label="Editar garagem"
                                        className="w-8 h-8 rounded-full bg-[#f7f8f6] text-gray-600 hover:bg-gray-200 flex items-center justify-center"
                                    >
                                        <Edit size={14} />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setDeletingGarage(g)}
                                        aria-label="Remover garagem"
                                        className="w-8 h-8 rounded-full bg-red-50 text-red-600 hover:bg-red-100 flex items-center justify-center"
                                    >
                                        <Trash2 size={14} />
                                    </button>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Create / Edit Garage Modal with Interactive Map Pin */}
            {modalOpen && (
                <div
                    className="fixed inset-0 z-[110] bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
                    role="dialog"
                    aria-modal="true"
                >
                    <form
                        onSubmit={handleSave}
                        className="bg-white w-full sm:max-w-xl rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 max-h-[92dvh] overflow-y-auto space-y-4 shadow-2xl"
                    >
                        <div className="flex items-center justify-between">
                            <h3 className="text-lg font-black text-[#101b0d]">
                                {editingId ? 'Editar Garagem' : 'Nova Garagem / Base'}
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

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="text-xs font-bold text-[#101b0d] block mb-1">Nome da Base *</label>
                                <Input
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    placeholder="Ex: Parque Zimpeto"
                                    required
                                    className="h-11 rounded-2xl bg-[#f7f8f6]"
                                />
                            </div>
                            <div>
                                <label className="text-xs font-bold text-[#101b0d] block mb-1">Bairro / Zona</label>
                                <Input
                                    value={neighborhood}
                                    onChange={(e) => setNeighborhood(e.target.value)}
                                    placeholder="Ex: Polana Caniço"
                                    className="h-11 rounded-2xl bg-[#f7f8f6]"
                                />
                            </div>
                        </div>

                        <div>
                            <label className="text-xs font-bold text-[#101b0d] block mb-1">Endereço / Referência</label>
                            <Input
                                value={address}
                                onChange={(e) => setAddress(e.target.value)}
                                placeholder="Rua ou avenida de acesso"
                                className="h-11 rounded-2xl bg-[#f7f8f6]"
                            />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="text-xs font-bold text-[#101b0d] block mb-1">Capacidade (viaturas)</label>
                                <Input
                                    type="number"
                                    min={1}
                                    value={capacity}
                                    onChange={(e) => setCapacity(e.target.value)}
                                    className="h-11 rounded-2xl bg-[#f7f8f6] tabular-nums"
                                />
                            </div>
                            <div>
                                <label className="text-xs font-bold text-[#101b0d] block mb-1">Telefone do responsável</label>
                                <Input
                                    value={contactPhone}
                                    onChange={(e) => setContactPhone(e.target.value)}
                                    placeholder="+258 84 …"
                                    className="h-11 rounded-2xl bg-[#f7f8f6]"
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                                <span className="font-bold text-[#101b0d] flex items-center gap-1">
                                    <MapPin size={13} className="text-[#0a9e52]" />
                                    Toque no mapa para marcar a localização da base
                                </span>
                                {pickedCoord && (
                                    <button
                                        type="button"
                                        onClick={() => setPickedCoord(null)}
                                        className="text-[11px] font-bold text-red-600"
                                    >
                                        Limpar ponto
                                    </button>
                                )}
                            </div>
                            <div className="h-52 rounded-2xl overflow-hidden border border-gray-200 relative">
                                <MapErrorBoundary compact>
                                    <MapComponent
                                        userLocation={pickedCoord ?? { lat: -25.9692, lng: 32.5732 }}
                                        pickingLocation={pickedCoord}
                                        onMapClick={(lat, lng) => setPickedCoord({ lat, lng })}
                                    />
                                </MapErrorBoundary>
                            </div>
                        </div>

                        <label className="flex items-center gap-2.5 text-xs font-bold text-[#101b0d] cursor-pointer">
                            <input
                                type="checkbox"
                                checked={isActive}
                                onChange={(e) => setIsActive(e.target.checked)}
                                className="h-4 w-4 accent-[#101b0d]"
                            />
                            Base activa para alocação de viaturas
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
                                {saving ? 'A guardar…' : 'Guardar Garagem'}
                            </Button>
                        </div>
                    </form>
                </div>
            )}

            <FleetConfirmDialog
                open={Boolean(deletingGarage)}
                title="Remover garagem"
                description={`Pretende remover "${deletingGarage?.name ?? ''}"? As viaturas alocadas ficarão apenas sem base definida.`}
                confirmLabel="Remover"
                loading={saving}
                onConfirm={() => void handleDelete()}
                onCancel={() => setDeletingGarage(null)}
            />
        </div>
    );
}
