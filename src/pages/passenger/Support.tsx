import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Ticket, Phone, FileQuestion } from 'lucide-react';

export default function Support() {
    const navigate = useNavigate();

    const options = [
        { label: 'Perguntas frequentes', icon: FileQuestion, path: '/passenger/faq' },
        { label: 'Os seus tickets de suporte', icon: Ticket, path: '/passenger/tickets' },
        { label: 'Contacte-nos', icon: Phone, path: '/passenger/contact' },
    ];

    return (
        <div className="min-h-dvh bg-[#f7f8f6] font-sans flex flex-col">
            {/* Header - Contrast by Intent */}
            <div className="bg-[#101b0d] pt-header-safe pb-5 px-4 flex items-center justify-between sticky top-0 z-10 shadow-md">
                <button type="button" onClick={() => navigate(-1)} aria-label="Voltar" className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center hover:bg-white/20 transition-colors">
                    <ChevronLeft size={22} className="text-white" />
                </button>
                <h1 className="text-base font-extrabold text-white">Suporte</h1>
                <div className="w-10" />
            </div>

            {/* Content */}
            <div className="flex-1 px-4 sm:px-6 pt-6 pb-screen-safe max-w-lg mx-auto w-full">
                <div className="flex flex-col gap-3">
                    {options.map((item, index) => (
                        <button
                            key={index}
                            type="button"
                            onClick={() => navigate(item.path)}
                            className="w-full flex items-center justify-between p-4 bg-white border border-gray-200/80 shadow-sm rounded-3xl hover:border-[#10d772]/60 transition-all group"
                        >
                            <div className="flex items-center gap-3.5">
                                <div className="w-10 h-10 rounded-full bg-[#f7f8f6] flex items-center justify-center text-[#101b0d] group-hover:bg-[#10d772]/20 group-hover:text-[#0a9e52] transition-colors">
                                    <item.icon size={19} className="stroke-[2px]" />
                                </div>
                                <span className="font-extrabold text-[#101b0d] text-sm">{item.label}</span>
                            </div>
                            <ChevronRight size={18} className="text-gray-300 group-hover:text-[#0a9e52] transition-colors" />
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
}
