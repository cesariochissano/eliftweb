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

export const NewServiceCard: React.FC<NewServiceCardProps> = ({
    title,
    icon: Icon,
    imageSrc,
    onClick,
    selected,
    className,
    badgeText,
}) => {
    return (
        <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            onClick={onClick}
            className={`
                rounded-2xl p-2 sm:p-2.5 flex flex-col items-center justify-between relative overflow-hidden transition-all shadow-sm
                ${selected
                    ? 'bg-white ring-2 ring-[#10d772] shadow-[0_4px_16px_rgba(16,215,114,0.14)]'
                    : 'bg-white border border-gray-200/70 hover:border-[#10d772]/40'}
                ${className || 'w-full h-[88px] sm:h-[96px]'}
            `}
        >
            {badgeText && (
                <div className="absolute top-0 left-0 bg-[#10d772] px-2 py-0.5 rounded-br-xl z-20">
                    <span className="text-[8px] sm:text-[9px] font-extrabold text-[#101b0d] tracking-wider uppercase leading-none block">
                        {badgeText}
                    </span>
                </div>
            )}

            <div className={`flex-1 flex items-center justify-center w-full relative z-10 min-h-0 ${badgeText ? 'pt-3.5' : 'pt-1'}`}>
                {imageSrc ? (
                    <img
                        src={imageSrc}
                        alt={title}
                        className="max-h-[44px] sm:max-h-[50px] w-auto max-w-[84%] object-contain drop-shadow-sm"
                    />
                ) : (
                    Icon && <Icon size={24} className="text-[#101b0d]" />
                )}
            </div>

            <h3 className="font-bold text-[12px] sm:text-[13px] text-[#101b0d] leading-none z-10 truncate w-full text-center mt-0.5">
                {title}
            </h3>

            {selected && (
                <div className="absolute top-2 right-2 w-2 h-2 bg-[#10d772] rounded-full" />
            )}

            {selected && (
                <div className="absolute inset-0 bg-[#10d772]/[0.04] -z-0" />
            )}
        </motion.button>
    );
};
