import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Pencil, ChevronRight, LogOut, ArrowLeft, Shield, Car, Truck, MapPinned } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { useTripStore } from '../../stores/useTripStore';
import { MapContributionsService, type MapContributionStats } from '../../services/map-contributions.service';
import { PassengerBottomNav } from '../../components/navigation/PassengerBottomNav';
import { PwaInstallCard } from '../../components/pwa/PwaInstallCard';

export default function Menu() {
    const navigate = useNavigate();
    const { user, profile, fetchProfile, logout: authLogout } = useAuthStore();
    const { logout: tripLogout } = useTripStore();
    const [mapStats, setMapStats] = useState<MapContributionStats | null>(null);

    useEffect(() => {
        if (user?.id) {
            void fetchProfile(user.id);
            void MapContributionsService.getMyStats().then(setMapStats);
        }
    }, [user?.id, fetchProfile]);

    const handleSignOut = async () => {
        await tripLogout();
        await authLogout();
        navigate('/');
    };

    const fullName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim() || 'Utilizador eLift';
    const contactLine = profile?.email || profile?.phone || user?.email || user?.phone || '';
    const initials = [profile?.first_name?.[0], profile?.last_name?.[0]].filter(Boolean).join('').toUpperCase() || 'E';

    const improveMapBadge = mapStats?.isCitySpecialist
        ? 'Especialista'
        : mapStats && (mapStats.approvedCount > 0 || mapStats.pendingCount > 0)
            ? `${mapStats.approvedCount}/20`
            : undefined;

    const menuItems: Array<{ label: string; path: string; icon?: LucideIcon; badge?: string }> = [
        { label: 'Histórico de Viagens', path: '/passenger/trips' },
        { label: 'Carteira e Pagamentos', path: '/passenger/wallet' },
        { label: 'Código Promocional', path: '/passenger/promotions' },
        { label: 'Melhorar o Mapa', path: '/improve-map', icon: MapPinned, badge: improveMapBadge },
        { label: 'Suporte', path: '/passenger/support' },
        { label: 'Definições', path: '/passenger/settings' },
    ];

    if (profile?.role === 'DRIVER' || profile?.role === 'SUPER_ADMIN') {
        menuItems.unshift({ label: 'Painel do Motorista', path: '/driver/dashboard', icon: Car });
    }
    if (profile?.role === 'FLEET_MANAGER' || profile?.role === 'SUPER_ADMIN') {
        menuItems.unshift({ label: 'Painel do Frotista', path: '/fleet/dashboard', icon: Truck });
    }
    if (profile?.role === 'SUPER_ADMIN' || profile?.role === 'SERVICE_ADMIN') {
        menuItems.unshift({ label: 'Painel Admin', path: '/admin', icon: Shield });
    }

    return (
        <div className="min-h-dvh bg-[#f7f8f6] flex flex-col font-sans pb-nav-safe">
            {/* Header Section (Contrast by Intent) */}
            <div className="bg-[#101b0d] pt-header-safe pb-8 px-6 flex flex-col items-center relative rounded-b-[2.5rem] shadow-sm">
                <button
                    type="button"
                    onClick={() => navigate(-1)}
                    aria-label="Voltar"
                    className="absolute top-[max(16px,env(safe-area-inset-top))] left-5 w-10 h-10 rounded-full bg-white/10 text-white flex items-center justify-center hover:bg-white/20 transition-colors"
                >
                    <ArrowLeft size={20} />
                </button>

                {/* Avatar */}
                <div className="relative mb-4 mt-8">
                    <div className="w-24 h-24 rounded-full bg-black/50 border-2 border-[#10d772] overflow-hidden shadow-lg flex items-center justify-center">
                        {profile?.avatar_url ? (
                            <img src={profile.avatar_url} alt={fullName} className="w-full h-full object-cover" />
                        ) : (
                            <span className="text-3xl font-black text-[#10d772]">{initials}</span>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={() => navigate('/passenger/profile')}
                        aria-label="Editar perfil"
                        className="absolute -bottom-1 -right-1 bg-[#10d772] text-[#101b0d] p-2 rounded-full shadow-md hover:bg-[#0ec266] transition-colors"
                    >
                        <Pencil size={15} />
                    </button>
                </div>

                <h1 className="text-2xl font-black text-white mb-0.5 capitalize">{fullName}</h1>
                {contactLine && (
                    <p className="text-gray-400 text-sm font-medium">
                        {contactLine}
                    </p>
                )}
            </div>

            {/* Menu List */}
            <div className="flex-1 px-5 sm:px-6 pt-6 pb-4">
                <div className="max-w-lg mx-auto mb-5">
                    <PwaInstallCard />
                </div>
                <div className="max-w-lg mx-auto flex flex-col gap-2.5">
                    {menuItems.map((item) => {
                        const Icon = item.icon;
                        return (
                            <button
                                key={item.path}
                                type="button"
                                onClick={() => navigate(item.path)}
                                className="group flex items-center justify-between w-full px-5 py-4 hover:border-[#10d772]/50 rounded-3xl transition-all duration-200 border border-gray-200/80 bg-white shadow-sm"
                            >
                                <span className="flex items-center gap-3 text-sm font-extrabold text-[#101b0d]">
                                    {Icon && <Icon size={18} className="text-[#0a9e52]" />}
                                    {item.label}
                                </span>

                                <span className="flex items-center gap-2">
                                    {item.badge && (
                                        <span className="px-2.5 py-0.5 rounded-full bg-[#10d772]/15 text-[#0a9e52] text-[11px] font-extrabold">
                                            {item.badge}
                                        </span>
                                    )}
                                    <ChevronRight size={18} className="text-gray-300 group-hover:text-[#0a9e52] transition-colors" />
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Sign Out */}
            <div className="px-6 pt-2 pb-4 mt-auto max-w-lg mx-auto w-full">
                <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="flex items-center justify-center gap-2 w-full text-red-600 font-bold text-sm bg-white border border-red-200/80 hover:bg-red-50 h-12 rounded-full transition-all"
                >
                    <LogOut size={17} />
                    Terminar Sessão
                </button>
            </div>

            <PassengerBottomNav />
        </div>
    );
}
