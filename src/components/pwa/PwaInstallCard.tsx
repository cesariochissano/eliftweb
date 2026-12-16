import { Download, Smartphone, CheckCircle2, Share } from 'lucide-react';
import { usePwaInstall } from '../../hooks/usePwaInstall';

interface PwaInstallCardProps {
    compact?: boolean;
}

export function PwaInstallCard({ compact = false }: PwaInstallCardProps) {
    const { canInstall, isInstalled, isIos, promptInstall } = usePwaInstall();

    if (isInstalled) {
        return (
            <div className="rounded-2xl bg-[#10d772]/10 border border-[#10d772]/30 px-3.5 py-2.5 flex items-center gap-2.5 text-xs font-bold text-[#0a9e52]">
                <CheckCircle2 size={16} className="shrink-0" />
                <span>App eLift instalada neste dispositivo</span>
            </div>
        );
    }

    if (canInstall) {
        return (
            <button
                type="button"
                onClick={() => void promptInstall()}
                className={`w-full rounded-2xl bg-[#101b0d] hover:bg-black text-white flex items-center justify-between gap-3 transition-all active:scale-[0.99] shadow-sm ${
                    compact ? 'px-3.5 py-3' : 'px-4 py-3.5'
                }`}
            >
                <div className="flex items-center gap-3 min-w-0 text-left">
                    <div className="w-9 h-9 rounded-xl bg-[#10d772]/20 text-[#10d772] flex items-center justify-center shrink-0">
                        <Download size={18} />
                    </div>
                    <div className="min-w-0">
                        <p className="text-sm font-extrabold leading-tight">Instalar App eLift</p>
                        <p className="text-[11px] text-gray-300 truncate mt-0.5">
                            Acesso rápido no ecrã inicial sem ocupar memória
                        </p>
                    </div>
                </div>
                <span className="text-xs font-extrabold text-[#10d772] shrink-0">Instalar</span>
            </button>
        );
    }

    if (isIos) {
        return (
            <div className="rounded-2xl bg-[#f7f8f6] border border-gray-200/80 px-3.5 py-3 flex items-start gap-3 text-left">
                <div className="w-9 h-9 rounded-xl bg-white border border-gray-200 text-[#101b0d] flex items-center justify-center shrink-0">
                    <Share size={16} className="text-[#0a9e52]" />
                </div>
                <div className="min-w-0">
                    <p className="text-xs font-extrabold text-[#101b0d]">Instalar App no iPhone / iPad</p>
                    <p className="text-[11px] text-gray-600 mt-0.5 leading-relaxed">
                        Toque em <strong>Partilhar</strong> no Safari e escolha <strong>Adicionar ao Ecrã Principal</strong>.
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div className="rounded-2xl bg-[#f7f8f6] border border-gray-200/80 px-3.5 py-2.5 flex items-center gap-2.5 text-left">
            <Smartphone size={16} className="text-[#0a9e52] shrink-0" />
            <p className="text-[11px] font-medium text-gray-600">
                Use o menu do navegador (<strong>Instalar aplicação</strong> ou <strong>Adicionar ao ecrã</strong>) para instalar a PWA eLift.
            </p>
        </div>
    );
}
