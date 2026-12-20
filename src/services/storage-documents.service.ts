import { supabase } from '../lib/supabase';
import { extractStoragePathFromDocumentUrl } from './fleet-core';

export function isPdfDocumentPath(urlOrPath: string | null | undefined): boolean {
    if (!urlOrPath) return false;
    const clean = urlOrPath.split('?')[0].trim().toLowerCase();
    return clean.endsWith('.pdf');
}

/**
 * Generates a short-lived signed URL for private KYC objects inside the `documents` bucket,
 * preserving fallback compatibility ONLY for genuine external non-storage HTTPS links.
 */
export async function getSignedStorageDocumentUrl(urlOrPath: string | null | undefined): Promise<string | null> {
    if (!urlOrPath) return null;
    const trimmed = urlOrPath.trim();
    if (!trimmed) return null;

    const storagePath = extractStoragePathFromDocumentUrl(trimmed);
    if (!storagePath) {
        return trimmed.startsWith('http://') || trimmed.startsWith('https://') ? trimmed : null;
    }

    const { data, error } = await supabase.storage
        .from('documents')
        .createSignedUrl(storagePath, 300);

    if (!error && data?.signedUrl) {
        return data.signedUrl;
    }

    return null;
}
