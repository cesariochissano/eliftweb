import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Loader2, Move, RotateCcw, RotateCw, X, ZoomIn, ZoomOut } from 'lucide-react';
import {
    computeSquareCropGeometry,
    normalizeRotationDeg,
    renderCroppedAvatarBlob,
} from '../../lib/image-processing';
import { Button } from './button';

const VIEWPORT_SIZE = 264;

interface AvatarCropModalProps {
    open: boolean;
    file: File | null;
    saving?: boolean;
    onConfirm: (result: { blob: Blob; mimeType: string; ext: 'webp' | 'jpg' }) => Promise<void> | void;
    onCancel: () => void;
}

export function AvatarCropModal({
    open,
    file,
    saving = false,
    onConfirm,
    onCancel,
}: AvatarCropModalProps) {
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);
    const [zoom, setZoom] = useState(1);
    const [rotationDeg, setRotationDeg] = useState(0);
    const [offset, setOffset] = useState({ x: 0, y: 0 });
    const [processing, setProcessing] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);

    const dragStateRef = useRef<{
        pointerId: number;
        startX: number;
        startY: number;
        originX: number;
        originY: number;
    } | null>(null);

    useEffect(() => {
        if (!open || !file) {
            setPreviewUrl(null);
            setNaturalSize(null);
            setLoadError(null);
            return;
        }

        const url = URL.createObjectURL(file);
        setPreviewUrl(url);
        setZoom(1);
        setRotationDeg(0);
        setOffset({ x: 0, y: 0 });
        setLoadError(null);
        setNaturalSize(null);

        const img = new Image();
        img.onload = () => {
            setNaturalSize({ width: img.naturalWidth || 1, height: img.naturalHeight || 1 });
        };
        img.onerror = () => {
            setLoadError('Não foi possível abrir esta fotografia. Escolha outra imagem (JPG, PNG ou WebP).');
        };
        img.src = url;

        return () => {
            URL.revokeObjectURL(url);
        };
    }, [open, file]);

    const geom = useMemo(() => {
        if (!naturalSize) return null;
        return computeSquareCropGeometry({
            imageWidth: naturalSize.width,
            imageHeight: naturalSize.height,
            viewportSize: VIEWPORT_SIZE,
            zoom,
            offsetX: offset.x,
            offsetY: offset.y,
            rotationDeg,
        });
    }, [naturalSize, zoom, offset.x, offset.y, rotationDeg]);

    if (!open || !file) return null;

    const busy = saving || processing;

    const handleReset = () => {
        setZoom(1);
        setRotationDeg(0);
        setOffset({ x: 0, y: 0 });
    };

    const handleRotate = () => {
        setRotationDeg((prev) => normalizeRotationDeg(prev + 90));
        setOffset({ x: 0, y: 0 });
    };

    const handleZoomChange = (nextZoom: number) => {
        const clampedZoom = Math.min(3, Math.max(1, Number(nextZoom.toFixed(2))));
        setZoom(clampedZoom);
        if (naturalSize) {
            const nextGeom = computeSquareCropGeometry({
                imageWidth: naturalSize.width,
                imageHeight: naturalSize.height,
                viewportSize: VIEWPORT_SIZE,
                zoom: clampedZoom,
                offsetX: offset.x,
                offsetY: offset.y,
                rotationDeg,
            });
            setOffset({ x: nextGeom.clampedOffsetX, y: nextGeom.clampedOffsetY });
        }
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        if (!naturalSize || busy) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        dragStateRef.current = {
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            originX: offset.x,
            originY: offset.y,
        };
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
        const active = dragStateRef.current;
        if (!active || active.pointerId !== e.pointerId || !naturalSize) return;

        const nextX = active.originX + (e.clientX - active.startX);
        const nextY = active.originY + (e.clientY - active.startY);
        const nextGeom = computeSquareCropGeometry({
            imageWidth: naturalSize.width,
            imageHeight: naturalSize.height,
            viewportSize: VIEWPORT_SIZE,
            zoom,
            offsetX: nextX,
            offsetY: nextY,
            rotationDeg,
        });
        setOffset({ x: nextGeom.clampedOffsetX, y: nextGeom.clampedOffsetY });
    };

    const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
        if (dragStateRef.current?.pointerId === e.pointerId) {
            dragStateRef.current = null;
        }
    };

    const handleApply = async () => {
        if (!file || busy || loadError) return;
        setProcessing(true);
        setLoadError(null);
        try {
            const result = await renderCroppedAvatarBlob(file, {
                zoom,
                offsetX: geom?.clampedOffsetX ?? 0,
                offsetY: geom?.clampedOffsetY ?? 0,
                rotationDeg,
                viewportSize: VIEWPORT_SIZE,
                outputSize: 512,
            });
            await onConfirm(result);
        } catch (err) {
            setLoadError(err instanceof Error ? err.message : 'Erro ao processar a foto.');
        } finally {
            setProcessing(false);
        }
    };

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="avatar-crop-title"
            className="fixed inset-0 z-[9998] flex items-center justify-center p-4"
        >
            <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={() => !busy && onCancel()} />

            <div className="relative w-full max-w-sm bg-white rounded-[2rem] shadow-2xl overflow-hidden border border-gray-200/80 animate-in zoom-in-95 duration-150">
                {/* Contraste Header */}
                <div className="bg-[#101b0d] text-white px-5 py-4 flex items-center justify-between gap-3">
                    <div>
                        <h2 id="avatar-crop-title" className="text-base font-black tracking-tight">
                            Ajustar Foto de Perfil
                        </h2>
                        <p className="text-[11px] text-gray-300 flex items-center gap-1 mt-0.5">
                            <Move size={11} className="text-[#10d772]" />
                            Arraste e faça zoom para centrar o rosto
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onCancel}
                        disabled={busy}
                        aria-label="Fechar ajuste de foto"
                        className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center disabled:opacity-50"
                    >
                        <X size={18} />
                    </button>
                </div>

                {/* Crop Viewport */}
                <div className="bg-[#0b1109] p-6 flex flex-col items-center justify-center">
                    {loadError ? (
                        <div className="w-[264px] h-[264px] rounded-full bg-red-950/60 border-2 border-red-400/50 text-red-200 flex items-center justify-center text-center px-6 text-xs font-semibold">
                            {loadError}
                        </div>
                    ) : (
                        <div
                            onPointerDown={handlePointerDown}
                            onPointerMove={handlePointerMove}
                            onPointerUp={handlePointerEnd}
                            onPointerCancel={handlePointerEnd}
                            style={{ width: VIEWPORT_SIZE, height: VIEWPORT_SIZE }}
                            className="relative rounded-full overflow-hidden border-[3px] border-[#10d772] shadow-[0_0_0_9999px_rgba(0,0,0,0.55)] cursor-grab active:cursor-grabbing touch-none select-none bg-[#162113]"
                        >
                            {previewUrl && naturalSize && geom && (
                                <img
                                    src={previewUrl}
                                    alt="Pré-visualização do recorte"
                                    draggable={false}
                                    style={{
                                        width: naturalSize.width,
                                        height: naturalSize.height,
                                        maxWidth: 'none',
                                        maxHeight: 'none',
                                        position: 'absolute',
                                        left: '50%',
                                        top: '50%',
                                        transform: `translate(-50%, -50%) translate(${geom.clampedOffsetX}px, ${geom.clampedOffsetY}px) rotate(${rotationDeg}deg) scale(${geom.drawScale})`,
                                        transformOrigin: 'center center',
                                    }}
                                />
                            )}
                            {!naturalSize && (
                                <div className="absolute inset-0 flex items-center justify-center">
                                    <Loader2 className="animate-spin text-[#10d772]" size={28} />
                                </div>
                            )}
                            {/* Subtle framing rule-of-thirds ring */}
                            <div className="pointer-events-none absolute inset-3 rounded-full border border-white/15" />
                        </div>
                    )}
                </div>

                {/* Controls */}
                <div className="p-5 space-y-4 bg-white">
                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            onClick={() => handleZoomChange(zoom - 0.15)}
                            disabled={busy || zoom <= 1}
                            aria-label="Reduzir zoom"
                            className="w-9 h-9 rounded-full bg-[#f7f8f6] border border-gray-200 flex items-center justify-center text-[#101b0d] disabled:opacity-40"
                        >
                            <ZoomOut size={16} />
                        </button>
                        <input
                            type="range"
                            min={1}
                            max={3}
                            step={0.02}
                            value={zoom}
                            disabled={busy || Boolean(loadError)}
                            onChange={(e) => handleZoomChange(Number(e.target.value))}
                            aria-label="Nível de zoom da foto"
                            className="flex-1 accent-[#10d772] cursor-pointer"
                        />
                        <button
                            type="button"
                            onClick={() => handleZoomChange(zoom + 0.15)}
                            disabled={busy || zoom >= 3}
                            aria-label="Aumentar zoom"
                            className="w-9 h-9 rounded-full bg-[#f7f8f6] border border-gray-200 flex items-center justify-center text-[#101b0d] disabled:opacity-40"
                        >
                            <ZoomIn size={16} />
                        </button>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                        <button
                            type="button"
                            onClick={handleRotate}
                            disabled={busy || Boolean(loadError)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#f7f8f6] hover:bg-gray-200/70 text-xs font-bold text-[#101b0d] disabled:opacity-40"
                        >
                            <RotateCw size={14} /> Rodar 90°
                        </button>
                        <button
                            type="button"
                            onClick={handleReset}
                            disabled={busy || Boolean(loadError)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#f7f8f6] hover:bg-gray-200/70 text-xs font-bold text-gray-600 disabled:opacity-40"
                        >
                            <RotateCcw size={14} /> Centrar
                        </button>
                    </div>

                    <div className="flex gap-2.5 pt-1">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={onCancel}
                            disabled={busy}
                            className="flex-1 h-12 rounded-full font-bold"
                        >
                            Cancelar
                        </Button>
                        <Button
                            type="button"
                            onClick={() => void handleApply()}
                            disabled={busy || !naturalSize || Boolean(loadError)}
                            className="flex-1 h-12 rounded-full bg-[#101b0d] hover:bg-black text-white font-extrabold gap-1.5"
                        >
                            {busy ? (
                                <>
                                    <Loader2 size={16} className="animate-spin text-[#10d772]" />
                                    A guardar...
                                </>
                            ) : (
                                <>
                                    <Check size={16} className="text-[#10d772]" />
                                    Usar Foto
                                </>
                            )}
                        </Button>
                    </div>
                </div>
            </div>
        </div>
    );
}
