import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Logo } from '../ui/logo';

interface AuthPageShellProps {
    children: ReactNode;
    showLogo?: boolean;
    onBack?: () => void;
    backLabel?: string;
    showLegalFooter?: boolean;
}

/** Shared mobile-first responsive container for authentication and onboarding screens. */
export default function AuthPageShell({
    children,
    showLogo = true,
    onBack,
    backLabel = 'Voltar',
    showLegalFooter = false,
}: AuthPageShellProps) {
    return (
        <div className="min-h-dvh bg-white text-[#101b0d] flex flex-col px-5 sm:px-6 pt-[max(20px,env(safe-area-inset-top))] pb-[max(16px,env(safe-area-inset-bottom))]">
            <div className="w-full max-w-md mx-auto flex-1 flex flex-col">
                {(onBack || showLogo) && (
                    <header className="flex items-center justify-between min-h-[40px] mb-5 sm:mb-7 shrink-0">
                        <div className="flex items-center gap-3">
                            {onBack && (
                                <button
                                    type="button"
                                    onClick={onBack}
                                    aria-label={backLabel}
                                    className="w-10 h-10 -ml-2 rounded-full text-[#101b0d] hover:bg-gray-100 active:scale-95 flex items-center justify-center transition-all"
                                >
                                    <ArrowLeft size={22} />
                                </button>
                            )}
                            {showLogo && <Logo className="h-6 sm:h-7" />}
                        </div>
                    </header>
                )}

                <main className="flex-1 flex flex-col pt-1 sm:pt-3">
                    {children}
                </main>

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
    );
}
