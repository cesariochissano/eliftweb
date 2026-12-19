import { ArrowLeft, Globe, Shield, ChevronRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/button';
import { useAuthStore } from '../../stores/useAuthStore';
import { OtherSessionsRevokeAction } from '../../components/auth/OtherSessionsRevokeAction';
import { DevicePermissionsSection } from '../../components/permissions/DevicePermissionsSection';

export default function PassengerSettings() {
    const navigate = useNavigate();
    const { logout: authLogout } = useAuthStore();

    const handleLogout = async () => {
        await authLogout('local');
        navigate('/', { replace: true });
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
                {/* Real Permissions & GPS Calibration */}
                <DevicePermissionsSection role="passenger" />

                {/* App Preferences */}
                <section>
                    <h2 className="text-xs font-extrabold text-gray-500 mb-3 px-2 uppercase tracking-wider">Preferências da App</h2>
                    <div className="bg-white rounded-3xl overflow-hidden shadow-sm border border-gray-200/80">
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
                    <div className="bg-white rounded-3xl overflow-hidden shadow-sm border border-gray-200/80 divide-y divide-gray-100">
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

                        <OtherSessionsRevokeAction variant="row" />
                    </div>
                </section>

                <div className="pt-8">
                    <Button
                        variant="outline"
                        className="w-full text-red-500 border-red-100 hover:bg-red-50 h-14 font-bold"
                        onClick={() => void handleLogout()}
                    >
                        Terminar sessão neste dispositivo
                    </Button>
                    <p className="text-center text-xs text-gray-400 mt-4">eLift Passageiro • v1.0</p>
                </div>
            </main>
        </div>
    );
}
