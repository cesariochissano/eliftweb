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
        { label: 'HISTÓRICO DE VIAGENS', path: '/passenger/trips' },
        { label: 'CARTEIRA E PAGAMENTOS', path: '/passenger/wallet' },
        { label: 'CÓDIGO PROMOCIONAL', path: '/passenger/promotions' },
        { label: 'MELHORAR O MAPA', path: '/improve-map', icon: MapPinned, badge: improveMapBadge },
        { label: 'SUPORTE', path: '/passenger/support' },
        { label: 'DEFINIÇÕES', path: '/passenger/settings' },
    ];

    if (profile?.role === 'DRIVER' || profile?.role === 'SUPER_ADMIN') {
        menuItems.unshift({ label: 'PAINEL DO MOTORISTA', path: '/driver/dashboard', icon: Car });
    }
    if (profile?.role === 'FLEET_MANAGER' || profile?.role === 'SUPER_ADMIN') {
        menuItems.unshift({ label: 'PAINEL DO FROTISTA', path: '/fleet/dashboard', icon: Truck });
    }
    if (profile?.role === 'SUPER_ADMIN' || profile?.role === 'SERVICE_ADMIN') {
        menuItems.unshift({ label: 'PAINEL ADMIN', path: '/admin', icon: Shield });
    }

    return (
        <div className="min-h-dvh bg-white flex flex-col font-sans pb-nav-safe">
            {/* Header Section (Pure eLift Black) */}
            <div className="bg-black pt-header-safe pb-9 px-6 flex flex-col items-center relative rounded-b-[2.5rem] shadow-sm">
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
                    <div className="w-28 h-28 rounded-full bg-neutral-900 border-4 border-black overflow-hidden shadow-lg flex items-center justify-center ring-2 ring-white/15">
                        {profile?.avatar_url ? (
                            <img src={profile.avatar_url} alt={fullName} className="w-full h-full object-cover" />
                        ) : (
                            <span className="text-4xl font-bold text-primary">{initials}</span>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={() => navigate('/passenger/profile')}
                        aria-label="Editar perfil"
                        className="absolute top-0 right-0 bg-primary text-black p-2 rounded-full shadow-md hover:bg-primary-dark transition-colors"
                    >
                        <Pencil size={16} />
                    </button>
                </div>

                {/* User Info */}
                <h1 className="text-2xl font-bold text-white mb-1 capitalize">
                    {fullName}
                </h1>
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
                <div className="max-w-lg mx-auto flex flex-col gap-3">
                    {menuItems.map((item) => {
                        const Icon = item.icon;
                        return (
                            <button
                                key={item.path}
                                onClick={() => navigate(item.path)}
                                className="group flex items-center justify-between w-full p-5 hover:bg-gray-50 rounded-2xl transition-all duration-200 border border-transparent hover:border-gray-100 bg-white shadow-sm hover:shadow-md"
                            >
                                <span className="flex items-center gap-3 text-sm font-bold tracking-widest uppercase text-[#121212]">
                                    {Icon && <Icon size={18} className="text-[#10d772]" />}
                                    {item.label}
                                </span>

                                <span className="flex items-center gap-2">
                                    {item.badge && (
                                        <span className="px-2 py-0.5 rounded-full bg-[#10d772]/15 text-[#0a9e52] text-[11px] font-extrabold tracking-normal">
                                            {item.badge}
                                        </span>
                                    )}
                                    <ChevronRight size={20} className="text-gray-300 group-hover:text-primary transition-colors" />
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
                    className="flex items-center justify-center gap-2 w-full text-red-500 font-bold text-sm hover:bg-red-50 p-4 rounded-xl transition-all"
                >
                    <LogOut size={18} />
                    Terminar Sessão
                </button>
            </div>

            <PassengerBottomNav />
        </div>
    );
}
