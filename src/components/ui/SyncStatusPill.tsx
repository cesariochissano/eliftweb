import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { RefreshCw, WifiOff, Check } from 'lucide-react';

interface SyncStatusPillProps {
    isOnline: boolean;
    isSyncing: boolean;
    hasConnectionIssue?: boolean;
    pendingCount?: number;
    className?: string;
}

export function SyncStatusPill({
    isOnline,
    isSyncing,
    hasConnectionIssue = false,
    pendingCount = 0,
    className = '',
}: SyncStatusPillProps) {
    const [showStabilized, setShowStabilized] = useState(false);
    const wasBusyOrOfflineRef = useRef(false);

    const activeState: 'offline' | 'syncing' | 'reconnecting' | 'idle' = !isOnline
        ? 'offline'
        : isSyncing || pendingCount > 0
            ? 'syncing'
            : hasConnectionIssue
                ? 'reconnecting'
                : 'idle';

    useEffect(() => {
        let enterTimerId: number | null = null;
        let hideTimerId: number | null = null;

        if (activeState !== 'idle') {
            wasBusyOrOfflineRef.current = true;
            enterTimerId = window.setTimeout(() => setShowStabilized(false), 0);
        } else if (wasBusyOrOfflineRef.current) {
            wasBusyOrOfflineRef.current = false;
            enterTimerId = window.setTimeout(() => setShowStabilized(true), 0);
            hideTimerId = window.setTimeout(() => {
                setShowStabilized(false);
            }, 1800);
        }

        return () => {
            if (enterTimerId !== null) window.clearTimeout(enterTimerId);
            if (hideTimerId !== null) window.clearTimeout(hideTimerId);
        };
    }, [activeState]);

    const visibleState = activeState !== 'idle' ? activeState : showStabilized ? 'synced' : null;

    return (
        <AnimatePresence>
            {visibleState && (
                <motion.div
                    key={visibleState}
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.18 }}
                    role="status"
                    aria-live="polite"
                    className={`pointer-events-none inline-flex items-center gap-1.5 rounded-full bg-[#101b0d]/95 text-white backdrop-blur-md border border-white/10 shadow-md px-3 py-1 text-[11px] font-semibold tracking-tight ${className}`}
                >
                    {visibleState === 'offline' && (
                        <>
                            <WifiOff size={12} className="text-amber-300 shrink-0" />
                            <span>Sem ligação · modo local</span>
                        </>
                    )}
                    {visibleState === 'syncing' && (
                        <>
                            <RefreshCw size={12} className="text-[#10d772] animate-spin shrink-0" />
                            <span>A sincronizar dados...</span>
                        </>
                    )}
                    {visibleState === 'reconnecting' && (
                        <>
                            <RefreshCw size={12} className="text-amber-300 animate-spin shrink-0" />
                            <span>A restabelecer sincronização...</span>
                        </>
                    )}
                    {visibleState === 'synced' && (
                        <>
                            <Check size={12} className="text-[#10d772] shrink-0" />
                            <span>Sincronizado</span>
                        </>
                    )}
                </motion.div>
            )}
        </AnimatePresence>
    );
}
