import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Send, AlertCircle } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { supabase } from '../../lib/supabase';
import { useAuthStore } from '../../stores/useAuthStore';
import { MobilePageShell } from '../../components/navigation/MobilePageShell';

const SUBJECT_SUGGESTIONS: Record<string, string[]> = {
    DRIVER: [
        'Dúvida sobre documentos / aprovação',
        'Problema numa viagem',
        'Ganhos ou carteira',
        'Associação a frota',
    ],
    FLEET_MANAGER: [
        'Gestão de viaturas',
        'Aprovação de motoristas',
        'Financeiro / comissões',
        'Outro assunto da frota',
    ],
    PASSENGER: [
        'Esqueci um item na viagem',
        'Problema com o motorista',
        'Pagamento ou código promocional',
        'Outro assunto',
    ],
};

export default function ContactSupport() {
    const navigate = useNavigate();
    const location = useLocation();
    const profileRole = useAuthStore((state) => state.profile?.role);
    const suggestionKey =
        profileRole === 'DRIVER' ? 'DRIVER' : profileRole === 'FLEET_MANAGER' ? 'FLEET_MANAGER' : 'PASSENGER';
    const suggestions = SUBJECT_SUGGESTIONS[suggestionKey];

    const { tripId, initialSubject, reportType } = (location.state as {
        tripId?: string;
        initialSubject?: string;
        reportType?: string;
    } | null) || {};

    const [subject, setSubject] = useState(initialSubject || '');
    const [message, setMessage] = useState('');
    const [hasInjuries, setHasInjuries] = useState<'no' | 'yes' | null>(null);
    const [incidentLocation, setIncidentLocation] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState(false);

    useEffect(() => {
        if (initialSubject) {
            setSubject(initialSubject);
            return;
        }
        if (reportType === 'forgot_item') setSubject('Esqueci um item na viagem');
        if (reportType === 'driver_issue') setSubject('Problema com o motorista');
        if (reportType === 'vehicle_issue') setSubject('Problema com o veículo');
        if (reportType === 'accident') setSubject('Relato de Acidente');
        if (reportType === 'other') setSubject('Outro assunto');
    }, [reportType, initialSubject]);

    const handleSubmit = async () => {
        const cleanMessage = message.trim();
        const cleanSubject = subject.trim() || 'Suporte Geral';
        if (!cleanMessage) return;

        const structuredAccidentPrefix =
            reportType === 'accident'
                ? [
                      hasInjuries !== null ? `Feridos: ${hasInjuries === 'yes' ? 'Sim' : 'Não'}` : null,
                      incidentLocation.trim() ? `Local do ocorrido: ${incidentLocation.trim()}` : null,
                  ]
                      .filter(Boolean)
                      .join(' | ')
                : '';

        const finalTicketMessage = structuredAccidentPrefix
            ? `${structuredAccidentPrefix}\n\n${cleanMessage}`
            : cleanMessage;

        setLoading(true);
        setError(null);

        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) throw new Error('Precisa de estar autenticado para enviar um pedido.');

            const basePayload = {
                user_id: user.id,
                subject: cleanSubject,
                message: finalTicketMessage,
                trip_id: tripId || null,
                status: 'OPEN',
            };

            let { error: insertError } = await supabase
                .from('support_tickets')
                .insert({
                    ...basePayload,
                    type: reportType || 'general',
                    user_role: profileRole ?? null,
                });

            if (insertError && /user_role|type|column/i.test(insertError.message || '')) {
                const retry = await supabase
                    .from('support_tickets')
                    .insert(basePayload);
                insertError = retry.error;
            }

            if (insertError) throw insertError;
            setSuccess(true);
        } catch (err: unknown) {
            console.error('Failed to submit support ticket:', err);
            setError(err instanceof Error ? err.message : 'Não foi possível enviar o pedido de suporte. Tente novamente.');
        } finally {
            setLoading(false);
        }
    };

    if (success) {
        return (
            <div className="min-h-dvh bg-white flex flex-col items-center justify-center p-6 pb-screen-safe text-center animate-in fade-in duration-300">
                <div className="w-20 h-20 bg-[#10d772]/15 rounded-full flex items-center justify-center mb-6">
                    <Send size={32} className="text-[#0a9e52]" />
                </div>
                <h2 className="text-2xl font-bold mb-2">Mensagem Enviada!</h2>
                <p className="text-gray-500 mb-8 max-w-xs mx-auto">
                    Recebemos o seu pedido de suporte. Pode acompanhar as respostas na secção de tickets.
                </p>
                <div className="w-full max-w-xs space-y-3">
                    <Button className="w-full h-14 rounded-2xl bg-[#101b0d] text-white hover:bg-black font-bold" onClick={() => navigate('/support/tickets')}>
                        Ver os meus tickets
                    </Button>
                    <Button variant="ghost" className="w-full h-12 rounded-2xl font-bold" onClick={() => navigate(-1)}>
                        Voltar
                    </Button>
                </div>
            </div>
        );
    }

    return (
        <MobilePageShell title="Contactar Suporte">
            <div className="space-y-4">
                {tripId && (
                    <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-gray-50 border border-gray-200 text-xs font-medium text-gray-600">
                        Associado à viagem <span className="font-bold text-gray-900">#{tripId.slice(0, 8)}</span>
                    </div>
                )}

                {reportType === 'forgot_item' && (
                    <div className="mb-6">
                        <h2 className="text-xl font-bold text-[#101b0d] mb-2">Esqueci algum item</h2>
                        <p className="text-sm text-gray-500 leading-relaxed">
                            Forneça o máximo de detalhes sobre o objeto perdido e o horário da viagem para podermos contactar o motorista rapidamente.
                        </p>
                    </div>
                )}

                {reportType === 'accident' && (
                    <div className="mb-6 rounded-2xl bg-red-50/70 border border-red-200/80 p-4 space-y-3">
                        <div>
                            <h2 className="text-base font-extrabold text-red-900">Registo de Acidente / Incidente</h2>
                            <p className="text-xs text-red-800/80 mt-0.5 leading-relaxed">
                                Documente o que aconteceu nesta viagem para análise prioritária da equipa de segurança eLift. Em caso de risco imediato no local, ligue para o 112.
                            </p>
                        </div>

                        <div>
                            <p className="text-[11px] font-bold uppercase text-gray-700 mb-1.5">Houve feridos?</p>
                            <div className="flex gap-2">
                                {([
                                    { id: 'no', label: 'Não houve feridos' },
                                    { id: 'yes', label: 'Sim, houve feridos' },
                                ] as const).map((opt) => (
                                    <button
                                        key={opt.id}
                                        type="button"
                                        onClick={() => setHasInjuries(opt.id)}
                                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                                            hasInjuries === opt.id
                                                ? 'bg-[#101b0d] text-white border-[#101b0d]'
                                                : 'bg-white text-gray-700 border-gray-200'
                                        }`}
                                    >
                                        {opt.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div>
                            <label className="block text-[11px] font-bold uppercase text-gray-700 mb-1">
                                Local / Referência aproximada
                            </label>
                            <Input
                                value={incidentLocation}
                                onChange={(e) => setIncidentLocation(e.target.value)}
                                placeholder="Ex.: Av. Julius Nyerere, perto da rotunda..."
                                className="bg-white"
                            />
                        </div>
                    </div>
                )}

                <div className="mb-6 space-y-4">
                    <div>
                        <label className="block text-xs font-bold text-gray-900 uppercase tracking-wider mb-2">
                            Assunto
                        </label>
                        <Input
                            value={subject}
                            onChange={(e) => setSubject(e.target.value)}
                            placeholder="Ex.: Dúvida sobre viagem, documentos..."
                            className="bg-gray-50"
                        />
                        {!initialSubject && !reportType && (
                            <div className="flex flex-wrap gap-1.5 mt-2.5">
                                {suggestions.map((item) => (
                                    <button
                                        key={item}
                                        type="button"
                                        onClick={() => setSubject(item)}
                                        className={`px-3 py-1 rounded-full text-[11px] font-bold border transition-colors ${
                                            subject === item
                                                ? 'bg-[#101b0d] text-[#10d772] border-[#101b0d]'
                                                : 'bg-white text-gray-600 border-gray-200 hover:border-[#10d772]'
                                        }`}
                                    >
                                        {item}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    <div>
                        <label className="block text-xs font-bold text-gray-900 uppercase tracking-wider mb-2">
                            Descrição
                        </label>
                        <textarea
                            className="w-full h-40 bg-gray-50 border border-transparent focus:border-[#10d772] focus:bg-white rounded-2xl p-4 text-sm resize-none transition-all outline-none"
                            placeholder="Explique o que aconteceu..."
                            value={message}
                            onChange={(e) => setMessage(e.target.value)}
                        />
                    </div>

                    {error && (
                        <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700 font-medium">
                            <AlertCircle size={18} className="shrink-0 mt-0.5" />
                            <span>{error}</span>
                        </div>
                    )}
                </div>

                <Button
                    className="w-full h-14 rounded-full bg-[#101b0d] text-white hover:bg-black font-bold shadow-lg text-base"
                    disabled={!message.trim() || loading}
                    onClick={() => void handleSubmit()}
                >
                    {loading ? 'A enviar...' : 'Enviar pedido'}
                </Button>
            </div>
        </MobilePageShell>
    );
}
