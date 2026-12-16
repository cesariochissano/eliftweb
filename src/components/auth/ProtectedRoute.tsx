import { Navigate, useLocation } from 'react-router-dom';
import { getDefaultRouteForRole, needsRoleSelection, useAuthStore } from '../../stores/useAuthStore';
import type { UserRole } from '../../stores/useAuthStore';
import { Loader2, AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from '../ui/button';

interface ProtectedRouteProps {
    children: React.ReactNode;
    allowedRoles?: UserRole[];
}

export default function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
    const { user, profile, profileError, loading, initialized, fetchProfile, logout } = useAuthStore();
    const location = useLocation();

    if (loading && !initialized) {
        return (
            <div className="h-screen w-full flex flex-col items-center justify-center bg-gray-50">
                <Loader2 className="animate-spin text-primary mb-4" size={40} />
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
                    <Button onClick={() => void fetchProfile(user.id)} className="gap-2">
                        <RefreshCw size={16} /> Tentar novamente
                    </Button>
                    <Button variant="outline" onClick={() => void logout()}>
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

    return <>{children}</>;
}
