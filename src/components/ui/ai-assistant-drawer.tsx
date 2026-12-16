import { motion, AnimatePresence } from 'framer-motion';
import { X, Send, Sparkles, Bot } from 'lucide-react';
import { Button } from './button';
import { useState, useRef, useEffect } from 'react';
import { EliftIntelligence } from '../../lib/elift-intelligence';

interface AIAssistantDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    userRole: 'passenger' | 'driver' | 'fleet';
    contextData?: Record<string, unknown>;
}

interface Message {
    id: string;
    text: string;
    sender: 'user' | 'ai';
}

const DRIVER_QUICK_PROMPTS = [
    'Resumo de hoje',
    'Minha comissão e carteira',
    'Onde há procura?',
    'Estado da minha conta',
];

const PASSENGER_QUICK_PROMPTS = [
    'Como funciona o preço?',
    'Posso cancelar a viagem?',
    'Perdi um objecto',
];

export function AIAssistantDrawer({ isOpen, onClose, userRole, contextData }: AIAssistantDrawerProps) {
    const [messages, setMessages] = useState<Message[]>([
        {
            id: 'welcome-1',
            text: userRole === 'driver'
                ? 'Olá! Sou o Co-Piloto eLift. Consulto os seus dados reais de hoje, comissão, procura e documentos.'
                : 'Olá! Sou a Assistente eLift. Como posso ajudar com a sua viagem hoje?',
            sender: 'ai',
        },
    ]);
    const [inputValue, setInputValue] = useState('');
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const seqRef = useRef(0);

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    };

    useEffect(() => {
        scrollToBottom();
    }, [messages, isOpen]);

    const submitText = (rawText: string) => {
        const trimmed = rawText.trim();
        if (!trimmed) return;

        seqRef.current += 1;
        const userMsg: Message = {
            id: `u-${seqRef.current}`,
            text: trimmed,
            sender: 'user',
        };

        const response = EliftIntelligence.processAssistantMessage(trimmed, {
            userRole,
            tripStatus: typeof contextData?.status === 'string' ? contextData.status : 'IDLE',
            stats: contextData,
            tripDetails: contextData?.tripDetails as Record<string, unknown> | undefined,
        });

        seqRef.current += 1;
        const aiMsg: Message = {
            id: `a-${seqRef.current}`,
            text: response.text,
            sender: 'ai',
        };

        setMessages((prev) => [...prev, userMsg, aiMsg]);
        setInputValue('');
    };

    const quickPrompts = userRole === 'driver' ? DRIVER_QUICK_PROMPTS : PASSENGER_QUICK_PROMPTS;

    return (
        <AnimatePresence>
            {isOpen && (
                <>
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onClick={onClose}
                        className="fixed inset-0 bg-black/40 z-[1200] backdrop-blur-[2px]"
                    />

                    <motion.div
                        initial={{ y: '100%' }}
                        animate={{ y: 0 }}
                        exit={{ y: '100%' }}
                        transition={{ type: 'spring', damping: 28, stiffness: 260 }}
                        className="fixed bottom-0 left-0 right-0 md:max-w-[540px] md:mx-auto bg-white rounded-t-[2rem] z-[1250] flex flex-col h-[78vh] shadow-2xl overflow-hidden border-t-4 border-[#10d772]"
                    >
                        {/* Header */}
                        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between bg-white shrink-0">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 bg-[#101b0d] rounded-full flex items-center justify-center shadow-sm">
                                    <Bot size={20} className="text-[#10d772]" />
                                </div>
                                <div>
                                    <h3 className="font-extrabold text-[#101b0d] text-base flex items-center gap-1.5">
                                        Co-Piloto eLift
                                        <Sparkles size={14} className="text-[#10d772]" />
                                    </h3>
                                    <p className="text-[10px] text-gray-500 font-bold uppercase tracking-wider">
                                        Assistente Contextual em Directo
                                    </p>
                                </div>
                            </div>
                            <Button variant="ghost" size="icon" className="rounded-full" onClick={onClose} aria-label="Fechar assistente">
                                <X size={20} className="text-gray-500" />
                            </Button>
                        </div>

                        {/* Quick Chips */}
                        <div className="px-4 py-2.5 bg-[#f7f8f6] border-b border-gray-100 flex gap-2 overflow-x-auto no-scrollbar shrink-0">
                            {quickPrompts.map((prompt) => (
                                <button
                                    key={prompt}
                                    type="button"
                                    onClick={() => submitText(prompt)}
                                    className="shrink-0 px-3 py-1.5 rounded-full bg-white border border-gray-200/90 text-xs font-bold text-[#101b0d] hover:border-[#10d772] active:scale-95 transition-all"
                                >
                                    {prompt}
                                </button>
                            ))}
                        </div>

                        {/* Messages Area */}
                        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 bg-[#f7f8f6]">
                            {messages.map((msg) => (
                                <motion.div
                                    key={msg.id}
                                    initial={{ opacity: 0, y: 8 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
                                >
                                    <div
                                        className={`max-w-[85%] px-4 py-3 rounded-2xl text-sm leading-relaxed ${
                                            msg.sender === 'user'
                                                ? 'bg-[#101b0d] text-white rounded-br-none shadow-sm font-medium'
                                                : 'bg-white text-[#101b0d] rounded-bl-none border border-gray-200/80 shadow-sm'
                                        }`}
                                    >
                                        {msg.text}
                                    </div>
                                </motion.div>
                            ))}
                            <div ref={messagesEndRef} />
                        </div>

                        {/* Input Area */}
                        <div className="px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] bg-white flex items-center gap-2.5 border-t border-gray-100 shrink-0">
                            <input
                                type="text"
                                placeholder="Pergunte sobre ganhos, comissão, procura..."
                                value={inputValue}
                                onChange={(e) => setInputValue(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && submitText(inputValue)}
                                className="flex-1 bg-[#f7f8f6] border border-gray-200/80 rounded-2xl px-4 py-3 text-sm font-medium focus:border-[#10d772] outline-none"
                            />
                            <Button
                                size="icon"
                                className="w-11 h-11 rounded-2xl bg-[#101b0d] hover:bg-black transition-all shrink-0 shadow-md"
                                onClick={() => submitText(inputValue)}
                                aria-label="Enviar pergunta"
                            >
                                <Send size={18} className="text-[#10d772]" />
                            </Button>
                        </div>
                    </motion.div>
                </>
            )}
        </AnimatePresence>
    );
}
