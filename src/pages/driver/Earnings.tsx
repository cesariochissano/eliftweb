import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/button';
import { DriverEarningsPanel } from '../../components/driver/DriverEarningsPanel';

export default function DriverEarnings() {
    const navigate = useNavigate();

    return (
        <div className="min-h-dvh bg-[#f7f8f6] flex flex-col font-sans">
            <header className="bg-white px-4 pb-3.5 pt-header-safe border-b border-gray-200/80 flex items-center gap-3 sticky top-0 z-10">
                <Button variant="ghost" size="icon" onClick={() => navigate(-1)} aria-label="Voltar">
                    <ArrowLeft size={22} />
                </Button>
                <h1 className="text-lg font-extrabold text-[#101b0d]">Ganhos & Carteira</h1>
            </header>

            <main className="flex-1 p-4 pb-screen-safe max-w-xl w-full mx-auto">
                <DriverEarningsPanel />
            </main>
        </div>
    );
}
