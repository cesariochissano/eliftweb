import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, Loader2 } from 'lucide-react';
import AuthPageShell from '../../components/auth/AuthPageShell';
import { Button } from '../../components/ui/button';
import { supabase } from '../../lib/supabase';
import { formatAuthErrorMessage } from './auth-helpers';

const OTP_LENGTH = 6;
const RESEND_COOLDOWN_SEC = 30;

/** Six-digit SMS verification screen used when Phone OTP is enabled. */
export default function OTPVerify() {
    const navigate = useNavigate();
    const location = useLocation();
    const phone = (location.state as { phone?: string } | null)?.phone;
    const [otp, setOtp] = useState<string[]>(Array(OTP_LENGTH).fill(''));
    const [isLoading, setIsLoading] = useState(false);
    const [isResending, setIsResending] = useState(false);
    const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SEC);
    const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
    const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

    useEffect(() => {
        if (!phone) {
            navigate('/', { replace: true });
            return;
        }
        inputRefs.current[0]?.focus();
    }, [phone, navigate]);

    useEffect(() => {
        if (cooldown <= 0) return;
        const timer = window.setInterval(() => {
            setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
        }, 1000);
        return () => window.clearInterval(timer);
    }, [cooldown]);

    const handleChange = (index: number, value: string) => {
        const clean = value.replace(/\D/g, '');
        if (clean.length > 1) {
            const digits = clean.slice(0, OTP_LENGTH).split('');
            const nextOtp = Array(OTP_LENGTH).fill('');
            digits.forEach((d, idx) => {
                nextOtp[idx] = d;
            });
            setOtp(nextOtp);
            setFeedback(null);
            inputRefs.current[Math.min(digits.length, OTP_LENGTH - 1)]?.focus();
            return;
        }

        const newOtp = [...otp];
        newOtp[index] = clean;
        setOtp(newOtp);
        setFeedback(null);

        if (clean && index < OTP_LENGTH - 1) {
            inputRefs.current[index + 1]?.focus();
        }
    };

    const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Backspace' && !otp[index] && index > 0) {
            inputRefs.current[index - 1]?.focus();
        }
    };

    const handleVerify = async () => {
        const token = otp.join('');
        if (token.length !== OTP_LENGTH || !phone) return;

        setIsLoading(true);
        setFeedback(null);
        try {
            const { error } = await supabase.auth.verifyOtp({
                phone,
                token,
                type: 'sms',
            });
            if (error) throw error;
            navigate('/');
        } catch (error: unknown) {
            console.error('Error verifying OTP:', error);
            setFeedback({
                type: 'error',
                text: formatAuthErrorMessage(error, 'Código inválido ou expirado. Tente novamente.'),
            });
        } finally {
            setIsLoading(false);
        }
    };

    const handleResend = async () => {
        if (cooldown > 0 || isResending || !phone) return;
        setIsResending(true);
        setFeedback(null);
        try {
            const { error } = await supabase.auth.signInWithOtp({ phone });
            if (error) throw error;
            setCooldown(RESEND_COOLDOWN_SEC);
            setFeedback({ type: 'success', text: 'Novo código enviado para o seu telemóvel.' });
        } catch (error: unknown) {
            setFeedback({
                type: 'error',
                text: formatAuthErrorMessage(error, 'Não foi possível reenviar o código.'),
            });
        } finally {
            setIsResending(false);
        }
    };

    return (
        <AuthPageShell showLogo onBack={() => navigate(-1)} backLabel="Voltar">
            <div className="mb-6">
                <h1 className="text-[26px] sm:text-3xl font-extrabold tracking-tight text-[#101b0d] leading-tight mb-1.5">
                    Verifique o código
                </h1>
                <p className="text-sm text-[#6b7280] leading-relaxed">
                    Enviámos um código de {OTP_LENGTH} dígitos para{' '}
                    <span className="font-bold text-[#101b0d]">{phone}</span>.
                </p>
            </div>

            <div className="grid grid-cols-6 gap-2 sm:gap-2.5 mb-5">
                {otp.map((digit, i) => (
                    <input
                        key={i}
                        ref={(el) => {
                            inputRefs.current[i] = el;
                        }}
                        type="text"
                        inputMode="numeric"
                        autoComplete={i === 0 ? 'one-time-code' : 'off'}
                        maxLength={OTP_LENGTH}
                        value={digit}
                        onChange={(e) => handleChange(i, e.target.value)}
                        onKeyDown={(e) => handleKeyDown(i, e)}
                        aria-label={`Dígito ${i + 1}`}
                        className="h-14 rounded-2xl border-2 border-gray-200 text-center text-xl font-bold text-[#101b0d] focus:border-[#10d772] focus:ring-0 focus:outline-none transition-all placeholder:text-gray-300 bg-gray-50"
                        placeholder="-"
                    />
                ))}
            </div>

            {feedback && (
                <div
                    role="alert"
                    className={`flex items-start gap-2.5 p-3.5 rounded-2xl text-sm font-semibold border mb-5 ${
                        feedback.type === 'success'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-red-50 border-red-200 text-red-700'
                    }`}
                >
                    <AlertCircle size={18} className="shrink-0 mt-0.5" />
                    <span>{feedback.text}</span>
                </div>
            )}

            <p className="text-sm font-medium text-[#6b7280] mb-6">
                Não recebeu?{' '}
                {cooldown > 0 ? (
                    <span className="text-gray-400">Reenviar em {cooldown}s</span>
                ) : (
                    <button
                        type="button"
                        onClick={() => void handleResend()}
                        disabled={isResending}
                        className="text-[#0a9e52] font-bold hover:underline disabled:opacity-50"
                    >
                        {isResending ? 'A reenviar...' : 'Reenviar código'}
                    </button>
                )}
            </p>

            <Button
                onClick={() => void handleVerify()}
                className="w-full h-14 rounded-2xl bg-[#101b0d] hover:bg-black text-white text-base font-extrabold shadow-sm"
                disabled={otp.some((d) => !d) || isLoading}
            >
                {isLoading ? <Loader2 className="animate-spin" size={20} /> : 'Verificar'}
            </Button>
        </AuthPageShell>
    );
}
