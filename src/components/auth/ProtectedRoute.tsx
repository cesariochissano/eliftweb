import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { getDefaultRouteForRole, needsRoleSelection, useAuthStore } from '../../stores/useAuthStore';
import type { UserRole } from '../../stores/useAuthStore';
import {
    buildFallbackAdminAccessFromRole,
    resolveFirstAllowedAdminRoute,
    resolveHasAdminPermission,
    type AdminModulePermission,
} from '../../services/admin-rbac-core';
import { Loader2, AlertTriangle, RefreshCw, ShieldOff } from 'lucide-react';
import { Button } from '../ui/button';

interface ProtectedRouteProps {
    children: React.ReactNode;
    allowedRoles?: UserRole[];
    requiredAdminPermission?: AdminModulePermission | 'team';
}

export default function ProtectedRoute({
    children,
    allowedRoles,
    requiredAdminPermission,
}: ProtectedRouteProps) {
    const { user, profile, adminAccess, profileError, loading, initialized, fetchProfile, logout } = useAuthStore();
    const location = useLocation();
    const navigate = useNavigate();

    if (loading && !initialized) {
        return (
            <div className="h-screen w-full flex flex-col items-center justify-center bg-[#f7f8f6]">
                <Loader2 className="animate-spin text-[#10d772] mb-4" size={40} />
                <p className="text-gray-500 font-medium">Verificando permissões...</p>
            </div>
        );
    }

    if (!user) {
        return <Navigate to="/" state={{ from: location }} replace />;
    }

    if (initialized && profileError && !profile) {
        return (
            <div className="h-screen w-full flex flex-col items-center justify-center bg-gray-50 p-6 text-center">
                <div className="w-14 h-14 bg-amber-100 text-amber-700 rounded-full flex items-center justify-center mb-4">
                    <AlertTriangle size={28} />
                </div>
                <h2 className="text-lg font-bold text-gray-900 mb-2">Erro ao carregar perfil</h2>
                <p className="text-sm text-gray-500 max-w-sm mb-6">
                    Não foi possível validar os seus dados de acesso. Verifique a ligação e tente novamente.
                </p>
                <div className="flex gap-3">
                    <Button onClick={() => void fetchProfile(user.id)} className="gap-2 rounded-full">
                        <RefreshCw size={16} /> Tentar novamente
                    </Button>
                    <Button variant="outline" onClick={() => void logout()} className="rounded-full">
                        Sair
                    </Button>
                </div>
            </div>
        );
    }

    if (initialized && !profile) {
        return <Navigate to="/auth/complete-profile" replace />;
    }

    if (initialized && profile && needsRoleSelection(profile)) {
        return <Navigate to="/auth/role" replace />;
    }

    if (allowedRoles && profile && (!profile.role || !allowedRoles.includes(profile.role))) {
        return <Navigate to={getDefaultRouteForRole(profile.role)} replace />;
    }

    if (requiredAdminPermission && profile) {
        const effectiveAccess = adminAccess ?? buildFallbackAdminAccessFromRole(profile.role);
        if (!effectiveAccess.isAdmin || !effectiveAccess.isActive) {
            return (
                <div className="h-dvh w-full flex flex-col items-center justify-center bg-[#f7f8f6] p-6 text-center">
                    <div className="w-14 h-14 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mb-4">
                        <ShieldOff size={28} />
                    </div>
                    <h2 className="text-lg font-black text-[#101b0d] mb-2">Acesso administrativo suspenso</h2>
                    <p className="text-sm text-gray-500 max-w-sm mb-6">
                        A sua conta de gestor está temporariamente desactivada. Contacte o Administrador principal da eLift.
                    </p>
                    <div className="flex gap-3">
                        <Button onClick={() => navigate('/home', { replace: true })} className="rounded-full bg-[#101b0d] text-white">
                            Ir para Início
                        </Button>
                        <Button variant="outline" onClick={() => void logout()} className="rounded-full">
                            Terminar Sessão
                        </Button>
                    </div>
                </div>
            );
        }

        if (!resolveHasAdminPermission(effectiveAccess, requiredAdminPermission)) {
            const safeTarget = resolveFirstAllowedAdminRoute(effectiveAccess);
            if (safeTarget !== location.pathname) {
                return <Navigate to={safeTarget} replace />;
            }
            return <Navigate to="/home" replace />;
        }
    }

    return <>{children}</>;
}
