import { useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { Button } from './button';

interface ConfirmDialogProps {
    open: boolean;
    title: string;
    description: string;
    confirmLabel?: string;
    cancelLabel?: string;
    tone?: 'danger' | 'primary';
    loading?: boolean;
    promptLabel?: string;
    promptPlaceholder?: string;
    initialPromptValue?: string;
    onConfirm: (promptValue?: string) => void;
    onCancel: () => void;
}

export function ConfirmDialog(props: ConfirmDialogProps) {
    if (!props.open) return null;
    return <ConfirmDialogContent key={props.initialPromptValue ?? ''} {...props} />;
}

function ConfirmDialogContent({
    title,
    description,
    confirmLabel = 'Confirmar',
    cancelLabel = 'Cancelar',
    tone = 'danger',
    loading = false,
    promptLabel,
    promptPlaceholder,
    initialPromptValue = '',
    onConfirm,
    onCancel,
}: ConfirmDialogProps) {
    const [promptValue, setPromptValue] = useState(initialPromptValue);

    return (
        <div
            className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="elift-confirm-dialog-title"
        >
            <div className="w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl border border-gray-200/80 animate-in fade-in slide-in-from-bottom-4 duration-200">
                <div className="flex items-start justify-between gap-3 mb-4">
                    <div
                        className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                            tone === 'danger'
                                ? 'bg-red-50 text-red-600'
                                : 'bg-[#10d772]/15 text-[#0a9e52]'
                        }`}
                    >
                        <AlertTriangle size={20} />
                    </div>
                    <button
                        type="button"
                        onClick={onCancel}
                        disabled={loading}
                        aria-label="Fechar"
                        className="w-8 h-8 rounded-full flex items-center justify-center text-gray-400 hover:bg-gray-100 hover:text-gray-700"
                    >
                        <X size={18} />
                    </button>
                </div>

                <h3 id="elift-confirm-dialog-title" className="text-lg font-extrabold text-[#101b0d] mb-1.5">
                    {title}
                </h3>
                <p className="text-sm text-gray-600 leading-relaxed mb-4">{description}</p>

                {promptLabel && (
                    <div className="mb-5">
                        <label className="block text-xs font-bold text-[#101b0d] mb-1.5">{promptLabel}</label>
                        <textarea
                            rows={3}
                            value={promptValue}
                            onChange={(e) => setPromptValue(e.target.value)}
                            placeholder={promptPlaceholder}
                            className="w-full rounded-2xl bg-[#f7f8f6] border border-gray-200 p-3 text-sm outline-none focus:border-[#10d772]"
                        />
                    </div>
                )}

                <div className="flex gap-2.5 mt-2">
                    <Button
                        type="button"
                        variant="outline"
                        onClick={onCancel}
                        disabled={loading}
                        className="flex-1 h-12 rounded-2xl border-gray-200 font-bold"
                    >
                        {cancelLabel}
                    </Button>
                    <Button
                        type="button"
                        onClick={() => onConfirm(promptLabel ? promptValue.trim() || undefined : undefined)}
                        disabled={loading}
                        className={`flex-1 h-12 rounded-2xl font-extrabold text-white ${
                            tone === 'danger'
                                ? 'bg-red-600 hover:bg-red-700'
                                : 'bg-[#101b0d] hover:bg-black'
                        }`}
                    >
                        {loading ? 'A processar…' : confirmLabel}
                    </Button>
                </div>
            </div>
        </div>
    );
}

interface InlineFeedbackBannerProps {
    feedback: { type: 'ok' | 'error'; text: string } | null;
    onDismiss?: () => void;
}

export function InlineFeedbackBanner({ feedback, onDismiss }: InlineFeedbackBannerProps) {
    if (!feedback) return null;

    return (
        <div
            role={feedback.type === 'error' ? 'alert' : 'status'}
            className={`rounded-2xl px-4 py-3 border text-sm font-semibold flex items-center justify-between gap-3 ${
                feedback.type === 'ok'
                    ? 'bg-[#10d772]/15 border-[#10d772]/35 text-[#0a6b38]'
                    : 'bg-red-50 border-red-200 text-red-700'
            }`}
        >
            <div className="flex items-center gap-2.5 min-w-0">
                {feedback.type === 'ok' ? (
                    <CheckCircle2 size={17} className="shrink-0 text-[#0a9e52]" />
                ) : (
                    <AlertCircle size={17} className="shrink-0 text-red-600" />
                )}
                <span className="truncate">{feedback.text}</span>
            </div>
            {onDismiss && (
                <button
                    type="button"
                    onClick={onDismiss}
                    aria-label="Dispensar aviso"
                    className="shrink-0 opacity-70 hover:opacity-100"
                >
                    <X size={15} />
                </button>
            )}
        </div>
    );
}
