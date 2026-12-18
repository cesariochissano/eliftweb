import { useState, useEffect } from 'react';
import { ArrowLeft, Bell, Globe, Shield, ChevronRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/button';
import { useTripStore } from '../../stores/useTripStore';
import { useAuthStore } from '../../stores/useAuthStore';

export default function PassengerSettings() {
    const navigate = useNavigate();
    const { logout: tripLogout } = useTripStore();
    const { logout: authLogout } = useAuthStore();

    const [notifications, setNotifications] = useState<boolean>(() => {
        try {
            return localStorage.getItem('settings_notifications') !== 'false';
        } catch {
            return true;
        }
    });

    useEffect(() => {
        localStorage.setItem('settings_notifications', JSON.stringify(notifications));
    }, [notifications]);

    const handleLogout = async () => {
        await tripLogout();
        await authLogout();
        navigate('/');
    };

    return (
        <div className="min-h-dvh bg-[#f7f8f6] flex flex-col">
            <header className="bg-white px-4 pb-3.5 pt-header-safe border-b border-gray-200/80 flex items-center gap-4 sticky top-0 z-10">
                <Button variant="ghost" size="icon" onClick={() => navigate(-1)} aria-label="Voltar">
                    <ArrowLeft size={22} />
                </Button>
                <h1 className="text-lg font-extrabold text-[#101b0d]">Definições</h1>
            </header>

            <main className="flex-1 p-4 pb-screen-safe space-y-6 max-w-lg mx-auto w-full">
                {/* App Preferences */}
                <section>
                    <h2 className="text-xs font-extrabold text-gray-500 mb-3 px-2 uppercase tracking-wider">Preferências da App</h2>
                    <div className="bg-white rounded-3xl overflow-hidden shadow-sm border border-gray-200/80">
                        <div className="flex items-center justify-between p-4 border-b border-gray-100">
                            <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-full bg-amber-50 flex items-center justify-center text-amber-600">
                                    <Bell size={18} />
                                </div>
                                <div>
                                    <span className="font-bold text-sm text-[#101b0d] block">Notificações da viagem</span>
                                    <span className="text-xs text-gray-400">Alertas de chegada e novas mensagens</span>
                                </div>
                            </div>
                            <button
                                type="button"
                                role="switch"
                                aria-checked={notifications}
                                aria-label="Ativar notificações da viagem"
                                onClick={() => setNotifications(!notifications)}
                                className={`w-12 h-6 rounded-full transition-colors relative shrink-0 ${notifications ? 'bg-[#10d772]' : 'bg-gray-200'}`}
                            >
                                <div className={`absolute top-1 w-4 h-4 bg-white rounded-full shadow-sm transition-transform ${notifications ? 'left-7' : 'left-1'}`} />
                            </button>
                        </div>

                        <div className="flex items-center justify-between p-4">
                            <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-full bg-[#f7f8f6] flex items-center justify-center text-[#101b0d]">
                                    <Globe size={18} />
                                </div>
                                <span className="font-bold text-sm text-[#101b0d]">Idioma</span>
                            </div>
                            <span className="text-sm font-semibold text-gray-500">Português (MZ)</span>
                        </div>
                    </div>
                </section>

                {/* Legal & Security */}
                <section>
                    <h2 className="text-xs font-extrabold text-gray-500 mb-3 px-2 uppercase tracking-wider">Legal e Segurança</h2>
                    <div className="bg-white rounded-3xl overflow-hidden shadow-sm border border-gray-200/80">
                        <button
                            type="button"
                            className="w-full flex items-center justify-between p-4 hover:bg-gray-50 transition-colors text-left"
                            onClick={() => navigate('/terms')}
                        >
                            <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-600">
                                    <Shield size={18} />
                                </div>
                                <span className="font-medium text-gray-900">Privacidade e Termos</span>
                            </div>
                            <ChevronRight size={16} className="text-gray-400" />
                        </button>
                    </div>
                </section>

                <div className="pt-8">
                    <Button
                        variant="outline"
                        className="w-full text-red-500 border-red-100 hover:bg-red-50 h-14 font-bold"
                        onClick={() => void handleLogout()}
                    >
                        Terminar Sessão
                    </Button>
                    <p className="text-center text-xs text-gray-400 mt-4">eLift Passageiro • v1.0</p>
                </div>
            </main>
        </div>
    );
}
