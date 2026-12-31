import { useState } from 'react';
import { BellPlus, Send } from 'lucide-react';
import { NotificationsPanel } from '../../components/notifications/NotificationsPanel';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { InlineFeedbackBanner } from '../../components/ui/confirm-dialog';
import { supabase } from '../../lib/supabase';
import { sendNotificationPush } from '../../services/push-subscription.service';
import { formatSupabaseError } from '../../services/trip-dispatch-core';

type BroadcastAudience = 'ALL' | 'PASSENGER' | 'DRIVER' | 'FLEET_MANAGER';

const AUDIENCE_LABEL: Record<BroadcastAudience, string> = {
    ALL: 'Todos os utilizadores',
    PASSENGER: 'Passageiros',
    DRIVER: 'Motoristas',
    FLEET_MANAGER: 'Frotistas',
};

export default function AdminNotifications() {
    const [showComposer, setShowComposer] = useState(false);
    const [audience, setAudience] = useState<BroadcastAudience>('ALL');
    const [title, setTitle] = useState('');
    const [body, setBody] = useState('');
    const [sending, setSending] = useState(false);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

    const handleSendBroadcast = async (e: React.FormEvent) => {
        e.preventDefault();
        const cleanTitle = title.trim();
        const cleanBody = body.trim();
        if (!cleanTitle || !cleanBody || sending) return;

        setSending(true);
        setFeedback(null);
        try {
            let recipientsQuery = supabase.from('profiles').select('id').limit(500);
            if (audience === 'PASSENGER') {
                recipientsQuery = recipientsQuery.eq('role', 'PASSENGER');
            } else if (audience === 'DRIVER') {
                recipientsQuery = recipientsQuery.eq('role', 'DRIVER');
            } else if (audience === 'FLEET_MANAGER') {
                recipientsQuery = recipientsQuery.eq('role', 'FLEET_MANAGER');
            }

            const { data: recipients, error: recErr } = await recipientsQuery;
            if (recErr) throw recErr;

            const userIds = Array.from(
                new Set(((recipients ?? []) as Array<{ id: string }>).map((r) => r.id).filter(Boolean))
            );
            if (userIds.length === 0) {
                setFeedback({ type: 'error', text: 'Nenhum destinatário encontrado para o público seleccionado.' });
                return;
            }

            const rows = userIds.map((userId) => ({
                user_id: userId,
                title: cleanTitle,
                body: cleanBody,
                category: 'SYSTEM',
                is_read: false,
            }));

            const { data: insertedRows, error: insertErr } = await supabase
                .from('notifications')
                .insert(rows)
                .select('id');
            if (insertErr) throw insertErr;

            for (const row of ((insertedRows ?? []) as Array<{ id?: string }>)) {
                if (row.id) {
                    void sendNotificationPush({ notificationId: row.id, kind: 'SYSTEM' });
                }
            }

            setTitle('');
            setBody('');
            setShowComposer(false);
            setFeedback({
                type: 'ok',
                text: `Aviso enviado para ${userIds.length} ${userIds.length === 1 ? 'conta' : 'contas'} (${AUDIENCE_LABEL[audience]}).`,
            });
        } catch (err) {
            setFeedback({
                type: 'error',
                text: formatSupabaseError(err, 'Não foi possível enviar a notificação.'),
            });
        } finally {
            setSending(false);
        }
    };

    return (
        <div className="space-y-6 max-w-3xl">
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-black text-[#101b0d] tracking-tight">Notificações Admin</h1>
                    <p className="text-sm text-gray-500">
                        Alertas SOS, respostas de utilizadores a tickets e avisos operacionais.
                    </p>
                </div>
                <Button
                    type="button"
                    size="sm"
                    onClick={() => setShowComposer((v) => !v)}
                    className="h-10 rounded-full bg-[#101b0d] hover:bg-black text-white font-extrabold text-xs px-4 gap-1.5"
                >
                    <BellPlus size={15} className="text-[#10d772]" />
                    {showComposer ? 'Fechar aviso' : 'Novo aviso'}
                </Button>
            </header>

            <InlineFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

            {showComposer && (
                <form
                    onSubmit={handleSendBroadcast}
                    className="bg-white rounded-3xl border border-gray-200/80 p-5 shadow-sm space-y-4"
                >
                    <div className="flex flex-wrap gap-1.5">
                        {(['ALL', 'PASSENGER', 'DRIVER', 'FLEET_MANAGER'] as BroadcastAudience[]).map((aud) => (
                            <button
                                key={aud}
                                type="button"
                                onClick={() => setAudience(aud)}
                                className={`px-3 py-1.5 rounded-full text-xs font-extrabold transition-all ${
                                    audience === aud
                                        ? 'bg-[#101b0d] text-[#10d772]'
                                        : 'bg-[#f7f8f6] text-gray-600'
                                }`}
                            >
                                {AUDIENCE_LABEL[aud]}
                            </button>
                        ))}
                    </div>

                    <div>
                        <label className="text-xs font-bold text-[#101b0d] block mb-1">Título *</label>
                        <Input
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            placeholder="Ex: Actualização de operação em Maputo"
                            required
                            maxLength={120}
                            className="h-11 rounded-2xl bg-[#f7f8f6]"
                        />
                    </div>

                    <div>
                        <label className="text-xs font-bold text-[#101b0d] block mb-1">Mensagem *</label>
                        <textarea
                            rows={3}
                            value={body}
                            onChange={(e) => setBody(e.target.value)}
                            placeholder="Escreva a mensagem que aparecerá no centro de notificações..."
                            required
                            maxLength={500}
                            className="w-full rounded-2xl bg-[#f7f8f6] border border-gray-200 p-3.5 text-sm outline-none focus:border-[#10d772]"
                        />
                    </div>

                    <div className="flex justify-end gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setShowComposer(false)}
                            className="h-10 rounded-full font-bold text-xs px-4"
                        >
                            Cancelar
                        </Button>
                        <Button
                            type="submit"
                            disabled={sending}
                            className="h-10 rounded-full bg-[#101b0d] hover:bg-black text-white font-extrabold text-xs px-5 gap-1.5"
                        >
                            <Send size={13} className="text-[#10d772]" />
                            {sending ? 'A enviar…' : 'Enviar Aviso'}
                        </Button>
                    </div>
                </form>
            )}

            <NotificationsPanel embedded />
        </div>
    );
}
