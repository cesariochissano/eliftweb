import { useEffect, useState } from 'react';
import { Check, Copy, Gift, MessageCircle, Users } from 'lucide-react';
import { Button } from '../ui/button';
import { useAuthStore } from '../../stores/useAuthStore';
import { buildReferralWhatsAppShareUrl } from '../../services/gamification-core';
import { GamificationService, type ReferralStats } from '../../services/gamification.service';

interface ReferralCardProps {
    role: 'driver' | 'passenger';
}

export function ReferralCard({ role }: ReferralCardProps) {
    const firstName = useAuthStore((s) => s.profile?.first_name);
    const [stats, setStats] = useState<ReferralStats | null>(null);
    const [copied, setCopied] = useState(false);
    const [inputCode, setInputCode] = useState('');
    const [applying, setApplying] = useState(false);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

    useEffect(() => {
        let active = true;
        void GamificationService.getMyReferralStats().then((data) => {
            if (active) setStats(data);
        });
        return () => {
            active = false;
        };
    }, []);

    if (!stats || !stats.code) return null;

    const waUrl = buildReferralWhatsAppShareUrl(stats.code, firstName, role);

    const handleCopy = async () => {
        try {
            await navigator.clipboard.writeText(stats.code);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1800);
        } catch {
            // Fallback silently
        }
    };

    const handleApply = async () => {
        if (!inputCode.trim() || applying) return;
        setApplying(true);
        setFeedback(null);
        const res = await GamificationService.applyReferralCode(inputCode);
        setFeedback({ type: res.ok ? 'ok' : 'error', text: res.message });
        if (res.ok) {
            setInputCode('');
            const refreshed = await GamificationService.getMyReferralStats();
            setStats(refreshed);
        }
        setApplying(false);
    };

    return (
        <section className="bg-white rounded-3xl p-4 sm:p-5 border border-gray-200/80 shadow-sm space-y-4">
            <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-[#101b0d] text-[#10d772] flex items-center justify-center shrink-0">
                        <Gift size={19} />
                    </div>
                    <div>
                        <h3 className="font-extrabold text-sm text-[#101b0d]">Convida e Ganha</h3>
                        <p className="text-xs text-gray-500 mt-0.5 leading-snug">
                            {role === 'driver'
                                ? 'Partilha o teu código com passageiros e colegas motoristas para expandir a rede e acumular recompensas.'
                                : 'Partilha o teu código com amigos para experimentarem a eLift sem negociação.'}
                        </p>
                    </div>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#10d772]/15 text-[#0a9e52] text-[11px] font-extrabold shrink-0 tabular-nums">
                    <Users size={12} /> {stats.totalInvited}
                </span>
            </div>

            <div className="rounded-2xl bg-[#f7f8f6] border border-gray-200/80 p-3 flex items-center justify-between gap-2">
                <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400 block">
                        O teu código
                    </span>
                    <span className="font-mono font-black text-base text-[#101b0d] tracking-wider">
                        {stats.code}
                    </span>
                </div>
                <div className="flex items-center gap-1.5">
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void handleCopy()}
                        className="h-9 rounded-full border-gray-200 bg-white font-extrabold text-xs px-3"
                    >
                        {copied ? <Check size={13} className="mr-1 text-[#0a9e52]" /> : <Copy size={13} className="mr-1" />}
                        {copied ? 'Copiado' : 'Copiar'}
                    </Button>
                    <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 h-9 px-3.5 rounded-full bg-[#101b0d] hover:bg-black text-[#10d772] text-xs font-extrabold transition-colors"
                    >
                        <MessageCircle size={13} />
                        WhatsApp
                    </a>
                </div>
            </div>

            {!stats.referredBy && (
                <div className="pt-2 border-t border-gray-100 space-y-2">
                    <p className="text-[11px] font-bold text-gray-500">
                        Foste convidado por alguém? Insere o código aqui:
                    </p>
                    <div className="flex gap-2">
                        <input
                            type="text"
                            value={inputCode}
                            onChange={(e) => setInputCode(e.target.value.toUpperCase())}
                            placeholder="Ex: ELIFT-AB12"
                            className="flex-1 h-10 bg-[#f7f8f6] border border-gray-200 rounded-full px-3.5 text-xs font-bold uppercase tracking-wider outline-none focus:border-[#10d772]"
                        />
                        <Button
                            type="button"
                            size="sm"
                            disabled={applying || inputCode.trim().length < 4}
                            onClick={() => void handleApply()}
                            className="h-10 rounded-full bg-[#101b0d] text-white font-extrabold text-xs px-4"
                        >
                            {applying ? '...' : 'Aplicar'}
                        </Button>
                    </div>
                    {feedback && (
                        <p
                            className={`text-xs font-semibold px-3 py-2 rounded-xl ${
                                feedback.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
                            }`}
                        >
                            {feedback.text}
                        </p>
                    )}
                </div>
            )}
        </section>
    );
}
