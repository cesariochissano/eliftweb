import type { ComponentType } from 'react';

interface ServiceCardProps {
    title: string;
    description: string;
    icon: ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;
    selected: boolean;
    onClick: () => void;
    price?: string;
}

export function ServiceCard({ title, description, icon: Icon, selected, onClick, price }: ServiceCardProps) {
    return (
        <button
            onClick={onClick}
            className={`
                relative flex flex-col items-center justify-between p-3 rounded-3xl cursor-pointer transition-all duration-300 outline-none
                ${selected
                    ? 'bg-[#10d772]/10 border-2 border-[#10d772] shadow-sm'
                    : 'bg-white border border-gray-200/80 shadow-sm hover:border-[#10d772]/50'
                }
                min-w-[140px] h-[170px]
            `}
        >
            <div className={`
                w-12 h-12 rounded-2xl flex items-center justify-center mb-2 transition-colors
                ${selected ? 'bg-[#101b0d] text-[#10d772]' : 'bg-[#f7f8f6] text-[#0a9e52]'}
            `}>
                <Icon size={26} strokeWidth={2.5} />
            </div>

            <div className="text-center flex-1 flex flex-col items-center">
                <h3 className="font-bold text-gray-900 text-sm leading-tight mb-1">{title}</h3>
                <p className="text-[10px] text-gray-500 leading-tight max-w-[100px]">{description}</p>
            </div>

            {price && (
                <div className="mt-2 bg-gray-100 text-[#101b0d] font-black text-sm px-4 py-1.5 rounded-lg w-full text-center">
                    {price}
                </div>
            )}
        </button>
    );
}
