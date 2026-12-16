import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { User } from 'lucide-react';
// @ts-ignore
import { Logo } from '../ui/logo';

interface DynamicHeaderProps {
    userAvatar: string | null;
    userName?: string;
    onMenuClick: () => void;
    currentScrollY: number;
    isScrollingDown: boolean;
}

export const DynamicHeader: React.FC<DynamicHeaderProps> = ({
    userAvatar,
    userName,
    onMenuClick,
    currentScrollY,
    isScrollingDown
}) => {
    const initials = (userName || '')
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0])
        .join('')
        .toUpperCase();
    // Anchor-Relay Logic
    // Logo appears when we scroll past the greeting (approx 60-80px)
    const showLogo = currentScrollY > 60;

    // Glassmorphism Logic
    // Background becomes visible after a tiny bit of scroll
    const showBackground = currentScrollY > 10;

    // Hide Header Logic
    // Hide when scrolling DOWN AND we are deep in the page (>100px)
    // Show when scrolling UP or at TOPO
    const isHidden = isScrollingDown && currentScrollY > 100;

    return (
        <motion.header
            initial={{ y: 0 }}
            animate={{ y: isHidden ? -100 : 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
            className={`fixed top-0 left-0 right-0 z-[60] h-[safe-top-h] min-h-[64px] flex items-end pb-3 px-6 transition-colors duration-500
                ${showBackground ? 'bg-white/90 backdrop-blur-md border-b border-gray-100/50' : 'bg-transparent border-transparent'}
            `}
        >
            <div className="w-full flex items-center justify-between">
                {/* Logo Area (Left) */}
                <div className="h-8 flex items-center">
                    <AnimatePresence>
                        {showLogo && (
                            <motion.div
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: 10 }}
                                className="flex items-center gap-2"
                            >
                                <Logo className="h-6 w-auto" />
                                <span className="font-bold text-lg tracking-tight text-[#101b0d]">eLift</span>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>

                {/* Avatar Area (Right) - ALWAYS VISIBLE */}
                <button
                    onClick={onMenuClick}
                    aria-label="Abrir menu do passageiro"
                    className="relative w-10 h-10 rounded-full overflow-hidden border-2 border-white/50 shadow-sm active:scale-95 transition-transform"
                >
                    {userAvatar ? (
                        <img src={userAvatar} alt="Perfil" className="w-full h-full object-cover" />
                    ) : initials ? (
                        <div className="w-full h-full bg-[#101b0d] flex items-center justify-center">
                            <span className="text-[#10d772] text-xs font-bold">{initials}</span>
                        </div>
                    ) : (
                        <div className="w-full h-full bg-gray-100 flex items-center justify-center text-gray-600">
                            <User size={18} />
                        </div>
                    )}
                </button>
            </div>
        </motion.header>
    );
};
