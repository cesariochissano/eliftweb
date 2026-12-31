import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Activity,
    AlertCircle,
    ArrowRight,
    Bell,
    CheckCircle2,
    ChevronRight,
    Copy,
    DollarSign,
    FileCheck,
    HelpCircle,
    LayoutGrid,
    Link as LinkIcon,
    LogOut,
    Map as MapIcon,
    MapPin,
    RefreshCw,
    Route,
    Share2,
    SlidersHorizontal,
    Star,
    Truck,
    Users,
    Warehouse,
    Wrench,
} from 'lucide-react';
import { FleetBottomNav } from '../../components/navigation/FleetBottomNav';
import { Button } from '../../components/ui/button';
import { Logo } from '../../components/ui/logo';
import { supabase } from '../../lib/supabase';
import { computeFleetOverviewMetrics, formatMzn, getMobileBucketForView } from '../../services/fleet-core';
import { FleetService } from '../../services/fleet.service';
import { NotificationsCenterService } from '../../services/notifications-center.service';
import {
    getGeolocationPermissionStatus,
    getNotificationsPermissionStatus,
    isPermissionOnboardingCoolingDown,
    type PermissionUiStatus,
} from '../../services/permissions.service';
import { PermissionSetupSheet } from '../../components/permissions/PermissionSetupSheet';
import { useAuthStore } from '../../stores/useAuthStore';
import type { FleetRecord, FleetSnapshot, FleetViewId } from '../../types/fleet';
import AssignmentsPanel from './components/AssignmentsPanel';
import DocumentsReviewPanel from './components/DocumentsReviewPanel';
import DriversTable from './components/DriversTable';
import FinancialsPanel from './components/FinancialsPanel';
import FleetAccountPanel from './components/FleetAccountPanel';
import { FleetFeedbackBanner } from './components/FleetConfirmDialog';
import FleetMapPanel from './components/FleetMapPanel';
import { FleetOnboardingWizard } from './components/FleetOnboardingWizard';
import GaragesPanel from './components/GaragesPanel';
import MaintenancePanel from './components/MaintenancePanel';
import StatCard from './components/StatCard';
import VehiclesTable from './components/VehiclesTable';

const EMPTY_SNAPSHOT: FleetSnapshot = {
    drivers: [],
    vehicles: [],
    assignments: [],
    trips: [],
    transactions: [],
    maintenance: [],
    garages: [],
    settlements: [],
};

const VIEW_META: Record<FleetViewId, { title: string; subtitle: string }> = {
    overview: {
        title: 'Visão Geral da Frota',
        subtitle: 'Receitas em tempo real, disponibilidade operacional e alertas reais.',
    },
    drivers: {
        title: 'Motoristas',
        subtitle: 'Condutores vinculados, estado online, aprovações e produtividade real.',
    },
    vehicles: {
        title: 'Veículos',
        subtitle: 'Frota alinhada aos serviços Lift Drive, Txopela, Bike e Carga.',
    },
    assignments: {
        title: 'Atribuições 1:1',
        subtitle: 'Vínculos activos motorista-viatura e histórico completo.',
    },
    map: {
        title: 'Mapa da Frota',
        subtitle: 'Posição GPS dos condutores e corridas em curso ao vivo.',
    },
    financials: {
        title: 'Financeiro & Repasses',
        subtitle: 'Apuramento líquido em MT, comissões, acertos manuais e CSV.',
    },
    documents: {
        title: 'Documentos & Compliance',
        subtitle: 'Validação de anexos KYC dos motoristas e vencimentos de viaturas.',
    },
    maintenance: {
        title: 'Manutenção',
        subtitle: 'Ordens de oficina, custos operacionais e disponibilidade de viaturas.',
    },
    garages: {
        title: 'Garagens & Bases',
        subtitle: 'Parques operacionais com localização no mapa e lotação.',
    },
    account: {
        title: 'Conta & Definições',
        subtitle: 'Código de convite, regras da frota, permissões e sessão.',
    },
};

