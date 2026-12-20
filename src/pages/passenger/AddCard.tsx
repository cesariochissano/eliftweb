import { AlertTriangle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/button';
import { MobilePageShell } from '../../components/navigation/MobilePageShell';

export default function AddCard() {
    const navigate = useNavigate();

    return (
        <MobilePageShell title="Adicionar cartão" maxWidthClass="max-w-md">
            <section className="mt-4" role="status">
                <div className="rounded-3xl border border-amber-200 bg-amber-50 p-6">
                    <div className="mb-4 flex items-center gap-3 text-amber-800">
                        <AlertTriangle aria-hidden="true" />
                        <h2 className="text-lg font-bold">Cartões temporariamente indisponíveis</h2>
                    </div>
                    <p className="mb-6 text-sm leading-relaxed text-amber-900">
                        O eLift ainda não está integrado com um processador de pagamentos tokenizado.
                        Por segurança, não introduza nem guarde aqui o número, validade ou CVV do cartão.
                    </p>
                    <Button className="w-full rounded-full bg-[#101b0d] hover:bg-black text-white font-bold h-12" onClick={() => navigate(-1)}>
                        Voltar
                    </Button>
                </div>
            </section>
        </MobilePageShell>
    );
}
