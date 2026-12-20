import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

interface MobilePageShellProps {
    title: string;
    subtitle?: string;
    onBack?: () => void;
    backLabel?: string;
    rightAction?: ReactNode;
    heroContent?: ReactNode;
    bottomNav?: ReactNode;
    children: ReactNode;
    maxWidthClass?: string;
    contentClassName?: string;
    headerRounded?: boolean;
}

/**
 * Shared mobile-first App Shell enforcing a fixed Contraste (#101b0d) header,
 * isolated internal vertical scroll, and optional docked bottom navigation.
 */
export function MobilePageShell({
    title,
    subtitle,
    onBack,
    backLabel = 'Voltar',
    rightAction,
    heroContent,
    bottomNav,
    children,
    maxWidthClass = 'max-w-lg',
    contentClassName = '',
    headerRounded = true,
}: MobilePageShellProps) {
    const navigate = useNavigate();
    const handleBack = onBack ?? (() => navigate(-1));

    return (
        <div className="h-dvh w-full bg-[#f7f8f6] flex flex-col overflow-hidden font-sans">
            <header
                className={`shrink-0 bg-[#101b0d] text-white px-4 pt-[max(12px,env(safe-area-inset-top))] shadow-md z-20 ${
                    heroContent ? 'pb-5' : 'pb-4'
                } ${headerRounded ? 'rounded-b-[1.75rem]' : ''}`}
            >
                <div className={`${maxWidthClass} mx-auto w-full`}>
                    <div className="flex items-center justify-between gap-3 min-h-[44px]">
                        <button
                            type="button"
                            onClick={handleBack}
                            aria-label={backLabel}
                            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center active:scale-95 transition-all shrink-0"
                        >
                            <ArrowLeft size={20} />
                        </button>

                        <div className="min-w-0 flex-1 text-center">
                            <h1 className="text-base sm:text-lg font-extrabold text-white tracking-tight truncate">
                                {title}
                            </h1>
                            {subtitle && (
                                <p className="text-[11px] font-medium text-gray-300 truncate">{subtitle}</p>
                            )}
                        </div>

                        <div className="shrink-0 min-w-[40px] flex items-center justify-end">
                            {rightAction ?? <span className="w-10" aria-hidden="true" />}
                        </div>
                    </div>

                    {heroContent && <div className="mt-3">{heroContent}</div>}
                </div>
            </header>

            <main
                className={`flex-1 min-h-0 overflow-y-auto overscroll-contain ${
                    bottomNav ? 'pb-5' : 'pb-[max(24px,env(safe-area-inset-bottom))]'
                }`}
            >
                <div className={`${maxWidthClass} mx-auto w-full px-4 pt-5 ${contentClassName}`}>
                    {children}
                </div>
            </main>

            {bottomNav && <div className="shrink-0 z-30">{bottomNav}</div>}
        </div>
    );
}
