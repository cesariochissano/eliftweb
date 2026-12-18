import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Send, User, Check, CheckCheck, Clock, MessageCircle } from 'lucide-react';
import { Button } from './button';
import { useState, useEffect, useRef } from 'react';
import { useTripStore } from '../../stores/useTripStore';
import { EliftIntelligence } from '../../lib/elift-intelligence';
import { supabase } from '../../lib/supabase';

interface ChatDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    receiverName: string;
}

// Removed static QUICK_MESSAGES

export function ChatDrawer({ isOpen, onClose, receiverName }: ChatDrawerProps) {
    const { tripDetails, messages, sendMessage: sendChatMessage, userRole, status, markMessagesAsRead, userId } = useTripStore();
    const [inputValue, setInputValue] = useState('');
    const [sendError, setSendError] = useState<string | null>(null);
    const [profileLookup, setProfileLookup] = useState<{ counterpartId: string; name: string } | null>(null);
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const counterpartId = userRole === 'DRIVER' ? tripDetails?.passengerId : tripDetails?.driverId;
    const profileName = counterpartId && profileLookup?.counterpartId === counterpartId ? profileLookup.name : null;

    useEffect(() => {
        let isCurrent = true;
        if (!isOpen || !counterpartId) return () => { isCurrent = false; };

        void supabase.from('profiles').select('first_name, last_name').eq('id', counterpartId).maybeSingle()
            .then(({ data }: { data: { first_name?: string | null; last_name?: string | null } | null }) => {
                if (!isCurrent || !data) return;
                const name = [data.first_name, data.last_name].filter(Boolean).join(' ').trim();
                if (name) setProfileLookup({ counterpartId, name });
            });

        return () => { isCurrent = false; };
    }, [isOpen, counterpartId]);

    const quickMessages = EliftIntelligence.getQuickMessages(
        status,
        (userRole?.toLowerCase() || 'passenger') as 'passenger' | 'driver'
    );

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    };

    const currentTripId = tripDetails?.id ?? null;

    // Auto-mark as read when chat is open and new messages arrive
    useEffect(() => {
        if (isOpen && currentTripId) {
            void markMessagesAsRead(currentTripId);
        }
    }, [isOpen, messages.length, currentTripId, markMessagesAsRead]);

    useEffect(() => {
        scrollToBottom();
    }, [messages]);

    const handleSendMessage = async (text: string) => {
        if (!text.trim() || !tripDetails) return;
        setSendError(null);
        try {
            await sendChatMessage(tripDetails.id, text);
            setInputValue('');
        } catch {
            setSendError('A mensagem não foi enviada. Verifique a ligação e tente novamente.');
        }
    };

    const drawerContent = (
        <AnimatePresence>
            {isOpen && (
                <>
                    {/* Backdrop */}
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onClick={onClose}
                        className="fixed inset-0 bg-black/45 z-[1990] backdrop-blur-[2px]"
                    />

                    {/* Drawer */}
                    <motion.div
                        initial={{ y: '100%' }}
                        animate={{ y: 0 }}
                        exit={{ y: '100%' }}
                        transition={{ type: 'spring', damping: 28, stiffness: 260 }}
                        className="fixed bottom-0 left-0 right-0 md:max-w-lg md:mx-auto md:bottom-4 bg-white rounded-t-[2rem] md:rounded-3xl z-[2000] flex flex-col max-h-[88dvh] shadow-2xl overflow-hidden"
                    >
                        {/* Drag Handle */}
                        <div className="w-full flex justify-center pt-3 pb-1 shrink-0">
                            <div className="w-11 h-1.5 bg-gray-200 rounded-full" />
                        </div>

                        {/* Header */}
                        <div className="px-5 py-3.5 border-b border-gray-100 flex items-center justify-between bg-white shrink-0">
                            <div className="flex items-center gap-3 min-w-0">
                                <div className="w-10 h-10 bg-[#10d772]/15 rounded-full flex items-center justify-center shrink-0">
                                    <User size={19} className="text-[#0a9e52]" />
                                </div>
                                <div className="min-w-0">
                                    <h3 className="font-extrabold text-[#101b0d] truncate">{profileName || receiverName}</h3>
                                    <p className="text-[10px] text-[#0a9e52] font-bold uppercase tracking-wider">Viagem activa</p>
                                </div>
                            </div>
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label="Fechar conversa"
                                className="rounded-full shrink-0"
                                onClick={onClose}
                            >
                                <X size={20} className="text-gray-500" />
                            </Button>
                        </div>

                        {/* Messages Area */}
                        <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-[#f7f8f6] min-h-[240px]">
                            {messages.length === 0 && (
                                <div className="h-full min-h-[180px] flex flex-col items-center justify-center text-center text-gray-400 px-6">
                                    <div className="w-11 h-11 rounded-full bg-white border border-gray-200/80 flex items-center justify-center mb-2">
                                        <MessageCircle size={18} className="text-[#0a9e52]" />
                                    </div>
                                    <p className="text-xs font-bold text-[#101b0d]">Inicie a conversa</p>
                                    <p className="text-[11px] text-gray-500 mt-0.5">
                                        Use os atalhos abaixo ou escreva uma mensagem rápida.
                                    </p>
                                </div>
                            )}

                            {messages.map((msg) => (
                                <motion.div
                                    key={msg.id}
                                    initial={{ opacity: 0, scale: 0.94, x: msg.sender_id === userId ? 16 : -16 }}
                                    animate={{ opacity: 1, scale: 1, x: 0 }}
                                    className={`flex flex-col ${msg.sender_id === userId ? 'items-end' : 'items-start'}`}
                                >
                                    <div
                                        className={`max-w-[84%] px-4 py-3 rounded-[22px] text-sm font-medium shadow-sm ${
                                            msg.sender_id === userId
                                                ? 'bg-[#101b0d] text-white rounded-br-md'
                                                : 'bg-[#f5f5f7] text-[#101b0d] rounded-bl-md border border-gray-200/60'
                                        }`}
                                    >
                                        {msg.content}

                                        {msg.sender_id === userId ? (
                                            <div className="flex justify-end mt-1 gap-1 h-3 items-center">
                                                <span className="text-[9px] text-white/60 mr-1">
                                                    {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                </span>
                                                {msg.status === 'sending' && <Clock size={10} className="text-white/50" />}
                                                {msg.status === 'sent' && <Check size={12} className="text-white/60" />}
                                                {msg.status === 'delivered' && <CheckCheck size={12} className="text-white/75" />}
                                                {msg.status === 'read' && <CheckCheck size={12} className="text-[#10d772]" />}
                                            </div>
                                        ) : (
                                            <div className="flex justify-start mt-1 h-3 items-center">
                                                <span className="text-[9px] text-gray-400">
                                                    {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                </motion.div>
                            ))}
                            <div ref={messagesEndRef} />
                        </div>

                        {/* Quick Messages */}
                        <div className="px-4 py-3 flex gap-2 overflow-x-auto no-scrollbar border-t border-gray-100 bg-white shrink-0">
                            {quickMessages.map((msg, i) => (
                                <button
                                    key={i}
                                    type="button"
                                    onClick={() => void handleSendMessage(msg)}
                                    className="whitespace-nowrap px-4 py-2 bg-[#f7f8f6] hover:bg-gray-100 text-[#101b0d] rounded-full text-xs font-bold transition-all border border-gray-200/80 active:scale-95"
                                >
                                    {msg}
                                </button>
                            ))}
                        </div>

                        {sendError && <p role="alert" className="px-5 py-1 text-xs font-semibold text-red-600 bg-white">{sendError}</p>}

                        {/* Input Area */}
                        <div className="p-4 pt-2 bg-white flex items-center gap-2.5 pb-[max(16px,env(safe-area-inset-bottom))] shrink-0">
                            <div className="flex-1 relative">
                                <input
                                    type="text"
                                    placeholder="Escreva uma mensagem..."
                                    value={inputValue}
                                    onChange={(e) => setInputValue(e.target.value)}
                                    onKeyDown={(e) => e.key === 'Enter' && void handleSendMessage(inputValue)}
                                    className="w-full bg-[#f7f8f6] border border-gray-200/80 rounded-full px-5 py-3 text-sm font-medium focus:border-[#10d772] focus:bg-white transition-all outline-none text-[#101b0d]"
                                />
                            </div>
                            <Button
                                type="button"
                                size="icon"
                                aria-label="Enviar mensagem"
                                className="w-12 h-12 rounded-full bg-[#101b0d] hover:bg-black text-white transition-all shrink-0 shadow-md active:scale-95"
                                onClick={() => void handleSendMessage(inputValue)}
                            >
                                <Send size={19} />
                            </Button>
                        </div>
                    </motion.div>
                </>
            )}
        </AnimatePresence>
    );

    if (typeof document === 'undefined') {
        return drawerContent;
    }

    return createPortal(drawerContent, document.body);
}
