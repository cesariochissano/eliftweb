import { supabase } from '../lib/supabase';
import type { Wallet, Transaction } from '../types/wallet';

export const WalletService = {
    /**
     * Read passenger wallet safely from passenger_wallets without client-side mutations.
     */
    async getMyWallet(): Promise<Wallet | null> {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return null;

        let { data, error } = await supabase
            .from('passenger_wallets')
            .select('*')
            .eq('passenger_id', user.id)
            .maybeSingle();

        if (error && /passenger_id|column/i.test(error.message || '')) {
            const fallback = await supabase
                .from('passenger_wallets')
                .select('*')
                .eq('user_id', user.id)
                .maybeSingle();
            data = fallback.data;
            error = fallback.error;
        }

        if (error) throw error;

        if (!data) {
            return {
                id: '',
                user_id: user.id,
                balance: 0,
                currency: 'MZN',
                status: 'active',
                updated_at: new Date().toISOString()
            };
        }

        return {
            id: data.id,
            user_id: data.passenger_id || data.user_id || user.id,
            balance: Number(data.balance || 0),
            currency: data.currency || 'MZN',
            status: data.status === 'frozen' ? 'frozen' : 'active',
            updated_at: data.updated_at || data.created_at || new Date().toISOString()
        };
    },

    /**
     * Get recent transactions safely (handles legacy schema differences gracefully).
     */
    async getTransactions(walletId: string, limit = 20): Promise<Transaction[]> {
        if (!walletId) return [];

        const { data, error } = await supabase
            .from('transactions')
            .select('*')
            .eq('wallet_id', walletId)
            .order('created_at', { ascending: false })
            .limit(limit);

        if (error) {
            if (/wallet_id|column/i.test(error.message || '')) {
                return [];
            }
            throw error;
        }
        return data || [];
    },

    /**
     * Watch for Passenger Wallet Changes (Realtime)
     */
    subscribeToWallet(userId: string, callback: (payload: any) => void) {
        return supabase
            .channel('wallet-changes')
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'passenger_wallets', filter: `passenger_id=eq.${userId}` },
                callback
            )
            .subscribe();
    }
};
