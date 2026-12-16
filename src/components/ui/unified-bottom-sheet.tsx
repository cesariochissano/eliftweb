import { useState, useEffect, useMemo, useRef } from 'react';
import type { PanInfo } from 'framer-motion';
import { motion, AnimatePresence, useMotionValue, animate } from 'framer-motion';

interface UnifiedBottomSheetProps {
    children: React.ReactNode;
    snapPoints: number[]; // <= 1 = fraction of viewport height, > 1 = pixels
    currentIndex?: number;
    onSnapChange?: (index: number) => void;
    isDismissible?: boolean;
    onDismiss?: () => void;
    Backdrop?: boolean;
    onBackdropClick?: () => void;
    className?: string;
    headerContent?: React.ReactNode;
}

function toPixelHeight(point: number, viewportHeight: number): number {
    const raw = point <= 1 ? point * viewportHeight : point;
    const maxAllowed = Math.max(180, viewportHeight - 16);
    const minAllowed = Math.min(140, maxAllowed);
    return Math.round(Math.min(maxAllowed, Math.max(minAllowed, raw)));
}

export function UnifiedBottomSheet({
    children,
    snapPoints,
    currentIndex = 0,
    onSnapChange,
    isDismissible = false,
    onDismiss,
    Backdrop = false,
    onBackdropClick,
    className = '',
    headerContent,
}: UnifiedBottomSheetProps) {
    const [viewportHeight, setViewportHeight] = useState(() =>
        typeof window !== 'undefined'
            ? Math.round(window.visualViewport?.height ?? window.innerHeight)
            : 800
    );
    const [internalIndex, setInternalIndex] = useState(currentIndex);

    useEffect(() => {
        const readViewportHeight = () =>
            Math.round(window.visualViewport?.height ?? window.innerHeight);
        const onResize = () => setViewportHeight(readViewportHeight());
        window.addEventListener('resize', onResize);
        window.visualViewport?.addEventListener('resize', onResize);
        return () => {
            window.removeEventListener('resize', onResize);
            window.visualViewport?.removeEventListener('resize', onResize);
        };
    }, []);

    useEffect(() => {
        setInternalIndex(currentIndex);
    }, [currentIndex]);

    const resolvedSnaps = useMemo(() => {
        const pixels = snapPoints.map((p) => toPixelHeight(p, viewportHeight));
        return [...new Set(pixels)].sort((a, b) => a - b);
    }, [snapPoints, viewportHeight]);

    const safeIndex = Math.min(internalIndex, Math.max(0, resolvedSnaps.length - 1));
    const targetHeight = resolvedSnaps[safeIndex] ?? toPixelHeight(0.5, viewportHeight);
    const minSnap = resolvedSnaps[0] ?? targetHeight;
    const maxSnap = resolvedSnaps[resolvedSnaps.length - 1] ?? targetHeight;

    const sheetHeight = useMotionValue(targetHeight);
    const dragStartHeightRef = useRef(targetHeight);
    const isDraggingRef = useRef(false);

    useEffect(() => {
        const controls = animate(sheetHeight, targetHeight, {
            type: 'spring',
            damping: 32,
            stiffness: 320,
        });
        return () => controls.stop();
    }, [sheetHeight, targetHeight]);

    const handlePanStart = () => {
        isDraggingRef.current = true;
        dragStartHeightRef.current = sheetHeight.get();
    };

    const handlePan = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
        const rawNext = dragStartHeightRef.current - info.offset.y;
        const floor = isDismissible ? 56 : Math.max(120, minSnap - 28);
        const ceil = Math.min(viewportHeight - 12, maxSnap + 24);
        sheetHeight.set(Math.min(ceil, Math.max(floor, rawNext)));
    };

    const handlePanEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
        const currentH = sheetHeight.get();
        const predictedH = currentH - info.velocity.y * 0.16;

        if (isDismissible && (predictedH < Math.min(180, minSnap * 0.55) || info.velocity.y > 700)) {
            isDraggingRef.current = false;
            onDismiss?.();
            return;
        }

        let closestIdx = 0;
        let minDiff = Infinity;
        resolvedSnaps.forEach((snapH, idx) => {
            const diff = Math.abs(snapH - predictedH);
            if (diff < minDiff) {
                minDiff = diff;
                closestIdx = idx;
            }
        });

        const nextSnapH = resolvedSnaps[closestIdx] ?? targetHeight;
        animate(sheetHeight, nextSnapH, { type: 'spring', damping: 32, stiffness: 320 });
        setInternalIndex(closestIdx);
        onSnapChange?.(closestIdx);

        window.setTimeout(() => {
            isDraggingRef.current = false;
        }, 60);
    };

    const handleHandleClick = () => {
        if (isDraggingRef.current || resolvedSnaps.length < 2) return;
        const nextIdx = (safeIndex + 1) % resolvedSnaps.length;
        setInternalIndex(nextIdx);
        onSnapChange?.(nextIdx);
    };

    return (
        <>
            <AnimatePresence>
                {Backdrop && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 0.45 }}
                        exit={{ opacity: 0 }}
                        onClick={onBackdropClick}
                        className="fixed inset-0 bg-black z-[900]"
                    />
                )}
            </AnimatePresence>

            <motion.div
                initial={{ y: 80, opacity: 0.9 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 120, opacity: 0 }}
                transition={{ type: 'spring', damping: 30, stiffness: 300 }}
                style={{ height: sheetHeight }}
                className={`fixed bottom-0 left-0 right-0 bg-white rounded-t-[26px] shadow-[0_-10px_40px_rgba(16,27,13,0.14)] border-t border-gray-200/70 z-[1000] flex flex-col overflow-hidden ${className}`}
            >
                {/* Drag Handle / Header */}
                <motion.div
                    onPanStart={handlePanStart}
                    onPan={handlePan}
                    onPanEnd={handlePanEnd}
                    onClick={handleHandleClick}
                    role={resolvedSnaps.length > 1 ? 'button' : undefined}
                    aria-label={resolvedSnaps.length > 1 ? 'Arrastar ou tocar para expandir/recolher painel' : undefined}
                    className="shrink-0 w-full flex flex-col items-center pt-2.5 pb-2 bg-white z-10 cursor-grab active:cursor-grabbing select-none touch-none border-b border-gray-100/70"
                >
                    <div className="w-10 h-1.5 bg-gray-300 rounded-full" />
                    {headerContent}
                </motion.div>

                {/* Visible-height flex column */}
                <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-white">
                    {children}
                </div>
            </motion.div>
        </>
    );
}
