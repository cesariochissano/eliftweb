import { useState } from 'react';
import { CheckCircle2, ChevronRight, Smartphone } from 'lucide-react';
import { Button } from '../ui/button';
import { useAuthStore } from '../../stores/useAuthStore';

interface OtherSessionsRevokeActionProps {
    variant?: 'row' | 'card';
}

export function OtherSessionsRevokeAction({ variant = 'row' }: OtherSessionsRevokeActionProps) {
    const revokeOtherSessions = useAuthStore((state) => state.revokeOtherSessions);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [revoking, setRevoking] = useState(false);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

    const handleConfirmRevoke = async () => {
        if (revoking) return;
        setRevoking(true);
        setFeedback(null);

        const result = await revokeOtherSessions();
        setRevoking(false);

        if (result.ok) {
            setConfirmOpen(false);
            setFeedback({
                type: 'ok',
                text: 'Sessões anteriores noutros dispositivos encerradas. Este aparelho continua ligado.',
            });
            return;
        }

        setFeedback({
            type: 'error',
            text: result.error || 'Não foi possível encerrar as outras sessões. Tente novamente.',
        });
    };

    const content = (
        <div className={variant === 'card' ? 'bg-white rounded-3xl overflow-hidden shadow-sm border border-gray-200/80' : ''}>
            <button
                type="button"
                className="w-full flex items-center justify-between p-4 hover:bg-gray-50 transition-colors text-left"
                onClick={() => {
                    setConfirmOpen((prev) => !prev);
                    setFeedback(null);
                }}
            >
                <div className="flex items-center gap-3 pr-2">
                    <div className="w-8 h-8 rounded-full bg-[#10d772]/15 flex items-center justify-center text-[#0e9f56] shrink-0">
                        <Smartphone size={17} />
                    </div>
                    <div>
                        <span className="font-semibold text-sm text-[#101b0d] block">
                            Terminar sessão noutros dispositivos
                        </span>
                        <span className="text-xs text-gray-500 block">
                            Mantém este dispositivo ligado e desconecta os restantes
                        </span>
                    </div>
                </div>
                <ChevronRight
                    size={16}
                    className={`text-gray-400 shrink-0 transition-transform ${confirmOpen ? 'rotate-90' : ''}`}
                />
            </button>

            {confirmOpen && (
                <div className="px-4 pb-4 pt-1 border-t border-gray-100 bg-[#f7f8f6]/70 space-y-3">
                    <p className="text-xs text-gray-600 leading-relaxed">
                        Todos os outros telemóveis e navegadores ligados a esta conta terão de iniciar sessão novamente.
                    </p>
                    <div className="flex items-center gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="flex-1 rounded-xl border-gray-200 bg-white text-gray-700 font-semibold"
                            onClick={() => setConfirmOpen(false)}
                            disabled={revoking}
                        >
                            Cancelar
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            className="flex-1 rounded-xl bg-[#101b0d] text-white hover:bg-[#101b0d]/90 font-bold"
                            onClick={() => void handleConfirmRevoke()}
                            disabled={revoking}
                        >
                            {revoking ? 'A encerrar…' : 'Confirmar'}
                        </Button>
                    </div>
                </div>
            )}

            {feedback && (
                <div
                    className={`mx-4 mb-4 mt-1 flex items-start gap-2 rounded-2xl px-3 py-2.5 text-xs font-semibold ${
                        feedback.type === 'ok'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200/70'
                            : 'bg-red-50 text-red-700 border border-red-200/70'
                    }`}
                >
                    {feedback.type === 'ok' && <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-emerald-600" />}
                    <span>{feedback.text}</span>
                </div>
            )}
        </div>
    );

    return content;
}
