import { useState } from 'react';
import {
    Check,
    ExternalLink,
    FileText,
    Loader2,
    RotateCw,
    X,
    ZoomIn,
    ZoomOut,
} from 'lucide-react';
import { normalizeRotationDeg } from '../../lib/image-processing';
import { isPdfDocumentPath } from '../../services/storage-documents.service';
import { Button } from './button';

export type DocumentItemStatus = 'MISSING' | 'PENDING' | 'APPROVED' | 'REJECTED';

interface DocumentPreviewModalProps {
    open: boolean;
    title: string;
    subtitle?: string;
    url: string | null;
    rawPath?: string | null;
    loading?: boolean;
    error?: string | null;
    status?: DocumentItemStatus;
    note?: string | null;
    canReview?: boolean;
    reviewBusy?: boolean;
    onApprove?: () => Promise<void> | void;
    onReject?: (reason: string) => Promise<void> | void;
    onClose: () => void;
}

const STATUS_META: Record<DocumentItemStatus, { label: string; className: string }> = {
    MISSING: { label: 'Em falta', className: 'bg-gray-100 text-gray-600' },
    PENDING: { label: 'Em análise', className: 'bg-amber-100 text-amber-800' },
    APPROVED: { label: 'Aprovado', className: 'bg-[#10d772]/20 text-[#0a9e52]' },
    REJECTED: { label: 'Rejeitado', className: 'bg-red-100 text-red-700' },
};

export function DocumentPreviewModal(props: DocumentPreviewModalProps) {
    if (!props.open) return null;
    return <DocumentPreviewModalContent key={`${props.title}:${props.url ?? ''}`} {...props} />;
}

