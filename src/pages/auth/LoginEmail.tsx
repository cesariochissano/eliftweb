import { useState } from 'react';
import { ArrowRight, Eye, EyeOff, Loader2, Lock, Mail } from 'lucide-react';
import AuthPageShell from '../../components/auth/AuthPageShell';
import { WelcomeOnboarding } from '../../components/auth/WelcomeOnboarding';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { supabase } from '../../lib/supabase';
import {
    formatAuthErrorMessage,
    hasSeenWelcomeOnboarding,
    markWelcomeOnboardingSeen,
} from './auth-helpers';

type EmailAuthMode = 'login' | 'signup' | 'reset';

const HEADER_COPY: Record<EmailAuthMode, { title: string; subtitle: string }> = {
    login: {
        title: 'Bem-vindo de volta',
        subtitle: 'Entre na sua conta para viajar ou conduzir com a eLift.',
    },
    signup: {
        title: 'Criar conta eLift',
        subtitle: 'Registe-se em segundos com Google ou com o seu e-mail.',
    },
    reset: {
        title: 'Recuperar acesso',
        subtitle: 'Introduza o seu e-mail para receber as instruções de redefinição.',
    },
};

/** Primary authentication entry view supporting Google OAuth and email/password flows. */
export default function LoginEmail() {
    const [showOnboarding, setShowOnboarding] = useState<boolean>(() => !hasSeenWelcomeOnboarding());
    const [mode, setMode] = useState<EmailAuthMode>('login');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

    const switchMode = (nextMode: EmailAuthMode) => {
        setMode(nextMode);
        setMessage(null);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const trimmedEmail = email.trim();
        if (!trimmedEmail) return;
        if (mode !== 'reset' && !password) return;

        setIsLoading(true);
        setMessage(null);

        try {
            if (mode === 'login') {
                const { error } = await supabase.auth.signInWithPassword({
                    email: trimmedEmail,
                    password,
                });
                if (error) throw error;
            } else if (mode === 'signup') {
                if (password.length < 6) {
                    throw new Error('A palavra-passe deve ter pelo menos 6 caracteres.');
                }
                const { data, error } = await supabase.auth.signUp({
                    email: trimmedEmail,
                    password,
                    options: {
                        emailRedirectTo: `${window.location.origin}/`,
                    },
                });
                if (error) throw error;
                if (!data.session) {
                    setMessage({
                        type: 'success',
                        text: 'Conta criada! Verifique a sua caixa de entrada para confirmar o e-mail antes de entrar.',
                    });
                }
            } else {
                const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
                    redirectTo: `${window.location.origin}/auth/login-email`,
                });
                if (error) throw error;
                setMessage({
                    type: 'success',
                    text: 'Enviámos instruções de recuperação para o seu e-mail.',
                });
            }
        } catch (error: unknown) {
            console.error('Error email auth:', error);
            setMessage({
                type: 'error',
                text: formatAuthErrorMessage(
                    error,
                    'Erro ao autenticar. Verifique os dados e tente novamente.'
                ),
            });
        } finally {
            setIsLoading(false);
        }
    };

    const handleGoogleLogin = async () => {
        setIsLoading(true);
        setMessage(null);
        try {
            const { error } = await supabase.auth.signInWithOAuth({
                provider: 'google',
                options: {
                    redirectTo: `${window.location.origin}/`,
                },
            });
            if (error) throw error;
        } catch (error: unknown) {
            console.error('Error Google login:', error);
            setMessage({
                type: 'error',
                text: formatAuthErrorMessage(error, 'Erro ao entrar com Google.'),
            });
            setIsLoading(false);
        }
    };

    const copy = HEADER_COPY[mode];

    if (showOnboarding) {
        return (
            <WelcomeOnboarding
                onFinish={() => {
                    markWelcomeOnboardingSeen();
                    setShowOnboarding(false);
                }}
            />
        );
    }

    return (
        <AuthPageShell
            showLogo
            showLegalFooter
            title={copy.title}
            subtitle={copy.subtitle}
            onBack={mode === 'reset' ? () => switchMode('login') : undefined}
            backLabel="Voltar para entrar"
        >
            <div className="flex flex-col gap-4">
                {mode !== 'reset' && (
                    <>
                        <Button
                            type="button"
                            variant="outline"
                            className="w-full h-14 rounded-full border border-gray-200/90 bg-white text-[#101b0d] hover:bg-[#f7f8f6] shadow-sm text-base font-extrabold"
                            onClick={() => void handleGoogleLogin()}
                            disabled={isLoading}
                        >
                            <svg className="w-5 h-5 mr-3 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                                <path
                                    fill="#4285F4"
                                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                                />
                                <path
                                    fill="#34A853"
                                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.37 24 12 24Z"
                                />
                                <path
                                    fill="#FBBC05"
                                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                                />
                                <path
                                    fill="#EA4335"
                                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.37 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                                />
                            </svg>
                            Continuar com Google
                        </Button>

                        <div className="relative my-1">
                            <div className="absolute inset-0 flex items-center" aria-hidden="true">
                                <span className="w-full border-t border-gray-200/80" />
                            </div>
                            <div className="relative flex justify-center text-xs">
                                <span className="bg-white px-3 text-[#6b7280] font-semibold">
                                    ou com e-mail
                                </span>
                            </div>
                        </div>

                        <div className="grid grid-cols-2 rounded-full bg-[#f7f8f6] border border-gray-200/70 p-1 text-sm font-extrabold">
                            <button
                                type="button"
                                onClick={() => switchMode('login')}
                                className={`h-10 rounded-full transition-all ${
                                    mode === 'login'
                                        ? 'bg-[#101b0d] text-white shadow-sm'
                                        : 'text-gray-500 hover:text-[#101b0d]'
                                }`}
                            >
                                Entrar
                            </button>
                            <button
                                type="button"
                                onClick={() => switchMode('signup')}
                                className={`h-10 rounded-full transition-all ${
                                    mode === 'signup'
                                        ? 'bg-[#101b0d] text-white shadow-sm'
                                        : 'text-gray-500 hover:text-[#101b0d]'
                                }`}
                            >
                                Criar conta
                            </button>
                        </div>
                    </>
                )}

                <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
                    <div className="space-y-1.5">
                        <label htmlFor="auth-email" className="block text-xs font-bold text-[#101b0d] ml-1">
                            E-mail
                        </label>
                        <Input
                            id="auth-email"
                            type="email"
                            inputMode="email"
                            autoComplete="email"
                            placeholder="nome@exemplo.com"
                            value={email}
                            onChange={(e) => {
                                setEmail(e.target.value);
                                setMessage(null);
                            }}
                            className="h-14 text-base text-[#101b0d]"
                            required
                            icon={<Mail className="text-gray-400" size={19} />}
                        />
                    </div>

                    {mode !== 'reset' && (
                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between ml-1">
                                <label htmlFor="auth-password" className="text-xs font-bold text-[#101b0d]">
                                    Palavra-passe
                                </label>
                                {mode === 'login' && (
                                    <button
                                        type="button"
                                        onClick={() => switchMode('reset')}
                                        className="text-xs font-bold text-[#0a9e52] hover:underline"
                                    >
                                        Esqueceu a palavra-passe?
                                    </button>
                                )}
                            </div>
                            <div className="relative">
                                <Input
                                    id="auth-password"
                                    type={showPassword ? 'text' : 'password'}
                                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                                    placeholder={mode === 'signup' ? 'Mínimo 6 caracteres' : 'Introduza a palavra-passe'}
                                    value={password}
                                    onChange={(e) => {
                                        setPassword(e.target.value);
                                        setMessage(null);
                                    }}
                                    className="h-14 pr-12 text-base text-[#101b0d]"
                                    required
                                    icon={<Lock className="text-gray-400" size={19} />}
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword((prev) => !prev)}
                                    aria-label={showPassword ? 'Ocultar palavra-passe' : 'Mostrar palavra-passe'}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-xl text-gray-400 hover:text-[#101b0d] hover:bg-gray-100 flex items-center justify-center transition-colors"
                                >
                                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                                </button>
                            </div>
                        </div>
                    )}

                    {message && (
                        <div
                            role="alert"
                            className={`p-3.5 rounded-2xl text-sm font-semibold border ${
                                message.type === 'success'
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                    : 'bg-red-50 border-red-200 text-red-700'
                            }`}
                        >
                            {message.text}
                        </div>
                    )}

                    <Button
                        type="submit"
                        className="w-full h-14 rounded-full bg-[#101b0d] hover:bg-black text-white text-base font-extrabold shadow-md disabled:bg-[#f7f8f6] disabled:text-gray-400 disabled:border disabled:border-gray-200 disabled:shadow-none disabled:opacity-100 mt-1 group"
                        disabled={!email.trim() || (mode !== 'reset' && !password) || isLoading}
                    >
                        {isLoading ? (
                            <Loader2 className="animate-spin" size={20} />
                        ) : (
                            <>
                                {mode === 'signup'
                                    ? 'Criar conta'
                                    : mode === 'reset'
                                      ? 'Enviar link de recuperação'
                                      : 'Entrar'}
                                <ArrowRight
                                    className="ml-2 group-hover:translate-x-1 transition-transform"
                                    size={19}
                                />
                            </>
                        )}
                    </Button>
                </form>

                {mode === 'reset' && (
                    <button
                        type="button"
                        onClick={() => switchMode('login')}
                        className="mt-1 text-sm font-bold text-[#0a9e52] hover:underline self-center py-2"
                    >
                        Voltar para entrar
                    </button>
                )}
            </div>
        </AuthPageShell>
    );
}
