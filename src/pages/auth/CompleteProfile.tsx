import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Camera, Loader2, User } from 'lucide-react';
import AuthPageShell from '../../components/auth/AuthPageShell';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { supabase } from '../../lib/supabase';
import { formatSupabaseError } from '../../services/trip-dispatch-core';
import { getDefaultRouteForRole, needsRoleSelection, useAuthStore } from '../../stores/useAuthStore';
import { AvatarCropModal } from '../../components/ui/avatar-crop-modal';
import { uploadAdjustedProfileAvatar } from '../../services/avatar.service';
import { formatMozPhoneDisplay, isValidMozPhoneDigits, normalizeMozPhoneDigits } from './auth-helpers';

/** Onboarding form collecting basic profile details and phone contact before role confirmation. */
export default function CompleteProfile() {
    const navigate = useNavigate();
    const { fetchProfile } = useAuthStore();
    const [loading, setLoading] = useState(false);
    const [uploadingAvatar, setUploadingAvatar] = useState(false);
    const [fetching, setFetching] = useState(true);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    const [firstName, setFirstName] = useState('');
    const [lastName, setLastName] = useState('');
    const [phone, setPhone] = useState('');
    const [email, setEmail] = useState('');
    const [avatarUrl, setAvatarUrl] = useState('');
    const [cropFile, setCropFile] = useState<File | null>(null);

    useEffect(() => {
        const fetchUserData = async () => {
            const {
                data: { user },
            } = await supabase.auth.getUser();
            if (!user) {
                navigate('/', { replace: true });
                return;
            }

            const existingProfile = await useAuthStore.getState().fetchProfile(user.id);
            if (existingProfile) {
                const isComplete =
                    Boolean(existingProfile.first_name?.trim())
                    && Boolean(existingProfile.last_name?.trim())
                    && Boolean(existingProfile.phone?.trim())
                    && !needsRoleSelection(existingProfile);
                if (isComplete) {
                    navigate(getDefaultRouteForRole(existingProfile.role), { replace: true });
                    return;
                }
                if (existingProfile.first_name) setFirstName(existingProfile.first_name);
                if (existingProfile.last_name) setLastName(existingProfile.last_name);
                if (existingProfile.phone) setPhone(formatMozPhoneDisplay(existingProfile.phone));
                if (existingProfile.email) setEmail(existingProfile.email);
                if (existingProfile.avatar_url) setAvatarUrl(existingProfile.avatar_url);
            }

            const metadata = user.user_metadata;
            if (metadata && !existingProfile?.first_name) {
                if (metadata.full_name) {
                    const names = String(metadata.full_name).split(' ');
                    setFirstName(names[0] || '');
                    setLastName(names.slice(1).join(' ') || '');
                } else if (metadata.name) {
                    setFirstName(String(metadata.name));
                }
            }

            if (metadata?.avatar_url && !existingProfile?.avatar_url) {
                setAvatarUrl((prev) => prev || String(metadata.avatar_url));
            }
            if (user.email && !existingProfile?.email) {
                setEmail((prev) => prev || user.email || '');
            }
            if (user.phone && !existingProfile?.phone) {
                setPhone((prev) => prev || formatMozPhoneDisplay(user.phone || ''));
            }

            setFetching(false);
        };

        void fetchUserData();
    }, [navigate]);

    const handleAvatarSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        setErrorMessage(null);
        setCropFile(file);
    };

    const handleConfirmCroppedAvatar = async (cropped: { blob: Blob; mimeType: string; ext: 'webp' | 'jpg' }) => {
        setUploadingAvatar(true);
        setErrorMessage(null);
        try {
            const {
                data: { user },
            } = await supabase.auth.getUser();
            if (!user) throw new Error('Sessão expirada.');

            const { avatarUrl: nextUrl } = await uploadAdjustedProfileAvatar({
                userId: user.id,
                blob: cropped.blob,
                mimeType: cropped.mimeType,
                ext: cropped.ext,
                persistToProfile: false,
            });
            setAvatarUrl(nextUrl);
            setCropFile(null);
        } catch (err: unknown) {
            console.error('Avatar upload failed:', err);
            setErrorMessage(
                formatSupabaseError(
                    err,
                    'Não foi possível carregar a foto agora. Pode concluir o perfil e adicionar mais tarde.'
                )
            );
        } finally {
            setUploadingAvatar(false);
        }
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setErrorMessage(null);

        const cleanFirst = firstName.trim();
        const cleanLast = lastName.trim();
        const phoneDigits = normalizeMozPhoneDigits(phone);

        if (!cleanFirst || !cleanLast) {
            setErrorMessage('Preencha o seu nome e apelido.');
            return;
        }
        if (!isValidMozPhoneDigits(phoneDigits)) {
            setErrorMessage(
                'Introduza um número móvel válido em Moçambique (9 dígitos, ex: 84 123 4567).'
            );
            return;
        }

        setLoading(true);
        try {
            const {
                data: { user },
            } = await supabase.auth.getUser();
            if (!user) throw new Error('Utilizador não encontrado');

            const currentProfile = useAuthStore.getState().profile;
            const keepExistingRole = currentProfile && !needsRoleSelection(currentProfile);

            const basePayload = {
                id: user.id,
                first_name: cleanFirst,
                last_name: cleanLast,
                phone: `+258${phoneDigits}`,
                email: email.trim() || null,
                avatar_url: avatarUrl || null,
                ...(keepExistingRole ? {} : { role: null }),
            };

            let { error } = await supabase.from('profiles').upsert({
                ...basePayload,
                ...(keepExistingRole ? { role_selected: true } : { role_selected: false }),
            });

            if (
                error &&
                (error.code === '42703' ||
                    error.code === 'PGRST204' ||
                    String(error.message).toLowerCase().includes('role_selected'))
            ) {
                const retry = await supabase.from('profiles').upsert(basePayload);
                error = retry.error;
            }

            if (error) throw error;

            const updatedProfile = await fetchProfile(user.id);
            if (needsRoleSelection(updatedProfile)) {
                navigate('/auth/role');
            } else {
                navigate(getDefaultRouteForRole(updatedProfile?.role));
            }
        } catch (err: unknown) {
            console.error('Error saving profile:', err);
            setErrorMessage(formatSupabaseError(err, 'Erro ao guardar perfil. Tente novamente.'));
        } finally {
            setLoading(false);
        }
    };

    if (fetching) {
        return (
            <AuthPageShell showLogo title="Complete o seu perfil">
                <div className="flex-1 flex flex-col items-center justify-center py-12">
                    <Loader2 className="animate-spin text-[#0a9e52]" size={36} />
                </div>
            </AuthPageShell>
        );
    }

    return (
        <AuthPageShell
            showLogo
            title="Complete o seu perfil"
            subtitle="Indique o seu nome e contacto telefónico para viagens e chamadas na eLift."
        >
            <form onSubmit={handleSave} className="space-y-4 flex-1 flex flex-col">
                <div className="flex justify-center pb-1">
                    <div className="relative">
                        <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-gray-100 flex items-center justify-center overflow-hidden border-2 border-gray-100">
                            {avatarUrl ? (
                                <img
                                    src={avatarUrl}
                                    alt="Pré-visualização do perfil"
                                    className="w-full h-full object-cover"
                                />
                            ) : (
                                <User size={34} className="text-gray-400" />
                            )}
                        </div>
                        <label
                            htmlFor="complete-profile-avatar"
                            className="absolute bottom-0 right-0 w-8 h-8 bg-[#101b0d] rounded-full flex items-center justify-center text-white border-2 border-white cursor-pointer"
                            aria-label="Carregar foto de perfil"
                        >
                            {uploadingAvatar ? (
                                <Loader2 size={14} className="animate-spin" />
                            ) : (
                                <Camera size={14} />
                            )}
                        </label>
                        <input
                            id="complete-profile-avatar"
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={handleAvatarSelected}
                            disabled={uploadingAvatar}
                        />
                    </div>
                </div>

                <div className="grid grid-cols-1 xs:grid-cols-2 gap-3.5">
                    <div className="space-y-1.5">
                        <label htmlFor="profile-first-name" className="text-xs font-bold text-[#101b0d] ml-1 block">
                            Nome
                        </label>
                        <Input
                            id="profile-first-name"
                            placeholder="João"
                            value={firstName}
                            onChange={(e) => setFirstName(e.target.value)}
                            className="h-14 text-base"
                            required
                        />
                    </div>
                    <div className="space-y-1.5">
                        <label htmlFor="profile-last-name" className="text-xs font-bold text-[#101b0d] ml-1 block">
                            Apelido
                        </label>
                        <Input
                            id="profile-last-name"
                            placeholder="Silva"
                            value={lastName}
                            onChange={(e) => setLastName(e.target.value)}
                            className="h-14 text-base"
                            required
                        />
                    </div>
                </div>

                <div className="space-y-1.5">
                    <label htmlFor="profile-phone" className="text-xs font-bold text-[#101b0d] ml-1 block">
                        Telemóvel (para chamadas em viagem)
                    </label>
                    <div className="flex gap-2.5">
                        <div className="shrink-0 h-14 px-3.5 flex items-center justify-center rounded-2xl border border-gray-200 bg-gray-50 text-sm font-bold text-[#101b0d]">
                            +258
                        </div>
                        <Input
                            id="profile-phone"
                            placeholder="84 123 4567"
                            type="tel"
                            inputMode="numeric"
                            value={phone}
                            onChange={(e) => setPhone(formatMozPhoneDisplay(e.target.value))}
                            required
                            className="flex-1 h-14 text-base"
                        />
                    </div>
                </div>

                <div className="space-y-1.5">
                    <label htmlFor="profile-email" className="text-xs font-bold text-[#101b0d] ml-1 block">
                        E-mail (Opcional)
                    </label>
                    <Input
                        id="profile-email"
                        placeholder="nome@exemplo.com"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="h-14 text-base"
                    />
                </div>

                {errorMessage && (
                    <div
                        role="alert"
                        className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-sm font-semibold"
                    >
                        <AlertCircle size={18} className="shrink-0 mt-0.5" />
                        <span>{errorMessage}</span>
                    </div>
                )}

                <div className="mt-auto pt-2">
                    <Button
                        type="submit"
                        className="w-full h-14 rounded-full bg-[#101b0d] hover:bg-black text-white text-base font-extrabold shadow-md group"
                        disabled={loading || uploadingAvatar}
                    >
                        {loading ? (
                            <Loader2 className="animate-spin" size={20} />
                        ) : (
                            <>
                                Concluir perfil
                                <ArrowRight
                                    className="ml-2 group-hover:translate-x-1 transition-transform"
                                    size={19}
                                />
                            </>
                        )}
                    </Button>
                </div>
            </form>
            <AvatarCropModal
                open={Boolean(cropFile)}
                file={cropFile}
                saving={uploadingAvatar}
                onConfirm={handleConfirmCroppedAvatar}
                onCancel={() => !uploadingAvatar && setCropFile(null)}
            />
        </AuthPageShell>
    );
}