function DocumentPreviewModalContent({
    title,
    subtitle,
    url,
    rawPath,
    loading = false,
    error = null,
    status,
    note,
    canReview = false,
    reviewBusy = false,
    onApprove,
    onReject,
    onClose,
}: DocumentPreviewModalProps) {
    const [zoom, setZoom] = useState(1);
    const [rotationDeg, setRotationDeg] = useState(0);
    const [rejectMode, setRejectMode] = useState(false);
    const [rejectNote, setRejectNote] = useState('');
    const [imgFailed, setImgFailed] = useState(false);

    const isPdf = isPdfDocumentPath(rawPath || url || '');
    const statusBadge = status ? STATUS_META[status] : null;

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="doc-preview-title"
            className="fixed inset-0 z-[9997] flex items-center justify-center p-3 sm:p-5"
        >
            <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={() => !reviewBusy && onClose()} />

            <div className="relative w-full max-w-2xl max-h-[92dvh] bg-white rounded-[2rem] shadow-2xl overflow-hidden flex flex-col border border-gray-200/80 animate-in zoom-in-95 duration-150">
                {/* Contraste Header */}
                <header className="shrink-0 bg-[#101b0d] text-white px-5 py-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                            <h2 id="doc-preview-title" className="text-base font-black truncate">
                                {title}
                            </h2>
                            {statusBadge && (
                                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${statusBadge.className}`}>
                                    {statusBadge.label}
                                </span>
                            )}
                        </div>
                        {subtitle && <p className="text-xs text-gray-300 truncate mt-0.5">{subtitle}</p>}
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={reviewBusy}
                        aria-label="Fechar pré-visualização"
                        className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0"
                    >
                        <X size={18} />
                    </button>
                </header>

                {/* Toolbar (images only) */}
                {!loading && !error && url && !isPdf && (
                    <div className="shrink-0 bg-[#f7f8f6] border-b border-gray-200/80 px-4 py-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                            <button
                                type="button"
                                onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
                                aria-label="Diminuir zoom"
                                className="w-8 h-8 rounded-full bg-white border border-gray-200 flex items-center justify-center text-[#101b0d] hover:border-[#10d772]"
                            >
                                <ZoomOut size={15} />
                            </button>
                            <span className="text-xs font-extrabold tabular-nums text-[#101b0d] w-11 text-center">
                                {Math.round(zoom * 100)}%
                            </span>
                            <button
                                type="button"
                                onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                                aria-label="Aumentar zoom"
                                className="w-8 h-8 rounded-full bg-white border border-gray-200 flex items-center justify-center text-[#101b0d] hover:border-[#10d772]"
                            >
                                <ZoomIn size={15} />
                            </button>
                            <button
                                type="button"
                                onClick={() => setRotationDeg((r) => normalizeRotationDeg(r + 90))}
                                className="ml-1 inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white border border-gray-200 text-xs font-bold text-[#101b0d] hover:border-[#10d772]"
                            >
                                <RotateCw size={13} /> Rodar 90°
                            </button>
                        </div>

                        <a
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-bold text-[#0a9e52] hover:underline"
                        >
                            Abrir separador <ExternalLink size={12} />
                        </a>
                    </div>
                )}

                {/* Viewport */}
                <div className="flex-1 min-h-[260px] bg-[#141713] overflow-auto flex items-center justify-center p-4">
                    {loading ? (
                        <div className="flex flex-col items-center gap-2 text-gray-300 text-xs font-semibold">
                            <Loader2 className="animate-spin text-[#10d772]" size={28} />
                            <span>A gerar acesso seguro...</span>
                        </div>
                    ) : error || !url ? (
                        <div className="text-center max-w-sm space-y-2 text-gray-300">
                            <FileText size={32} className="mx-auto text-red-400" />
                            <p className="text-sm font-bold text-white">Não foi possível abrir o ficheiro</p>
                            <p className="text-xs text-gray-400">
                                {error || 'O documento não está disponível ou expirou o acesso.'}
                            </p>
                        </div>
                    ) : isPdf ? (
                        <div className="w-full h-[58vh] flex flex-col gap-2">
                            <iframe
                                src={url}
                                title={title}
                                className="w-full flex-1 rounded-2xl bg-white border border-gray-200"
                            />
                            <div className="flex justify-end">
                                <a
                                    href={url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white text-[#101b0d] text-xs font-extrabold"
                                >
                                    Descarregar / Abrir PDF <ExternalLink size={12} />
                                </a>
                            </div>
                        </div>
                    ) : imgFailed ? (
                        <div className="text-center max-w-sm space-y-3 text-gray-300">
                            <FileText size={32} className="mx-auto text-amber-400" />
                            <p className="text-sm font-bold text-white">Pré-visualização indisponível no visor</p>
                            <a
                                href={url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#10d772] text-[#101b0d] text-xs font-extrabold"
                            >
                                Abrir ficheiro directamente <ExternalLink size={13} />
                            </a>
                        </div>
                    ) : (
                        <div className="overflow-auto max-w-full max-h-[58vh] flex items-center justify-center p-2">
                            <img
                                src={url}
                                alt={title}
                                onError={() => setImgFailed(true)}
                                style={{
                                    transform: `scale(${zoom}) rotate(${rotationDeg}deg)`,
                                    transformOrigin: 'center center',
                                    transition: 'transform 150ms ease',
                                }}
                                className="max-w-full max-h-[52vh] object-contain rounded-xl shadow-lg"
                            />
                        </div>
                    )}
                </div>

                {/* Rejection note display or Review Controls */}
                {(note || canReview) && (
                    <footer className="shrink-0 bg-white border-t border-gray-200/80 p-4 space-y-3">
                        {note && !rejectMode && (
                            <div className="rounded-2xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-xs font-semibold text-amber-900">
                                <strong>Observação actual:</strong> {note}
                            </div>
                        )}

                        {canReview && rejectMode && (
                            <div className="space-y-2">
                                <label className="block text-xs font-extrabold text-[#101b0d]">
                                    Motivo da rejeição para o motorista *
                                </label>
                                <input
                                    type="text"
                                    value={rejectNote}
                                    onChange={(e) => setRejectNote(e.target.value)}
                                    placeholder="Ex: Foto desfocada, validade expirada ou falta o verso"
                                    className="w-full h-10 rounded-xl border border-gray-200 px-3 text-xs font-semibold outline-none focus:border-red-500"
                                />
                                <div className="flex justify-end gap-2">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        disabled={reviewBusy}
                                        onClick={() => setRejectMode(false)}
                                        className="rounded-full text-xs font-bold"
                                    >
                                        Voltar
                                    </Button>
                                    <Button
                                        type="button"
                                        size="sm"
                                        disabled={reviewBusy || rejectNote.trim().length < 3}
                                        onClick={() => onReject && void onReject(rejectNote.trim())}
                                        className="rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold"
                                    >
                                        Confirmar Rejeição
                                    </Button>
                                </div>
                            </div>
                        )}

                        {canReview && !rejectMode && (
                            <div className="flex flex-wrap justify-end gap-2">
                                {status !== 'REJECTED' && onReject && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        disabled={reviewBusy || loading || Boolean(error)}
                                        onClick={() => setRejectMode(true)}
                                        className="h-10 rounded-full border-red-200 text-red-600 hover:bg-red-50 text-xs font-bold px-4"
                                    >
                                        Rejeitar Anexo
                                    </Button>
                                )}
                                {status !== 'APPROVED' && onApprove && (
                                    <Button
                                        type="button"
                                        disabled={reviewBusy || loading || Boolean(error)}
                                        onClick={() => void onApprove()}
                                        className="h-10 rounded-full bg-[#101b0d] hover:bg-black text-white text-xs font-extrabold px-5 gap-1.5"
                                    >
                                        {reviewBusy ? (
                                            <Loader2 size={14} className="animate-spin text-[#10d772]" />
                                        ) : (
                                            <Check size={14} className="text-[#10d772]" />
                                        )}
                                        Aceitar Anexo
                                    </Button>
                                )}
                            </div>
                        )}
                    </footer>
                )}
            </div>
        </div>
    );
}
