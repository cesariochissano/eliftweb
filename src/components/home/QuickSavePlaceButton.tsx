import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Briefcase, Check, Home as HomeIcon, Plus, Star } from 'lucide-react';
import { useTripStore } from '../../stores/useTripStore';

interface QuickSavePlaceButtonProps {
    destination: { lat: number; lng: number; address: string } | null;
    variant?: 'floating' | 'inline';
    onOpenChange?: (open: boolean) => void;
    onSaved?: (placeName: string, address: string) => void;
}

/**
 * Compact star toggle and anchored popover to save the current trip destination
 * as Casa, Trabalho, or a custom private favorite without cluttering the service sheet.
 */
export function QuickSavePlaceButton({
    destination,
    variant = 'floating',
    onOpenChange,
    onSaved,
}: QuickSavePlaceButtonProps) {
    const { savedPlaces, savePlace } = useTripStore();
    const [isOpen, setIsOpen] = useState(false);
    const [savingLabel, setSavingLabel] = useState<'home' | 'work' | 'other' | null>(null);
    const [showCustomInput, setShowCustomInput] = useState(false);
    const [customName, setCustomName] = useState('');
    const [error, setError] = useState<string | null>(null);
    const containerRef = useRef<HTMLDivElement | null>(null);
    const onOpenChangeRef = useRef(onOpenChange);
    onOpenChangeRef.current = onOpenChange;

    const alreadySaved = Boolean(
        destination &&
            savedPlaces.some(
                (p) => Math.abs(p.lat - destination.lat) < 0.0002 && Math.abs(p.lng - destination.lng) < 0.0002
            )
    );

    const setPopoverOpen = (next: boolean) => {
        setIsOpen(next);
        onOpenChangeRef.current?.(next);
        if (!next) {
            setShowCustomInput(false);
            setError(null);
        }
    };

    useEffect(() => {
        return () => {
            onOpenChangeRef.current?.(false);
        };
    }, []);

    useEffect(() => {
        setIsOpen(false);
        setShowCustomInput(false);
        setCustomName('');
        setError(null);
        onOpenChangeRef.current?.(false);
    }, [destination?.lat, destination?.lng]);

    useEffect(() => {
        if (!isOpen) return;
        const handlePointerDown = (event: MouseEvent | TouchEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setPopoverOpen(false);
            }
        };
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setPopoverOpen(false);
            }
        };
        document.addEventListener('mousedown', handlePointerDown);
        document.addEventListener('touchstart', handlePointerDown);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handlePointerDown);
            document.removeEventListener('touchstart', handlePointerDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [isOpen]);

    if (!destination) return null;

    const handleSave = async (type: 'home' | 'work' | 'other', labelInput?: string) => {
        const resolvedName =
            type === 'home'
                ? 'Casa'
                : type === 'work'
                    ? 'Trabalho'
                    : labelInput?.trim() || destination.address.split(',')[0] || 'Favorito';

        setSavingLabel(type);
        setError(null);
        try {
            await savePlace({
                name: resolvedName,
                address: destination.address,
                lat: destination.lat,
                lng: destination.lng,
                type,
            });
            setCustomName('');
            setShowCustomInput(false);
            setPopoverOpen(false);
            onSaved?.(resolvedName, destination.address);
        } catch {
            setError('Não foi possível guardar este local.');
        } finally {
            setSavingLabel(null);
        }
    };

    const buttonClass =
        variant === 'floating'
            ? `w-10 h-10 rounded-full bg-white/95 backdrop-blur-sm border shadow-md flex items-center justify-center shrink-0 active:scale-95 transition-all ${
                  alreadySaved ? 'border-[#10d772]/60' : 'border-gray-200/80 hover:border-[#10d772]'
              }`
            : `w-8 h-8 rounded-full border flex items-center justify-center shrink-0 active:scale-95 transition-all ${
                  alreadySaved
                      ? 'bg-[#10d772]/15 border-[#10d772]/50'
                      : 'bg-gray-100 border-gray-200/80 hover:border-[#10d772]'
              }`;

    return (
        <div ref={containerRef} className="relative shrink-0">
            <button
                type="button"
                onClick={() => setPopoverOpen(!isOpen)}
                aria-expanded={isOpen}
                aria-haspopup="dialog"
                aria-label={alreadySaved ? 'Destino guardado nos seus locais' : 'Guardar destino'}
                title={alreadySaved ? 'Destino guardado nos seus locais' : 'Guardar destino'}
                className={buttonClass}
            >
                <Star
                    size={variant === 'floating' ? 17 : 15}
                    className={alreadySaved ? 'fill-[#10d772] text-[#0a9e52]' : 'text-[#101b0d]'}
                />
            </button>

            {isOpen && (
                <div
                    role="dialog"
                    aria-label="Guardar destino"
                    className="absolute right-0 top-[calc(100%+8px)] w-64 rounded-2xl bg-white border border-gray-200/90 shadow-2xl p-2.5 space-y-1.5 z-[1050]"
                >
                    {alreadySaved ? (
                        <div className="flex items-center gap-2 px-2 py-1.5 text-xs font-bold text-[#0a9e52]">
                            <Check size={14} className="shrink-0" />
                            <span>Este destino já está nos seus locais.</span>
                        </div>
                    ) : (
                        <>
                            <p className="px-2 pt-0.5 text-[11px] font-extrabold uppercase tracking-wider text-gray-400">
                                Guardar destino
                            </p>
                            <button
                                type="button"
                                disabled={savingLabel !== null}
                                onClick={() => void handleSave('home')}
                                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-bold text-[#101b0d] hover:bg-[#f7f8f6] transition-colors disabled:opacity-50"
                            >
                                <span className="w-7 h-7 rounded-full bg-[#10d772]/15 text-[#0a9e52] flex items-center justify-center shrink-0">
                                    <HomeIcon size={14} />
                                </span>
                                <span>{savingLabel === 'home' ? 'A guardar...' : 'Guardar como Casa'}</span>
                            </button>
                            <button
                                type="button"
                                disabled={savingLabel !== null}
                                onClick={() => void handleSave('work')}
                                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-bold text-[#101b0d] hover:bg-[#f7f8f6] transition-colors disabled:opacity-50"
                            >
                                <span className="w-7 h-7 rounded-full bg-[#10d772]/15 text-[#0a9e52] flex items-center justify-center shrink-0">
                                    <Briefcase size={14} />
                                </span>
                                <span>{savingLabel === 'work' ? 'A guardar...' : 'Guardar como Trabalho'}</span>
                            </button>
                            <button
                                type="button"
                                disabled={savingLabel !== null}
                                onClick={() => setShowCustomInput((prev) => !prev)}
                                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-bold text-[#101b0d] hover:bg-[#f7f8f6] transition-colors disabled:opacity-50"
                            >
                                <span className="w-7 h-7 rounded-full bg-gray-100 text-gray-600 flex items-center justify-center shrink-0">
                                    <Plus size={14} />
                                </span>
                                <span>Outro favorito</span>
                            </button>

                            {showCustomInput && (
                                <div className="pt-1 flex items-center gap-1.5">
                                    <input
                                        type="text"
                                        autoFocus
                                        value={customName}
                                        onChange={(e) => setCustomName(e.target.value)}
                                        placeholder="Ex.: Faculdade, Clínica"
                                        className="flex-1 min-w-0 h-8 rounded-xl border border-gray-200 px-2.5 text-xs font-semibold text-[#101b0d] outline-none focus:border-[#10d772]"
                                    />
                                    <button
                                        type="button"
                                        disabled={!customName.trim() || savingLabel !== null}
                                        onClick={() => void handleSave('other', customName)}
                                        className="h-8 px-2.5 rounded-xl bg-[#101b0d] text-white text-xs font-bold shrink-0 disabled:opacity-45"
                                    >
                                        {savingLabel === 'other' ? '…' : 'Ok'}
                                    </button>
                                </div>
                            )}
                        </>
                    )}

                    {error && (
                        <p role="alert" className="px-2 py-1 text-[11px] font-semibold text-red-600 flex items-center gap-1.5">
                            <AlertCircle size={12} className="shrink-0" />
                            <span>{error}</span>
                        </p>
                    )}
                </div>
            )}
        </div>
    );
}
