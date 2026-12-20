import { useEffect, useState } from 'react';
import { AlertCircle, Eye, EyeOff, Plus, Wallet as WalletIcon } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { TransactionList } from '../../components/wallet/TransactionList';
import { PaymentModal } from '../../components/payment/PaymentModal';
import { PaymentMethodsList } from '../../components/wallet/PaymentMethodsList';
import { useWalletStore } from '../../stores/useWalletStore';
import { supabase } from '../../lib/supabase';
import { PassengerBottomNav } from '../../components/navigation/PassengerBottomNav';
import { MobilePageShell } from '../../components/navigation/MobilePageShell';

const WalletPage = () => {
    const navigate = useNavigate();
    const { wallet, transactions, fetchWallet, isLoading, error } = useWalletStore();

    const [isTopUpOpen, setIsTopUpOpen] = useState(false);
    const [isBalanceVisible, setIsBalanceVisible] = useState(true);
    const [userId, setUserId] = useState<string | null>(null);
    const [savedCards, setSavedCards] = useState<{ id: string; type: string; number: string; expiry: string }[]>([]);
    const [defaultMethod, setDefaultMethod] = useState('CASH');

    useEffect(() => {
        const init = async () => {
            const { data: { user } } = await supabase.auth.getUser();
            if (user) {
                setUserId(user.id);
                void fetchWallet();
            }

            // Ensure stale client card storage and unimplemented payment defaults are cleared.
            localStorage.removeItem('saved_cards');
            setSavedCards([]);
            localStorage.setItem('default_payment_method', 'CASH');
            setDefaultMethod('CASH');
        };
        void init();
    }, [fetchWallet]);

    const handleSetDefault = (method: string) => {
        if (method !== 'CASH') return;
        setDefaultMethod('CASH');
        localStorage.setItem('default_payment_method', 'CASH');
    };

    const handleDeleteCard = () => {
        localStorage.removeItem('saved_cards');
        setSavedCards([]);
    };

    const balanceValue = wallet?.balance || 0;

    const walletHero = (
        <div className="bg-white/5 border border-white/10 rounded-3xl px-4 py-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-gray-300">
                    <WalletIcon size={12} className="text-[#10d772]" />
                    <span>Lift Wallet · Saldo Disponível</span>
                </div>
                {isLoading && !wallet ? (
                    <div className="h-8 w-32 bg-white/10 animate-pulse rounded-lg mt-1" />
                ) : (
                    <div className="flex items-baseline gap-1 mt-0.5">
                        <span className="text-2xl sm:text-3xl font-black text-white tracking-tight tabular-nums-elift">
                            {isBalanceVisible ? balanceValue.toLocaleString('pt-MZ', { minimumFractionDigits: 2 }) : '••••••'}
                        </span>
                        <span className="text-xs font-extrabold text-[#10d772]">MT</span>
                    </div>
                )}
            </div>

            <button
                type="button"
                onClick={() => setIsTopUpOpen(true)}
                className="shrink-0 inline-flex items-center gap-1.5 bg-[#10d772] hover:bg-[#0ec266] text-[#101b0d] px-4 py-2.5 rounded-full text-xs font-extrabold shadow-sm active:scale-95 transition-all"
            >
                <Plus size={14} strokeWidth={3} />
                <span>Carregar</span>
            </button>
        </div>
    );

    return (
        <>
            <MobilePageShell
                title="Carteira & Pagamentos"
                rightAction={
                    <button
                        type="button"
                        onClick={() => setIsBalanceVisible((v) => !v)}
                        aria-label={isBalanceVisible ? 'Ocultar saldo' : 'Mostrar saldo'}
                        className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
                    >
                        {isBalanceVisible ? <Eye size={18} /> : <EyeOff size={18} />}
                    </button>
                }
                heroContent={walletHero}
                bottomNav={<PassengerBottomNav mode="contained" />}
            >
                <div className="space-y-6 pb-2">
                    {error && (
                        <div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 flex items-start gap-2.5">
                            <AlertCircle size={18} className="shrink-0 mt-0.5" />
                            <span>Não foi possível sincronizar o saldo da carteira ({error}).</span>
                        </div>
                    )}

                    <PaymentMethodsList
                        savedCards={savedCards}
                        defaultMethod={defaultMethod}
                        balance={balanceValue}
                        onSelectDefault={handleSetDefault}
                        onDeleteCard={handleDeleteCard}
                        onAddCard={() => navigate('/passenger/payment/add-card')}
                    />

                    <div className="bg-white rounded-3xl p-5 border border-gray-200/80 shadow-sm min-h-[260px]">
                        <TransactionList
                            transactions={transactions}
                            isLoading={isLoading && transactions.length === 0}
                        />
                    </div>
                </div>
            </MobilePageShell>

            {userId && (
                <PaymentModal
                    isOpen={isTopUpOpen}
                    onClose={() => setIsTopUpOpen(false)}
                    onSuccess={() => {
                        void fetchWallet();
                    }}
                    userId={userId}
                    userType="PASSENGER"
                />
            )}
        </>
    );
};
export default WalletPage;
