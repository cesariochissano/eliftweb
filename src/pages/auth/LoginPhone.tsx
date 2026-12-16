import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Loader2, Phone } from 'lucide-react';
import AuthPageShell from '../../components/auth/AuthPageShell';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { supabase } from '../../lib/supabase';
import {
    formatAuthErrorMessage,
    formatMozPhoneDisplay,
    isValidMozPhoneDigits,
    normalizeMozPhoneDigits,
} from './auth-helpers';

/** Optional SMS OTP entry route preserved for future Mozambican SMS gateway activation. */
export default function LoginPhone() {
    const navigate = useNavigate();
    const [phone, setPhone] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    const digitsOnly = normalizeMozPhoneDigits(phone);
    const isPhoneValid = isValidMozPhoneDigits(digitsOnly);

    const handleContinue = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!isPhoneValid) {
            setErrorMessage('Introduza um número móvel válido de Moçambique (9 dígitos, ex: 84 123 4567).');
            return;
        }

        setIsLoading(true);
        setErrorMessage(null);
        const formattedPhone = `+258${digitsOnly}`;

        try {
            const { error } = await supabase.auth.signInWithOtp({
                phone: formattedPhone,
            });
            if (error) throw error;

            navigate('/auth/otp', { state: { phone: formattedPhone } });
        } catch (error: unknown) {
            console.error('Error sending OTP:', error);
            setErrorMessage(
                formatAuthErrorMessage(
                    error,
                    'Erro ao enviar código. Verifique o número e tente novamente.'
                )
            );
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <AuthPageShell showLogo showLegalFooter onBack={() => navigate('/')} backLabel="Voltar para entrar">
            <div className="mb-6">
                <h1 className="text-[26px] sm:text-3xl font-extrabold tracking-tight text-[#101b0d] leading-tight mb-1.5">
                    Entrar com telemóvel
                </h1>
                <p className="text-sm text-[#6b7280] leading-relaxed">
                    Introduza o seu número moçambicano para receber um código por SMS.
                </p>
            </div>

            <form onSubmit={handleContinue} className="flex flex-col gap-4">
                <div className="flex gap-2.5">
                    <div className="shrink-0 h-14 px-3.5 flex items-center justify-center rounded-2xl border border-gray-200 bg-gray-50 text-sm font-bold text-[#101b0d]">
                        +258
                    </div>
                    <Input
                        type="tel"
                        inputMode="numeric"
                        autoComplete="tel-national"
                        placeholder="84 123 4567"
                        value={phone}
                        onChange={(e) => {
                            setPhone(formatMozPhoneDisplay(e.target.value));
                            setErrorMessage(null);
                        }}
                        className="flex-1 h-14 text-base font-medium tracking-wide text-[#101b0d]"
                        icon={<Phone className="text-gray-400" size={19} />}
                    />
                </div>

                {errorMessage && (
                    <div
                        role="alert"
                        className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-sm font-semibold"
                    >
                        <AlertCircle size={18} className="shrink-0 mt-0.5" />
                        <span>{errorMessage}</span>
                    </div>
                )}

                <Button
                    type="submit"
                    className="w-full h-14 rounded-2xl bg-[#101b0d] hover:bg-black text-white text-base font-extrabold shadow-sm group"
                    disabled={!isPhoneValid || isLoading}
                >
                    {isLoading ? (
                        <Loader2 className="animate-spin" size={20} />
                    ) : (
                        <>
                            Receber código SMS
                            <ArrowRight
                                className="ml-2 group-hover:translate-x-1 transition-transform"
                                size={19}
                            />
                        </>
                    )}
                </Button>

                <button
                    type="button"
                    onClick={() => navigate('/')}
                    disabled={isLoading}
                    className="text-sm font-bold text-[#0a9e52] hover:underline self-center py-2"
                >
                    Entrar com Google ou E-mail
                </button>
            </form>
        </AuthPageShell>
    );
}
