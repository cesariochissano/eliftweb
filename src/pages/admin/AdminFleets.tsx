import { useEffect, useState } from 'react';
import { Activity, AlertTriangle, Building2, Search, ShieldCheck, Truck, Users, X } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { ConfirmDialog, InlineFeedbackBanner } from '../../components/ui/confirm-dialog';
import { supabase } from '../../lib/supabase';
import { formatSupabaseError } from '../../services/trip-dispatch-core';
import type { FleetRecord } from '../../types/fleet';

interface AdminFleetRow extends FleetRecord {
    driversCount: number;
    vehiclesCount: number;
}

export default function AdminFleets() {
    const [fleets, setFleets] = useState<AdminFleetRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [detailFleet, setDetailFleet] = useState<AdminFleetRow | null>(null);
    const [confirmToggleFleet, setConfirmToggleFleet] = useState<AdminFleetRow | null>(null);
    const [busyId, setBusyId] = useState<string | null>(null);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

    useEffect(() => {
        let active = true;
        const load = async () => {
            const { data, error } = await supabase
                .from('fleets')
                .select('*')
                .order('created_at', { ascending: false });

            if (!active) return;
            if (error) {
                setFeedback({ type: 'error', text: formatSupabaseError(error, 'Erro ao carregar frotas.') });
                setLoading(false);
                return;
            }

            const enriched = await Promise.all(
                ((data ?? []) as FleetRecord[]).map(async (fleet) => {
                    const [{ count: drivers }, { count: vehicles }] = await Promise.all([
                        supabase.from('drivers').select('id', { count: 'exact', head: true }).eq('fleet_id', fleet.id),
                        supabase.from('vehicles').select('id', { count: 'exact', head: true }).eq('fleet_id', fleet.id),
                    ]);
                    return {
                        ...fleet,
                        driversCount: drivers ?? 0,
                        vehiclesCount: vehicles ?? 0,
                    };
                })
            );

            if (active) {
                setFleets(enriched);
                setLoading(false);
            }
        };

        void load();
        return () => {
            active = false;
        };
    }, []);

    const handleConfirmToggleStatus = async () => {
        if (!confirmToggleFleet) return;
        const newStatus = confirmToggleFleet.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
        setBusyId(confirmToggleFleet.id);
        setFeedback(null);

        try {
            const { data, error } = await supabase
                .from('fleets')
                .update({ status: newStatus })
                .eq('id', confirmToggleFleet.id)
                .select('id');

            if (error) throw error;
            if (!data || data.length === 0) {
                throw new Error('Sem permissão para alterar o estado desta frota.');
            }
            setFleets((prev) =>
                prev.map((f) => (f.id === confirmToggleFleet.id ? { ...f, status: newStatus } : f))
            );
            setConfirmToggleFleet(null);
            setFeedback({
                type: 'ok',
                text:
                    newStatus === 'SUSPENDED'
                        ? `Frota ${confirmToggleFleet.name} suspensa.`
                        : `Frota ${confirmToggleFleet.name} reactivada.`,
            });
        } catch (err) {
            setConfirmToggleFleet(null);
            setFeedback({
                type: 'error',
                text: formatSupabaseError(err, 'Erro ao actualizar estado da frota.'),
            });
        } finally {
            setBusyId(null);
        }
    };

    const filteredFleets = fleets.filter(
        (f) =>
            f.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            (f.legal_name ?? '').toLowerCase().includes(searchTerm.toLowerCase()) ||
            (f.invite_code ?? '').toLowerCase().includes(searchTerm.toLowerCase())
    );

    return (
        <div className="space-y-6">
            <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-black text-[#101b0d] tracking-tight">Gestão Global de Frotas</h1>
                    <p className="text-sm text-gray-500">Controlo de frotas corporativas e individuais na rede eLift.</p>
                </div>
                <div className="relative w-full md:w-72">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                    <input
                        type="text"
                        placeholder="Procurar frota, firma ou código…"
                        className="w-full h-11 bg-white border border-gray-200/80 rounded-2xl pl-10 pr-4 text-sm outline-none focus:border-[#10d772]"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                    />
                </div>
            </header>

            <InlineFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

            {/* Summary Metrics */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="bg-[#101b0d] text-white p-5 rounded-3xl flex items-center gap-4">
                    <div className="w-11 h-11 bg-[#10d772]/20 text-[#10d772] rounded-2xl flex items-center justify-center">
                        <Truck size={20} />
                    </div>
                    <div>
                        <div className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Total Frotas</div>
                        <div className="text-2xl font-black tabular-nums">{fleets.length}</div>
                    </div>
                </div>

                <div className="bg-white border border-gray-200/80 p-5 rounded-3xl flex items-center gap-4">
                    <div className="w-11 h-11 bg-[#10d772]/15 text-[#0a9e52] rounded-2xl flex items-center justify-center">
                        <ShieldCheck size={20} />
                    </div>
                    <div>
                        <div className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Corporativas</div>
                        <div className="text-2xl font-black text-[#101b0d] tabular-nums">
                            {fleets.filter((f) => f.type === 'CORPORATE').length}
                        </div>
                    </div>
                </div>

                <div className="bg-white border border-gray-200/80 p-5 rounded-3xl flex items-center gap-4">
                    <div className="w-11 h-11 bg-amber-50 text-amber-600 rounded-2xl flex items-center justify-center">
                        <AlertTriangle size={20} />
                    </div>
                    <div>
                        <div className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                            Inactivas / Suspensas
                        </div>
                        <div className="text-2xl font-black text-amber-600 tabular-nums">
                            {fleets.filter((f) => f.status !== 'ACTIVE').length}
                        </div>
                    </div>
                </div>
            </div>

            {loading ? (
                <div className="bg-white rounded-3xl p-10 text-center text-sm text-gray-400 border border-gray-200/80">
                    A carregar frotas…
                </div>
            ) : filteredFleets.length === 0 ? (
                <div className="bg-white rounded-3xl p-10 text-center text-sm text-gray-500 border border-dashed border-gray-200">
                    Nenhuma frota registada neste filtro.
                </div>
            ) : (
                <>
                    {/* Desktop Table */}
                    <div className="hidden md:block bg-white rounded-3xl border border-gray-200/80 shadow-sm overflow-hidden">
                        <div className="overflow-x-auto">
                            <table className="w-full text-left">
                                <thead className="bg-[#f7f8f6] border-b border-gray-200/70 text-[11px] font-extrabold text-gray-500 uppercase tracking-wider">
                                    <tr>
                                        <th className="p-4 text-center">Modelo</th>
                                        <th className="p-4">Frota / Empresa</th>
                                        <th className="p-4 text-center">Veículos</th>
                                        <th className="p-4 text-center">Motoristas</th>
                                        <th className="p-4">Estado</th>
                                        <th className="p-4 text-right">Acções</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                    {filteredFleets.map((fleet) => (
                                        <tr key={fleet.id} className="hover:bg-[#f7f8f6]/60 transition-colors">
                                            <td className="p-4 text-center">
                                                <div
                                                    className={`w-9 h-9 rounded-xl flex items-center justify-center mx-auto ${
                                                        fleet.type === 'CORPORATE'
                                                            ? 'bg-[#101b0d] text-[#10d772]'
                                                            : 'bg-[#10d772]/15 text-[#0a9e52]'
                                                    }`}
                                                    title={fleet.type === 'CORPORATE' ? 'Corporativa' : 'Individual'}
                                                >
                                                    {fleet.type === 'CORPORATE' ? (
                                                        <Building2 size={16} />
                                                    ) : (
                                                        <Activity size={16} />
                                                    )}
                                                </div>
                                            </td>
                                            <td className="p-4">
                                                <div className="font-extrabold text-sm text-[#101b0d]">{fleet.name}</div>
                                                <div className="text-xs text-gray-500">
                                                    {fleet.legal_name || `Individual · ${fleet.owner_commission_rate}%`}
                                                </div>
                                            </td>
                                            <td className="p-4 text-center font-black tabular-nums text-[#101b0d]">
                                                {fleet.vehiclesCount}
                                            </td>
                                            <td className="p-4 text-center font-black tabular-nums text-[#101b0d]">
                                                {fleet.driversCount}
                                            </td>
                                            <td className="p-4">
                                                <span
                                                    className={`inline-flex px-2.5 py-1 rounded-full text-[10px] font-black uppercase ${
                                                        fleet.status === 'SUSPENDED'
                                                            ? 'bg-red-100 text-red-700'
                                                            : fleet.status === 'PENDING'
                                                              ? 'bg-amber-100 text-amber-800'
                                                              : 'bg-[#10d772]/15 text-[#0a9e52]'
                                                    }`}
                                                >
                                                    {fleet.status === 'SUSPENDED'
                                                        ? 'Suspensa'
                                                        : fleet.status === 'PENDING'
                                                          ? 'Pendente'
                                                          : 'Activa'}
                                                </span>
                                            </td>
                                            <td className="p-4 text-right">
                                                <div className="flex justify-end gap-2">
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        className="rounded-full text-xs font-bold h-8"
                                                        onClick={() => setDetailFleet(fleet)}
                                                    >
                                                        Detalhes
                                                    </Button>
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        disabled={busyId === fleet.id}
                                                        className={`rounded-full text-[11px] font-extrabold h-8 ${
                                                            fleet.status === 'ACTIVE'
                                                                ? 'border-red-200 text-red-600 hover:bg-red-50'
                                                                : 'border-[#10d772] text-[#0a9e52]'
                                                        }`}
                                                        onClick={() => setConfirmToggleFleet(fleet)}
                                                    >
                                                        {fleet.status === 'ACTIVE'
                                                            ? 'Suspender'
                                                            : fleet.status === 'PENDING'
                                                              ? 'Aprovar'
                                                              : 'Reactivar'}
                                                    </Button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Mobile Cards */}
                    <div className="md:hidden space-y-3">
                        {filteredFleets.map((fleet) => (
                            <div
                                key={fleet.id}
                                className="bg-white rounded-3xl p-4 border border-gray-200/80 shadow-sm space-y-3"
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <div>
                                        <p className="font-extrabold text-sm text-[#101b0d]">{fleet.name}</p>
                                        <p className="text-xs text-gray-500">
                                            {fleet.type === 'CORPORATE'
                                                ? fleet.legal_name || 'Corporativa'
                                                : `Individual · ${fleet.owner_commission_rate}%`}
                                        </p>
                                    </div>
                                    <span
                                        className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase ${
                                            fleet.status === 'SUSPENDED'
                                                ? 'bg-red-100 text-red-700'
                                                : fleet.status === 'PENDING'
                                                  ? 'bg-amber-100 text-amber-800'
                                                  : 'bg-[#10d772]/15 text-[#0a9e52]'
                                        }`}
                                    >
                                        {fleet.status === 'SUSPENDED'
                                            ? 'Suspensa'
                                            : fleet.status === 'PENDING'
                                              ? 'Pendente'
                                              : 'Activa'}
                                    </span>
                                </div>
                                <div className="flex items-center gap-4 text-xs font-bold text-gray-600">
                                    <span className="flex items-center gap-1 tabular-nums">
                                        <Truck size={13} /> {fleet.vehiclesCount} viaturas
                                    </span>
                                    <span className="flex items-center gap-1 tabular-nums">
                                        <Users size={13} /> {fleet.driversCount} condutores
                                    </span>
                                </div>
                                <div className="flex gap-2 pt-2 border-t border-gray-100">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="flex-1 rounded-full text-xs font-bold"
                                        onClick={() => setDetailFleet(fleet)}
                                    >
                                        Ver Detalhes
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className={`flex-1 rounded-full text-xs font-extrabold ${
                                            fleet.status === 'ACTIVE'
                                                ? 'border-red-200 text-red-600'
                                                : 'border-[#10d772] text-[#0a9e52]'
                                        }`}
                                        onClick={() => setConfirmToggleFleet(fleet)}
                                    >
                                        {fleet.status === 'SUSPENDED' ? 'Reactivar' : 'Suspender'}
                                    </Button>
                                </div>
                            </div>
                        ))}
                    </div>
                </>
            )}

            {/* Fleet Detail Modal */}
            {detailFleet && (
                <div
                    className="fixed inset-0 z-[110] bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
                    role="dialog"
                    aria-modal="true"
                >
                    <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-6 space-y-4 shadow-2xl">
                        <div className="flex items-center justify-between">
                            <h3 className="text-lg font-black text-[#101b0d]">{detailFleet.name}</h3>
                            <button
                                type="button"
                                onClick={() => setDetailFleet(null)}
                                className="w-8 h-8 rounded-full bg-[#f7f8f6] flex items-center justify-center text-gray-500"
                            >
                                <X size={16} />
                            </button>
                        </div>
                        <div className="bg-[#f7f8f6] rounded-2xl p-4 space-y-2 text-xs">
                            <div className="flex justify-between">
                                <span className="text-gray-500">Modelo:</span>
                                <strong className="text-[#101b0d]">{detailFleet.type}</strong>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-500">Código convite:</span>
                                <strong className="font-mono text-[#101b0d]">{detailFleet.invite_code || '—'}</strong>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-500">Comissão frota:</span>
                                <strong className="text-[#101b0d]">{detailFleet.owner_commission_rate}%</strong>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-500">NUIT:</span>
                                <strong className="text-[#101b0d]">{detailFleet.nuit || '—'}</strong>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-500">Cidade:</span>
                                <strong className="text-[#101b0d]">{detailFleet.city || '—'}</strong>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            <ConfirmDialog
                open={Boolean(confirmToggleFleet)}
                title={
                    confirmToggleFleet?.status === 'SUSPENDED'
                        ? 'Reactivar frota'
                        : 'Suspender frota'
                }
                description={
                    confirmToggleFleet?.status === 'SUSPENDED'
                        ? `A frota ${confirmToggleFleet?.name ?? ''} voltará a aceitar vínculos de motoristas.`
                        : `A frota ${confirmToggleFleet?.name ?? ''} ficará suspensa e não aceitará novos vínculos por código.`
                }
                confirmLabel={confirmToggleFleet?.status === 'SUSPENDED' ? 'Reactivar' : 'Suspender'}
                tone={confirmToggleFleet?.status === 'SUSPENDED' ? 'primary' : 'danger'}
                loading={Boolean(confirmToggleFleet && busyId === confirmToggleFleet.id)}
                onConfirm={() => void handleConfirmToggleStatus()}
                onCancel={() => setConfirmToggleFleet(null)}
            />
        </div>
    );
}
