import { useCallback, useEffect, useState } from 'react';
import {
    AlertTriangle,
    CheckCircle2,
    ExternalLink,
    MapPin,
    Phone,
    RefreshCw,
    ShieldAlert,
} from 'lucide-react';
import { Button } from '../../components/ui/button';
import { InlineFeedbackBanner } from '../../components/ui/confirm-dialog';
import { supabase } from '../../lib/supabase';
import { formatSupabaseError } from '../../services/trip-dispatch-core';

type AlertStatus = 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';

interface EmergencyContactSnapshot {
    name?: string;
    phone?: string;
}

interface SafetyAlertRow {
    id: string;
    trip_id: string | null;
    user_id: string;
    user_role: 'PASSENGER' | 'DRIVER';
    lat: number | null;
    lng: number | null;
    contacts_snapshot: EmergencyContactSnapshot[];
    notes: string | null;
    status: AlertStatus;
    created_at: string;
    userName?: string;
    userPhone?: string;
}

const STATUS_META: Record<AlertStatus, { label: string; className: string }> = {
    OPEN: { label: 'Aberto', className: 'bg-red-100 text-red-700' },
    ACKNOWLEDGED: { label: 'Em atendimento', className: 'bg-amber-100 text-amber-800' },
    RESOLVED: { label: 'Resolvido', className: 'bg-[#10d772]/15 text-[#0a9e52]' },
};

