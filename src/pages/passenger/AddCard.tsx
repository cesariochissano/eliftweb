import { AlertTriangle, ChevronLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/button';

export default function AddCard() {
    const navigate = useNavigate();

    return (
        <main className="min-h-dvh bg-white font-sans pb-screen-safe">
            <header className="sticky top-0 flex items-center justify-between bg-white px-4 pt-header-safe pb-3.5 shadow-sm z-10">
                <button
                    onClick={() => navigate(-1)}
                    aria-label="Voltar"
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-50 text-black"
                >
                    <ChevronLeft size={24} />
                </button>
                <h1 className="text-lg font-extrabold text-[#101b0d]">Adicionar cartão</h1>
                <div className="w-10" aria-hidden="true" />
            </header>

            <section className="mx-auto mt-10 max-w-md px-6" role="status">
                <div className="rounded-3xl border border-amber-200 bg-amber-50 p-6">
                    <div className="mb-4 flex items-center gap-3 text-amber-800">
                        <AlertTriangle aria-hidden="true" />
                        <h2 className="text-lg font-bold">Cartões temporariamente indisponíveis</h2>
                    </div>
                    <p className="mb-6 text-sm leading-relaxed text-amber-900">
                        O eLift ainda não está integrado com um processador de pagamentos tokenizado.
                        Por segurança, não introduza nem guarde aqui o número, validade ou CVV do cartão.
                    </p>
                    <Button className="w-full" onClick={() => navigate(-1)}>Voltar</Button>
                </div>
            </section>
        </main>
    );
}
