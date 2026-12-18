import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
    X,
    Phone,
    ShieldAlert,
    MessageCircle,
    MessageSquare,
    MapPin,
    CheckCircle2,
    Send,
    UserPlus,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { loadUserEmergencyContacts, saveUserEmergencyContacts } from '../../services/emergency-contacts.service';
import type { EmergencyContact, TripDetails } from '../../types/trip';

interface EmergencySosModalProps {
    isOpen: boolean;
    onClose: () => void;
    trip?: TripDetails | null;
    userRole: 'PASSENGER' | 'DRIVER';
    currentCoords?: { lat: number; lng: number } | null;
    counterpartInfo?: string | null;
}

function buildEmergencyWhatsAppUrl(phone: string, text: string): string {
    const digits = phone.replace(/[^0-9]/g, '');
    const withCountry = digits.startsWith('258') ? digits : (digits.length === 9 ? `258${digits}` : digits);
    return `https://wa.me/${withCountry}?text=${encodeURIComponent(text)}`;
}

function buildEmergencySmsUrl(phone: string, text: string): string {
    return `sms:${phone}?body=${encodeURIComponent(text)}`;
}

export function EmergencySosModal({
    isOpen,
    onClose,
    trip,
    userRole,
    currentCoords,
    counterpartInfo,
}: EmergencySosModalProps) {
    const [contacts, setContacts] = useState<EmergencyContact[]>([]);
    const [userId, setUserId] = useState<string | null>(null);
    const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(currentCoords ?? null);
    const [sendingAlert, setSendingAlert] = useState(false);
    const [alertSent, setAlertSent] = useState(false);
    const [alertError, setAlertError] = useState<string | null>(null);

    const [quickAddOpen, setQuickAddOpen] = useState(false);
    const [quickName, setQuickName] = useState('');
    const [quickPhone, setQuickPhone] = useState('');

    useEffect(() => {
        if (currentCoords) {
            setGpsCoords(currentCoords);
        }
    }, [currentCoords]);

    useEffect(() => {
        if (!isOpen) return;
        let isCurrent = true;
        setAlertSent(false);
        setAlertError(null);

        void (async () => {
            const { data: { user } } = await supabase.auth.getUser();
            if (!isCurrent || !user) return;
            setUserId(user.id);
            const loaded = await loadUserEmergencyContacts(user.id);
            if (isCurrent) setContacts(loaded);
        })();

        if (!currentCoords && typeof navigator !== 'undefined' && navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(
                (pos) => {
                    if (isCurrent) {
                        setGpsCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
                    }
                },
                () => {},
                { enableHighAccuracy: true, timeout: 4000 }
            );
        }

        return () => {
            isCurrent = false;
        };
    }, [isOpen, currentCoords]);

    const buildSosMessage = () => {
        const mapsUrl = gpsCoords
            ? `https://maps.google.com/?q=${gpsCoords.lat.toFixed(6)},${gpsCoords.lng.toFixed(6)}`
            : 'Localização GPS em atualização';
        const routePart = trip
            ? `Viagem eLift (${trip.origin.split(',')[0]} -> ${trip.destination.split(',')[0]}).`
            : 'Em deslocação no eLift.';
        const extra = counterpartInfo ? ` Detalhes: ${counterpartInfo}.` : '';
        return `ALERTA SOS eLift: Preciso de ajuda urgente. ${routePart}${extra} Localização actual: ${mapsUrl}`;
    };

    const handleTriggerDatabaseAlert = async () => {
        if (sendingAlert) return;
        setSendingAlert(true);
        setAlertError(null);
        try {
            const uid = userId || (await supabase.auth.getUser()).data.user?.id;
            if (!uid) throw new Error('Sessão não encontrada.');

            const { error } = await supabase.from('safety_alerts').insert({
                trip_id: trip?.id ?? null,
                user_id: uid,
                user_role: userRole,
                lat: gpsCoords?.lat ?? null,
                lng: gpsCoords?.lng ?? null,
                contacts_snapshot: contacts,
                notes: buildSosMessage(),
                status: 'OPEN',
            });

            if (error && error.code !== '42P01' && error.code !== 'PGRST205') {
                throw error;
            }
            setAlertSent(true);
        } catch (err) {
            console.error('SOS alert failed:', err);
            setAlertError('Não foi possível registar na central agora. Use os botões de chamada ou WhatsApp abaixo.');
        } finally {
            setSendingAlert(false);
        }
    };

    const handleQuickAddContact = async () => {
        if (!userId || !quickName.trim() || quickPhone.trim().length < 7) return;
        const next: EmergencyContact[] = [
            ...contacts,
            { id: `${Date.now()}`, name: quickName.trim(), phone: quickPhone.trim() },
        ].slice(0, 3);
        try {
            await saveUserEmergencyContacts(userId, next);
            setContacts(next);
            setQuickName('');
            setQuickPhone('');
            setQuickAddOpen(false);
        } catch {
            setAlertError('Não foi possível guardar o contacto agora.');
        }
    };

    const messageText = buildSosMessage();

    const modalNode = (
        <AnimatePresence>
            {isOpen && (
                <>
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onClick={onClose}
                        className="fixed inset-0 bg-black/55 backdrop-blur-sm z-[2140]"
                    />
                    <motion.div
                        initial={{ y: '100%' }}
                        animate={{ y: 0 }}
                        exit={{ y: '100%' }}
                        transition={{ type: 'spring', damping: 28, stiffness: 280 }}
                        className="fixed bottom-0 left-0 right-0 md:max-w-lg md:mx-auto md:bottom-6 bg-white rounded-t-[2rem] md:rounded-3xl z-[2150] max-h-[90dvh] flex flex-col shadow-2xl overflow-hidden"
                    >
                        <div className="px-5 pt-4 pb-3 border-b border-gray-100 flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <div className="w-10 h-10 rounded-full bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                                    <ShieldAlert size={20} />
                                </div>
                                <div>
                                    <h2 className="font-black text-base text-[#101b0d]">Central SOS em Viagem</h2>
                                    <p className="text-[11px] text-gray-500 flex items-center gap-1">
                                        <MapPin size={11} className="text-[#0a9e52]" />
                                        {gpsCoords
                                            ? `${gpsCoords.lat.toFixed(4)}, ${gpsCoords.lng.toFixed(4)}`
                                            : 'A obter localização GPS...'}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={onClose}
                                aria-label="Fechar SOS"
                                className="w-9 h-9 rounded-full bg-[#f7f8f6] flex items-center justify-center text-gray-500 hover:text-black"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <div className="flex-1 overflow-y-auto p-5 pb-[max(20px,env(safe-area-inset-bottom))] space-y-4">
                            <a
                                href="tel:112"
                                className="w-full h-14 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-black text-base shadow-lg shadow-red-600/20 flex items-center justify-center gap-2.5 active:scale-[0.99] transition-all"
                            >
                                <Phone size={20} />
                                Ligar Emergência (112)
                            </a>

                            <button
                                type="button"
                                disabled={sendingAlert || alertSent}
                                onClick={() => void handleTriggerDatabaseAlert()}
                                className={`w-full h-12 rounded-2xl font-extrabold text-sm flex items-center justify-center gap-2 border transition-all ${
                                    alertSent
                                        ? 'bg-[#10d772]/15 border-[#10d772] text-[#0a9e52]'
                                        : 'bg-[#101b0d] hover:bg-black text-white border-[#101b0d]'
                                }`}
                            >
                                {alertSent ? <CheckCircle2 size={17} /> : <Send size={16} />}
                                {alertSent
                                    ? 'Alerta registado na Central eLift'
                                    : sendingAlert
                                        ? 'A enviar alerta de segurança...'
                                        : 'Enviar Alerta à Central eLift'}
                            </button>

                            {alertError && (
                                <p role="alert" className="text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                                    {alertError}
                                </p>
                            )}

                            <div className="space-y-2 pt-1">
                                <div className="flex items-center justify-between">
                                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-gray-500">
                                        Contactos de Emergência ({contacts.length}/3)
                                    </h3>
                                    {contacts.length < 3 && !quickAddOpen && (
                                        <button
                                            type="button"
                                            onClick={() => setQuickAddOpen(true)}
                                            className="text-xs font-bold text-[#0a9e52] flex items-center gap-1"
                                        >
                                            <UserPlus size={13} />
                                            Adicionar
                                        </button>
                                    )}
                                </div>

                                {quickAddOpen && (
                                    <div className="rounded-2xl bg-[#f7f8f6] border border-gray-200 p-3 space-y-2">
                                        <input
                                            type="text"
                                            placeholder="Nome do contacto"
                                            value={quickName}
                                            onChange={(e) => setQuickName(e.target.value)}
                                            className="w-full h-9 rounded-xl bg-white border border-gray-200 px-3 text-xs font-semibold"
                                        />
                                        <div className="flex gap-2">
                                            <input
                                                type="tel"
                                                placeholder="Telefone (+258...)"
                                                value={quickPhone}
                                                onChange={(e) => setQuickPhone(e.target.value)}
                                                className="flex-1 h-9 rounded-xl bg-white border border-gray-200 px-3 text-xs font-semibold"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => void handleQuickAddContact()}
                                                className="h-9 px-3 rounded-xl bg-[#101b0d] text-white text-xs font-bold"
                                            >
                                                Guardar
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {contacts.length === 0 ? (
                                    <p className="text-xs text-gray-500 bg-[#f7f8f6] rounded-2xl p-3.5 border border-gray-200/70">
                                        Ainda não configurou contactos de emergência. Adicione até 3 números de confiança no seu Perfil ou acima para partilhar localização via WhatsApp/SMS com 1 toque.
                                    </p>
                                ) : (
                                    <div className="space-y-2">
                                        {contacts.map((contact) => (
                                            <div
                                                key={contact.id}
                                                className="rounded-2xl bg-[#f7f8f6] border border-gray-200/80 p-3 flex items-center justify-between gap-2"
                                            >
                                                <div className="min-w-0">
                                                    <p className="text-xs font-extrabold text-[#101b0d] truncate">{contact.name}</p>
                                                    <p className="text-[11px] font-semibold text-gray-500">{contact.phone}</p>
                                                </div>
                                                <div className="flex items-center gap-1.5 shrink-0">
                                                    <a
                                                        href={`tel:${contact.phone}`}
                                                        aria-label={`Ligar para ${contact.name}`}
                                                        className="w-9 h-9 rounded-xl bg-white border border-gray-200 text-[#101b0d] flex items-center justify-center"
                                                    >
                                                        <Phone size={15} />
                                                    </a>
                                                    <a
                                                        href={buildEmergencySmsUrl(contact.phone, messageText)}
                                                        aria-label={`Enviar SMS com localização para ${contact.name}`}
                                                        className="w-9 h-9 rounded-xl bg-white border border-gray-200 text-[#101b0d] flex items-center justify-center"
                                                    >
                                                        <MessageSquare size={15} />
                                                    </a>
                                                    <a
                                                        href={buildEmergencyWhatsAppUrl(contact.phone, messageText)}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="h-9 px-3 rounded-xl bg-[#10d772] text-[#101b0d] font-extrabold text-xs flex items-center gap-1"
                                                    >
                                                        <MessageCircle size={14} />
                                                        WhatsApp
                                                    </a>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    </motion.div>
                </>
            )}
        </AnimatePresence>
    );

    if (typeof document === 'undefined') return modalNode;
    return createPortal(modalNode, document.body);
}