export default function AdminSafetyAlerts() {
    const [alerts, setAlerts] = useState<SafetyAlertRow[]>([]);
    const [filter, setFilter] = useState<'ACTIVE' | 'RESOLVED' | 'ALL'>('ACTIVE');
    const [loading, setLoading] = useState(true);
    const [actingId, setActingId] = useState<string | null>(null);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

    const loadAlerts = useCallback(async () => {
        setLoading(true);
        try {
            const { data, error } = await supabase
                .from('safety_alerts')
                .select('*')
                .order('created_at', { ascending: false })
                .limit(100);

            if (error) throw error;

            const rows = (data ?? []) as SafetyAlertRow[];
            const userIds = Array.from(new Set(rows.map((r) => r.user_id).filter(Boolean)));
            const profileMap = new Map<string, { name: string; phone: string }>();

            if (userIds.length > 0) {
                const { data: profiles } = await supabase
                    .from('profiles')
                    .select('id, first_name, last_name, phone')
                    .in('id', userIds);

                for (const p of (profiles ?? []) as Array<{
                    id: string;
                    first_name: string | null;
                    last_name: string | null;
                    phone: string | null;
                }>) {
                    const name = [p.first_name, p.last_name].filter(Boolean).join(' ').trim() || 'Utilizador eLift';
                    profileMap.set(p.id, { name, phone: p.phone || 'Sem telemóvel' });
                }
            }

            setAlerts(
                rows.map((r) => ({
                    ...r,
                    contacts_snapshot: Array.isArray(r.contacts_snapshot) ? r.contacts_snapshot : [],
                    userName: profileMap.get(r.user_id)?.name ?? `Utilizador ${r.user_id.slice(0, 6)}`,
                    userPhone: profileMap.get(r.user_id)?.phone ?? '—',
                }))
            );
        } catch (err) {
            setFeedback({
                type: 'error',
                text: formatSupabaseError(err, 'Erro ao carregar alertas SOS.'),
            });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        const timer = window.setTimeout(() => {
            void loadAlerts();
        }, 0);
        const channel = supabase
            .channel('admin-safety-alerts-live')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'safety_alerts' }, () => {
                void loadAlerts();
            })
            .subscribe();

        return () => {
            window.clearTimeout(timer);
            void supabase.removeChannel(channel);
        };
    }, [loadAlerts]);

    const updateStatus = async (alertId: string, nextStatus: AlertStatus) => {
        setActingId(alertId);
        setFeedback(null);
        try {
            const { data, error } = await supabase
                .from('safety_alerts')
                .update({ status: nextStatus })
                .eq('id', alertId)
                .select('id');

            if (error) throw error;
            if (!data || data.length === 0) {
                throw new Error('Sem permissão para actualizar este alerta ou alerta inexistente.');
            }
            setAlerts((prev) => prev.map((a) => (a.id === alertId ? { ...a, status: nextStatus } : a)));
            setFeedback({
                type: 'ok',
                text:
                    nextStatus === 'RESOLVED'
                        ? 'Alerta marcado como resolvido.'
                        : 'Alerta assumido em atendimento.',
            });
        } catch (err) {
            setFeedback({
                type: 'error',
                text: formatSupabaseError(err, 'Não foi possível actualizar o estado do alerta.'),
            });
        } finally {
            setActingId(null);
        }
    };

    const filtered = alerts.filter((a) => {
        if (filter === 'ACTIVE') return a.status === 'OPEN' || a.status === 'ACKNOWLEDGED';
        if (filter === 'RESOLVED') return a.status === 'RESOLVED';
        return true;
    });

    return (
        <div className="space-y-6">
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-black text-[#101b0d] tracking-tight">Central SOS &amp; Segurança</h1>
                    <p className="text-sm text-gray-500">
                        Monitorização em tempo real de ocorrências accionadas por passageiros e motoristas.
                    </p>
                </div>
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void loadAlerts()}
                    disabled={loading}
                    className="h-10 rounded-full border-gray-200 bg-white font-extrabold text-xs px-4 self-start sm:self-auto"
                >
                    <RefreshCw size={14} className={`mr-1.5 ${loading ? 'animate-spin' : ''}`} />
                    Actualizar
                </Button>
            </header>

            <InlineFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                {(
                    [
                        {
                            id: 'ACTIVE',
                            label: `Activos (${alerts.filter((a) => a.status !== 'RESOLVED').length})`,
                        },
                        {
                            id: 'RESOLVED',
                            label: `Resolvidos (${alerts.filter((a) => a.status === 'RESOLVED').length})`,
                        },
                        { id: 'ALL', label: `Todos (${alerts.length})` },
                    ] as const
                ).map((tab) => (
                    <button
                        key={tab.id}
                        type="button"
                        onClick={() => setFilter(tab.id)}
                        className={`px-4 py-2 rounded-full text-xs font-extrabold whitespace-nowrap transition-all ${
                            filter === tab.id
                                ? 'bg-[#101b0d] text-white'
                                : 'bg-white border border-gray-200/80 text-gray-600'
                        }`}
                    >
                        {tab.label}
                    </button>
                ))}
            </div>

            {loading ? (
                <div className="bg-white rounded-3xl p-10 text-center text-sm font-semibold text-gray-400 border border-gray-200/80">
                    A carregar alertas SOS…
                </div>
            ) : filtered.length === 0 ? (
                <div className="bg-white rounded-3xl border border-dashed border-gray-200 p-10 text-center space-y-2">
                    <CheckCircle2 size={32} className="mx-auto text-[#0a9e52]" />
                    <p className="font-extrabold text-[#101b0d]">Nenhum alerta SOS neste filtro</p>
                    <p className="text-xs text-gray-500">
                        Quando um utilizador accionar o botão SOS em viagem, aparecerá aqui imediatamente.
                    </p>
                </div>
            ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {filtered.map((a) => {
                        const meta = STATUS_META[a.status];
                        const hasCoords =
                            typeof a.lat === 'number' &&
                            Number.isFinite(a.lat) &&
                            typeof a.lng === 'number' &&
                            Number.isFinite(a.lng);
                        return (
                            <div
                                key={a.id}
                                className="bg-white rounded-3xl p-5 border border-gray-200/80 shadow-sm space-y-4"
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div className="flex items-start gap-3 min-w-0">
                                        <div
                                            className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                                                a.status === 'RESOLVED'
                                                    ? 'bg-[#10d772]/15 text-[#0a9e52]'
                                                    : 'bg-red-100 text-red-600'
                                            }`}
                                        >
                                            {a.status === 'RESOLVED' ? (
                                                <CheckCircle2 size={20} />
                                            ) : (
                                                <ShieldAlert size={20} />
                                            )}
                                        </div>
                                        <div className="min-w-0">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <h3 className="font-extrabold text-sm text-[#101b0d] truncate">
                                                    {a.userName}
                                                </h3>
                                                <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-[#101b0d] text-white">
                                                    {a.user_role === 'DRIVER' ? 'Motorista' : 'Passageiro'}
                                                </span>
                                            </div>
                                            <p className="text-xs text-gray-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                                                <Phone size={11} />
                                                {a.userPhone && /\d{7,}/.test(a.userPhone) ? (
                                                    <a
                                                        href={`tel:${a.userPhone.replace(/[^\d+]/g, '')}`}
                                                        className="font-bold text-[#0a9e52] hover:underline"
                                                    >
                                                        {a.userPhone}
                                                    </a>
                                                ) : (
                                                    <span>{a.userPhone}</span>
                                                )}{' '}
                                                · {new Date(a.created_at).toLocaleString('pt-MZ')}
                                            </p>
                                        </div>
                                    </div>
                                    <span className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase shrink-0 ${meta.className}`}>
                                        {meta.label}
                                    </span>
                                </div>

                                {a.notes && (
                                    <div className="bg-red-50/70 border border-red-100 rounded-2xl p-3 text-xs text-red-900 flex items-start gap-2">
                                        <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                                        <span>{a.notes}</span>
                                    </div>
                                )}

                                <div className="bg-[#f7f8f6] rounded-2xl p-3.5 space-y-2 text-xs">
                                    <div className="flex items-center justify-between">
                                        <span className="font-bold text-gray-500 flex items-center gap-1">
                                            <MapPin size={13} className="text-[#0a9e52]" /> Localização registada
                                        </span>
                                        {hasCoords ? (
                                            <a
                                                href={`https://maps.google.com/?q=${a.lat},${a.lng}`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="font-extrabold text-[#0a9e52] inline-flex items-center gap-1 hover:underline"
                                            >
                                                Ver no Mapa <ExternalLink size={12} />
                                            </a>
                                        ) : (
                                            <span className="text-gray-400">GPS não capturado</span>
                                        )}
                                    </div>

                                    {a.contacts_snapshot.length > 0 && (
                                        <div className="pt-2 border-t border-gray-200/70 space-y-1">
                                            <span className="font-bold text-gray-500 block">
                                                Contactos de confiança alertados:
                                            </span>
                                            <div className="flex flex-wrap gap-1.5">
                                                {a.contacts_snapshot.map((c, idx) => (
                                                    <span
                                                        key={idx}
                                                        className="px-2.5 py-1 rounded-full bg-white border border-gray-200 text-[11px] font-bold text-[#101b0d]"
                                                    >
                                                        {c.name || 'Contacto'}: {c.phone || '—'}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>

                                {a.status !== 'RESOLVED' && (
                                    <div className="flex gap-2">
                                        {a.status === 'OPEN' && (
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                disabled={actingId === a.id}
                                                onClick={() => void updateStatus(a.id, 'ACKNOWLEDGED')}
                                                className="flex-1 h-10 rounded-full border-gray-200 font-extrabold text-xs"
                                            >
                                                Assumir Atendimento
                                            </Button>
                                        )}
                                        <Button
                                            type="button"
                                            size="sm"
                                            disabled={actingId === a.id}
                                            onClick={() => void updateStatus(a.id, 'RESOLVED')}
                                            className="flex-1 h-10 rounded-full bg-[#101b0d] hover:bg-black text-white font-extrabold text-xs"
                                        >
                                            <CheckCircle2 size={14} className="mr-1.5 text-[#10d772]" />
                                            Marcar Resolvido
                                        </Button>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
