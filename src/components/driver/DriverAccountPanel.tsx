import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    User,
    Mail,
    Phone,
    Camera,
    Car,
    Star,
    ShieldCheck,
    AlertCircle,
    FileCheck,
    Bell,
    Volume2,
    VolumeX,
    Sun,
    Moon,
    Bot,
    LogOut,
    ChevronRight,
    HelpCircle,
} from 'lucide-react';
import { Button } from '../ui/button';
import { AvatarCropModal } from '../ui/avatar-crop-modal';
import { uploadAdjustedProfileAvatar } from '../../services/avatar.service';
import { supabase } from '../../lib/supabase';
import { useAuthStore } from '../../stores/useAuthStore';
import { useDriverStore } from '../../stores/useDriverStore';
import { formatSupabaseError } from '../../services/trip-dispatch-core';
import { PwaInstallCard } from '../pwa/PwaInstallCard';
import { EmergencyContactsCard } from '../safety/EmergencyContactsCard';
import { OtherSessionsRevokeAction } from '../auth/OtherSessionsRevokeAction';
import { DevicePermissionsSection } from '../permissions/DevicePermissionsSection';

interface DriverAccountPanelProps {
    voiceEnabled?: boolean;
    onToggleVoice?: () => void;
    onOpenAi?: () => void;
    onLogout?: () => Promise<void> | void;
    isLoggingOut?: boolean;
    gpsAccuracy?: number | null;
    onRecalibrateGps?: () => void;
}

const SERVICE_OPTIONS = [
    { id: 'drive', label: 'Lift Drive' },
    { id: 'txopela', label: 'Lift Txopela' },
    { id: 'bike', label: 'Lift Bike' },
    { id: 'carga', label: 'Lift Carga' },
];

