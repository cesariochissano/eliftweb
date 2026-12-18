import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, MessageSquare, Clock, CheckCircle, ChevronDown, ChevronUp, Send, Plus, AlertCircle } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { Button } from '../../components/ui/button';

interface SupportTicket {
    id: string;
    user_id: string;
    trip_id?: string | null;
    subject: string;
    message: string;
    status: string;
    created_at: string;
}

interface SupportReply {
    id: string;
    ticket_id: string;
    sender_id: string;
    message: string;
    created_at: string;
}

export default function PassengerTickets() {
    const navigate = useNavigate();
    const [tickets, setTickets] = useState<SupportTicket[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const [repliesByTicket, setRepliesByTicket] = useState<Record<string, SupportReply[]>>({});
    const [repliesLoading, setRepliesLoading] = useState<Record<string, boolean>>({});
    const [replyDraft, setReplyDraft] = useState<Record<string, string>>({});
    const [replyError, setReplyError] = useState<string | null>(null);
    const [sendingId, setSendingId] = useState<string | null>(null);

    const loadTickets = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) {
                setTickets([]);
                return;
            }
            const { data, error: fetchError } = await supabase
                .from('support_tickets')
                .select('*')
                .eq('user_id', user.id)
                .order('created_at', { ascending: false });

            if (fetchError) throw fetchError;
            setTickets((data as SupportTicket[]) || []);
        } catch (err) {
            console.error('Error loading support tickets:', err);
            setError('Não foi possível carregar os seus tickets de suporte.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadTickets();
    }, [loadTickets]);

    const loadReplies = async (ticketId: string) => {
        setRepliesLoading(prev => ({ ...prev, [ticketId]: true }));
        try {
            const { data, error: repliesError } = await supabase
                .from('support_replies')
                .select('*')
                .eq('ticket_id', ticketId)
                .order('created_at', { ascending: true });

            if (repliesError) throw repliesError;
            setRepliesByTicket(prev => ({ ...prev, [ticketId]: (data as SupportReply[]) || [] }));
        } catch (err) {
            console.error('Error loading ticket replies:', err);
        } finally {
            setRepliesLoading(prev => ({ ...prev, [ticketId]: false }));
        }
    };

    const toggleExpand = (ticketId: string) => {
        if (expandedId === ticketId) {
            setExpandedId(null);
            return;
        }
        setExpandedId(ticketId);
        setReplyError(null);
        void loadReplies(ticketId);
    };

    const handleSendReply = async (ticketId: string) => {
        const text = (replyDraft[ticketId] || '').trim();
        if (!text) return;

        setSendingId(ticketId);
        setReplyError(null);
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) throw new Error('Sessão expirada');

            const { error: insertError } = await supabase
                .from('support_replies')
                .insert({
                    ticket_id: ticketId,
                    sender_id: user.id,
                    message: text
                });

            if (insertError) throw insertError;

            setReplyDraft(prev => ({ ...prev, [ticketId]: '' }));
            await loadReplies(ticketId);
        } catch (err) {
            console.error('Error sending reply:', err);
            setReplyError('Não foi possível enviar a resposta. Tente novamente.');
        } finally {
            setSendingId(null);
        }
    };

    return (
        <div className="min-h-dvh bg-gray-50 flex flex-col font-sans">
            <header className="bg-white px-4 pb-3.5 pt-header-safe shadow-sm flex items-center justify-between sticky top-0 z-10">
                <div className="flex items-center gap-3">
                    <Button variant="ghost" size="icon" onClick={() => navigate(-1)} aria-label="Voltar">
                        <ArrowLeft size={22} />
                    </Button>
                    <h1 className="text-lg font-bold text-gray-900">Os seus tickets</h1>
                </div>
                <Button
                    size="sm"
                    onClick={() => navigate('/passenger/contact')}
                    className="rounded-xl gap-1.5 bg-[#101b0d] text-white hover:bg-black"
                >
                    <Plus size={16} /> Novo
                </Button>
            </header>

            <main className="flex-1 p-4 pb-screen-safe max-w-2xl w-full mx-auto space-y-4">
                {error && (
                    <div role="alert" className="bg-red-50 border border-red-200 text-red-700 rounded-2xl p-4 flex items-center justify-between gap-3 text-sm">
                        <div className="flex items-center gap-2">
                            <AlertCircle size={18} className="shrink-0" />
                            <span>{error}</span>
                        </div>
                        <button onClick={() => void loadTickets()} className="font-bold underline shrink-0">Tentar</button>
                    </div>
                )}

                {loading ? (
                    <div className="flex justify-center py-12">
                        <div className="animate-spin w-8 h-8 border-4 border-[#10d772] border-t-transparent rounded-full" />
                    </div>
                ) : tickets.length === 0 ? (
                    <div className="bg-white rounded-3xl border border-dashed border-gray-200 p-10 text-center text-gray-500 mt-4">
                        <MessageSquare size={42} className="mx-auto mb-3 text-gray-300" />
                        <h2 className="font-bold text-gray-900 mb-1">Ainda não tem tickets</h2>
                        <p className="text-sm text-gray-500 mb-6">
                            Quando enviar um pedido ou ocorrência ao suporte, poderá acompanhar as respostas aqui.
                        </p>
                        <Button
                            onClick={() => navigate('/passenger/contact')}
                            className="rounded-full bg-[#101b0d] text-white hover:bg-black"
                        >
                            Contactar Suporte
                        </Button>
                    </div>
                ) : (
                    tickets.map((ticket) => {
                        const isOpen = ticket.status !== 'CLOSED';
                        const isExpanded = expandedId === ticket.id;
                        const replies = repliesByTicket[ticket.id] || [];

                        return (
                            <div key={ticket.id} className="bg-white rounded-3xl border border-gray-200/80 shadow-sm overflow-hidden">
                                <button
                                    type="button"
                                    onClick={() => toggleExpand(ticket.id)}
                                    className="w-full p-4 flex items-start justify-between gap-3 text-left hover:bg-gray-50/70 transition-colors"
                                >
                                    <div className="flex items-start gap-3 min-w-0">
                                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${isOpen ? 'bg-amber-50 text-amber-600' : 'bg-green-50 text-green-600'}`}>
                                            {isOpen ? <Clock size={18} /> : <CheckCircle size={18} />}
                                        </div>
                                        <div className="min-w-0">
                                            <h3 className="font-bold text-gray-900 truncate">{ticket.subject || 'Suporte Geral'}</h3>
                                            <div className="flex items-center gap-2 mt-1 flex-wrap">
                                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${isOpen ? 'bg-amber-100 text-amber-800' : 'bg-green-100 text-green-800'}`}>
                                                    {isOpen ? 'Aberto' : 'Resolvido'}
                                                </span>
                                                <span className="text-xs text-gray-400">
                                                    {new Date(ticket.created_at).toLocaleDateString('pt-PT', { day: '2-digit', month: 'short', year: 'numeric' })}
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="text-gray-400 pt-1 shrink-0">
                                        {isExpanded ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
                                    </div>
                                </button>

                                {isExpanded && (
                                    <div className="border-t border-gray-100 bg-gray-50/60 p-4 space-y-4">
                                        <div className="space-y-3">
                                            <div className="bg-white p-3.5 rounded-2xl rounded-tl-none border border-gray-100 text-sm text-gray-800">
                                                <p className="text-[10px] font-bold uppercase text-gray-400 mb-1">A sua mensagem</p>
                                                <p className="whitespace-pre-wrap">{ticket.message}</p>
                                            </div>

                                            {repliesLoading[ticket.id] ? (
                                                <p className="text-xs text-gray-400 px-1">A carregar respostas...</p>
                                            ) : (
                                                replies.map((reply) => {
                                                    const isMine = reply.sender_id === ticket.user_id;
                                                    return (
                                                        <div key={reply.id} className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                                                            <div className={`max-w-[85%] p-3.5 rounded-2xl text-sm ${isMine ? 'bg-[#101b0d] text-white rounded-tr-none' : 'bg-green-50 text-gray-900 border border-green-100 rounded-tl-none'}`}>
                                                                <p className={`text-[10px] font-bold uppercase mb-1 ${isMine ? 'text-[#10d772]' : 'text-green-700'}`}>
                                                                    {isMine ? 'Você' : 'Equipa eLift'}
                                                                </p>
                                                                <p className="whitespace-pre-wrap">{reply.message}</p>
                                                            </div>
                                                            <span className="text-[10px] text-gray-400 mt-1 px-1">
                                                                {new Date(reply.created_at).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}
                                                            </span>
                                                        </div>
                                                    );
                                                })
                                            )}
                                        </div>

                                        {replyError && (
                                            <p role="alert" className="text-xs text-red-600 font-medium">{replyError}</p>
                                        )}

                                        {isOpen && (
                                            <div className="flex gap-2 pt-2">
                                                <input
                                                    type="text"
                                                    value={replyDraft[ticket.id] || ''}
                                                    onChange={(e) => setReplyDraft(prev => ({ ...prev, [ticket.id]: e.target.value }))}
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter') void handleSendReply(ticket.id);
                                                    }}
                                                    placeholder="Adicionar resposta..."
                                                    className="flex-1 bg-white border border-gray-200 rounded-full px-4 py-2.5 text-sm outline-none focus:border-[#10d772]"
                                                />
                                                <Button
                                                    size="icon"
                                                    disabled={!(replyDraft[ticket.id] || '').trim() || sendingId === ticket.id}
                                                    onClick={() => void handleSendReply(ticket.id)}
                                                    className="rounded-full w-11 h-11 bg-[#101b0d] text-white shrink-0"
                                                    aria-label="Enviar resposta"
                                                >
                                                    <Send size={16} />
                                                </Button>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        );
                    })
                )}
            </main>
        </div>
    );
}
