import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Logo } from '../ui/logo';

interface AuthPageShellProps {
    children: ReactNode;
    title?: string;
    subtitle?: string;
    showLogo?: boolean;
    onBack?: () => void;
    backLabel?: string;
    showLegalFooter?: boolean;
}

/** Shared Contraste eLift container for authentication and onboarding screens. */
export default function AuthPageShell({
    children,
    title,
    subtitle,
    showLogo = true,
    onBack,
    backLabel = 'Voltar',
    showLegalFooter = false,
}: AuthPageShellProps) {
    return (
        <div className="h-dvh w-full bg-[#101b0d] text-white flex flex-col overflow-hidden font-sans">
            <header className="shrink-0 px-5 sm:px-6 pt-[max(16px,env(safe-area-inset-top))] pb-6">
                <div className="w-full max-w-md mx-auto">
                    {(onBack || showLogo) && (
                        <div className="flex items-center justify-between min-h-[40px]">
                            <div className="flex items-center gap-3">
                                {onBack && (
                                    <button
                                        type="button"
                                        onClick={onBack}
                                        aria-label={backLabel}
                                        className="w-10 h-10 -ml-1 rounded-full bg-white/10 hover:bg-white/20 text-white active:scale-95 flex items-center justify-center transition-all"
                                    >
                                        <ArrowLeft size={20} />
                                    </button>
                                )}
                                {showLogo && <Logo variant="dark" className="h-6 sm:h-7" showRegisteredMark={false} />}
                            </div>
                        </div>
                    )}

                    {title && (
                        <div className={onBack || showLogo ? 'mt-5' : ''}>
                            <h1 className="text-[26px] sm:text-3xl font-black tracking-tight text-white leading-tight">
                                {title}
                            </h1>
                            {subtitle && (
                                <p className="text-xs sm:text-sm text-gray-300 mt-1.5 leading-relaxed">
                                    {subtitle}
                                </p>
                            )}
                        </div>
                    )}
                </div>
            </header>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain bg-white text-[#101b0d] rounded-t-[2rem] shadow-2xl px-5 sm:px-6 pt-6 pb-[max(20px,env(safe-area-inset-bottom))]">
                <div className="w-full max-w-md mx-auto min-h-full flex flex-col">
                    <main className="flex-1 flex flex-col">{children}</main>

                    {showLegalFooter && (
                        <footer className="mt-6 pt-3 text-center text-xs leading-relaxed text-[#6b7280] shrink-0">
                            Ao continuar, concorda com os nossos{' '}
                            <Link to="/terms" className="font-semibold text-[#101b0d] underline underline-offset-2 hover:text-[#0a9e52]">
                                Termos de Serviço e Privacidade
                            </Link>
                            .
                        </footer>
                    )}
                </div>
            </div>
        </div>
    );
}
