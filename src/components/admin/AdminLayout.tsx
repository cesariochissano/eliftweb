import { useCallback, useEffect, useMemo, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
    Activity,
    Bell,
    CreditCard,
    FileCheck,
    LayoutDashboard,
    LogOut,
    MapPinned,
    Menu,
    MessageSquare,
    ShieldAlert,
    ShieldCheck,
    Ticket,
    Truck,
    Users,
    X,
    type LucideIcon,
} from 'lucide-react';
import { Button } from '../ui/button';
import { Logo } from '../ui/logo';
import { supabase } from '../../lib/supabase';
import { NotificationsCenterService } from '../../services/notifications-center.service';
import { useAuthStore } from '../../stores/useAuthStore';
import {
    ADMIN_PRESET_META,
    buildFallbackAdminAccessFromRole,
    resolveHasAdminPermission,
    type AdminModulePermission,
} from '../../services/admin-rbac-core';

interface AdminBadges {
    openSos: number;
    pendingDocs: number;
    openTickets: number;
    unreadNotifications: number;
}

interface AdminMenuItem {
    label: string;
    icon: LucideIcon;
    path: string;
    permission: AdminModulePermission | 'team';
    badge: number;
    alertTone?: boolean;
}

export default function AdminLayout() {
    const navigate = useNavigate();
    const location = useLocation();
    const { profile, adminAccess } = useAuthStore();
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    const [badges, setBadges] = useState<AdminBadges>({
        openSos: 0,
        pendingDocs: 0,
        openTickets: 0,
        unreadNotifications: 0,
    });

    const effectiveAccess = useMemo(
        () => adminAccess ?? buildFallbackAdminAccessFromRole(profile?.role),
        [adminAccess, profile?.role]
    );
    const isSuperAdmin = effectiveAccess.tier === 'SUPER_ADMIN';
    const canSos = resolveHasAdminPermission(effectiveAccess, 'safety_sos');
    const canVerifications = resolveHasAdminPermission(effectiveAccess, 'verifications');
    const canSupport = resolveHasAdminPermission(effectiveAccess, 'support');
    const canNotifications = resolveHasAdminPermission(effectiveAccess, 'notifications');

    const accessBadgeLabel = isSuperAdmin
        ? 'Acesso Total'
        : effectiveAccess.accessPreset
          ? ADMIN_PRESET_META[effectiveAccess.accessPreset].shortLabel
          : 'Gestor';

    const loadBadges = useCallback(async () => {
        const [sosRes, docsRes, ticketsRes, unreadNotifs] = await Promise.all([
            canSos
                ? supabase
                      .from('safety_alerts')
                      .select('id', { count: 'exact', head: true })
                      .in('status', ['OPEN', 'ACKNOWLEDGED'])
                : Promise.resolve({ count: 0 }),
            canVerifications
                ? supabase
                      .from('drivers')
                      .select('id', { count: 'exact', head: true })
                      .eq('document_status', 'PENDING')
                      .or('license_url.not.is.null,id_card_url.not.is.null,vehicle_photo_url.not.is.null')
                : Promise.resolve({ count: 0 }),
            canSupport
                ? supabase
                      .from('support_tickets')
                      .select('id', { count: 'exact', head: true })
                      .eq('status', 'OPEN')
                : Promise.resolve({ count: 0 }),
            canNotifications ? NotificationsCenterService.countUnread().catch(() => 0) : Promise.resolve(0),
        ]);

        setBadges({
            openSos: sosRes.count ?? 0,
            pendingDocs: docsRes.count ?? 0,
            openTickets: ticketsRes.count ?? 0,
            unreadNotifications: unreadNotifs,
        });
    }, [canSos, canVerifications, canSupport, canNotifications]);

    useEffect(() => {
        const initialTimer = window.setTimeout(() => {
            void loadBadges();
        }, 0);
        let debounceTimer: number | null = null;
        const scheduleBadgeRefresh = () => {
            if (debounceTimer !== null) window.clearTimeout(debounceTimer);
            debounceTimer = window.setTimeout(() => {
                void loadBadges();
            }, 600);
        };
        const pollTimer = window.setInterval(() => {
            void loadBadges();
        }, 60_000);
        const channel = supabase
            .channel('admin-badges-live')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'safety_alerts' }, scheduleBadgeRefresh)
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'drivers' }, scheduleBadgeRefresh)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'support_tickets' }, scheduleBadgeRefresh)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, scheduleBadgeRefresh)
            .subscribe();

        return () => {
            window.clearTimeout(initialTimer);
            if (debounceTimer !== null) window.clearTimeout(debounceTimer);
            window.clearInterval(pollTimer);
            void supabase.removeChannel(channel);
        };
    }, [loadBadges]);

    const menuItems = useMemo<AdminMenuItem[]>(() => {
        const base: AdminMenuItem[] = [
            { label: 'Dashboard', icon: LayoutDashboard, path: '/admin', permission: 'dashboard', badge: 0 },
            { label: 'Utilizadores', icon: Users, path: '/admin/users', permission: 'dashboard', badge: 0 },
            { label: 'Viagens', icon: Activity, path: '/admin/trips', permission: 'dashboard', badge: 0 },
            {
                label: 'Central SOS',
                icon: ShieldAlert,
                path: '/admin/safety-alerts',
                permission: 'safety_sos',
                badge: badges.openSos,
                alertTone: true,
            },
            {
                label: 'Verificações',
                icon: FileCheck,
                path: '/admin/verifications',
                permission: 'verifications',
                badge: badges.pendingDocs,
            },
            { label: 'Mapa & Locais', icon: MapPinned, path: '/admin/map-contributions', permission: 'maps', badge: 0 },
            { label: 'Suporte', icon: MessageSquare, path: '/admin/tickets', permission: 'support', badge: badges.openTickets },
            { label: 'Frotas', icon: Truck, path: '/admin/fleets', permission: 'fleets', badge: 0 },
            { label: 'Financeiro', icon: CreditCard, path: '/admin/financials', permission: 'financials', badge: 0 },
            { label: 'Promoções', icon: Ticket, path: '/admin/promotions', permission: 'promotions', badge: 0 },
            {
                label: 'Notificações',
                icon: Bell,
                path: '/admin/notifications',
                permission: 'notifications',
                badge: badges.unreadNotifications,
            },
            { label: 'Equipa & Acessos', icon: Users, path: '/admin/team', permission: 'team', badge: 0 },
        ];

        return base.filter((item) => resolveHasAdminPermission(effectiveAccess, item.permission));
    }, [badges, effectiveAccess]);

    const handleExit = () => {
        navigate('/home');
    };

    const renderNavItems = (mobile = false) =>
        menuItems.map((item) => {
            const isActive = location.pathname === item.path;
            const Icon = item.icon;
            return (
                <button
                    key={item.path}
                    type="button"
                    onClick={() => {
                        navigate(item.path);
                        if (mobile) setIsMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-sm transition-all ${
                        isActive
                            ? 'bg-[#10d772] text-[#101b0d] font-extrabold shadow-sm'
                            : 'text-gray-300 font-semibold hover:bg-white/10 hover:text-white'
                    }`}
                >
                    <span className="flex items-center gap-2.5">
                        <Icon size={18} />
                        {item.label}
                    </span>
                    {item.badge > 0 && (
                        <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-black tabular-nums ${
                                item.alertTone && !isActive
                                    ? 'bg-red-500 text-white'
                                    : isActive
                                      ? 'bg-[#101b0d] text-[#10d772]'
                                      : 'bg-white/15 text-[#10d772]'
                            }`}
                        >
                            {item.badge}
                        </span>
                    )}
                </button>
            );
        });

    return (
        <div className="min-h-dvh bg-[#f7f8f6] flex">
            {/* Desktop Black Sidebar */}
            <aside className="hidden lg:flex w-72 bg-[#101b0d] text-white flex-col shrink-0 sticky top-0 h-dvh">
                <div className="p-6 border-b border-white/10 flex items-center justify-between gap-2">
                    <Logo variant="dark" className="h-6" showRegisteredMark={false} />
                    <span
                        className={`inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full ${
                            isSuperAdmin ? 'bg-[#10d772]/20 text-[#10d772]' : 'bg-white/15 text-gray-200'
                        }`}
                    >
                        {isSuperAdmin && <ShieldCheck size={11} />}
                        {accessBadgeLabel}
                    </span>
                </div>

                <nav className="flex-1 px-4 py-5 space-y-1.5 overflow-y-auto">
                    <p className="px-3 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-gray-500">
                        {isSuperAdmin ? 'Controlo Global' : 'Gestão Delegada'}
                    </p>
                    {renderNavItems(false)}
                </nav>

                <div className="p-4 border-t border-white/10">
                    <Button
                        type="button"
                        variant="ghost"
                        className="w-full justify-start text-gray-300 hover:text-white hover:bg-white/10 font-bold gap-2.5 rounded-2xl h-11"
                        onClick={handleExit}
                    >
                        <LogOut size={18} />
                        Voltar à App
                    </Button>
                </div>
            </aside>

            {/* Mobile Header */}
            <div className="lg:hidden fixed top-0 left-0 right-0 bg-white/95 backdrop-blur-md border-b border-gray-200/75 px-4 pb-3 pt-header-safe z-40 flex justify-between items-center shadow-sm">
                <div className="flex items-center gap-3 min-w-0">
                    <button
                        type="button"
                        onClick={() => setIsMobileMenuOpen(true)}
                        aria-label="Abrir menu Admin"
                        className="w-9 h-9 rounded-full bg-[#f7f8f6] flex items-center justify-center text-[#101b0d] shrink-0"
                    >
                        <Menu size={20} />
                    </button>
                    <Logo className="h-5" showWordmark showRegisteredMark={false} />
                    <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#101b0d] text-[#10d772] truncate">
                        {accessBadgeLabel}
                    </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                    {canSos && badges.openSos > 0 && (
                        <button
                            type="button"
                            onClick={() => navigate('/admin/safety-alerts')}
                            className="h-8 px-2.5 rounded-full bg-red-600 text-white text-[11px] font-black flex items-center gap-1"
                        >
                            <ShieldAlert size={13} /> {badges.openSos} SOS
                        </button>
                    )}
                    {canNotifications && (
                        <button
                            type="button"
                            onClick={() => navigate('/admin/notifications')}
                            aria-label="Notificações Admin"
                            className="relative w-9 h-9 rounded-full bg-[#f7f8f6] flex items-center justify-center text-[#101b0d]"
                        >
                            <Bell size={17} />
                            {badges.unreadNotifications > 0 && (
                                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#101b0d] text-[#10d772] text-[9px] font-black flex items-center justify-center">
                                    {badges.unreadNotifications > 9 ? '9+' : badges.unreadNotifications}
                                </span>
                            )}
                        </button>
                    )}
                </div>
            </div>

            {/* Mobile Drawer */}
            {isMobileMenuOpen && (
                <div className="lg:hidden fixed inset-0 z-[100]">
                    <div
                        className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
                        onClick={() => setIsMobileMenuOpen(false)}
                    />
                    <aside className="absolute left-0 top-0 bottom-0 w-72 bg-[#101b0d] text-white flex flex-col p-5 pt-header-safe animate-in slide-in-from-left duration-200">
                        <div className="flex justify-between items-center mb-6 pb-4 border-b border-white/10">
                            <Logo variant="dark" className="h-6" showRegisteredMark={false} />
                            <button
                                type="button"
                                onClick={() => setIsMobileMenuOpen(false)}
                                aria-label="Fechar menu"
                                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white"
                            >
                                <X size={18} />
                            </button>
                        </div>
                        <nav className="flex-1 space-y-1.5 overflow-y-auto">{renderNavItems(true)}</nav>
                        <div className="pt-4 border-t border-white/10">
                            <Button
                                type="button"
                                variant="ghost"
                                className="w-full justify-start text-gray-300 hover:bg-white/10 hover:text-white font-bold gap-2.5 rounded-2xl h-11"
                                onClick={handleExit}
                            >
                                <LogOut size={18} />
                                Voltar à App
                            </Button>
                        </div>
                    </aside>
                </div>
            )}

            {/* Main Area */}
            <main className="flex-1 min-w-0 flex flex-col pt-[calc(64px+env(safe-area-inset-top))] lg:pt-0">
                <div className="flex-1 p-4 sm:p-6 lg:p-8 pb-screen-safe max-w-7xl w-full mx-auto">
                    <Outlet />
                </div>
            </main>
        </div>
    );
}
