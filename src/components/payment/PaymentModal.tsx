import { AlertTriangle } from 'lucide-react';
import { Button } from '../ui/button';

interface PaymentModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSuccess: (amount: number) => void;
    userId: string;
    userType: 'DRIVER' | 'PASSENGER';
    initialAmount?: string;
}

/**
 * Wallet top-ups remain unavailable until a payment provider verifies payment
 * on the server. Never credit a wallet from a client-side success response.
 */
export function PaymentModal({ isOpen, onClose }: PaymentModalProps) {
    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
            <section
                role="dialog"
                aria-modal="true"
                aria-labelledby="payment-unavailable-title"
                className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl"
            >
                <div className="mb-4 flex items-center gap-3 text-amber-700">
                    <AlertTriangle aria-hidden="true" />
                    <h2 id="payment-unavailable-title" className="text-xl font-bold text-gray-900">
                        Carregamentos temporariamente indisponíveis
                    </h2>
                </div>
                <p className="mb-6 text-sm leading-relaxed text-gray-600">
                    Os pagamentos só serão activados quando a confirmação do M-Pesa, eMola ou cartão
                    for validada no servidor. Nenhum valor foi cobrado nem adicionado à carteira.
                </p>
                <Button className="w-full" onClick={onClose}>
                    Fechar
                </Button>
            </section>
        </div>
    );
}
