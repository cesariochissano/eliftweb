import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { motion } from 'framer-motion';

interface NewServiceCardProps {
    title: string;
    icon?: LucideIcon;
    imageSrc?: string;
    onClick: () => void;
    selected: boolean;
    className?: string;
    badgeText?: string;
}

export const NewServiceCard: React.FC<NewServiceCardProps> = ({ title, icon: Icon, imageSrc, onClick, selected, className, badgeText }) => {
    return (
        <motion.button
            whileTap={{ scale: 0.98 }}
            onClick={onClick}
            className={`
                rounded-2xl sm:rounded-3xl p-2.5 sm:p-3 flex flex-col items-center justify-between relative overflow-hidden transition-all shadow-sm
                ${selected
                    ? 'bg-white ring-2 ring-[#10d772] shadow-[0_4px_20px_rgba(16,215,114,0.15)]'
                    : 'bg-white border border-gray-100 hover:border-[#10d772]/30'}
                ${className || 'w-full h-[105px] xs:h-[115px] sm:h-[130px]'}
            `}
        >
            {/* Optional Badge */}
            {badgeText && (
                <div className="absolute top-0 left-0 bg-[#10d772] px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-br-xl sm:rounded-br-2xl z-20 shadow-sm">
                    <span className="text-[9px] sm:text-[10px] font-extrabold text-white tracking-wider uppercase">
                        {badgeText}
                    </span>
                </div>
            )}

            {/* Image or Icon Container - Protected min-h-0 with proportional scaling */}
            <div className="flex-1 flex items-center justify-center w-full relative z-10 min-h-0 pt-1">
                {imageSrc ? (
                    <img
                        src={imageSrc}
                        alt={title}
                        className="max-h-[55px] xs:max-h-[65px] sm:max-h-[75px] pro:max-h-[85px] w-auto max-w-[85%] object-contain drop-shadow-md"
                    />
                ) : (
                    Icon && <Icon size={28} className="text-[#101b0d]" />
                )}
            </div>

            {/* Title */}
            <h3 className="font-bold text-xs sm:text-sm text-[#101b0d] leading-none z-10 truncate w-full text-center mt-1">
                {title}
            </h3>

            {/* Selection Indicator */}
            {selected && (
                <div className="absolute top-2.5 right-2.5 w-2 sm:w-2.5 h-2 sm:h-2.5 bg-[#10d772] rounded-full shadow-sm" />
            )}

            {/* Active Background Pattern */}
            {selected && (
                <div className="absolute inset-0 bg-[#E8F5E9]/30 -z-0" />
            )}
        </motion.button>
    );
};
