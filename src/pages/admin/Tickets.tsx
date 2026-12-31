import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, Clock, MessageSquare, Send } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { InlineFeedbackBanner } from '../../components/ui/confirm-dialog';
import { supabase } from '../../lib/supabase';
import { formatSupabaseError } from '../../services/trip-dispatch-core';

interface AdminTicketRow {
    id: string;
    user_id: string;
    user_role?: string | null;
    subject: string;
    message: string;
    status: 'OPEN' | 'CLOSED' | string;
    created_at: string;
    updated_at?: string | null;
    user?: {
        first_name: string | null;
        last_name: string | null;
        email: string | null;
        role?: string | null;
    } | null;
}

type RoleFilter = 'ALL' | 'PASSENGER' | 'DRIVER' | 'FLEET_MANAGER';

const ROLE_BADGE_MAP: Record<string, { label: string; className: string }> = {
    PASSENGER: { label: 'Passageiro', className: 'bg-gray-100 text-gray-700' },
    DRIVER: { label: 'Motorista', className: 'bg-[#101b0d] text-[#10d772]' },
    FLEET_MANAGER: { label: 'Frotista', className: 'bg-blue-50 text-blue-700' },
};

interface AdminReplyRow {
    id: string;
    ticket_id: string;
    sender_id: string;
    message: string;
    created_at: string;
}

