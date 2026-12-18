import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronDown, ChevronUp } from 'lucide-react';

const FAQ_DATA = [
    {
        category: 'Conta',
        items: [
            { question: 'Como desbloquear a minha conta?', answer: 'Para desbloquear a sua conta, entre em contacto com o suporte ou redefina a sua palavra-passe.' },
            { question: 'Como trocar o número de telefone?', answer: 'Por razões de segurança, o número de telemóvel está bloqueado para edição direta. Contacte o suporte na secção Ajuda para solicitar a atualização.' },
            { question: 'Informações de Privacidade', answer: 'Levamos a sua privacidade a sério. Consulte os nossos termos de serviço para mais detalhes.' }
        ]
    },
    {
        category: 'Pagamento e preços',
        items: [
            { question: 'Métodos de pagamento aceites', answer: 'Atualmente aceitamos pagamento em Dinheiro diretamente no fim da viagem. Pagamentos digitais (Carteira eLift, M-Pesa e cartões) serão ativados em breve.' },
            { question: 'Estimativa de preços', answer: 'O preço é estimado com base na distância e tempo da viagem.' },
            { question: 'Taxa de cancelamento', answer: 'Pode ser cobrada uma taxa se cancelar após o motorista já se ter deslocado.' }
        ]
    }
];

export default function FAQ() {
    const navigate = useNavigate();
    const [openIndex, setOpenIndex] = useState<{ cat: number, item: number } | null>(null);

    const toggle = (catIndex: number, itemIndex: number) => {
        if (openIndex?.cat === catIndex && openIndex?.item === itemIndex) {
            setOpenIndex(null);
        } else {
            setOpenIndex({ cat: catIndex, item: itemIndex });
        }
    };

    return (
        <div className="min-h-dvh bg-[#f7f8f6] font-sans flex flex-col">
            {/* Header */}
            <div className="bg-white pt-header-safe pb-3.5 px-4 border-b border-gray-200/80 flex items-center justify-between sticky top-0 z-10">
                <button type="button" onClick={() => navigate(-1)} aria-label="Voltar" className="w-10 h-10 rounded-full bg-[#f7f8f6] flex items-center justify-center hover:bg-gray-100 transition-colors">
                    <ChevronLeft size={22} className="text-[#101b0d]" />
                </button>
                <h1 className="text-base font-extrabold text-[#101b0d]">Perguntas Frequentes</h1>
                <div className="w-10" />
            </div>

            {/* Content */}
            <div className="flex-1 px-4 sm:px-6 pt-5 pb-screen-safe overflow-y-auto max-w-lg mx-auto w-full space-y-5">
                {FAQ_DATA.map((cat, catIndex) => (
                    <div key={catIndex} className="bg-white rounded-3xl border border-gray-200/80 p-4 shadow-sm">
                        <h2 className="text-base font-extrabold text-[#101b0d] mb-3">{cat.category}</h2>
                        <div className="flex flex-col gap-3">
                            {cat.items.map((item, itemIndex) => {
                                const isOpen = openIndex?.cat === catIndex && openIndex?.item === itemIndex;
                                return (
                                    <div key={itemIndex} className="border-b border-gray-100 last:border-0 pb-3">
                                        <button
                                            onClick={() => toggle(catIndex, itemIndex)}
                                            className="w-full flex items-center justify-between py-2 text-left"
                                        >
                                            <span className="font-medium text-gray-700 text-sm">{item.question}</span>
                                            {isOpen ? <ChevronUp size={16} className="text-gray-400" /> : <ChevronDown size={16} className="text-gray-400" />}
                                        </button>
                                        {isOpen && (
                                            <div className="pt-2 text-gray-500 text-sm leading-relaxed animate-in slide-in-from-top-1 duration-200">
                                                {item.answer}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}
