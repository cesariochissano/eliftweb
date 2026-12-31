import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    ArrowLeft,
    Bell,
    Car,
    ChevronRight,
    FileText,
    Headphones,
    History,
    LogOut,
    MapPinned,
    Pencil,
    Settings,
    Shield,
    Ticket,
    Truck,
    Wallet,
    type LucideIcon,
} from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { MapContributionsService, type MapContributionStats } from '../../services/map-contributions.service';
import { NotificationsCenterService } from '../../services/notifications-center.service';
import { PassengerBottomNav } from '../../components/navigation/PassengerBottomNav';
import { PwaInstallCard } from '../../components/pwa/PwaInstallCard';

interface AccountMenuItem {
    label: string;
    path: string;
    icon: LucideIcon;
    badge?: string;
}

export default function Menu() {
    const navigate = useNavigate();
    const { user, profile, fetchProfile, logout: authLogout } = useAuthStore();
    const [mapStats, setMapStats] = useState<MapContributionStats | null>(null);
    const [unreadNotifs, setUnreadNotifs] = useState(0);

    useEffect(() => {
        if (user?.id) {
            void fetchProfile(user.id);
            void MapContributionsService.getMyStats().then(setMapStats);
            void NotificationsCenterService.countUnread().then(setUnreadNotifs).catch(() => undefined);
        }
    }, [user?.id, fetchProfile]);

    const handleSignOut = async () => {
        await authLogout('local');
        navigate('/', { replace: true });
    };

    const fullName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim() || 'Utilizador eLift';
    const contactLine = profile?.email || profile?.phone || user?.email || user?.phone || '';
    const initials = [profile?.first_name?.[0], profile?.last_name?.[0]].filter(Boolean).join('').toUpperCase() || 'E';

    const improveMapBadge = mapStats?.isCitySpecialist
        ? 'Especialista'
        : mapStats && (mapStats.approvedCount > 0 || mapStats.pendingCount > 0)
            ? `${mapStats.approvedCount}/20`
            : undefined;

    const managementItems: AccountMenuItem[] = [];
    if (profile?.role === 'SUPER_ADMIN' || profile?.role === 'SERVICE_ADMIN') {
        managementItems.push({ label: 'Painel Admin', path: '/admin', icon: Shield });
    }
    if (profile?.role === 'FLEET_MANAGER' || profile?.role === 'SUPER_ADMIN') {
        managementItems.push({ label: 'Painel do Frotista', path: '/fleet/dashboard', icon: Truck });
    }
    if (profile?.role === 'DRIVER' || profile?.role === 'SUPER_ADMIN') {
        managementItems.push({ label: 'Painel do Motorista', path: '/driver/dashboard', icon: Car });
    }

    const accountItems: AccountMenuItem[] = [
        { label: 'Histórico de Viagens', path: '/passenger/trips', icon: History },
        {
            label: 'Notificações',
            path: '/passenger/notifications',
            icon: Bell,
            badge: unreadNotifs > 0 ? String(unreadNotifs) : undefined,
        },
        { label: 'Carteira e Pagamentos', path: '/passenger/wallet', icon: Wallet },
        { label: 'Código Promocional', path: '/passenger/promotions', icon: Ticket },
        { label: 'Melhorar o Mapa', path: '/improve-map', icon: MapPinned, badge: improveMapBadge },
    ];

    const supportItems: AccountMenuItem[] = [
        { label: 'Suporte', path: '/support', icon: Headphones },
        { label: 'Regras, Tipos de Lift & Termos', path: '/terms?sec=passageiros', icon: FileText },
        { label: 'Definições', path: '/passenger/settings', icon: Settings },
    ];

    const renderGroup = (title: string, items: AccountMenuItem[]) => (
        <section className="space-y-2">
            <h2 className="text-[11px] font-extrabold uppercase tracking-wider text-gray-400 px-2">
                {title}
            </h2>
            <div className="bg-white rounded-3xl border border-gray-200/80 shadow-sm divide-y divide-gray-100 overflow-hidden">
                {items.map((item) => {
                    const Icon = item.icon;
                    return (
                        <button
                            key={item.path}
                            type="button"
                            onClick={() => navigate(item.path)}
                            className="group flex items-center justify-between w-full px-4 py-3.5 hover:bg-[#f7f8f6] transition-colors text-left"
                        >
                            <span className="flex items-center gap-3.5 min-w-0">
                                <span className="w-9 h-9 rounded-full bg-[#f7f8f6] border border-gray-200/60 flex items-center justify-center shrink-0 text-[#0a9e52] group-hover:bg-[#10d772]/15 transition-colors">
                                    <Icon size={17} />
                                </span>
                                <span className="text-sm font-extrabold text-[#101b0d] truncate">
                                    {item.label}
                                </span>
                            </span>

                            <span className="flex items-center gap-2 shrink-0">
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
        </section>
    );

    return (
        <div className="h-dvh w-full bg-[#f7f8f6] flex flex-col overflow-hidden font-sans">
            {/* Fixed Contrast Header Hero (Intact, Never Scrolls Off) */}
            <header className="shrink-0 bg-[#101b0d] pt-header-safe pb-7 px-6 flex flex-col items-center relative rounded-b-[2.5rem] shadow-md z-20">
                <button
                    type="button"
                    onClick={() => navigate(-1)}
                    aria-label="Voltar"
                    className="absolute top-[max(16px,env(safe-area-inset-top))] left-5 w-10 h-10 rounded-full bg-white/10 text-white flex items-center justify-center hover:bg-white/20 transition-colors"
                >
                    <ArrowLeft size={20} />
                </button>

                {/* Avatar */}
                <div className="relative mb-3.5 mt-6">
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

                <h1 className="text-2xl font-black text-white mb-0.5 capitalize text-center">{fullName}</h1>
                {contactLine && (
                    <p className="text-gray-400 text-sm font-medium text-center truncate max-w-full">
                        {contactLine}
                    </p>
                )}
            </header>

            {/* Scrollable Body Only */}
            <main className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 pt-5 pb-6">
                <div className="max-w-lg mx-auto space-y-5">
                    <PwaInstallCard />

                    {managementItems.length > 0 && renderGroup('Gestão & Painéis', managementItems)}
                    {renderGroup('Viagens & Conta', accountItems)}
                    {renderGroup('Ajuda & Sistema', supportItems)}

                    <div className="pt-1 pb-2">
                        <button
                            type="button"
                            onClick={() => void handleSignOut()}
                            className="flex items-center justify-center gap-2 w-full text-red-600 font-bold text-sm bg-white border border-red-200/80 hover:bg-red-50 h-12 rounded-full transition-all shadow-sm"
                        >
                            <LogOut size={17} />
                            Terminar Sessão
                        </button>
                    </div>
                </div>
            </main>

            <div className="shrink-0 z-30">
                <PassengerBottomNav mode="contained" />
            </div>
        </div>
    );
}
