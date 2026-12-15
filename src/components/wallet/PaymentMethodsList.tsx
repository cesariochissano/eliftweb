import { Wallet, Banknote, Smartphone, Plus } from 'lucide-react';
import { Button } from '../../components/ui/button';

interface PaymentMethod {
    id: string;
    type: string;
    number: string;
    expiry: string;
}

interface PaymentMethodsListProps {
    savedCards: PaymentMethod[];
    defaultMethod: string;
    balance: number;
    onSelectDefault: (method: string) => void;
    onDeleteCard: (id: string) => void;
    onAddCard: () => void;
}

export const PaymentMethodsList = ({
    defaultMethod,
    balance,
    onSelectDefault,
    onAddCard
}: PaymentMethodsListProps) => {
    return (
        <div>
            <h2 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-3 px-2">Métodos de Pagamento</h2>
            <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-50 shadow-sm overflow-hidden">
                {/* Cash - Active MVP payment method */}
                <button
                    type="button"
                    onClick={() => onSelectDefault('CASH')}
                    className="w-full flex items-center gap-4 p-4 hover:bg-gray-50 transition-colors text-left relative"
                >
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center ${defaultMethod === 'CASH' ? 'bg-[#3ae012]/10 text-[#3ae012]' : 'bg-gray-50 text-gray-400'}`}>
                        <Banknote size={20} />
                    </div>
                    <div className="flex-1">
                        <div className="flex items-center gap-2">
                            <p className="font-bold text-black">Dinheiro</p>
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-green-100 text-green-700">
                                Ativo
                            </span>
                        </div>
                        <p className="text-xs text-gray-400">Pagar diretamente ao motorista</p>
                    </div>
                    {defaultMethod === 'CASH' && (
                        <div className="w-4 h-4 rounded-full border-[3px] border-[#3ae012]" />
                    )}
                </button>

                {/* LiftCard (Wallet) - Unavailable until server settlement */}
                <div
                    aria-disabled="true"
                    className="flex items-center gap-4 p-4 bg-gray-50/60 opacity-65 cursor-not-allowed relative"
                >
                    <div className="w-10 h-10 rounded-full flex items-center justify-center bg-gray-100 text-gray-400">
                        <Wallet size={20} />
                    </div>
                    <div className="flex-1">
                        <div className="flex items-center gap-2">
                            <p className="font-bold text-gray-700">LiftCard</p>
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                                Em breve
                            </span>
                        </div>
                        <p className="text-xs text-gray-400">
                            Saldo: {balance.toLocaleString('pt-MZ', { minimumFractionDigits: 2 })} MT
                        </p>
                    </div>
                </div>

                {/* M-Pesa / eMola - Unavailable until server callback */}
                <div
                    aria-disabled="true"
                    className="flex items-center gap-4 p-4 bg-gray-50/60 opacity-65 cursor-not-allowed relative"
                >
                    <div className="w-10 h-10 rounded-full flex items-center justify-center bg-gray-100 text-gray-400">
                        <Smartphone size={20} />
                    </div>
                    <div className="flex-1">
                        <div className="flex items-center gap-2">
                            <p className="font-bold text-gray-700">M-Pesa / eMola</p>
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                                Em breve
                            </span>
                        </div>
                        <p className="text-xs text-gray-400">Ativação pendente de integração segura</p>
                    </div>
                </div>
            </div>

            <Button
                variant="outline"
                className="w-full mt-4 h-12 rounded-xl font-bold border-dashed border-2 text-gray-500 hover:text-gray-700"
                onClick={onAddCard}
            >
                <Plus size={18} className="mr-2" /> Cartões (Em breve)
            </Button>
        </div>
    );
};
