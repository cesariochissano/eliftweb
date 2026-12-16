import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Car, Loader2, Truck, User, type LucideIcon } from 'lucide-react';
import AuthPageShell from '../../components/auth/AuthPageShell';
import { Button } from '../../components/ui/button';
import { cn } from '../../lib/utils';
import { supabase } from '../../lib/supabase';
import { formatSupabaseError } from '../../services/trip-dispatch-core';
import { getDefaultRouteForRole, useAuthStore } from '../../stores/useAuthStore';

type SelectableRole = 'PASSENGER' | 'DRIVER' | 'FLEET_MANAGER';

interface RoleCardProps {
    id: SelectableRole;
    selected: boolean;
    onSelect: (role: SelectableRole) => void;
    icon: LucideIcon;
    title: string;
    desc: string;
    wide?: boolean;
}

function RoleCard({ id, selected, onSelect, icon: Icon, title, desc, wide = false }: RoleCardProps) {
    return (
        <button
            type="button"
            onClick={() => onSelect(id)}
            className={cn(
                'w-full rounded-3xl border-2 p-4 sm:p-5 transition-all text-left flex',
                wide ? 'flex-row items-center gap-4 min-h-[96px]' : 'flex-col items-start justify-between min-h-[144px]',
                selected
                    ? 'border-[#10d772] bg-[#10d772]/10 shadow-sm'
                    : 'border-gray-200/80 bg-white hover:border-gray-300 hover:bg-gray-50/70'
            )}
        >
            <div
                className={cn(
                    'w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 transition-colors',
                    selected ? 'bg-[#101b0d] text-[#10d772]' : 'bg-gray-100 text-[#101b0d]'
                )}
            >
                <Icon size={24} />
            </div>
            <div className={wide ? 'min-w-0' : 'mt-3'}>
                <h3 className="font-extrabold text-base sm:text-lg text-[#101b0d] leading-tight">
                    {title}
                </h3>
                <p className="text-xs text-[#6b7280] mt-1 leading-relaxed">{desc}</p>
            </div>
        </button>
    );
}

/** Explicit role selection screen shown until the user confirms their account role. */
export default function RoleSelection() {
    const navigate = useNavigate();
    const { fetchProfile } = useAuthStore();
    const [isLoading, setIsLoading] = useState(false);
    const [selectedRole, setSelectedRole] = useState<SelectableRole | null>(null);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    const handleSelectRole = (role: SelectableRole) => {
        setSelectedRole(role);
        setErrorMessage(null);
    };

    const handleContinue = async () => {
        if (!selectedRole) return;

        setIsLoading(true);
        setErrorMessage(null);
        try {
            const {
                data: { user },
            } = await supabase.auth.getUser();
            if (!user) throw new Error('Utilizador não autenticado');

            let { error } = await supabase
                .from('profiles')
                .update({ role: selectedRole, role_selected: true })
                .eq('id', user.id);

            if (
                error &&
                (error.code === '42703' ||
                    error.code === 'PGRST204' ||
                    String(error.message).toLowerCase().includes('role_selected'))
            ) {
                const retry = await supabase
                    .from('profiles')
                    .update({ role: selectedRole })
                    .eq('id', user.id);
                error = retry.error;
            }

            if (error) throw error;

            if (selectedRole === 'DRIVER') {
                await supabase
                    .from('drivers')
                    .upsert({ id: user.id, is_online: false }, { onConflict: 'id' });
            }

            await fetchProfile(user.id);
            navigate(getDefaultRouteForRole(selectedRole));
        } catch (error: unknown) {
            console.error('Error saving role:', error);
            setErrorMessage(
                `Erro ao guardar a função: ${formatSupabaseError(error, 'Não foi possível guardar a função.')}`
            );
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <AuthPageShell showLogo>
            <div className="mb-6">
                <h1 className="text-[26px] sm:text-3xl font-extrabold tracking-tight text-[#101b0d] leading-tight mb-1.5">
                    Como quer usar a eLift?
                </h1>
                <p className="text-sm text-[#6b7280] leading-relaxed">
                    Escolha o seu perfil principal. Pode ajustar ou solicitar outro acesso mais tarde.
                </p>
            </div>

            <div className="grid grid-cols-1 xs:grid-cols-2 gap-3.5 mb-6">
                <div className="xs:col-span-2">
                    <RoleCard
                        id="PASSENGER"
                        selected={selectedRole === 'PASSENGER'}
                        onSelect={handleSelectRole}
                        icon={User}
                        title="Passageiro"
                        desc="Pedir viagens, txopela, entregas ou Lift Carga."
                        wide
                    />
                </div>
                <RoleCard
                    id="DRIVER"
                    selected={selectedRole === 'DRIVER'}
                    onSelect={handleSelectRole}
                    icon={Car}
                    title="Motorista"
                    desc="Conduzir viaturas e receber ganhos."
                />
                <RoleCard
                    id="FLEET_MANAGER"
                    selected={selectedRole === 'FLEET_MANAGER'}
                    onSelect={handleSelectRole}
                    icon={Truck}
                    title="Frotista"
                    desc="Gerir veículos e motoristas."
                />
            </div>

            {errorMessage && (
                <div
                    role="alert"
                    className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-sm font-semibold mb-4"
                >
                    <AlertCircle size={18} className="shrink-0 mt-0.5" />
                    <span>{errorMessage}</span>
                </div>
            )}

            <div className="mt-auto pt-2">
                <Button
                    type="button"
                    className="w-full h-14 rounded-2xl bg-[#101b0d] hover:bg-black text-white text-base font-extrabold shadow-sm group"
                    disabled={!selectedRole || isLoading}
                    onClick={() => void handleContinue()}
                >
                    {isLoading ? (
                        <Loader2 className="animate-spin" size={20} />
                    ) : (
                        <>
                            Continuar
                            <ArrowRight
                                className="ml-2 group-hover:translate-x-1 transition-transform"
                                size={19}
                            />
                        </>
                    )}
                </Button>
            </div>
        </AuthPageShell>
    );
}
