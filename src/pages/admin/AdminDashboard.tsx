import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Activity,
    Car,
    CheckCircle2,
    CreditCard,
    FileText,
    MapPinned,
    MessageSquare,
    ShieldAlert,
    ShieldCheck,
    Truck,
    Users,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { formatMzn } from '../../services/fleet-core';
import { parseTripMoney } from '../../services/trip-request.validation';
import { useAuthStore } from '../../stores/useAuthStore';
import {
    buildFallbackAdminAccessFromRole,
    resolveHasAdminPermission,
} from '../../services/admin-rbac-core';

export default function AdminDashboard() {
    const navigate = useNavigate();
    const { profile, adminAccess } = useAuthStore();
    const [stats, setStats] = useState({
        totalUsers: 0,
        totalDrivers: 0,
        totalTrips: 0,
        totalRevenue: null as number | null,
    });
    const [pendingDocs, setPendingDocs] = useState(0);
    const [openSos, setOpenSos] = useState(0);

    const effectiveAccess = useMemo(
        () => adminAccess ?? buildFallbackAdminAccessFromRole(profile?.role),
        [adminAccess, profile?.role]
    );

    const isSuperAdmin = effectiveAccess.tier === 'SUPER_ADMIN';
    const canVerifications = resolveHasAdminPermission(effectiveAccess, 'verifications');
    const canSos = resolveHasAdminPermission(effectiveAccess, 'safety_sos');
    const canSupport = resolveHasAdminPermission(effectiveAccess, 'support');
    const canFleets = resolveHasAdminPermission(effectiveAccess, 'fleets');
    const canMaps = resolveHasAdminPermission(effectiveAccess, 'maps');
    const canFinancials = resolveHasAdminPermission(effectiveAccess, 'financials');

    useEffect(() => {
        let active = true;
        const load = async () => {
            const { data: rpcData, error: rpcErr } = await supabase.rpc('get_admin_dashboard_summary');
            if (!active) return;

            if (
                !rpcErr
                && rpcData
                && !Array.isArray(rpcData)
                && typeof rpcData === 'object'
                && 'total_users' in rpcData
            ) {
                const s = rpcData as Record<string, unknown>;
                setStats({
                    totalUsers: Number(s.total_users ?? 0),
                    totalDrivers: Number(s.total_drivers ?? 0),
                    totalTrips: Number(s.total_trips ?? 0),
                    totalRevenue: s.platform_revenue === null || s.platform_revenue === undefined
                        ? null
                        : Math.round(Number(s.platform_revenue)),
                });
                setPendingDocs(Number(s.pending_docs ?? 0));
                setOpenSos(Number(s.open_sos ?? 0));
                return;
            }

            // Fallback when running under legacy/mocked REST tests
            const [usersRes, driversRes, tripsRes, pendingRes, sosRes, txRes] = await Promise.all([
                supabase.from('profiles').select('id', { count: 'exact', head: true }),
                supabase.from('drivers').select('id', { count: 'exact', head: true }),
                supabase.from('trips').select('id', { count: 'exact', head: true }),
                canVerifications
                    ? supabase.from('drivers').select('id', { count: 'exact', head: true }).eq('document_status', 'PENDING')
                    : Promise.resolve({ count: 0 }),
                canSos
                    ? supabase
                          .from('safety_alerts')
                          .select('id', { count: 'exact', head: true })
                          .in('status', ['OPEN', 'ACKNOWLEDGED'])
                    : Promise.resolve({ count: 0 }),
                canFinancials
                    ? supabase.from('transactions').select('amount').eq('type', 'DEBIT')
                    : Promise.resolve({ data: null }),
            ]);

            if (!active) return;

            const platformProfit = canFinancials
                ? Math.round(
                      Math.abs(
                          ((txRes.data ?? []) as Array<{ amount: number | string | null }>).reduce((acc, tx) => {
                              const parsed = parseTripMoney(tx.amount);
                              return acc + (Number.isFinite(parsed) ? parsed : 0);
                          }, 0)
                      )
                  )
                : null;

            setStats({
                totalUsers: usersRes.count ?? 0,
                totalDrivers: driversRes.count ?? 0,
                totalTrips: tripsRes.count ?? 0,
                totalRevenue: platformProfit,
            });
            setPendingDocs(pendingRes.count ?? 0);
            setOpenSos(sosRes.count ?? 0);
        };

        void load();
        return () => {
            active = false;
        };
    }, [canVerifications, canSos, canFinancials]);

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-2xl font-black text-[#101b0d] tracking-tight">Visão Global eLift</h1>
                <p className="text-sm text-gray-500">Indicadores reais da operação, segurança e moderação.</p>
            </div>

            {canSos && openSos > 0 && (
                <button
                    type="button"
                    onClick={() => navigate('/admin/safety-alerts')}
                    className="w-full bg-red-600 hover:bg-red-700 text-white rounded-3xl p-5 flex items-center justify-between gap-4 text-left shadow-lg transition-all"
                >
                    <div className="flex items-center gap-3.5">
                        <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
                            <ShieldAlert size={24} />
                        </div>
                        <div>
                            <h2 className="font-black text-base">Central SOS: {openSos} alerta(s) activo(s)</h2>
                            <p className="text-xs text-red-100 mt-0.5">
                                Toque para visualizar localização e contactos de confiança.
                            </p>
                        </div>
                    </div>
                    <span className="px-3.5 py-1.5 rounded-full bg-white text-red-700 text-xs font-black shrink-0">
                        Atender →
                    </span>
                </button>
            )}

            {/* Pending Verifications Banner */}
            {canVerifications && (
                <button
                    type="button"
                    onClick={() => navigate('/admin/verifications')}
                    className="w-full bg-[#101b0d] hover:bg-black text-white rounded-3xl p-5 sm:p-6 flex items-center justify-between gap-4 text-left shadow-xl transition-all"
                >
                    <div className="flex items-center gap-4">
                        <div className="w-12 h-12 rounded-2xl bg-[#10d772]/20 text-[#10d772] flex items-center justify-center shrink-0">
                            <FileText size={22} />
                        </div>
                        <div>
                            <h2 className="text-base sm:text-lg font-extrabold">Verificações Pendentes</h2>
                            <p className="text-xs sm:text-sm text-gray-300 mt-0.5">
                                {pendingDocs} {pendingDocs === 1 ? 'motorista aguarda' : 'motoristas aguardam'} validação documental
                            </p>
                        </div>
                    </div>
                    <CheckCircle2 className="text-[#10d772] shrink-0" size={22} />
                </button>
            )}

            {/* Global Stat Cards (All Clickable) */}
            <div className={`grid grid-cols-2 ${canFinancials ? 'lg:grid-cols-4' : 'lg:grid-cols-3'} gap-3 sm:gap-4`}>
                <button
                    type="button"
                    onClick={() => navigate('/admin/users')}
                    className="bg-white p-5 rounded-3xl border border-gray-200/80 shadow-sm text-left hover:border-[#10d772] transition-all"
                >
                    <div className="w-10 h-10 rounded-2xl bg-[#f7f8f6] text-[#101b0d] flex items-center justify-center mb-3">
                        <Users size={19} />
                    </div>
                    <div className="text-2xl font-black text-[#101b0d] tabular-nums">{stats.totalUsers}</div>
                    <div className="text-xs font-bold text-gray-500 mt-0.5">Total Utilizadores →</div>
                </button>

                <button
                    type="button"
                    onClick={() => navigate('/admin/verifications')}
                    className="bg-white p-5 rounded-3xl border border-gray-200/80 shadow-sm text-left hover:border-[#10d772] transition-all"
                >
                    <div className="w-10 h-10 rounded-2xl bg-[#f7f8f6] text-[#101b0d] flex items-center justify-center mb-3">
                        <Car size={19} />
                    </div>
                    <div className="text-2xl font-black text-[#101b0d] tabular-nums">{stats.totalDrivers}</div>
                    <div className="text-xs font-bold text-gray-500 mt-0.5">Total Motoristas →</div>
                </button>

                <button
                    type="button"
                    onClick={() => navigate('/admin/trips')}
                    className="bg-white p-5 rounded-3xl border border-gray-200/80 shadow-sm text-left hover:border-[#10d772] transition-all"
                >
                    <div className="w-10 h-10 rounded-2xl bg-[#10d772]/15 text-[#0a9e52] flex items-center justify-center mb-3">
                        <Activity size={19} />
                    </div>
                    <div className="text-2xl font-black text-[#101b0d] tabular-nums">{stats.totalTrips}</div>
                    <div className="text-xs font-bold text-gray-500 mt-0.5">Viagens na Rede →</div>
                </button>

                {canFinancials && stats.totalRevenue !== null && (
                    <button
                        type="button"
                        onClick={() => navigate('/admin/financials')}
                        className="bg-[#101b0d] text-white p-5 rounded-3xl shadow-lg text-left hover:bg-black transition-all"
                    >
                        <div className="w-10 h-10 rounded-2xl bg-[#10d772]/20 text-[#10d772] flex items-center justify-center mb-3">
                            <CreditCard size={19} />
                        </div>
                        <div className="text-2xl font-black text-[#10d772] tabular-nums">
                            {formatMzn(stats.totalRevenue)}
                        </div>
                        <div className="text-xs font-bold text-gray-300 mt-0.5">Comissões Registadas</div>
                    </button>
                )}
            </div>

            {/* Quick Navigation Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {canSupport && (
                    <button
                        type="button"
                        onClick={() => navigate('/admin/tickets')}
                        className="bg-white rounded-3xl p-5 border border-gray-200/80 shadow-sm flex items-center gap-4 text-left hover:border-[#10d772] transition-all"
                    >
                        <div className="w-11 h-11 rounded-2xl bg-[#f7f8f6] text-[#101b0d] flex items-center justify-center shrink-0">
                            <MessageSquare size={20} />
                        </div>
                        <div>
                            <h3 className="font-extrabold text-[#101b0d] text-base">Suporte ao Cliente</h3>
                            <p className="text-xs text-gray-500">Responder tickets e relatos de viagem</p>
                        </div>
                    </button>
                )}

                {canFleets && (
                    <button
                        type="button"
                        onClick={() => navigate('/admin/fleets')}
                        className="bg-white rounded-3xl p-5 border border-gray-200/80 shadow-sm flex items-center gap-4 text-left hover:border-[#10d772] transition-all"
                    >
                        <div className="w-11 h-11 rounded-2xl bg-[#f7f8f6] text-[#101b0d] flex items-center justify-center shrink-0">
                            <Truck size={20} />
                        </div>
                        <div>
                            <h3 className="font-extrabold text-[#101b0d] text-base">Gerir Frotas</h3>
                            <p className="text-xs text-gray-500">Frotas individuais, corporativas e estados</p>
                        </div>
                    </button>
                )}

                {canMaps && (
                    <button
                        type="button"
                        onClick={() => navigate('/admin/map-contributions')}
                        className="bg-white rounded-3xl p-5 border border-gray-200/80 shadow-sm flex items-center gap-4 text-left hover:border-[#10d772] transition-all"
                    >
                        <div className="w-11 h-11 rounded-2xl bg-[#f7f8f6] text-[#101b0d] flex items-center justify-center shrink-0">
                            <MapPinned size={20} />
                        </div>
                        <div>
                            <h3 className="font-extrabold text-[#101b0d] text-base">Mapa &amp; Catálogo MZ</h3>
                            <p className="text-xs text-gray-500">Aprovar novos locais submetidos no mapa</p>
                        </div>
                    </button>
                )}

                {canSos && (
                    <button
                        type="button"
                        onClick={() => navigate('/admin/safety-alerts')}
                        className="bg-white rounded-3xl p-5 border border-gray-200/80 shadow-sm flex items-center gap-4 text-left hover:border-[#10d772] transition-all"
                    >
                        <div className="w-11 h-11 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                            <ShieldAlert size={20} />
                        </div>
                        <div>
                            <h3 className="font-extrabold text-[#101b0d] text-base">Central SOS</h3>
                            <p className="text-xs text-gray-500">Acompanhar e encerrar alertas de emergência</p>
                        </div>
                    </button>
                )}

                {isSuperAdmin && (
                    <button
                        type="button"
                        onClick={() => navigate('/admin/team')}
                        className="bg-[#101b0d] text-white rounded-3xl p-5 shadow-md flex items-center gap-4 text-left hover:bg-black transition-all sm:col-span-2"
                    >
                        <div className="w-11 h-11 rounded-2xl bg-[#10d772]/20 text-[#10d772] flex items-center justify-center shrink-0">
                            <ShieldCheck size={21} />
                        </div>
                        <div className="min-w-0 flex-1">
                            <h3 className="font-extrabold text-base">Equipa Admin &amp; Hierarquia de Acessos</h3>
                            <p className="text-xs text-gray-300">
                                Adicionar gestores, definir tipos de acesso por módulo e auditar alterações
                            </p>
                        </div>
                    </button>
                )}
            </div>
        </div>
    );
}