export default function FleetDashboard() {
    const navigate = useNavigate();
    const { user, profile } = useAuthStore();

    const [fleet, setFleet] = useState<FleetRecord | null>(null);
    const [loadingFleet, setLoadingFleet] = useState(true);
    const [fleetError, setFleetError] = useState<string | null>(null);

    const [snapshot, setSnapshot] = useState<FleetSnapshot>(EMPTY_SNAPSHOT);
    const [loadingSnapshot, setLoadingSnapshot] = useState(false);
    const [snapshotError, setSnapshotError] = useState<string | null>(null);

    const [view, setView] = useState<FleetViewId>('overview');
    const [unreadNotifs, setUnreadNotifs] = useState(0);
    const [permissionSheetOpen, setPermissionSheetOpen] = useState(false);
    const [geoPermStatus, setGeoPermStatus] = useState<PermissionUiStatus>('prompt');
    const [copyBanner, setCopyBanner] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
    const refreshTimerRef = useRef<number | null>(null);

    const loadFleet = useCallback(async () => {
        if (!user?.id) return;
        setLoadingFleet(true);
        setFleetError(null);
        try {
            const found = await FleetService.fetchMyFleet(user.id);
            setFleet(found);
        } catch (err) {
            setFleetError(err instanceof Error ? err.message : 'Erro ao carregar dados da frota.');
        } finally {
            setLoadingFleet(false);
        }
    }, [user?.id]);

    const loadSnapshot = useCallback(async (fleetId: string, showSpinner = false) => {
        if (showSpinner) setLoadingSnapshot(true);
        setSnapshotError(null);
        try {
            const data = await FleetService.fetchFleetSnapshot(fleetId);
            setSnapshot(data);
            if (data.loadWarnings && data.loadWarnings.length > 0) {
                setSnapshotError(`Alguns módulos não carregaram completamente: ${data.loadWarnings.join(' · ')}`);
            }
        } catch (err) {
            setSnapshotError(err instanceof Error ? err.message : 'Erro ao actualizar operação da frota.');
        } finally {
            setLoadingSnapshot(false);
        }
    }, []);

    useEffect(() => {
        void loadFleet();
        void NotificationsCenterService.countUnread().then(setUnreadNotifs).catch(() => undefined);
        void getGeolocationPermissionStatus().then(setGeoPermStatus);
    }, [loadFleet]);

    useEffect(() => {
        if (!fleet?.id || isPermissionOnboardingCoolingDown()) return;
        const notifStatus = getNotificationsPermissionStatus();
        if (notifStatus !== 'prompt') return;
        const timer = window.setTimeout(() => {
            setPermissionSheetOpen(true);
        }, 900);
        return () => window.clearTimeout(timer);
    }, [fleet?.id]);

    useEffect(() => {
        if (!fleet?.id) return;

        void loadSnapshot(fleet.id, true);

        const scheduleRefresh = () => {
            if (refreshTimerRef.current !== null) {
                window.clearTimeout(refreshTimerRef.current);
            }
            refreshTimerRef.current = window.setTimeout(() => {
                void loadSnapshot(fleet.id, false);
            }, 350);
        };

        const filter = `fleet_id=eq.${fleet.id}`;
        const channel = supabase
            .channel(`fleet-live-${fleet.id}`)
            .on(
                'postgres_changes',
                { event: 'UPDATE', schema: 'public', table: 'fleets', filter: `id=eq.${fleet.id}` },
                (payload: { new?: unknown }) => {
                    if (payload.new && typeof payload.new === 'object') {
                        setFleet((curr) => (curr ? { ...curr, ...(payload.new as Partial<FleetRecord>) } : curr));
                    }
                }
            )
            .on('postgres_changes', { event: '*', schema: 'public', table: 'drivers', filter }, scheduleRefresh)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'trips', filter }, scheduleRefresh)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'vehicles', filter }, scheduleRefresh)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'assignments', filter }, scheduleRefresh)
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'vehicle_maintenance', filter },
                scheduleRefresh
            )
            .on('postgres_changes', { event: '*', schema: 'public', table: 'fleet_garages', filter }, scheduleRefresh)
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'fleet_settlements', filter },
                scheduleRefresh
            )
            .subscribe();

        return () => {
            if (refreshTimerRef.current !== null) {
                window.clearTimeout(refreshTimerRef.current);
                refreshTimerRef.current = null;
            }
            void supabase.removeChannel(channel);
        };
    }, [fleet?.id, loadSnapshot]);

    const overview = useMemo(() => {
        if (!fleet) return null;
        return computeFleetOverviewMetrics({
            fleet,
            drivers: snapshot.drivers,
            vehicles: snapshot.vehicles,
            assignments: snapshot.assignments,
            trips: snapshot.trips,
            maintenance: snapshot.maintenance,
        });
    }, [fleet, snapshot]);

    const handleLogout = async () => {
        await useAuthStore.getState().logout('local');
        navigate('/', { replace: true });
    };

    const handleCopyInvite = async () => {
        if (!fleet?.invite_code) return;
        try {
            await navigator.clipboard.writeText(fleet.invite_code);
            setCopyBanner({ type: 'ok', text: `Código ${fleet.invite_code} copiado.` });
        } catch {
            setCopyBanner({ type: 'error', text: `Código da frota: ${fleet.invite_code}` });
        }
    };

    const handleShareInvite = async () => {
        if (!fleet?.invite_code) return;
        const text = `Entre na frota ${fleet.name} na eLift com o código: ${fleet.invite_code}`;
        if (navigator.share) {
            try {
                await navigator.share({ title: `Convite ${fleet.name}`, text });
                return;
            } catch {
                // Fallback to copy
            }
        }
        await handleCopyInvite();
    };

    const ownerName = useMemo(() => {
        const joined = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim();
        return joined || user?.email?.split('@')[0] || 'Gestor eLift';
    }, [profile?.first_name, profile?.last_name, user?.email]);

    const ownerInitials = useMemo(() => {
        const parts = ownerName.split(/\s+/).filter(Boolean);
        if (parts.length >= 2) return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
        return ownerName.slice(0, 2).toUpperCase();
    }, [ownerName]);

    if (loadingFleet) {
        return (
            <div className="min-h-dvh bg-[#f7f8f6] p-6 flex items-center justify-center">
                <div className="w-full max-w-md space-y-4">
                    <div className="h-28 rounded-3xl bg-[#101b0d]/10 animate-pulse" />
                    <div className="grid grid-cols-2 gap-3">
                        <div className="h-28 rounded-3xl bg-white animate-pulse border border-gray-200/60" />
                        <div className="h-28 rounded-3xl bg-white animate-pulse border border-gray-200/60" />
                    </div>
                    <p className="text-center text-xs font-bold text-gray-500">A carregar painel da frota…</p>
                </div>
            </div>
        );
    }

    if (fleetError) {
        return (
            <div className="min-h-dvh bg-[#f7f8f6] p-6 flex items-center justify-center">
                <div className="bg-white rounded-3xl p-6 border border-gray-200/80 shadow-sm max-w-md w-full text-center space-y-4">
                    <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto">
                        <AlertCircle size={22} />
                    </div>
                    <div>
                        <h2 className="font-extrabold text-lg text-[#101b0d]">Erro ao carregar a frota</h2>
                        <p className="text-sm text-gray-500 mt-1">{fleetError}</p>
                    </div>
                    <div className="flex gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => void handleLogout()}
                            className="flex-1 h-11 rounded-2xl font-bold"
                        >
                            Sair
                        </Button>
                        <Button
                            type="button"
                            onClick={() => void loadFleet()}
                            className="flex-1 h-11 rounded-2xl bg-[#101b0d] text-white font-extrabold"
                        >
                            Tentar Novamente
                        </Button>
                    </div>
                </div>
            </div>
        );
    }

    if (!fleet && user?.id) {
        return (
            <FleetOnboardingWizard
                ownerId={user.id}
                defaultPhone={profile?.phone}
                onCreated={(created) => setFleet(created)}
                onLogout={handleLogout}
            />
        );
    }

    if (!fleet || !overview) {
        return null;
    }

    const mobileBucket = getMobileBucketForView(view);
    const activeAssignmentsCount = snapshot.assignments.filter((a) => a.status === 'ACTIVE').length;
    const docsAttentionCount = overview.alerts.find((a) => a.id === 'docs-attention')?.count ?? 0;
    const openMaintenanceCount = overview.alerts.find((a) => a.id === 'maintenance-open')?.count ?? 0;

    const operationsAlertCount = overview.pendingDriversCount;
    const managementAlertCount = docsAttentionCount + openMaintenanceCount;

    const desktopPrimaryNav: Array<{ id: FleetViewId; label: string; icon: typeof LayoutGrid; badge?: number }> = [
        { id: 'overview', label: 'Visão Geral', icon: LayoutGrid },
        { id: 'drivers', label: 'Motoristas', icon: Users, badge: overview.pendingDriversCount },
        { id: 'vehicles', label: 'Veículos', icon: Truck },
        { id: 'assignments', label: 'Atribuições', icon: LinkIcon },
        { id: 'map', label: 'Mapa da Frota', icon: MapIcon },
    ];

    const desktopManagementNav: Array<{ id: FleetViewId; label: string; icon: typeof LayoutGrid; badge?: number }> = [
        { id: 'financials', label: 'Financeiro', icon: DollarSign },
        { id: 'documents', label: 'Documentos', icon: FileCheck, badge: docsAttentionCount },
        { id: 'maintenance', label: 'Manutenção', icon: Wrench, badge: openMaintenanceCount },
        { id: 'garages', label: 'Garagens', icon: Warehouse },
        { id: 'account', label: 'Conta & Definições', icon: SlidersHorizontal },
    ];

    const showChecklist =
        snapshot.vehicles.length === 0 ||
        snapshot.drivers.length === 0 ||
        activeAssignmentsCount === 0;

    return (
        <div className="min-h-dvh bg-[#f7f8f6] flex">
            {/* Desktop Fixed Black Sidebar */}
            <aside className="hidden lg:flex w-72 bg-[#101b0d] text-white flex-col shrink-0 sticky top-0 h-dvh">
                <div className="p-6 border-b border-white/10 space-y-3">
                    <div className="flex items-center justify-between">
                        <Logo variant="dark" className="h-6" showRegisteredMark={false} />
                        <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full bg-[#10d772]/20 text-[#10d772]">
                            Frotista
                        </span>
                    </div>
                    <div className="bg-white/5 rounded-2xl p-3 border border-white/10">
                        <p className="font-extrabold text-sm truncate">{fleet.name}</p>
                        <p className="text-[11px] text-gray-400 mt-0.5">
                            {fleet.type === 'CORPORATE'
                                ? 'Corporativa'
                                : `Individual · ${fleet.owner_commission_rate}% comissão`}
                        </p>
                    </div>
                </div>

                <nav className="flex-1 px-4 py-5 space-y-5 overflow-y-auto">
                    <div className="space-y-1">
                        <p className="px-3 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-gray-500">
                            Operação
                        </p>
                        {desktopPrimaryNav.map((item) => {
                            const Icon = item.icon;
                            const active = view === item.id;
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => setView(item.id)}
                                    className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-sm transition-all ${
                                        active
                                            ? 'bg-[#10d772] text-[#101b0d] font-extrabold shadow-sm'
                                            : 'text-gray-300 font-semibold hover:bg-white/10 hover:text-white'
                                    }`}
                                >
                                    <span className="flex items-center gap-2.5">
                                        <Icon size={18} />
                                        {item.label}
                                    </span>
                                    {(item.badge ?? 0) > 0 && (
                                        <span
                                            className={`px-2 py-0.5 rounded-full text-[10px] font-black tabular-nums ${
                                                active ? 'bg-[#101b0d] text-[#10d772]' : 'bg-white/15 text-[#10d772]'
                                            }`}
                                        >
                                            {item.badge}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>

                    <div className="space-y-1">
                        <p className="px-3 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-gray-500">
                            Gestão &amp; Finanças
                        </p>
                        {desktopManagementNav.map((item) => {
                            const Icon = item.icon;
                            const active = view === item.id;
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => setView(item.id)}
                                    className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-sm transition-all ${
                                        active
                                            ? 'bg-[#10d772] text-[#101b0d] font-extrabold shadow-sm'
                                            : 'text-gray-300 font-semibold hover:bg-white/10 hover:text-white'
                                    }`}
                                >
                                    <span className="flex items-center gap-2.5">
                                        <Icon size={18} />
                                        {item.label}
                                    </span>
                                    {(item.badge ?? 0) > 0 && (
                                        <span
                                            className={`px-2 py-0.5 rounded-full text-[10px] font-black tabular-nums ${
                                                active ? 'bg-[#101b0d] text-[#10d772]' : 'bg-white/15 text-[#10d772]'
                                            }`}
                                        >
                                            {item.badge}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>

                    <button
                        type="button"
                        onClick={() => navigate('/support')}
                        className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-gray-300 font-semibold hover:bg-white/10 hover:text-white transition-all text-sm"
                    >
                        <span className="flex items-center gap-2.5">
                            <HelpCircle size={18} />
                            Ajuda &amp; Suporte
                        </span>
                        <ChevronRight size={15} className="text-gray-400 shrink-0" />
                    </button>

                    <button
                        type="button"
                        onClick={() => navigate('/improve-map')}
                        className="w-full flex items-center justify-between px-3.5 py-3 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 text-left transition-all"
                    >
                        <div className="flex items-center gap-2.5 min-w-0">
                            <MapPin size={17} className="text-[#10d772] shrink-0" />
                            <div className="min-w-0">
                                <span className="block text-xs font-extrabold text-white">Melhorar Mapa</span>
                                <span className="block text-[10px] text-gray-400 truncate">
                                    Adicionar referências locais
                                </span>
                            </div>
                        </div>
                        <ChevronRight size={15} className="text-gray-400 shrink-0" />
                    </button>
                </nav>

                <div className="p-4 border-t border-white/10">
                    <Button
                        type="button"
                        variant="ghost"
                        onClick={() => void handleLogout()}
                        className="w-full justify-start text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-2xl font-bold h-11"
                    >
                        <LogOut size={17} className="mr-2" /> Terminar Sessão
                    </Button>
                </div>
            </aside>

            {/* Right / Main Workspace */}
            <div className="flex-1 flex flex-col min-w-0">
                {/* Mobile Top Header */}
                <header className="lg:hidden sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-gray-200/75 px-4 pb-3 pt-header-safe space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                            <Logo className="h-5" showWordmark showRegisteredMark={false} />
                            <div className="min-w-0 border-l border-gray-200 pl-2.5">
                                <p className="font-extrabold text-sm text-[#101b0d] truncate leading-tight">
                                    {fleet.name}
                                </p>
                                <p className="text-[10px] font-bold text-[#0a9e52] uppercase tracking-wider">
                                    {fleet.type === 'CORPORATE'
                                        ? 'Corporativa'
                                        : `Individual · ${fleet.owner_commission_rate}%`}
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                            <button
                                type="button"
                                onClick={() => navigate('/notifications')}
                                aria-label="Abrir Notificações"
                                className="relative w-9 h-9 rounded-full bg-[#f7f8f6] border border-gray-200/80 flex items-center justify-center text-[#101b0d]"
                            >
                                <Bell size={15} />
                                {unreadNotifs > 0 && (
                                    <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[#101b0d] text-[#10d772] text-[9px] font-black flex items-center justify-center">
                                        {unreadNotifs > 9 ? '9+' : unreadNotifs}
                                    </span>
                                )}
                            </button>
                            <button
                                type="button"
                                onClick={() => void loadSnapshot(fleet.id, true)}
                                aria-label="Actualizar dados da frota"
                                className="w-9 h-9 rounded-full bg-[#f7f8f6] border border-gray-200/80 flex items-center justify-center text-[#101b0d]"
                            >
                                <RefreshCw size={15} className={loadingSnapshot ? 'animate-spin text-[#0a9e52]' : ''} />
                            </button>
                            <button
                                type="button"
                                onClick={() => setView('account')}
                                aria-label="Abrir Conta e Definições"
                                className="w-9 h-9 rounded-full bg-[#101b0d] text-[#10d772] text-xs font-black flex items-center justify-center border-2 border-[#10d772]"
                            >
                                {ownerInitials}
                            </button>
                        </div>
                    </div>

                    {/* Contextual Mobile Sub-Tabs */}
                    {mobileBucket === 'operations' && (
                        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                            {(
                                [
                                    { id: 'drivers', label: `Motoristas (${snapshot.drivers.length})` },
                                    { id: 'vehicles', label: `Veículos (${snapshot.vehicles.length})` },
                                    { id: 'assignments', label: `Atribuições (${activeAssignmentsCount})` },
                                ] as const
                            ).map((sub) => (
                                <button
                                    key={sub.id}
                                    type="button"
                                    onClick={() => setView(sub.id)}
                                    className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold whitespace-nowrap transition-all ${
                                        view === sub.id
                                            ? 'bg-[#101b0d] text-white'
                                            : 'bg-[#f7f8f6] text-gray-600'
                                    }`}
                                >
                                    {sub.label}
                                </button>
                            ))}
                        </div>
                    )}

                    {mobileBucket === 'management' && (
                        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                            {(
                                [
                                    { id: 'documents', label: 'Documentos' },
                                    { id: 'maintenance', label: 'Manutenção' },
                                    { id: 'garages', label: 'Garagens' },
                                    { id: 'account', label: 'Conta' },
                                ] as const
                            ).map((sub) => (
                                <button
                                    key={sub.id}
                                    type="button"
                                    onClick={() => setView(sub.id)}
                                    className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold whitespace-nowrap transition-all ${
                                        view === sub.id
                                            ? 'bg-[#101b0d] text-white'
                                            : 'bg-[#f7f8f6] text-gray-600'
                                    }`}
                                >
                                    {sub.label}
                                </button>
                            ))}
                        </div>
                    )}
                </header>

                {/* Desktop Top Header */}
                <header className="hidden lg:flex items-center justify-between gap-4 px-8 py-5 bg-white/90 backdrop-blur-sm border-b border-gray-200/75 sticky top-0 z-20">
                    <div>
                        <h1 className="text-xl font-black text-[#101b0d] tracking-tight">
                            {VIEW_META[view].title}
                        </h1>
                        <p className="text-xs text-gray-500 mt-0.5">{VIEW_META[view].subtitle}</p>
                    </div>

                    <div className="flex items-center gap-2.5">
                        {fleet.invite_code && (
                            <button
                                type="button"
                                onClick={() => void handleCopyInvite()}
                                className="h-10 px-3.5 rounded-full bg-[#f7f8f6] border border-gray-200/80 hover:border-[#10d772] text-xs font-extrabold text-[#101b0d] flex items-center gap-2 transition-all"
                            >
                                <span className="text-gray-400">Convite:</span>
                                <span className="font-mono">{fleet.invite_code}</span>
                                <Copy size={13} className="text-[#0a9e52]" />
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => navigate('/notifications')}
                            aria-label="Abrir Notificações"
                            className="relative w-10 h-10 rounded-full bg-[#f7f8f6] border border-gray-200/80 hover:border-[#10d772] flex items-center justify-center text-[#101b0d]"
                        >
                            <Bell size={16} />
                            {unreadNotifs > 0 && (
                                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#101b0d] text-[#10d772] text-[9px] font-black flex items-center justify-center">
                                    {unreadNotifs > 9 ? '9+' : unreadNotifs}
                                </span>
                            )}
                        </button>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void loadSnapshot(fleet.id, true)}
                            className="h-10 rounded-full border-gray-200 bg-white font-extrabold text-xs px-4"
                        >
                            <RefreshCw
                                size={14}
                                className={`mr-1.5 text-[#0a9e52] ${loadingSnapshot ? 'animate-spin' : ''}`}
                            />
                            Actualizar
                        </Button>
                        <button
                            type="button"
                            onClick={() => setView('account')}
                            className="h-10 pl-1.5 pr-3.5 rounded-full bg-[#101b0d] text-white text-xs font-extrabold flex items-center gap-2"
                        >
                            <span className="w-7 h-7 rounded-full bg-[#10d772] text-[#101b0d] flex items-center justify-center font-black text-[11px]">
                                {ownerInitials}
                            </span>
                            <span className="max-w-[120px] truncate">{ownerName}</span>
                        </button>
                    </div>
                </header>

                {/* Scrollable Body with Bottom Safe Padding for Mobile Nav */}
                <main className="flex-1 px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-[calc(92px+env(safe-area-inset-bottom))] lg:pb-10 max-w-7xl w-full mx-auto space-y-5">
                    <FleetFeedbackBanner feedback={copyBanner} onDismiss={() => setCopyBanner(null)} />

                    {fleet.status === 'SUSPENDED' && (
                        <div
                            role="alert"
                            className="rounded-3xl bg-red-600 text-white p-4 flex items-start gap-3 text-sm shadow-lg"
                        >
                            <AlertCircle size={19} className="shrink-0 mt-0.5" />
                            <div>
                                <p className="font-black">Frota temporariamente suspensa pela equipa eLift</p>
                                <p className="text-xs text-red-100 mt-0.5">
                                    Os motoristas vinculados não podem ficar online nem receber novas atribuições até à reactivação pelo suporte.
                                </p>
                            </div>
                        </div>
                    )}

                    {snapshotError && (
                        <div
                            role="alert"
                            className="rounded-3xl bg-red-50 border border-red-200 p-4 flex items-center justify-between gap-3 text-sm font-semibold text-red-700"
                        >
                            <span className="flex items-center gap-2">
                                <AlertCircle size={17} /> {snapshotError}
                            </span>
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => void loadSnapshot(fleet.id, true)}
                                className="rounded-full border-red-200 bg-white text-red-700 font-bold"
                            >
                                Repetir
                            </Button>
                        </div>
                    )}

                    {view === 'overview' && (
                        <div className="space-y-5">
                            {/* Dark High-Contrast Hero Card */}
                            <section className="bg-[#101b0d] text-white rounded-3xl p-5 sm:p-6 shadow-xl relative overflow-hidden">
                                <div className="absolute -right-10 -top-10 w-44 h-44 rounded-full bg-[#10d772]/15 blur-2xl pointer-events-none" />
                                <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
                                    <div className="space-y-2">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full bg-[#10d772]/20 text-[#10d772]">
                                                Receita Bruta Hoje
                                            </span>
                                            {overview.earningsDeltaPct !== null && (
                                                <span
                                                    className={`text-[11px] font-extrabold px-2.5 py-1 rounded-full tabular-nums ${
                                                        overview.earningsDeltaPct >= 0
                                                            ? 'bg-[#10d772]/20 text-[#10d772]'
                                                            : 'bg-red-500/20 text-red-300'
                                                    }`}
                                                >
                                                    {overview.earningsDeltaPct >= 0 ? '+' : ''}
                                                    {overview.earningsDeltaPct}% vs ontem
                                                </span>
                                            )}
                                        </div>
                                        <div className="text-3xl sm:text-4xl font-black tracking-tight tabular-nums">
                                            {formatMzn(overview.earningsToday)}
                                        </div>
                                        <p className="text-xs text-gray-300">
                                            Lucro estimado da frota hoje:{' '}
                                            <strong className="text-[#10d772] tabular-nums">
                                                {formatMzn(overview.fleetProfitToday)}
                                            </strong>{' '}
                                            · {overview.tripsToday}{' '}
                                            {overview.tripsToday === 1 ? 'viagem concluída' : 'viagens concluídas'}
                                        </p>
                                    </div>

                                    <div className="bg-white/10 border border-white/10 rounded-2xl p-4 flex flex-col sm:flex-row md:flex-col lg:flex-row sm:items-center justify-between gap-3">
                                        <div>
                                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400 block">
                                                Código de Convite
                                            </span>
                                            <span className="font-mono font-black text-lg text-[#10d772] tracking-wider">
                                                {fleet.invite_code || '—'}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <Button
                                                type="button"
                                                size="sm"
                                                onClick={() => void handleCopyInvite()}
                                                className="h-9 rounded-full bg-[#10d772] hover:bg-[#0dc065] text-[#101b0d] font-extrabold text-xs px-3.5"
                                            >
                                                <Copy size={13} className="mr-1" /> Copiar
                                            </Button>
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                onClick={() => void handleShareInvite()}
                                                className="h-9 rounded-full bg-transparent border-white/20 text-white hover:bg-white/10 font-extrabold text-xs px-3"
                                            >
                                                <Share2 size={13} />
                                            </Button>
                                        </div>
                                    </div>
                                </div>
                            </section>

                            {/* Onboarding Setup Checklist when starting */}
                            {showChecklist && (
                                <section className="bg-white rounded-3xl p-5 border border-[#10d772]/40 shadow-sm space-y-3">
                                    <div className="flex items-center justify-between">
                                        <h2 className="font-extrabold text-sm text-[#101b0d]">
                                            Primeiros passos da frota
                                        </h2>
                                        <span className="text-[11px] font-extrabold text-[#0a9e52]">
                                            Configuração rápida
                                        </span>
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                                        <button
                                            type="button"
                                            onClick={() => setView('vehicles')}
                                            className={`p-3.5 rounded-2xl border text-left flex items-center justify-between gap-2 ${
                                                snapshot.vehicles.length > 0
                                                    ? 'bg-[#10d772]/10 border-[#10d772]/35'
                                                    : 'bg-[#f7f8f6] border-gray-200/80 hover:border-[#10d772]'
                                            }`}
                                        >
                                            <div>
                                                <p className="text-xs font-extrabold text-[#101b0d]">
                                                    1. Registar viatura
                                                </p>
                                                <p className="text-[11px] text-gray-500">
                                                    {snapshot.vehicles.length > 0
                                                        ? `${snapshot.vehicles.length} registada(s)`
                                                        : 'Lift Drive, Txopela, Bike ou Carga'}
                                                </p>
                                            </div>
                                            {snapshot.vehicles.length > 0 ? (
                                                <CheckCircle2 size={17} className="text-[#0a9e52] shrink-0" />
                                            ) : (
                                                <ArrowRight size={15} className="text-gray-400 shrink-0" />
                                            )}
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => void handleCopyInvite()}
                                            className={`p-3.5 rounded-2xl border text-left flex items-center justify-between gap-2 ${
                                                snapshot.drivers.length > 0
                                                    ? 'bg-[#10d772]/10 border-[#10d772]/35'
                                                    : 'bg-[#f7f8f6] border-gray-200/80 hover:border-[#10d772]'
                                            }`}
                                        >
                                            <div>
                                                <p className="text-xs font-extrabold text-[#101b0d]">
                                                    2. Convidar motoristas
                                                </p>
                                                <p className="text-[11px] text-gray-500">
                                                    {snapshot.drivers.length > 0
                                                        ? `${snapshot.drivers.length} vinculado(s)`
                                                        : `Partilhar código ${fleet.invite_code || ''}`}
                                                </p>
                                            </div>
                                            {snapshot.drivers.length > 0 ? (
                                                <CheckCircle2 size={17} className="text-[#0a9e52] shrink-0" />
                                            ) : (
                                                <Copy size={15} className="text-gray-400 shrink-0" />
                                            )}
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => setView('assignments')}
                                            className={`p-3.5 rounded-2xl border text-left flex items-center justify-between gap-2 ${
                                                activeAssignmentsCount > 0
                                                    ? 'bg-[#10d772]/10 border-[#10d772]/35'
                                                    : 'bg-[#f7f8f6] border-gray-200/80 hover:border-[#10d772]'
                                            }`}
                                        >
                                            <div>
                                                <p className="text-xs font-extrabold text-[#101b0d]">
                                                    3. Atribuir viatura 1:1
                                                </p>
                                                <p className="text-[11px] text-gray-500">
                                                    {activeAssignmentsCount > 0
                                                        ? `${activeAssignmentsCount} activa(s)`
                                                        : 'Vincular motorista ao veículo'}
                                                </p>
                                            </div>
                                            {activeAssignmentsCount > 0 ? (
                                                <CheckCircle2 size={17} className="text-[#0a9e52] shrink-0" />
                                            ) : (
                                                <ArrowRight size={15} className="text-gray-400 shrink-0" />
                                            )}
                                        </button>
                                    </div>
                                </section>
                            )}

                            {/* 4 Real KPI Cards */}
                            <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                                <StatCard
                                    title="Motoristas Online"
                                    value={`${overview.onlineDriversCount} / ${overview.activeDriversCount}`}
                                    subtitle={
                                        overview.availabilityPct !== null
                                            ? `${overview.availabilityPct}% disponíveis agora`
                                            : 'Sem motoristas activos'
                                    }
                                    icon={Users}
                                    badge={overview.onlineDriversCount > 0 ? 'Ao vivo' : undefined}
                                    badgeTone="positive"
                                    onClick={() => setView('drivers')}
                                />
                                <StatCard
                                    title="Viagens Concluídas"
                                    value={String(overview.completedTripsTotal)}
                                    subtitle={`${overview.tripsToday} realizadas hoje`}
                                    icon={Activity}
                                    onClick={() => setView('financials')}
                                />
                                <StatCard
                                    title="Distância Percorrida"
                                    value={`${overview.totalDistanceKm.toLocaleString('pt-MZ')} km`}
                                    subtitle={`${overview.activeVehiclesCount} de ${overview.totalVehiclesCount} viaturas activas`}
                                    icon={Route}
                                    onClick={() => setView('vehicles')}
                                />
                                <StatCard
                                    title="Avaliação Média"
                                    value={
                                        overview.averageRating !== null
                                            ? `${overview.averageRating.toFixed(2)} ★`
                                            : 'Sem notas'
                                    }
                                    subtitle={
                                        overview.ratedDriversCount > 0
                                            ? `Baseada em ${overview.ratedDriversCount} motorista(s)`
                                            : 'Aguarda avaliações reais'
                                    }
                                    icon={Star}
                                    onClick={() => setView('drivers')}
                                />
                            </section>

                            {/* Operational Alerts & Availability */}
                            <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                                <div className="lg:col-span-2 bg-white rounded-3xl p-5 border border-gray-200/80 shadow-sm space-y-3">
                                    <div className="flex items-center justify-between">
                                        <h2 className="font-extrabold text-base text-[#101b0d]">
                                            Alertas Operacionais
                                        </h2>
                                        <span className="text-[11px] font-extrabold text-gray-500 tabular-nums">
                                            {overview.alerts.length} {overview.alerts.length === 1 ? 'aviso' : 'avisos'}
                                        </span>
                                    </div>

                                    {overview.alerts.length === 0 ? (
                                        <div className="rounded-2xl bg-[#10d772]/10 border border-[#10d772]/30 p-4 flex items-center gap-3">
                                            <CheckCircle2 size={19} className="text-[#0a9e52] shrink-0" />
                                            <div>
                                                <p className="text-sm font-extrabold text-[#101b0d]">
                                                    Operação regularizada
                                                </p>
                                                <p className="text-xs text-gray-600">
                                                    Sem documentos expirados, pendências ou viaturas bloqueadas em oficina.
                                                </p>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="space-y-2">
                                            {overview.alerts.map((alert) => {
                                                const toneClass =
                                                    alert.severity === 'critical'
                                                        ? 'bg-red-50/90 border-red-200 text-red-900'
                                                        : alert.severity === 'warning'
                                                          ? 'bg-amber-50/90 border-amber-200 text-amber-900'
                                                          : 'bg-[#f7f8f6] border-gray-200 text-[#101b0d]';
                                                return (
                                                    <button
                                                        key={alert.id}
                                                        type="button"
                                                        onClick={() => setView(alert.targetView)}
                                                        className={`w-full rounded-2xl p-3.5 border text-left flex items-center justify-between gap-3 hover:border-[#10d772] transition-all ${toneClass}`}
                                                    >
                                                        <div className="min-w-0">
                                                            <p className="text-xs font-extrabold">{alert.title}</p>
                                                            <p className="text-[11px] opacity-85 mt-0.5 truncate">
                                                                {alert.description}
                                                            </p>
                                                        </div>
                                                        <ChevronRight size={16} className="shrink-0 opacity-70" />
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>

                                {/* Fleet Health + Improve Map Card */}
                                <div className="space-y-4">
                                    <div className="bg-white rounded-3xl p-5 border border-gray-200/80 shadow-sm space-y-3">
                                        <h3 className="font-extrabold text-sm text-[#101b0d]">Estado das Viaturas</h3>
                                        <div>
                                            <div className="flex justify-between text-xs font-bold mb-1.5">
                                                <span className="text-gray-500">Disponíveis para operar</span>
                                                <span className="text-[#101b0d] tabular-nums">
                                                    {overview.activeVehiclesCount} / {overview.totalVehiclesCount}
                                                </span>
                                            </div>
                                            <div className="w-full h-2.5 rounded-full bg-gray-100 overflow-hidden">
                                                <div
                                                    className="h-full bg-[#10d772] rounded-full transition-all"
                                                    style={{
                                                        width: `${
                                                            overview.totalVehiclesCount > 0
                                                                ? Math.round(
                                                                      (overview.activeVehiclesCount /
                                                                          overview.totalVehiclesCount) *
                                                                          100
                                                                  )
                                                                : 0
                                                        }%`,
                                                    }}
                                                />
                                            </div>
                                        </div>
                                        <div className="flex justify-between text-xs pt-1">
                                            <span className="text-gray-500">Em manutenção</span>
                                            <span className="font-extrabold text-amber-700 tabular-nums">
                                                {overview.maintenanceVehiclesCount}
                                            </span>
                                        </div>
                                        <div className="flex justify-between text-xs">
                                            <span className="text-gray-500">Atribuições 1:1 activas</span>
                                            <span className="font-extrabold text-[#101b0d] tabular-nums">
                                                {activeAssignmentsCount}
                                            </span>
                                        </div>
                                    </div>

                                    <button
                                        type="button"
                                        onClick={() => navigate('/improve-map')}
                                        className="w-full bg-[#101b0d] hover:bg-black text-white rounded-3xl p-4 flex items-center justify-between gap-3 text-left shadow-md transition-all"
                                    >
                                        <div className="flex items-center gap-3">
                                            <div className="w-10 h-10 rounded-2xl bg-[#10d772] text-[#101b0d] flex items-center justify-center shrink-0">
                                                <MapPin size={18} />
                                            </div>
                                            <div>
                                                <p className="text-sm font-extrabold">Melhorar Mapa eLift</p>
                                                <p className="text-[11px] text-gray-300">
                                                    Adicione pontos locais da sua cidade
                                                </p>
                                            </div>
                                        </div>
                                        <ChevronRight size={17} className="text-[#10d772] shrink-0" />
                                    </button>
                                </div>
                            </section>

                            {/* Real Drivers Preview */}
                            <section className="space-y-3">
                                <div className="flex items-center justify-between">
                                    <h2 className="font-extrabold text-base text-[#101b0d]">
                                        Motoristas da Frota
                                    </h2>
                                    <button
                                        type="button"
                                        onClick={() => setView('drivers')}
                                        className="text-xs font-extrabold text-[#0a9e52] hover:underline"
                                    >
                                        Ver todos ({snapshot.drivers.length}) →
                                    </button>
                                </div>
                                <DriversTable
                                    fleet={fleet}
                                    drivers={snapshot.drivers}
                                    vehicles={snapshot.vehicles}
                                    assignments={snapshot.assignments}
                                    trips={snapshot.trips}
                                    settlements={snapshot.settlements}
                                    limit={5}
                                    compactOverview
                                    onRefresh={() => loadSnapshot(fleet.id, false)}
                                    onNavigateToView={setView}
                                />
                            </section>
                        </div>
                    )}

                    {view === 'drivers' && (
                        <DriversTable
                            fleet={fleet}
                            drivers={snapshot.drivers}
                            vehicles={snapshot.vehicles}
                            assignments={snapshot.assignments}
                            trips={snapshot.trips}
                            settlements={snapshot.settlements}
                            onRefresh={() => loadSnapshot(fleet.id, false)}
                            onNavigateToView={setView}
                        />
                    )}

                    {view === 'vehicles' && (
                        <VehiclesTable
                            fleet={fleet}
                            vehicles={snapshot.vehicles}
                            assignments={snapshot.assignments}
                            drivers={snapshot.drivers}
                            garages={snapshot.garages}
                            onRefresh={() => loadSnapshot(fleet.id, false)}
                            onNavigateToView={setView}
                        />
                    )}

                    {view === 'assignments' && (
                        <AssignmentsPanel
                            fleet={fleet}
                            drivers={snapshot.drivers}
                            vehicles={snapshot.vehicles}
                            assignments={snapshot.assignments}
                            onRefresh={() => loadSnapshot(fleet.id, false)}
                        />
                    )}

                    {view === 'map' && (
                        <FleetMapPanel
                            drivers={snapshot.drivers}
                            vehicles={snapshot.vehicles}
                            assignments={snapshot.assignments}
                            trips={snapshot.trips}
                            garages={snapshot.garages}
                            onNavigateToView={setView}
                        />
                    )}

                    {view === 'financials' && (
                        <FinancialsPanel
                            fleet={fleet}
                            drivers={snapshot.drivers}
                            vehicles={snapshot.vehicles}
                            assignments={snapshot.assignments}
                            trips={snapshot.trips}
                            transactions={snapshot.transactions}
                            maintenance={snapshot.maintenance}
                            settlements={snapshot.settlements}
                            onFleetUpdated={(updated) => setFleet(updated)}
                            onRefresh={() => loadSnapshot(fleet.id, false)}
                        />
                    )}

                    {view === 'documents' && (
                        <DocumentsReviewPanel
                            drivers={snapshot.drivers}
                            vehicles={snapshot.vehicles}
                            onRefresh={() => loadSnapshot(fleet.id, false)}
                        />
                    )}

                    {view === 'maintenance' && (
                        <MaintenancePanel
                            fleet={fleet}
                            vehicles={snapshot.vehicles}
                            maintenance={snapshot.maintenance}
                            onRefresh={() => loadSnapshot(fleet.id, false)}
                        />
                    )}

                    {view === 'garages' && (
                        <GaragesPanel
                            fleet={fleet}
                            garages={snapshot.garages}
                            vehicles={snapshot.vehicles}
                            onRefresh={() => loadSnapshot(fleet.id, false)}
                        />
                    )}

                    {view === 'account' && (
                        <FleetAccountPanel
                            fleet={fleet}
                            ownerEmail={user?.email ?? null}
                            ownerName={ownerName}
                            onFleetUpdated={(updated) => setFleet(updated)}
                            onLogout={handleLogout}
                        />
                    )}
                </main>
            </div>

            {/* Mobile Fixed Bottom Pill Nav */}
            <FleetBottomNav
                activeView={view}
                onSelectView={setView}
                operationsAlertCount={operationsAlertCount}
                managementAlertCount={managementAlertCount}
            />

            <PermissionSetupSheet
                isOpen={permissionSheetOpen}
                onClose={() => setPermissionSheetOpen(false)}
                role="fleet"
                geoStatus={geoPermStatus}
                notifStatus={getNotificationsPermissionStatus()}
                accuracy={null}
                onRetryGps={() => {
                    void getGeolocationPermissionStatus().then(setGeoPermStatus);
                }}
            />
        </div>
    );
}
