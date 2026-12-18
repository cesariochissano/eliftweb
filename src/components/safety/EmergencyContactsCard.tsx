import { useState, useEffect } from 'react';
import { ShieldAlert, Plus, Trash2, Phone, UserPlus } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import {
    MAX_EMERGENCY_CONTACTS,
    loadUserEmergencyContacts,
    saveUserEmergencyContacts,
} from '../../services/emergency-contacts.service';
import type { EmergencyContact } from '../../types/trip';

interface EmergencyContactsCardProps {
    userId?: string | null;
    compact?: boolean;
}

export function EmergencyContactsCard({ userId: propUserId, compact = false }: EmergencyContactsCardProps) {
    const [resolvedUserId, setResolvedUserId] = useState<string | null>(propUserId ?? null);
    const [contacts, setContacts] = useState<EmergencyContact[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [isAdding, setIsAdding] = useState(false);
    const [name, setName] = useState('');
    const [phone, setPhone] = useState('');
    const [relationship, setRelationship] = useState('');
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

    useEffect(() => {
        let isCurrent = true;
        const init = async () => {
            setLoading(true);
            try {
                let uid = propUserId ?? null;
                if (!uid) {
                    const { data: { user } } = await supabase.auth.getUser();
                    uid = user?.id ?? null;
                }
                if (!isCurrent || !uid) return;
                setResolvedUserId(uid);
                const list = await loadUserEmergencyContacts(uid);
                if (isCurrent) setContacts(list);
            } finally {
                if (isCurrent) setLoading(false);
            }
        };
        void init();
        return () => {
            isCurrent = false;
        };
    }, [propUserId]);

    const handleAdd = async () => {
        if (!resolvedUserId) return;
        const cleanName = name.trim();
        const cleanPhone = phone.trim();
        if (!cleanName || cleanPhone.length < 7) {
            setFeedback({ type: 'error', text: 'Indique nome e número válido (mín. 7 dígitos).' });
            return;
        }
        if (contacts.length >= MAX_EMERGENCY_CONTACTS) {
            setFeedback({ type: 'error', text: 'Máximo de 3 contactos de emergência atingido.' });
            return;
        }

        setSaving(true);
        setFeedback(null);
        const nextContacts: EmergencyContact[] = [
            ...contacts,
            {
                id: `${Date.now()}`,
                name: cleanName,
                phone: cleanPhone,
                relationship: relationship.trim() || undefined,
            },
        ];

        try {
            await saveUserEmergencyContacts(resolvedUserId, nextContacts);
            setContacts(nextContacts);
            setName('');
            setPhone('');
            setRelationship('');
            setIsAdding(false);
            setFeedback({ type: 'ok', text: 'Contacto de emergência guardado.' });
        } catch {
            setFeedback({ type: 'error', text: 'Não foi possível guardar o contacto.' });
        } finally {
            setSaving(false);
        }
    };

    const handleRemove = async (contactId: string) => {
        if (!resolvedUserId) return;
        setSaving(true);
        setFeedback(null);
        const nextContacts = contacts.filter((c) => c.id !== contactId);
        try {
            await saveUserEmergencyContacts(resolvedUserId, nextContacts);
            setContacts(nextContacts);
        } catch {
            setFeedback({ type: 'error', text: 'Não foi possível remover o contacto.' });
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className={`rounded-3xl bg-white border border-gray-200/80 shadow-sm ${compact ? 'p-4' : 'p-5'} space-y-3`}>
            <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                        <ShieldAlert size={18} />
                    </div>
                    <div className="min-w-0">
                        <h3 className="text-sm font-extrabold text-[#101b0d]">Contactos de Emergência</h3>
                        <p className="text-[11px] text-gray-500">
                            Até {MAX_EMERGENCY_CONTACTS} pessoas para alertas SOS com GPS em viagem
                        </p>
                    </div>
                </div>
                {contacts.length < MAX_EMERGENCY_CONTACTS && !isAdding && (
                    <button
                        type="button"
                        onClick={() => {
                            setIsAdding(true);
                            setFeedback(null);
                        }}
                        className="shrink-0 h-8 px-3 rounded-full bg-[#101b0d] text-white text-xs font-bold flex items-center gap-1 hover:bg-black"
                    >
                        <Plus size={13} />
                        Adicionar
                    </button>
                )}
            </div>

            {feedback && (
                <p className={`text-xs font-semibold px-3 py-2 rounded-xl ${feedback.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600'}`}>
                    {feedback.text}
                </p>
            )}

            {loading ? (
                <p className="text-xs text-gray-400 py-1">A carregar contactos...</p>
            ) : contacts.length === 0 && !isAdding ? (
                <button
                    type="button"
                    onClick={() => setIsAdding(true)}
                    className="w-full rounded-2xl border border-dashed border-gray-300 bg-[#f7f8f6] px-4 py-3 text-xs font-bold text-gray-600 flex items-center justify-center gap-2 hover:border-[#10d772]"
                >
                    <UserPlus size={15} className="text-[#0a9e52]" />
                    Adicionar contacto de confiança ({contacts.length}/{MAX_EMERGENCY_CONTACTS})
                </button>
            ) : (
                <div className="space-y-2">
                    {contacts.map((contact) => (
                        <div
                            key={contact.id}
                            className="flex items-center justify-between gap-2 rounded-2xl bg-[#f7f8f6] border border-gray-200/70 px-3.5 py-2.5"
                        >
                            <div className="min-w-0">
                                <p className="text-xs font-extrabold text-[#101b0d] truncate">
                                    {contact.name}
                                    {contact.relationship ? (
                                        <span className="ml-1.5 text-[10px] font-semibold text-gray-500">
                                            · {contact.relationship}
                                        </span>
                                    ) : null}
                                </p>
                                <p className="text-[11px] font-semibold text-gray-600 flex items-center gap-1 mt-0.5">
                                    <Phone size={11} className="text-[#0a9e52]" />
                                    {contact.phone}
                                </p>
                            </div>
                            <button
                                type="button"
                                disabled={saving}
                                onClick={() => void handleRemove(contact.id)}
                                aria-label={`Remover ${contact.name}`}
                                className="w-8 h-8 rounded-full text-gray-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center shrink-0"
                            >
                                <Trash2 size={14} />
                            </button>
                        </div>
                    ))}
                </div>
            )}

            {isAdding && (
                <div className="rounded-2xl bg-[#f7f8f6] border border-gray-200/80 p-3 space-y-2">
                    <input
                        type="text"
                        placeholder="Nome completo (ex: Maria Silva)"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="w-full h-10 rounded-xl bg-white border border-gray-200 px-3 text-xs font-semibold outline-none focus:border-[#10d772]"
                    />
                    <div className="grid grid-cols-2 gap-2">
                        <input
                            type="tel"
                            placeholder="+258 84 000 0000"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            className="h-10 rounded-xl bg-white border border-gray-200 px-3 text-xs font-semibold outline-none focus:border-[#10d772]"
                        />
                        <input
                            type="text"
                            placeholder="Relação (opcional)"
                            value={relationship}
                            onChange={(e) => setRelationship(e.target.value)}
                            className="h-10 rounded-xl bg-white border border-gray-200 px-3 text-xs font-semibold outline-none focus:border-[#10d772]"
                        />
                    </div>
                    <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                            type="button"
                            onClick={() => {
                                setIsAdding(false);
                                setFeedback(null);
                            }}
                            className="h-9 px-3 rounded-xl text-xs font-bold text-gray-500 hover:bg-gray-200/60"
                        >
                            Cancelar
                        </button>
                        <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleAdd()}
                            className="h-9 px-4 rounded-xl bg-[#101b0d] text-white text-xs font-bold disabled:opacity-60"
                        >
                            {saving ? 'A guardar...' : 'Guardar contacto'}
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
