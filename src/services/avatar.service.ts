import { supabase } from '../lib/supabase';
import { formatSupabaseError } from './trip-dispatch-core';
import type { AuthProfile } from '../stores/useAuthStore';

export interface UploadAvatarResult {
    avatarUrl: string;
    updatedProfile: AuthProfile | null;
}

/**
 * Uploads an adjusted 512x512 avatar into the public `avatars` bucket scoped under
 * the owner's `userId` folder and syncs `profiles.avatar_url` when requested.
 */
export async function uploadAdjustedProfileAvatar(params: {
    userId: string;
    blob: Blob;
    mimeType: string;
    ext: 'webp' | 'jpg';
    persistToProfile?: boolean;
}): Promise<UploadAvatarResult> {
    const filePath = `${params.userId}/avatar.${params.ext}`;

    const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(filePath, params.blob, {
            upsert: true,
            contentType: params.mimeType,
            cacheControl: '3600',
        });

    if (uploadError) {
        throw new Error(formatSupabaseError(uploadError, 'Erro ao enviar foto de perfil para o servidor.'));
    }

    const {
        data: { publicUrl },
    } = supabase.storage.from('avatars').getPublicUrl(filePath);
    const cacheBustedUrl = `${publicUrl}?v=${Date.now()}`;

    if (!params.persistToProfile) {
        return { avatarUrl: cacheBustedUrl, updatedProfile: null };
    }

    const { data: updated, error: updateError } = await supabase
        .from('profiles')
        .update({ avatar_url: cacheBustedUrl })
        .eq('id', params.userId)
        .select('*')
        .single();

    if (updateError) {
        throw new Error(formatSupabaseError(updateError, 'Foto carregada, mas não foi possível actualizar o perfil.'));
    }

    return {
        avatarUrl: cacheBustedUrl,
        updatedProfile: updated as AuthProfile,
    };
}
