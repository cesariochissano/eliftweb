import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTripStore } from '../../stores/useTripStore';
import { validateAndFetchPromoCode } from '../../services/promo.service';
import { Ticket, CheckCircle2, AlertCircle, X } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { MobilePageShell } from '../../components/navigation/MobilePageShell';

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
            const result = await validateAndFetchPromoCode(normalizedCode);
            if (!result.ok) {
                setStatus('error');
                setMessage(result.message);
                return;
            }

            setStatus('success');
            setMessage(result.message);
            setActivePromo(result.promo);

            window.setTimeout(() => {
                navigate(-1);
            }, 900);
        } catch (err) {
            console.error(err);
            setStatus('error');
            setMessage('Erro ao verificar código.');
        }
    };

    return (
        <MobilePageShell title="Código Promocional" maxWidthClass="max-w-md">
            <div className="pt-3">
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
        </MobilePageShell>
    );
}
