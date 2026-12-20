import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { MobilePageShell } from '../../components/navigation/MobilePageShell';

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
    const [openIndex, setOpenIndex] = useState<{ cat: number, item: number } | null>(null);

    const toggle = (catIndex: number, itemIndex: number) => {
        if (openIndex?.cat === catIndex && openIndex?.item === itemIndex) {
            setOpenIndex(null);
        } else {
            setOpenIndex({ cat: catIndex, item: itemIndex });
        }
    };

    return (
        <MobilePageShell title="Perguntas Frequentes">
            <div className="space-y-4">
                {FAQ_DATA.map((cat, catIndex) => (
                    <div key={catIndex} className="bg-white rounded-3xl border border-gray-200/80 p-4 shadow-sm">
                        <h2 className="text-base font-extrabold text-[#101b0d] mb-3">{cat.category}</h2>
                        <div className="flex flex-col gap-3">
                            {cat.items.map((item, itemIndex) => {
                                const isOpen = openIndex?.cat === catIndex && openIndex?.item === itemIndex;
                                return (
                                    <div key={itemIndex} className="border-b border-gray-100 last:border-0 pb-3">
                                        <button
                                            type="button"
                                            onClick={() => toggle(catIndex, itemIndex)}
                                            className="w-full flex items-center justify-between py-2 text-left"
                                        >
                                            <span className="font-semibold text-[#101b0d] text-sm">{item.question}</span>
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
        </MobilePageShell>
    );
}
