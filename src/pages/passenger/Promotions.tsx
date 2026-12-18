import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useTripStore } from '../../stores/useTripStore';
import { ChevronLeft, Ticket, CheckCircle2, AlertCircle, X } from 'lucide-react';
import { Button } from '../../components/ui/button';

export default function Promotions() {
    const navigate = useNavigate();
    const { activePromo, setActivePromo } = useTripStore();
    const [code, setCode] = useState('');
    const [status, setStatus] = useState<'idle' | 'validating' | 'success' | 'error'>('idle');
    const [message, setMessage] = useState('');

    const handleApply = async () => {
        const normalizedCode = code.trim().toUpperCase();
        if (!normalizedCode) return;
        setStatus('validating');
        setMessage('');

        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) {
                setStatus('error');
                setMessage('Precisa de estar autenticado para validar códigos.');
                return;
            }

            const { data: promo, error } = await supabase
                .from('promo_codes')
                .select('*')
                .ilike('code', normalizedCode)
                .maybeSingle();

            if (error) {
                console.error('Promo lookup failed:', error);
                setStatus('error');
                setMessage('Não foi possível validar o código agora. Tente novamente.');
                return;
            }

            if (!promo) {
                setStatus('error');
                setMessage('Este código não é válido.');
                return;
            }

            if (!promo.is_active) {
                setStatus('error');
                setMessage('Este código expirou ou está inativo.');
                return;
            }

            const now = new Date();
            if (promo.starts_at && new Date(promo.starts_at) > now) {
                setStatus('error');
                setMessage('Este código promocional ainda não começou a vigorar.');
                return;
            }
            if (promo.expires_at && new Date(promo.expires_at) < now) {
                setStatus('error');
                setMessage('Este código promocional já expirou.');
                return;
            }

            const maxPerUser = Number.isFinite(Number(promo.max_uses_per_user))
                ? Number(promo.max_uses_per_user)
                : 1;
            const { count: userUsageCount, error: usageError } = await supabase
                .from('user_promo_usage')
                .select('id', { count: 'exact', head: true })
                .eq('user_id', user.id)
                .eq('promo_code_id', promo.id);

            if (usageError) {
                console.error('Promo user usage check failed:', usageError);
                setStatus('error');
                setMessage('Não foi possível verificar a elegibilidade deste código agora.');
                return;
            }

            if (typeof userUsageCount === 'number' && userUsageCount >= maxPerUser) {
                setStatus('error');
                setMessage('Já atingiu o limite de utilizações para este código.');
                return;
            }

            if (promo.max_uses_global !== null && promo.max_uses_global !== undefined) {
                const { count: globalUsageCount, error: globalUsageError } = await supabase
                    .from('user_promo_usage')
                    .select('id', { count: 'exact', head: true })
                    .eq('promo_code_id', promo.id);

                if (globalUsageError) {
                    console.error('Promo global usage check failed:', globalUsageError);
                    setStatus('error');
                    setMessage('Não foi possível verificar a disponibilidade global do código.');
                    return;
                }

                if (typeof globalUsageCount === 'number' && globalUsageCount >= Number(promo.max_uses_global)) {
                    setStatus('error');
                    setMessage('Este código promocional já atingiu o limite máximo global.');
                    return;
                }
            }

            setStatus('success');
            setMessage(`Código aplicado! Desconto de ${promo.type === 'PERCENT' ? promo.value + '%' : promo.value + ' MT'}.`);
            setActivePromo(promo);

            window.setTimeout(() => {
                navigate(-1);
            }, 1000);
        } catch (err) {
            console.error(err);
            setStatus('error');
            setMessage('Erro ao verificar código.');
        }
    };

    return (
        <div className="min-h-dvh bg-white font-sans flex flex-col pb-screen-safe">
            <div className="bg-white pt-header-safe pb-3.5 px-4 flex items-center justify-between sticky top-0 z-10">
                <button
                    type="button"
                    onClick={() => navigate(-1)}
                    aria-label="Voltar"
                    className="w-10 h-10 rounded-full bg-gray-50 flex items-center justify-center hover:bg-gray-100 transition-colors"
                >
                    <ChevronLeft size={24} className="text-black" />
                </button>
                <h1 className="text-lg font-bold text-black">Promoções</h1>
                <div className="w-10" />
            </div>

            <div className="flex-1 px-6 pt-6 max-w-md mx-auto w-full">
                {activePromo && (
                    <div className="mb-6 flex items-center justify-between gap-3 rounded-2xl border border-green-200 bg-green-50 p-4">
                        <div className="min-w-0">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-green-700">Promoção ativa</p>
                            <p className="font-bold text-gray-900 truncate">
                                {activePromo.code} • {activePromo.type === 'PERCENT' ? `-${activePromo.value}%` : `-${activePromo.value} MT`}
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => setActivePromo(null)}
                            aria-label="Remover promoção ativa"
                            className="p-2 rounded-full text-green-700 hover:bg-green-100"
                        >
                            <X size={18} />
                        </button>
                    </div>
                )}

                <div className="text-center mb-8">
                    <div className="w-20 h-20 bg-[#10d772]/15 rounded-full flex items-center justify-center mx-auto mb-4">
                        <Ticket size={32} className="text-[#0a9e52]" />
                    </div>
                    <h2 className="text-xl font-extrabold text-[#101b0d] mb-2">Tem um código?</h2>
                    <p className="text-gray-500 text-sm">
                        Insira o código promocional para ganhar descontos na sua próxima viagem.
                    </p>
                </div>

                <div className="space-y-4">
                    <div>
                        <input
                            type="text"
                            value={code}
                            onChange={(e) => {
                                setCode(e.target.value.toUpperCase());
                                setStatus('idle');
                                setMessage('');
                            }}
                            placeholder="Inserir código"
                            className="w-full h-14 bg-[#f7f8f6] border border-gray-200/80 focus:border-[#10d772] focus:bg-white rounded-full px-5 font-bold text-center text-lg uppercase outline-none transition-all tracking-widest"
                        />
                    </div>

                    {status === 'error' && (
                        <div role="alert" className="flex items-center gap-2 text-red-600 bg-red-50 p-3 rounded-xl text-sm font-medium animate-in slide-in-from-top-1">
                            <AlertCircle size={16} className="shrink-0" />
                            {message}
                        </div>
                    )}

                    {status === 'success' && (
                        <div role="status" className="flex items-center gap-2 text-green-700 bg-green-50 p-3 rounded-xl text-sm font-medium animate-in slide-in-from-top-1">
                            <CheckCircle2 size={16} className="shrink-0" />
                            {message}
                        </div>
                    )}

                    <Button
                        className="w-full h-14 rounded-full bg-[#101b0d] text-white hover:bg-black font-bold shadow-lg shadow-black/10 mt-4"
                        onClick={() => void handleApply()}
                        disabled={!code.trim() || status === 'validating' || status === 'success'}
                    >
                        {status === 'validating' ? 'A verificar...' : 'Aplicar Código'}
                    </Button>
                </div>
            </div>
        </div>
    );
}
