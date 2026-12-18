import { Star } from 'lucide-react';

interface StarRatingSelectorProps {
    value: number;
    onChange: (stars: number) => void;
    size?: number;
    disabled?: boolean;
    labelPrefix?: string;
}

export function StarRatingSelector({
    value,
    onChange,
    size = 28,
    disabled = false,
    labelPrefix = 'Avaliar com',
}: StarRatingSelectorProps) {
    return (
        <div className="flex items-center justify-center gap-2" role="radiogroup" aria-label="Avaliação por estrelas">
            {[1, 2, 3, 4, 5].map((star) => {
                const active = star <= value;
                return (
                    <button
                        key={star}
                        type="button"
                        disabled={disabled}
                        onClick={() => onChange(star)}
                        aria-label={`${labelPrefix} ${star} estrela${star > 1 ? 's' : ''}`}
                        aria-checked={value === star}
                        role="radio"
                        className="p-1.5 rounded-xl hover:bg-gray-100/80 active:scale-90 transition-all disabled:opacity-50"
                    >
                        <Star
                            size={size}
                            className={
                                active
                                    ? 'fill-[#10d772] text-[#10d772] transition-colors'
                                    : 'text-gray-300 transition-colors'
                            }
                        />
                    </button>
                );
            })}
        </div>
    );
}

interface StarRatingDisplayProps {
    stars: number;
    size?: number;
}

export function StarRatingDisplay({ stars, size = 14 }: StarRatingDisplayProps) {
    const safeStars = Math.max(0, Math.min(5, Math.round(stars)));
    return (
        <div className="inline-flex items-center gap-0.5" aria-label={`${safeStars} de 5 estrelas`}>
            {[1, 2, 3, 4, 5].map((idx) => (
                <Star
                    key={idx}
                    size={size}
                    className={
                        idx <= safeStars
                            ? 'fill-[#10d772] text-[#10d772]'
                            : 'text-gray-300'
                    }
                />
            ))}
        </div>
    );
}
