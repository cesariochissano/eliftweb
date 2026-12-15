import React, { useState, useRef, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { ArrowLeft, Loader2, AlertCircle } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { supabase } from '../../lib/supabase';

const OTP_LENGTH = 6;
const RESEND_COOLDOWN_SEC = 30;

export default function OTPVerify() {
    const navigate = useNavigate();
    const location = useLocation();
    const phone = location.state?.phone;
    const [otp, setOtp] = useState<string[]>(Array(OTP_LENGTH).fill(''));
    const [isLoading, setIsLoading] = useState(false);
    const [isResending, setIsResending] = useState(false);
    const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SEC);
    const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
    const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

    useEffect(() => {
        inputRefs.current[0]?.focus();
        if (!phone) {
            navigate('/', { replace: true });
        }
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
            digits.forEach((d, idx) => { nextOtp[idx] = d; });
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
        } catch (error: any) {
            console.error('Error verifying OTP:', error);
            setFeedback({
                type: 'error',
                text: error?.message || 'Código inválido ou expirado. Tente novamente.'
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
        } catch (error: any) {
            setFeedback({
                type: 'error',
                text: error?.message || 'Não foi possível reenviar o código.'
            });
        } finally {
            setIsResending(false);
        }
    };

    return (
        <div className="min-h-screen bg-white flex flex-col relative px-6 py-8 pb-safe">
            <div className="max-w-md mx-auto w-full flex-1 flex flex-col">
                <header className="mb-8">
                    <button
                        type="button"
                        onClick={() => navigate(-1)}
                        className="p-2 -ml-2 text-text-main hover:bg-gray-100 rounded-full transition-colors"
                        aria-label="Voltar"
                    >
                        <ArrowLeft size={24} />
                    </button>
                </header>

                <div className="flex-1">
                    <h1 className="text-3xl font-extrabold text-text-main mb-2">
                        Verifique o código
                    </h1>
                    <p className="text-text-muted text-sm mb-8">
                        Enviámos um código de {OTP_LENGTH} dígitos para <span className="font-bold text-text-main">{phone}</span>
                    </p>

                    <div className="grid grid-cols-6 gap-2.5 mb-6 max-w-sm">
                        {otp.map((digit, i) => (
                            <input
                                key={i}
                                ref={(el) => { inputRefs.current[i] = el; }}
                                type="text"
                                inputMode="numeric"
                                autoComplete={i === 0 ? 'one-time-code' : 'off'}
                                maxLength={OTP_LENGTH}
                                value={digit}
                                onChange={(e) => handleChange(i, e.target.value)}
                                onKeyDown={(e) => handleKeyDown(i, e)}
                                className="h-14 rounded-2xl border-2 border-gray-100 text-center text-xl font-bold focus:border-primary focus:ring-0 focus:outline-none transition-all placeholder:text-gray-200 bg-gray-50"
                                placeholder="-"
                            />
                        ))}
                    </div>

                    {feedback && (
                        <div
                            role="alert"
                            className={`flex items-start gap-2 p-3.5 rounded-2xl text-sm font-medium mb-6 ${
                                feedback.type === 'success' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
                            }`}
                        >
                            <AlertCircle size={18} className="shrink-0 mt-0.5" />
                            <span>{feedback.text}</span>
                        </div>
                    )}

                    <p className="text-sm font-medium text-text-muted mb-8">
                        Não recebeu?{' '}
                        {cooldown > 0 ? (
                            <span className="text-gray-400">Reenviar em {cooldown}s</span>
                        ) : (
                            <button
                                type="button"
                                onClick={() => void handleResend()}
                                disabled={isResending}
                                className="text-primary font-bold hover:underline disabled:opacity-50"
                            >
                                {isResending ? 'A reenviar...' : 'Reenviar código'}
                            </button>
                        )}
                    </p>

                    <Button onClick={handleVerify} size="lg" className="w-full" disabled={otp.some(d => !d) || isLoading}>
                        {isLoading ? <Loader2 className="animate-spin" size={20} /> : 'Verificar'}
                    </Button>
                </div>
            </div>
        </div>
    );
}
