import React from 'react';

interface LogoProps {
    className?: string;
    showWordmark?: boolean;
}

export const Logo: React.FC<LogoProps> = ({ className = 'h-7', showWordmark = true }) => {
    return (
        <span className={`inline-flex items-center gap-2 select-none ${className}`}>
            <svg
                viewBox="0 0 36 36"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="h-full w-auto shrink-0"
                aria-hidden="true"
            >
                <rect width="36" height="36" rx="11" fill="#101b0d" />
                <path
                    d="M10.5 21L18 11L25.5 21"
                    stroke="#10d772"
                    strokeWidth="3.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
                <circle cx="18" cy="24.5" r="2.7" fill="#10d772" />
            </svg>
            {showWordmark && (
                <span className="font-extrabold tracking-tight text-[#101b0d] text-[22px] leading-none">
                    e<span className="text-[#10d772]">Lift</span>
                </span>
            )}
        </span>
    );
};
