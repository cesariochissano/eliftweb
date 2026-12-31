import { AnimatePresence, motion } from 'framer-motion';
import { Download, ExternalLink, Share, X } from 'lucide-react';
import { usePwaInstall } from '../../hooks/usePwaInstall';
import { Logo } from '../ui/logo';

interface PwaInstallPromptBannerProps {
    className?: string;
}

/** Non-intrusive automatic banner inviting mobile web users to install the eLift PWA. */
export function PwaInstallPromptBanner({ className = '' }: PwaInstallPromptBannerProps) {
    const { canInstall, isIos, isInAppBrowser, canShowBanner, promptInstall, dismissBanner } = usePwaInstall();

    if (!canShowBanner) return null;

    return (
        <AnimatePresence>
            <motion.aside
                initial={{ opacity: 0, y: -12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                aria-label="Instalar aplicação eLift"
                className={`rounded-2xl bg-white border border-gray-200/90 shadow-md px-3.5 py-3 flex items-center justify-between gap-2.5 ${className}`}
            >
                <div className="flex items-center gap-2.5 min-w-0">
                    <Logo showWordmark={false} className="w-9 h-9 rounded-xl shrink-0" />
                    <div className="min-w-0">
                        <p className="text-xs font-extrabold text-[#101b0d] leading-tight">
                            {isInAppBrowser ? 'Abrir no navegador' : 'Instalar app eLift'}
                        </p>
                        <p className="text-[11px] text-[#6b7280] leading-snug mt-0.5 line-clamp-2">
                            {isInAppBrowser
                                ? 'Para instalar o eLift e usar a câmera sem falhas, toque em ⋮ e escolha “Abrir no Chrome / Safari”.'
                                : canInstall
                                  ? 'Adicione ao ecrã inicial para acesso rápido e ecrã inteiro.'
                                  : isIos
                                    ? 'No Safari, toque em Partilhar e depois “Adicionar ao Ecrã Principal”.'
                                    : ''}
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                    {isInAppBrowser ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-bold">
                            <ExternalLink size={12} />
                            ⋮
                        </span>
                    ) : canInstall ? (
                        <button
                            type="button"
                            onClick={() => void promptInstall()}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black hover:bg-[#101b0d] text-white text-xs font-bold shadow-sm active:scale-95 transition-all"
                        >
                            <Download size={13} className="text-[#00fb71]" />
                            Instalar
                        </button>
                    ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#f7f8f6] text-[#0a9e52] text-[11px] font-bold">
                            <Share size={12} />
                            Partilhar
                        </span>
                    )}

                    <button
                        type="button"
                        onClick={dismissBanner}
                        aria-label="Fechar aviso de instalação"
                        className="w-7 h-7 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 flex items-center justify-center transition-colors"
                    >
                        <X size={14} />
                    </button>
                </div>
            </motion.aside>
        </AnimatePresence>
    );
}