export default function AdminTickets() {
    const [tickets, setTickets] = useState<AdminTicketRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [filter, setFilter] = useState<'ALL' | 'OPEN' | 'CLOSED'>('OPEN');
    const [roleFilter, setRoleFilter] = useState<RoleFilter>('ALL');
    const [expandedTicket, setExpandedTicket] = useState<string | null>(null);
    const [replies, setReplies] = useState<Record<string, AdminReplyRow[]>>({});
    const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
    const [sendingReply, setSendingReply] = useState(false);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

    const fetchTickets = useCallback(async () => {
        setLoading(true);
        try {
            const { data, error } = await supabase
                .from('support_tickets')
                .select('*')
                .order('created_at', { ascending: false });

            if (error) throw error;
            const rows = (data ?? []) as AdminTicketRow[];
            const userIds = Array.from(new Set(rows.map((r) => r.user_id).filter(Boolean)));
            const profileMap = new Map<string, { first_name: string | null; last_name: string | null; email: string | null; role: string | null }>();
            if (userIds.length > 0) {
                const { data: profilesData } = await supabase
                    .from('profiles')
                    .select('id, first_name, last_name, email, role')
                    .in('id', userIds);
                for (const p of (profilesData ?? []) as Array<{
                    id: string;
                    first_name: string | null;
                    last_name: string | null;
                    email: string | null;
                    role: string | null;
                }>) {
                    profileMap.set(p.id, {
                        first_name: p.first_name,
                        last_name: p.last_name,
                        email: p.email,
                        role: p.role,
                    });
                }
            }
            setTickets(
                rows.map((r) => ({
                    ...r,
                    user: profileMap.get(r.user_id) ?? null,
                }))
            );
        } catch (err) {
            setFeedback({
                type: 'error',
                text: formatSupabaseError(err, 'Não foi possível carregar os tickets de suporte.'),
            });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        const timer = window.setTimeout(() => {
            void fetchTickets();
        }, 0);
        return () => window.clearTimeout(timer);
    }, [fetchTickets]);

    const fetchReplies = async (ticketId: string) => {
        const { data, error } = await supabase
            .from('support_replies')
            .select('*')
            .eq('ticket_id', ticketId)
            .order('created_at', { ascending: true });

        if (error) {
            setFeedback({
                type: 'error',
                text: formatSupabaseError(error, 'Erro ao carregar mensagens deste chamado.'),
            });
            return;
        }
        if (data) {
            setReplies((prev) => ({ ...prev, [ticketId]: data as AdminReplyRow[] }));
        }
    };

    const handleExpand = (ticketId: string) => {
        if (expandedTicket === ticketId) {
            setExpandedTicket(null);
            return;
        }
        setExpandedTicket(ticketId);
        void fetchReplies(ticketId);
    };

    const handleSendReply = async (ticketId: string) => {
        const text = (replyDrafts[ticketId] ?? '').trim();
        if (!text || sendingReply) return;
        setSendingReply(true);
        setFeedback(null);

        try {
            const {
                data: { user },
            } = await supabase.auth.getUser();
            if (!user) throw new Error('Sessão expirada.');

            const { error } = await supabase.from('support_replies').insert({
                ticket_id: ticketId,
                sender_id: user.id,
                message: text,
            });

            if (error) throw error;
            setReplyDrafts((prev) => ({ ...prev, [ticketId]: '' }));
            await fetchReplies(ticketId);
            setFeedback({ type: 'ok', text: 'Resposta enviada e cliente notificado.' });
        } catch (err) {
            setFeedback({
                type: 'error',
                text: formatSupabaseError(err, 'Erro ao enviar resposta ao ticket.'),
            });
        } finally {
            setSendingReply(false);
        }
    };

    const handleToggleStatus = async (id: string, nextStatus: 'OPEN' | 'CLOSED') => {
        setFeedback(null);
        const { data, error } = await supabase
            .from('support_tickets')
            .update({ status: nextStatus, updated_at: new Date().toISOString() })
            .eq('id', id)
            .select('id');

        if (error) {
            setFeedback({
                type: 'error',
                text: formatSupabaseError(error, 'Não foi possível actualizar o estado do chamado.'),
            });
            return;
        }
        if (!data || data.length === 0) {
            setFeedback({
                type: 'error',
                text: 'Sem permissão para actualizar este chamado ou registo inexistente.',
            });
            return;
        }
        setFeedback({
            type: 'ok',
            text: nextStatus === 'CLOSED' ? 'Chamado encerrado.' : 'Chamado reaberto.',
        });
        await fetchTickets();
    };

    const filteredTickets = tickets.filter((t) => {
        const matchesStatus = filter === 'ALL' ? true : t.status === filter;
        const effectiveRole = (t.user_role || t.user?.role || '').toUpperCase();
        const matchesRole = roleFilter === 'ALL' ? true : effectiveRole === roleFilter;
        return matchesStatus && matchesRole;
    });

    return (
        <div className="space-y-6">
            <header className="flex flex-col gap-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                        <h1 className="text-2xl font-black text-[#101b0d] tracking-tight">Suporte ao Cliente</h1>
                        <p className="text-sm text-gray-500">Atendimento directo aos pedidos e relatos da rede eLift.</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                        {(
                            [
                                { id: 'OPEN', label: 'Abertos' },
                                { id: 'CLOSED', label: 'Fechados' },
                                { id: 'ALL', label: 'Todos' },
                            ] as const
                        ).map((tab) => (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setFilter(tab.id)}
                                className={`px-4 py-2 rounded-full text-xs font-extrabold transition-all ${
                                    filter === tab.id
                                        ? 'bg-[#101b0d] text-white'
                                        : 'bg-white border border-gray-200/80 text-gray-600'
                                }`}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {(
                        [
                            { id: 'ALL', label: 'Todos perfis' },
                            { id: 'PASSENGER', label: 'Passageiros' },
                            { id: 'DRIVER', label: 'Motoristas' },
                            { id: 'FLEET_MANAGER', label: 'Frotistas' },
                        ] as const
                    ).map((r) => (
                        <button
                            key={r.id}
                            type="button"
                            onClick={() => setRoleFilter(r.id)}
                            className={`px-3 py-1.5 rounded-full text-[11px] font-extrabold whitespace-nowrap transition-all ${
                                roleFilter === r.id
                                    ? 'bg-[#10d772]/20 text-[#0a9e52] border border-[#10d772]/50'
                                    : 'bg-white border border-gray-200/80 text-gray-500'
                            }`}
                        >
                            {r.label}
                        </button>
                    ))}
                </div>
            </header>

            <InlineFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

            {loading ? (
                <div className="bg-white rounded-3xl p-10 text-center text-sm text-gray-400 border border-gray-200/80">
                    A carregar tickets…
                </div>
            ) : filteredTickets.length === 0 ? (
                <div className="text-center py-12 text-gray-500 bg-white rounded-3xl border border-dashed border-gray-200">
                    <MessageSquare size={36} className="mx-auto mb-3 text-gray-300" />
                    <p className="font-bold text-sm">Nenhum ticket neste filtro.</p>
                </div>
            ) : (
                <div className="space-y-3">
                    {filteredTickets.map((ticket) => (
                        <div
                            key={ticket.id}
                            className="bg-white rounded-3xl overflow-hidden border border-gray-200/80 shadow-sm"
                        >
                            <button
                                type="button"
                                className="w-full p-5 flex justify-between items-start text-left hover:bg-[#f7f8f6]/60 transition-colors"
                                onClick={() => handleExpand(ticket.id)}
                            >
                                <div className="flex items-start gap-3.5 min-w-0">
                                    <div
                                        className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                                            ticket.status === 'OPEN'
                                                ? 'bg-amber-50 text-amber-600'
                                                : 'bg-[#10d772]/15 text-[#0a9e52]'
                                        }`}
                                    >
                                        {ticket.status === 'OPEN' ? <Clock size={20} /> : <CheckCircle2 size={20} />}
                                    </div>
                                    <div className="min-w-0">
                                        <h3 className="font-extrabold text-[#101b0d] text-base leading-tight truncate">
                                            {ticket.subject}
                                        </h3>
                                        <p className="text-xs text-gray-500 mt-1">
                                            {[ticket.user?.first_name, ticket.user?.last_name].filter(Boolean).join(' ') ||
                                                'Utilizador'}{' '}
                                            {ticket.user?.email ? `· ${ticket.user.email}` : ''}
                                        </p>
                                        <div className="flex items-center gap-2 mt-2 flex-wrap">
                                            <span
                                                className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                                                    ticket.status === 'OPEN'
                                                        ? 'bg-amber-100 text-amber-800'
                                                        : 'bg-[#10d772]/15 text-[#0a9e52]'
                                                }`}
                                            >
                                                {ticket.status === 'OPEN' ? 'Aberto' : 'Resolvido'}
                                            </span>
                                            {(() => {
                                                const roleKey = (ticket.user_role || ticket.user?.role || '').toUpperCase();
                                                const meta = ROLE_BADGE_MAP[roleKey];
                                                if (!meta) return null;
                                                return (
                                                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${meta.className}`}>
                                                        {meta.label}
                                                    </span>
                                                );
                                            })()}
                                            <span className="text-[11px] text-gray-400 font-semibold">
                                                {new Date(ticket.created_at).toLocaleDateString('pt-MZ')}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                                <div className="text-gray-400 shrink-0 ml-2">
                                    {expandedTicket === ticket.id ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
                                </div>
                            </button>

                            {expandedTicket === ticket.id && (
                                <div className="bg-[#f7f8f6] border-t border-gray-100 p-5 space-y-5">
                                    <div className="space-y-3">
                                        <div className="flex flex-col items-start max-w-[85%]">
                                            <div className="bg-white p-4 rounded-2xl rounded-tl-none border border-gray-200/80 text-sm text-[#101b0d]">
                                                <p className="font-black text-[10px] text-[#0a9e52] uppercase mb-1 tracking-wider">
                                                    Cliente
                                                </p>
                                                <p className="whitespace-pre-line">{ticket.message}</p>
                                            </div>
                                            <span className="text-[10px] text-gray-400 mt-1 ml-1">
                                                {new Date(ticket.created_at).toLocaleTimeString('pt-MZ', {
                                                    hour: '2-digit',
                                                    minute: '2-digit',
                                                })}
                                            </span>
                                        </div>

                                        {replies[ticket.id]?.map((reply) => {
                                            const isClient = reply.sender_id === ticket.user_id;
                                            return (
                                                <div
                                                    key={reply.id}
                                                    className={`flex flex-col ${isClient ? 'items-start' : 'items-end'}`}
                                                >
                                                    <div
                                                        className={`p-4 rounded-2xl max-w-[85%] text-sm ${
                                                            isClient
                                                                ? 'bg-white rounded-tl-none border border-gray-200/80 text-[#101b0d]'
                                                                : 'bg-[#101b0d] text-white rounded-tr-none'
                                                        }`}
                                                    >
                                                        <p
                                                            className={`font-black text-[10px] uppercase mb-1 tracking-wider ${
                                                                isClient ? 'text-[#0a9e52]' : 'text-[#10d772]'
                                                            }`}
                                                        >
                                                            {isClient ? 'Cliente' : 'Suporte eLift'}
                                                        </p>
                                                        {reply.message}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>

                                    {ticket.status === 'OPEN' ? (
                                        <div className="pt-4 border-t border-gray-200/80 space-y-3">
                                            <div className="relative">
                                                <textarea
                                                    rows={3}
                                                    placeholder="Escreva uma resposta para o cliente..."
                                                    className="w-full bg-white border border-gray-200 rounded-2xl p-4 pr-14 text-sm outline-none focus:border-[#10d772]"
                                                    value={replyDrafts[ticket.id] ?? ''}
                                                    onChange={(e) =>
                                                        setReplyDrafts((prev) => ({
                                                            ...prev,
                                                            [ticket.id]: e.target.value,
                                                        }))
                                                    }
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => void handleSendReply(ticket.id)}
                                                    disabled={sendingReply || !(replyDrafts[ticket.id] ?? '').trim()}
                                                    className="absolute right-3 bottom-3 w-10 h-10 bg-[#101b0d] text-[#10d772] rounded-xl flex items-center justify-center disabled:opacity-40"
                                                >
                                                    <Send size={17} />
                                                </button>
                                            </div>
                                            <div className="flex justify-between items-center">
                                                <p className="text-[11px] text-gray-500">
                                                    O cliente recebe uma notificação no centro In-App.
                                                </p>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    className="rounded-full text-xs font-extrabold border-gray-200 bg-white"
                                                    onClick={() => void handleToggleStatus(ticket.id, 'CLOSED')}
                                                >
                                                    Encerrar Chamado
                                                </Button>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="flex items-center justify-between bg-white rounded-2xl px-4 py-3 border border-gray-200/80 text-xs">
                                            <span className="font-bold text-gray-500">
                                                Chamado encerrado em{' '}
                                                {new Date(ticket.updated_at || ticket.created_at).toLocaleDateString('pt-MZ')}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => void handleToggleStatus(ticket.id, 'OPEN')}
                                                className="font-extrabold text-[#0a9e52] hover:underline"
                                            >
                                                Reabrir
                                            </button>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
