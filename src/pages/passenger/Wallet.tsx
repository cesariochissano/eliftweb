import { useEffect, useState } from 'react';
import { ArrowLeft, AlertCircle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { BalanceCard } from '../../components/wallet/BalanceCard';
import { TransactionList } from '../../components/wallet/TransactionList';
import { PaymentModal } from '../../components/payment/PaymentModal';
import { PaymentMethodsList } from '../../components/wallet/PaymentMethodsList';
import { useWalletStore } from '../../stores/useWalletStore';
import { supabase } from '../../lib/supabase';
import { PassengerBottomNav } from '../../components/navigation/PassengerBottomNav';

const WalletPage = () => {
    const navigate = useNavigate();
    const { wallet, transactions, fetchWallet, isLoading, error } = useWalletStore();

    const [isTopUpOpen, setIsTopUpOpen] = useState(false);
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

    return (
        <div className="min-h-dvh bg-gray-50 flex flex-col relative">
            {/* Header */}
            <div className="bg-white sticky top-0 z-20 px-4 pt-header-safe pb-3.5 shadow-sm">
                <div className="flex items-center gap-4 h-12">
                    <button
                        type="button"
                        onClick={() => navigate(-1)}
                        aria-label="Voltar"
                        className="w-10 h-10 rounded-full bg-gray-50 flex items-center justify-center hover:bg-gray-100 active:scale-95 transition-all text-gray-700"
                    >
                        <ArrowLeft size={24} />
                    </button>
                    <h1 className="text-xl font-bold text-gray-900">Carteira & Pagamentos</h1>
                </div>
            </div>

            {/* Content */}
            <div className="flex-1 px-4 pt-5 pb-nav-safe overflow-y-auto">
                <div className="max-w-md mx-auto space-y-8">
                    {error && (
                        <div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 flex items-start gap-2.5">
                            <AlertCircle size={18} className="shrink-0 mt-0.5" />
                            <span>Não foi possível sincronizar o saldo da carteira ({error}).</span>
                        </div>
                    )}

                    {/* Balance Section */}
                    <div className="relative z-10">
                        <BalanceCard
                            balance={wallet?.balance || 0}
                            isLoading={isLoading && !wallet}
                            onTopUpClick={() => setIsTopUpOpen(true)}
                        />
                    </div>

                    {/* Payment Methods Section */}
                    <PaymentMethodsList
                        savedCards={savedCards}
                        defaultMethod={defaultMethod}
                        balance={wallet?.balance || 0}
                        onSelectDefault={handleSetDefault}
                        onDeleteCard={handleDeleteCard}
                        onAddCard={() => navigate('/passenger/payment/add-card')}
                    />

                    {/* Transactions Section */}
                    <div className="bg-white rounded-[2rem] p-6 shadow-xl shadow-gray-200/50 min-h-[320px]">
                        <TransactionList
                            transactions={transactions}
                            isLoading={isLoading && transactions.length === 0}
                        />
                    </div>
                </div>
            </div>

            {/* Modals */}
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

            <PassengerBottomNav />
        </div>
    );
};
export default WalletPage;
