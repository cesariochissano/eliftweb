import { supabase } from '../lib/supabase';
import { formatSupabaseError } from './trip-dispatch-core';

export type AppNotificationCategory =
    | 'SYSTEM'
    | 'TRIP'
    | 'SUPPORT'
    | 'FLEET'
    | 'DOCUMENTS'
    | 'SAFETY'
    | 'PROMO';

export interface AppNotificationItem {
    id: string;
    user_id: string;
    title: string;
    body: string;
    category: AppNotificationCategory;
    action_url: string | null;
    is_read: boolean;
    metadata: Record<string, unknown>;
    created_at: string;
}

export const NotificationsCenterService = {
    async listMine(limit = 50): Promise<AppNotificationItem[]> {
        const {
            data: { user },
        } = await supabase.auth.getUser();
        if (!user) return [];

        const { data, error } = await supabase
            .from('notifications')
            .select('*')
            .eq('user_id', user.id)
            .order('created_at', { ascending: false })
            .limit(limit);

        if (error) {
            throw new Error(formatSupabaseError(error, 'Não foi possível carregar as notificações.'));
        }

        return (data ?? []) as AppNotificationItem[];
    },

    async countUnread(): Promise<number> {
        const {
            data: { user },
        } = await supabase.auth.getUser();
        if (!user) return 0;

        const { count, error } = await supabase
            .from('notifications')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', user.id)
            .eq('is_read', false);

        if (error) return 0;
        return typeof count === 'number' ? count : 0;
    },

    async markAsRead(id: string): Promise<void> {
        const { error } = await supabase
            .from('notifications')
            .update({ is_read: true })
            .eq('id', id);

        if (error) {
            throw new Error(formatSupabaseError(error, 'Não foi possível marcar a notificação como lida.'));
        }
    },

    async markAllAsRead(): Promise<void> {
        const {
            data: { user },
        } = await supabase.auth.getUser();
        if (!user) return;

        const { error } = await supabase
            .from('notifications')
            .update({ is_read: true })
            .eq('user_id', user.id)
            .eq('is_read', false);

        if (error) {
            throw new Error(formatSupabaseError(error, 'Não foi possível marcar todas como lidas.'));
        }
    },

    async deleteOne(id: string): Promise<void> {
        const { error } = await supabase
            .from('notifications')
            .delete()
            .eq('id', id);

        if (error) {
            throw new Error(formatSupabaseError(error, 'Não foi possível remover a notificação.'));
        }
    },
};
