import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { MobilePageShell } from '../../components/navigation/MobilePageShell';

const FAQ_DATA = [
    {
        category: 'Motoristas & Comissões',
        items: [
            { question: 'Qual é a comissão da eLift?', answer: 'A comissão oficial da eLift é de 15% (reduzida para 13% na fase piloto, e 12% para frotas). Sob o lema "Ganhas mais quanto mais trabalhas", assim que bates a meta diária da tua categoria (12 Drive, 14 Bike, 10 Txopela, 10 Carga), a comissão cai -3% a cada novo patamar (13% → 10% → 7% → 4% no piloto)!' },
            { question: 'Quanto tempo demora a aprovação dos documentos?', answer: 'Após enviares Carta de Condução (frente e verso ou PDF), BI (frente e verso ou PDF), Dados e Foto da Viatura, a equipa eLift analisa o teu cadastro em até 24h úteis.' },
            { question: 'Preciso de código de convite de frota?', answer: 'Não! O código de frota é opcional. Se conduzes a tua própria viatura, basta ignorar esse campo e concluir os documentos obrigatórios.' },
            { question: 'A câmera não abre ao carregar a foto', answer: 'Se abriste o link pelo Facebook, Instagram ou WhatsApp, toca em ⋮ no canto superior e escolhe "Abrir no Chrome" (Android) ou "Abrir no Safari" (iPhone). Depois usa o botão "Tirar foto".' },
        ],
    },
    {
        category: 'Tarifas, Passageiros & Bagagem',
        items: [
            { question: 'Existe negociação de preço na eLift?', answer: 'Não. A eLift calcula preços transparentes e justos automaticamente através do Lift Intelligence (respeitando tarifas mínimas para viagens curtas), eliminando leilões e negociações na recolha.' },
            { question: 'Há cobrança extra por número de passageiros?', answer: 'Não cobramos por pessoa: pode viajar acompanhado respeitando a lotação legal do veículo. Se precisar de recolher ou deixar outra pessoa noutro endereço, adicione uma Paragem na app para recálculo automático.' },
            { question: 'Posso levar compras de supermercado (rancho) no Lift Drive?', answer: 'Sim, sem taxa extra, desde que as compras ou malas caibam normalmente na bagageira sem danificar nem sujar o carro. Para móveis, electrodomésticos, material de construção ou grandes volumes, escolha o Lift Carga.' },
            { question: 'Métodos de pagamento aceites', answer: 'Atualmente aceitamos pagamento em Dinheiro diretamente no fim da viagem. Pagamentos digitais (Carteira eLift, M-Pesa e cartões) serão ativados em breve.' },
        ],
    },
    {
        category: 'Frotistas',
        items: [
            { question: 'Como adiciono motoristas à minha frota?', answer: 'Partilha o código de convite único visível na Visão Geral ou na aba Conta & Definições. O motorista insere esse código no perfil dele.' },
            { question: 'Posso aprovar documentos legais na rede?', answer: 'A aprovação legal oficial é feita pela equipa eLift, mas podes consultar os anexos dos teus motoristas, deixar notas internas e suspender ou reactivar vínculos na tua frota.' },
        ],
    },
    {
        category: 'Conta & Privacidade',
        items: [
            { question: 'Como desbloquear a minha conta?', answer: 'Para desbloquear a sua conta, entre em contacto com o suporte ou redefina a sua palavra-passe.' },
            { question: 'Como trocar o número de telefone?', answer: 'Por razões de segurança, o número de telemóvel está bloqueado para edição direta. Contacte o suporte na secção Ajuda para solicitar a atualização.' },
            { question: 'Onde posso ver os Termos, Direitos e Regras completas?', answer: 'Todas as políticas (Termos, Tipos de Lift, Comissões, Direitos e Deveres de Motoristas e Passageiros, Frotas e Privacidade) estão disponíveis na secção Legal & Segurança da app.' },
        ],
    },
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