export function DriverAccountPanel({
    voiceEnabled = true,
    onToggleVoice,
    onOpenAi,
    onLogout,
    isLoggingOut = false,
    gpsAccuracy = null,
    onRecalibrateGps,
}: DriverAccountPanelProps) {
    const navigate = useNavigate();
    const { user, profile, fetchProfile, setProfile } = useAuthStore();
    const { metrics, accountInfo, fetchMetrics, updateServiceType } = useDriverStore();

    const [inviteCode, setInviteCode] = useState('');
    const [joining, setJoining] = useState(false);
    const [fleetFeedback, setFleetFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
    const [savingService, setSavingService] = useState(false);
    const [cropFile, setCropFile] = useState<File | null>(null);
    const [uploadingAvatar, setUploadingAvatar] = useState(false);
    const [avatarFeedback, setAvatarFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

    useEffect(() => {
        if (user?.id && !profile) {
            void fetchProfile(user.id);
        }
        void fetchMetrics();
    }, [user?.id, profile, fetchProfile, fetchMetrics]);

    const fullName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim()
        || user?.email?.split('@')[0]
        || 'Motorista eLift';

    const handleJoinFleet = async () => {
        const cleanCode = inviteCode.trim().toUpperCase();
        if (!cleanCode || !user?.id) return;
        setJoining(true);
        setFleetFeedback(null);

        try {
            const { data, error } = await supabase.rpc('join_fleet_by_invite_code', {
                p_invite_code: cleanCode,
            });

            if (error) {
                throw error;
            }

            const result = (data && typeof data === 'object' ? data : {}) as {
                fleet_name?: string;
                membership_status?: string;
            };
            const fleetName = result.fleet_name || 'parceira';
            const isPending = result.membership_status === 'PENDING';

            await fetchMetrics();
            setInviteCode('');
            setFleetFeedback({
                type: 'ok',
                text: isPending
                    ? `Pedido enviado para a frota ${fleetName}. Aguarde a aprovação do gestor.`
                    : `Associado à frota ${fleetName} com sucesso.`,
            });
        } catch (err) {
            setFleetFeedback({
                type: 'error',
                text: formatSupabaseError(err, 'Código de convite inválido ou indisponível.'),
            });
        } finally {
            setJoining(false);
        }
    };

    const handleServiceChange = async (serviceId: string) => {
        if (savingService) return;
        setSavingService(true);
        await updateServiceType(serviceId);
        setSavingService(false);
    };

    const docStatusMeta = {
        APPROVED: {
            tone: 'bg-[#10d772]/15 border-[#10d772]/40 text-[#0a9e52]',
            title: 'Documentação Aprovada',
            desc: 'A sua conta está verificada e apta para operar.',
        },
        PENDING: {
            tone: 'bg-amber-50 border-amber-200 text-amber-800',
            title: 'Documentação em Análise',
            desc: 'Os seus ficheiros foram enviados e aguardam validação.',
        },
        REJECTED: {
            tone: 'bg-red-50 border-red-200 text-red-700',
            title: 'Documentação Rejeitada',
            desc: 'Reveja ou reenvie os seus documentos para validação.',
        },
        INCOMPLETE: {
            tone: 'bg-gray-100 border-gray-200 text-gray-700',
            title: 'Documentação Incompleta',
            desc: 'Carregue Carta de Condução, BI e dados da viatura.',
        },
    }[accountInfo.documentStatus];

    const vehicle = accountInfo.vehicle;
    const hasVehicle = Boolean(vehicle.plate || vehicle.model || vehicle.make);

    return (
        <div className="space-y-5">
            {/* Real Driver Identity Card */}
            <section className="bg-white rounded-3xl p-5 border border-gray-200/80 shadow-sm space-y-3">
                <div className="flex items-center gap-4">
                    <div className="relative shrink-0">
                        <div className="w-16 h-16 rounded-full bg-[#101b0d] text-white flex items-center justify-center overflow-hidden border-2 border-[#10d772]">
                            {profile?.avatar_url ? (
                                <img src={profile.avatar_url} alt={fullName} className="w-full h-full object-cover" />
                            ) : (
                                <span className="text-xl font-black text-[#10d772]">
                                    {fullName.charAt(0).toUpperCase()}
                                </span>
                            )}
                        </div>
                        <label
                            htmlFor="driver-avatar-upload"
                            aria-label="Alterar e ajustar foto do motorista"
                            className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-[#10d772] text-[#101b0d] border-2 border-white flex items-center justify-center shadow cursor-pointer hover:bg-[#0ec266]"
                        >
                            <Camera size={13} />
                        </label>
                        <input
                            id="driver-avatar-upload"
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = '';
                                if (!file) return;
                                setAvatarFeedback(null);
                                setCropFile(file);
                            }}
                        />
                    </div>
                    <div className="min-w-0 flex-1">
                        <h2 className="text-lg font-black text-[#101b0d] truncate">{fullName}</h2>
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-xs font-bold text-gray-600">
                            <span className="inline-flex items-center gap-1">
                                <Star size={14} className={metrics.rating ? 'text-[#10d772] fill-[#10d772]' : 'text-gray-400'} />
                                {metrics.rating !== null ? metrics.rating.toFixed(2) : 'Novo motorista'}
                            </span>
                            <span className="text-gray-300">•</span>
                            <span>{metrics.totalTrips} {metrics.totalTrips === 1 ? 'viagem' : 'viagens'}</span>
                        </div>
                    </div>
                </div>
                {avatarFeedback && (
                    <div
                        role="status"
                        className={`rounded-2xl px-3.5 py-2 text-xs font-bold ${
                            avatarFeedback.type === 'ok'
                                ? 'bg-[#10d772]/15 text-[#0a9e52]'
                                : 'bg-red-50 text-red-700'
                        }`}
                    >
                        {avatarFeedback.text}
                    </div>
                )}
            </section>
            <AvatarCropModal
                open={Boolean(cropFile)}
                file={cropFile}
                saving={uploadingAvatar}
                onConfirm={async (cropped) => {
                    const targetId = user?.id || profile?.id;
                    if (!targetId) return;
                    setUploadingAvatar(true);
                    setAvatarFeedback(null);
                    try {
                        const { avatarUrl: nextUrl, updatedProfile } = await uploadAdjustedProfileAvatar({
                            userId: targetId,
                            blob: cropped.blob,
                            mimeType: cropped.mimeType,
                            ext: cropped.ext,
                            persistToProfile: true,
                        });
                        if (updatedProfile) {
                            setProfile(updatedProfile);
                        } else if (profile) {
                            setProfile({ ...profile, avatar_url: nextUrl });
                        }
                        setCropFile(null);
                        setAvatarFeedback({ type: 'ok', text: 'Foto de perfil ajustada e guardada.' });
                    } catch (err) {
                        setAvatarFeedback({
                            type: 'error',
                            text: err instanceof Error ? err.message : 'Erro ao actualizar foto.',
                        });
                    } finally {
                        setUploadingAvatar(false);
                    }
                }}
                onCancel={() => !uploadingAvatar && setCropFile(null)}
            />

            {/* Real Document Verification Banner */}
            <section className={`rounded-3xl p-4 border flex items-center justify-between gap-3 ${docStatusMeta.tone}`}>
                <div className="flex items-start gap-3 min-w-0">
                    <div className="mt-0.5 shrink-0">
                        {accountInfo.documentStatus === 'APPROVED' ? <ShieldCheck size={20} /> : <AlertCircle size={20} />}
                    </div>
                    <div className="min-w-0">
                        <p className="font-extrabold text-sm">{docStatusMeta.title}</p>
                        <p className="text-xs opacity-90 mt-0.5">{docStatusMeta.desc}</p>
                    </div>
                </div>
                <Button
                    type="button"
                    size="sm"
                    onClick={() => navigate('/driver/documents')}
                    className="shrink-0 bg-white text-[#101b0d] border border-gray-200 hover:bg-gray-50 font-extrabold text-xs rounded-xl h-9 px-3"
                >
                    <FileCheck size={14} className="mr-1.5 text-[#0a9e52]" />
                    Abrir
                </Button>
            </section>

            {/* Real Active Vehicle + Service Category */}
            <section className="space-y-2.5">
                <h3 className="text-xs font-extrabold text-gray-500 uppercase tracking-wider px-1">
                    Viatura & Serviço Activo
                </h3>
                <div className="bg-white rounded-3xl p-4 border border-gray-200/80 shadow-sm space-y-3.5">
                    {hasVehicle ? (
                        <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                                <div className="w-11 h-11 rounded-2xl bg-[#101b0d] text-[#10d772] flex items-center justify-center shrink-0">
                                    <Car size={20} />
                                </div>
                                <div className="min-w-0">
                                    <p className="font-extrabold text-sm text-[#101b0d] truncate">
                                        {[vehicle.make, vehicle.model].filter(Boolean).join(' ') || 'Viatura registada'}
                                    </p>
                                    <p className="text-xs font-bold text-gray-500 mt-0.5">
                                        {vehicle.plate || 'Sem matrícula'}
                                        {vehicle.color ? ` · ${vehicle.color}` : ''}
                                        {vehicle.year ? ` · ${vehicle.year}` : ''}
                                    </p>
                                </div>
                            </div>
                            <span className="text-[10px] font-extrabold uppercase px-2 py-1 rounded-full bg-[#f7f8f6] border border-gray-200 text-gray-600 shrink-0">
                                {vehicle.source === 'assignment' ? 'Frota' : 'Própria'}
                            </span>
                        </div>
                    ) : (
                        <button
                            type="button"
                            onClick={() => navigate('/driver/documents')}
                            className="w-full flex items-center justify-between p-3 rounded-2xl bg-[#f7f8f6] border border-dashed border-gray-300 text-left hover:border-[#10d772]"
                        >
                            <div>
                                <p className="text-sm font-extrabold text-[#101b0d]">Sem viatura configurada</p>
                                <p className="text-xs text-gray-500">Toque para registar marca, modelo e matrícula</p>
                            </div>
                            <ChevronRight size={18} className="text-gray-400" />
                        </button>
                    )}

                    <div>
                        <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1.5">
                            Categoria no mapa
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                            {SERVICE_OPTIONS.map((opt) => {
                                const active = accountInfo.serviceType === opt.id;
                                return (
                                    <button
                                        key={opt.id}
                                        type="button"
                                        disabled={savingService}
                                        onClick={() => void handleServiceChange(opt.id)}
                                        className={`py-2 px-3 rounded-xl text-xs font-extrabold border transition-all text-left ${
                                            active
                                                ? 'bg-[#101b0d] text-white border-[#101b0d]'
                                                : 'bg-[#f7f8f6] text-gray-700 border-gray-200/80 hover:border-[#10d772]'
                                        }`}
                                    >
                                        {opt.label}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </div>
            </section>

            {/* Personal Contact Info */}
            <section className="space-y-2.5">
                <h3 className="text-xs font-extrabold text-gray-500 uppercase tracking-wider px-1">
                    Dados da Conta
                </h3>
                <div className="bg-white rounded-3xl border border-gray-200/80 shadow-sm divide-y divide-gray-100">
                    <div className="flex items-center gap-3 p-3.5 text-sm">
                        <User size={17} className="text-gray-400 shrink-0" />
                        <span className="text-gray-500 font-medium">Nome:</span>
                        <span className="font-bold text-[#101b0d] truncate ml-auto">{fullName}</span>
                    </div>
                    <div className="flex items-center gap-3 p-3.5 text-sm">
                        <Phone size={17} className="text-gray-400 shrink-0" />
                        <span className="text-gray-500 font-medium">Telemóvel:</span>
                        <span className="font-bold text-[#101b0d] truncate ml-auto">{profile?.phone || 'Não definido'}</span>
                    </div>
                    <div className="flex items-center gap-3 p-3.5 text-sm">
                        <Mail size={17} className="text-gray-400 shrink-0" />
                        <span className="text-gray-500 font-medium">Email:</span>
                        <span className="font-bold text-[#101b0d] truncate ml-auto">{profile?.email || user?.email || 'Não definido'}</span>
                    </div>
                </div>
            </section>

            {/* Preferences & App Install */}
            <section className="space-y-2.5">
                <h3 className="text-xs font-extrabold text-gray-500 uppercase tracking-wider px-1">
                    Preferências &amp; Assistência
                </h3>
                <PwaInstallCard compact />
                <div className="bg-white rounded-3xl border border-gray-200/80 shadow-sm divide-y divide-gray-100">
                    {onToggleVoice && (
                        <button
                            type="button"
                            onClick={onToggleVoice}
                            className="w-full flex items-center justify-between p-3.5 text-left hover:bg-gray-50/70 rounded-t-3xl"
                        >
                            <div className="flex items-center gap-3">
                                {voiceEnabled ? <Volume2 size={18} className="text-[#0a9e52]" /> : <VolumeX size={18} className="text-gray-400" />}
                                <div>
                                    <p className="text-sm font-bold text-[#101b0d]">Guia de Voz em Português</p>
                                    <p className="text-[11px] text-gray-500">Instruções passo-a-passo e alertas de pedido</p>
                                </div>
                            </div>
                            <span className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold ${voiceEnabled ? 'bg-[#10d772]/15 text-[#0a9e52]' : 'bg-gray-100 text-gray-500'}`}>
                                {voiceEnabled ? 'Activo' : 'Silêncio'}
                            </span>
                        </button>
                    )}

                    <div className="flex items-center justify-between p-3.5">
                        <div className="flex items-center gap-3">
                            <Sun size={18} className="text-[#0a9e52]" />
                            <div>
                                <p className="text-sm font-bold text-[#101b0d]">Tema da App</p>
                                <p className="text-[11px] text-gray-500">Claro (Padrão eLift)</p>
                            </div>
                        </div>
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gray-100 text-gray-500 text-[11px] font-bold">
                            <Moon size={11} /> Escuro em breve
                        </span>
                    </div>

                    {onOpenAi && (
                        <button
                            type="button"
                            onClick={onOpenAi}
                            className="w-full flex items-center justify-between p-3.5 text-left hover:bg-gray-50/70"
                        >
                            <div className="flex items-center gap-3">
                                <Bot size={18} className="text-[#0a9e52]" />
                                <div>
                                    <p className="text-sm font-bold text-[#101b0d]">Co-Piloto IA eLift</p>
                                    <p className="text-[11px] text-gray-500">Pergunte sobre ganhos, comissão e procura</p>
                                </div>
                            </div>
                            <ChevronRight size={17} className="text-gray-400" />
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={() => navigate('/notifications')}
                        className="w-full flex items-center justify-between p-3.5 text-left hover:bg-gray-50/70"
                    >
                        <div className="flex items-center gap-3">
                            <Bell size={18} className="text-[#0a9e52]" />
                            <div>
                                <p className="text-sm font-bold text-[#101b0d]">Centro de Notificações</p>
                                <p className="text-[11px] text-gray-500">Validação de documentos, frota e suporte</p>
                            </div>
                        </div>
                        <ChevronRight size={17} className="text-gray-400" />
                    </button>

                    <button
                        type="button"
                        onClick={() => navigate('/support')}
                        className="w-full flex items-center justify-between p-3.5 text-left hover:bg-gray-50/70"
                    >
                        <div className="flex items-center gap-3">
                            <HelpCircle size={18} className="text-[#0a9e52]" />
                            <div>
                                <p className="text-sm font-bold text-[#101b0d]">Ajuda &amp; Suporte</p>
                                <p className="text-[11px] text-gray-500">Perguntas frequentes e abrir ticket</p>
                            </div>
                        </div>
                        <ChevronRight size={17} className="text-gray-400" />
                    </button>

                    <button
                        type="button"
                        onClick={() => navigate('/terms?sec=motoristas')}
                        className="w-full flex items-center justify-between p-3.5 text-left hover:bg-gray-50/70 rounded-b-3xl"
                    >
                        <div className="flex items-center gap-3">
                            <FileCheck size={18} className="text-[#0a9e52]" />
                            <div>
                                <p className="text-sm font-bold text-[#101b0d]">Regras, Comissões &amp; Termos</p>
                                <p className="text-[11px] text-gray-500">Direitos, deveres, tarifas e comissões eLift</p>
                            </div>
                        </div>
                        <ChevronRight size={17} className="text-gray-400" />
                    </button>
                </div>
            </section>

            {/* Permissions & GPS Calibration */}
            <DevicePermissionsSection
                role="driver"
                currentAccuracy={gpsAccuracy}
                onRecalibrateGps={onRecalibrateGps}
            />

            {/* Emergency Contacts */}
            <EmergencyContactsCard userId={user?.id} compact />

            {/* Fleet Association */}
            <section className="space-y-2.5">
                <div className="flex items-center justify-between px-1">
                    <h3 className="text-xs font-extrabold text-gray-500 uppercase tracking-wider">
                        Gestão de Frota
                    </h3>
                    {!accountInfo.fleetId && (
                        <span className="px-2 py-0.5 rounded-full bg-gray-200/80 text-gray-600 text-[10px] font-black uppercase tracking-wider">
                            Opcional
                        </span>
                    )}
                </div>
                {accountInfo.fleetId && accountInfo.fleetName ? (
                    <div className="bg-[#10d772]/10 border border-[#10d772]/35 rounded-3xl p-4">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 bg-white rounded-full flex items-center justify-center text-[#0a9e52] shrink-0">
                                <ShieldCheck size={20} />
                            </div>
                            <div>
                                <div className="font-extrabold text-[#101b0d] text-sm">{accountInfo.fleetName}</div>
                                <div className="text-[10px] text-[#0a9e52] font-black uppercase tracking-widest">
                                    {accountInfo.fleetType === 'CORPORATE' ? 'Frota Empresarial' : 'Frota Individual'}
                                    {accountInfo.fleetMembershipStatus === 'PENDING' ? ' · Aguarda aprovação' : ''}
                                </div>
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="bg-white border border-gray-200/80 rounded-3xl p-4 shadow-sm space-y-3">
                        <p className="text-xs text-gray-500">
                            Se conduz para uma frota, insira o código de convite do gestor para vincular a conta.
                        </p>
                        {fleetFeedback && (
                            <p className={`text-xs font-semibold px-3 py-2 rounded-xl ${fleetFeedback.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
                                {fleetFeedback.text}
                            </p>
                        )}
                        <div className="flex gap-2">
                            <input
                                type="text"
                                placeholder="EX: FLEET-99"
                                value={inviteCode}
                                onChange={(e) => setInviteCode(e.target.value)}
                                className="flex-1 bg-[#f7f8f6] border border-gray-200 rounded-xl px-3.5 py-2 text-sm font-bold uppercase tracking-wider placeholder:normal-case placeholder:tracking-normal outline-none focus:border-[#10d772]"
                            />
                            <Button
                                type="button"
                                onClick={() => void handleJoinFleet()}
                                disabled={joining || !inviteCode.trim()}
                                size="sm"
                                className="font-bold bg-[#101b0d] text-white rounded-xl px-4"
                            >
                                {joining ? '...' : 'Vincular'}
                            </Button>
                        </div>
                    </div>
                )}
            </section>

            {/* Sign Out & Multi-device Session Security */}
            <div className="pt-1 pb-4 space-y-3">
                <OtherSessionsRevokeAction variant="card" />
                {onLogout && (
                    <Button
                        type="button"
                        variant="outline"
                        className="h-12 w-full rounded-2xl border-red-200 font-bold text-red-600 hover:bg-red-50 bg-white"
                        onClick={() => void onLogout()}
                        disabled={isLoggingOut}
                    >
                        <LogOut size={18} className="mr-2" />
                        {isLoggingOut ? 'A terminar sessão…' : 'Terminar sessão neste dispositivo'}
                    </Button>
                )}
            </div>
        </div>
    );
}
