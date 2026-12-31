import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, MapPin, RefreshCw, Search } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { InlineFeedbackBanner } from '../../components/ui/confirm-dialog';
import { supabase } from '../../lib/supabase';
import { formatMzn } from '../../services/fleet-core';
import { formatSupabaseError } from '../../services/trip-dispatch-core';
import { parseTripMoney } from '../../services/trip-request.validation';

interface AdminTripRow {
    id: string;
    status: string;
    service_type: string | null;
    origin_address: string | null;
    destination_address: string | null;
    price: number | string | null;
    distance_km: number | string | null;
    created_at: string;
}

const STATUS_BADGE: Record<string, { label: string; className: string }> = {
    COMPLETED: { label: 'Concluída', className: 'bg-[#10d772]/15 text-[#0a9e52]' },
    CANCELLED: { label: 'Cancelada', className: 'bg-red-50 text-red-700' },
    IN_PROGRESS: { label: 'Em viagem', className: 'bg-blue-50 text-blue-700' },
    ACCEPTED: { label: 'Aceite', className: 'bg-amber-50 text-amber-800' },
    ARRIVED: { label: 'No local', className: 'bg-amber-50 text-amber-800' },
    REQUESTED: { label: 'A procurar', className: 'bg-gray-100 text-gray-700' },
};

export default function AdminTrips() {
    const [trips, setTrips] = useState<AdminTripRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [statusFilter, setStatusFilter] = useState<string>('ALL');
    const [searchTerm, setSearchTerm] = useState('');
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

    const fetchTrips = useCallback(async () => {
        setLoading(true);
        try {
            const { data, error } = await supabase
                .from('trips')
                .select('id, status, service_type, origin_address, destination_address, price, distance_km, created_at')
                .order('created_at', { ascending: false })
                .limit(200);

            if (error) throw error;
            setTrips((data ?? []) as AdminTripRow[]);
        } catch (err) {
            setFeedback({
                type: 'error',
                text: formatSupabaseError(err, 'Erro ao carregar viagens da rede.'),
            });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        const timer = window.setTimeout(() => {
            void fetchTrips();
        }, 0);
        return () => window.clearTimeout(timer);
    }, [fetchTrips]);

    const filtered = useMemo(() => {
        const q = searchTerm.trim().toLowerCase();
        return trips.filter((t) => {
            if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
            if (!q) return true;
            const hay = `${t.origin_address || ''} ${t.destination_address || ''} ${t.service_type || ''} ${t.id}`.toLowerCase();
            return hay.includes(q);
        });
    }, [trips, statusFilter, searchTerm]);

    return (
        <div className="space-y-6">
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-black text-[#101b0d] tracking-tight">Viagens na Rede</h1>
                    <p className="text-sm text-gray-500">Últimas {trips.length} viagens registadas na plataforma eLift.</p>
                </div>
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void fetchTrips()}
                    disabled={loading}
                    className="h-10 rounded-full border-gray-200 bg-white font-extrabold text-xs px-4 self-start sm:self-auto"
                >
                    <RefreshCw size={14} className={`mr-1.5 ${loading ? 'animate-spin' : ''}`} />
                    Actualizar
                </Button>
            </header>

            <InlineFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {[
                        { id: 'ALL', label: `Todas (${trips.length})` },
                        { id: 'COMPLETED', label: 'Concluídas' },
                        { id: 'REQUESTED', label: 'A procurar' },
                        { id: 'IN_PROGRESS', label: 'Em viagem' },
                        { id: 'CANCELLED', label: 'Canceladas' },
                    ].map((tab) => (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => setStatusFilter(tab.id)}
                            className={`px-3.5 py-2 rounded-full text-xs font-extrabold whitespace-nowrap transition-all ${
                                statusFilter === tab.id
                                    ? 'bg-[#101b0d] text-white'
                                    : 'bg-white border border-gray-200/80 text-gray-600'
                            }`}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>

                <div className="relative w-full sm:w-64">
                    <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                        type="search"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="Origem, destino ou serviço..."
                        className="w-full h-10 pl-9 pr-3 rounded-full bg-white border border-gray-200 text-xs font-semibold outline-none focus:border-[#10d772]"
                    />
                </div>
            </div>

            {loading ? (
                <div className="bg-white rounded-3xl p-10 text-center text-sm text-gray-400 border border-gray-200/80">
                    A carregar viagens…
                </div>
            ) : filtered.length === 0 ? (
                <div className="bg-white rounded-3xl p-10 text-center border border-dashed border-gray-200 space-y-2">
                    <Activity size={30} className="mx-auto text-gray-300" />
                    <p className="font-extrabold text-sm text-[#101b0d]">Nenhuma viagem encontrada neste filtro.</p>
                </div>
            ) : (
                <div className="space-y-2.5">
                    {filtered.map((t) => {
                        const badge = STATUS_BADGE[t.status] ?? { label: t.status, className: 'bg-gray-100 text-gray-700' };
                        const priceVal = parseTripMoney(t.price);
                        return (
                            <div
                                key={t.id}
                                className="bg-white rounded-3xl p-4 border border-gray-200/80 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                                <div className="min-w-0 space-y-1">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${badge.className}`}>
                                            {badge.label}
                                        </span>
                                        <span className="px-2 py-0.5 rounded-full bg-[#101b0d] text-[#10d772] text-[10px] font-extrabold uppercase">
                                            Lift {t.service_type || 'drive'}
                                        </span>
                                        <span className="text-[11px] text-gray-400 font-semibold">
                                            {new Date(t.created_at).toLocaleString('pt-MZ', {
                                                day: '2-digit',
                                                month: '2-digit',
                                                hour: '2-digit',
                                                minute: '2-digit',
                                            })}
                                        </span>
                                    </div>
                                    <div className="text-xs text-[#101b0d] font-semibold flex items-start gap-1.5">
                                        <MapPin size={13} className="text-[#0a9e52] shrink-0 mt-0.5" />
                                        <span className="truncate">
                                            {t.origin_address || 'Origem'} → {t.destination_address || 'Destino'}
                                        </span>
                                    </div>
                                </div>

                                <div className="text-left sm:text-right shrink-0">
                                    <p className="text-base font-black text-[#101b0d] tabular-nums">
                                        {Number.isFinite(priceVal) ? formatMzn(priceVal) : '—'}
                                    </p>
                                    {t.distance_km !== null && t.distance_km !== undefined && (
                                        <p className="text-[11px] text-gray-500 font-semibold tabular-nums">
                                            {Number(t.distance_km).toFixed(1)} km
                                        </p>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
