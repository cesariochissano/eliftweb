import type { LucideIcon } from 'lucide-react';

interface StatCardProps {
    title: string;
    value: string;
    subtitle?: string;
    icon: LucideIcon;
    badge?: string;
    badgeTone?: 'positive' | 'negative' | 'neutral';
    variant?: 'light' | 'dark';
    onClick?: () => void;
}

export default function StatCard({
    title,
    value,
    subtitle,
    icon: Icon,
    badge,
    badgeTone = 'neutral',
    variant = 'light',
    onClick,
}: StatCardProps) {
    const isDark = variant === 'dark';

    const badgeStyle =
        badgeTone === 'positive'
            ? 'bg-[#10d772]/15 text-[#0a9e52]'
            : badgeTone === 'negative'
              ? 'bg-red-50 text-red-700'
              : isDark
                ? 'bg-white/10 text-gray-200'
                : 'bg-[#f7f8f6] text-gray-600';

    const Wrapper = onClick ? 'button' : 'div';

    return (
        <Wrapper
            {...(onClick ? { type: 'button' as const, onClick } : {})}
            className={`rounded-3xl p-4 sm:p-5 text-left transition-all flex flex-col justify-between gap-3 ${
                isDark
                    ? 'bg-[#101b0d] text-white shadow-lg border border-black/10'
                    : 'bg-white text-[#101b0d] border border-gray-200/80 shadow-sm'
            } ${onClick ? 'hover:border-[#10d772] active:scale-[0.99] cursor-pointer' : ''}`}
        >
            <div className="flex items-start justify-between gap-2">
                <div
                    className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                        isDark ? 'bg-[#10d772]/20 text-[#10d772]' : 'bg-[#f7f8f6] text-[#101b0d]'
                    }`}
                >
                    <Icon size={19} />
                </div>
                {badge && (
                    <span
                        className={`text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full tabular-nums ${badgeStyle}`}
                    >
                        {badge}
                    </span>
                )}
            </div>

            <div>
                <p
                    className={`text-[11px] font-bold uppercase tracking-wider ${
                        isDark ? 'text-gray-400' : 'text-gray-500'
                    }`}
                >
                    {title}
                </p>
                <p className="text-xl sm:text-2xl font-black tracking-tight tabular-nums mt-0.5">{value}</p>
                {subtitle && (
                    <p className={`text-[11px] mt-1 ${isDark ? 'text-gray-400' : 'text-gray-500'}`}>
                        {subtitle}
                    </p>
                )}
            </div>
        </Wrapper>
    );
}
