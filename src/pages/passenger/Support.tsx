import { useNavigate } from 'react-router-dom';
import { ChevronRight, Ticket, Phone, FileQuestion } from 'lucide-react';
import { MobilePageShell } from '../../components/navigation/MobilePageShell';

export default function Support() {
    const navigate = useNavigate();

    const options = [
        { label: 'Perguntas frequentes', icon: FileQuestion, path: '/support/faq' },
        { label: 'Os seus tickets de suporte', icon: Ticket, path: '/support/tickets' },
        { label: 'Contacte-nos', icon: Phone, path: '/support/contact' },
    ];

    return (
        <MobilePageShell title="Ajuda & Suporte">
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
        </MobilePageShell>
    );
}
