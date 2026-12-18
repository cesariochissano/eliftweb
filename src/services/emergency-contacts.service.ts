import { supabase } from '../lib/supabase';
import type { EmergencyContact } from '../types/trip';

export const MAX_EMERGENCY_CONTACTS = 3;
const STORAGE_KEY_PREFIX = 'elift_emergency_contacts_';

export function normalizeEmergencyContacts(raw: unknown): EmergencyContact[] {
    if (!Array.isArray(raw)) return [];
    const normalized: EmergencyContact[] = [];
    for (const item of raw) {
        if (!item || typeof item !== 'object') continue;
        const record = item as Record<string, unknown>;
        const name = typeof record.name === 'string' ? record.name.trim() : '';
        const phone = typeof record.phone === 'string' ? record.phone.trim() : '';
        if (!name || !phone) continue;
        normalized.push({
            id: typeof record.id === 'string' && record.id ? record.id : `${normalized.length + 1}-${phone}`,
            name,
            phone,
            relationship: typeof record.relationship === 'string' ? record.relationship.trim() : undefined,
        });
        if (normalized.length >= MAX_EMERGENCY_CONTACTS) break;
    }
    return normalized;
}

export async function loadUserEmergencyContacts(userId: string): Promise<EmergencyContact[]> {
    const localKey = `${STORAGE_KEY_PREFIX}${userId}`;
    let localContacts: EmergencyContact[] = [];
    try {
        const stored = localStorage.getItem(localKey);
        if (stored) localContacts = normalizeEmergencyContacts(JSON.parse(stored));
    } catch {
        // Ignore storage read failure
    }

    const { data, error } = await supabase
        .from('profiles')
        .select('emergency_contacts')
        .eq('id', userId)
        .maybeSingle();

    if (!error && data) {
        const dbContacts = normalizeEmergencyContacts(data.emergency_contacts);
        if (dbContacts.length > 0 || localContacts.length === 0) {
            try {
                localStorage.setItem(localKey, JSON.stringify(dbContacts));
            } catch {
                // Ignore quota failures
            }
            return dbContacts;
        }
    }

    return localContacts;
}

export async function saveUserEmergencyContacts(userId: string, contacts: EmergencyContact[]): Promise<void> {
    const clean = normalizeEmergencyContacts(contacts);
    const localKey = `${STORAGE_KEY_PREFIX}${userId}`;
    try {
        localStorage.setItem(localKey, JSON.stringify(clean));
    } catch {
        // Ignore storage error
    }

    const { error } = await supabase
        .from('profiles')
        .update({ emergency_contacts: clean })
        .eq('id', userId);

    if (error && error.code !== '42703' && error.code !== 'PGRST204') {
        throw error;
    }
}
