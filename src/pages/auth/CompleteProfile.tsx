import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { User, Camera, Loader2, ArrowRight, AlertCircle } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { supabase } from '../../lib/supabase';
import { useAuthStore, needsRoleSelection, getDefaultRouteForRole } from '../../stores/useAuthStore';
import { formatSupabaseError } from '../../services/trip-dispatch-core';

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

    useEffect(() => {
        const fetchUserData = async () => {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) {
                navigate('/', { replace: true });
                return;
            }

            const existingProfile = await useAuthStore.getState().fetchProfile(user.id);
            if (existingProfile) {
                if (existingProfile.first_name) setFirstName(existingProfile.first_name);
                if (existingProfile.last_name) setLastName(existingProfile.last_name);
                if (existingProfile.phone) setPhone(existingProfile.phone.replace(/^\+?258/, ''));
                if (existingProfile.email) setEmail(existingProfile.email);
                if (existingProfile.avatar_url) setAvatarUrl(existingProfile.avatar_url);
            }

            const metadata = user.user_metadata;
            if (metadata && !existingProfile?.first_name) {
                if (metadata.full_name) {
                    const names = metadata.full_name.split(' ');
                    setFirstName(names[0] || '');
                    setLastName(names.slice(1).join(' ') || '');
                } else if (metadata.name) {
                    setFirstName(metadata.name);
                }
            }

            if (metadata?.avatar_url && !existingProfile?.avatar_url) {
                setAvatarUrl((prev) => prev || metadata.avatar_url);
            }
            if (user.email && !existingProfile?.email) {
                setEmail((prev) => prev || user.email || '');
            }
            if (user.phone && !existingProfile?.phone) {
                setPhone((prev) => prev || user.phone?.replace(/^\+?258/, '') || '');
            }

            setFetching(false);
        };

        void fetchUserData();
    }, [navigate]);

    const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setUploadingAvatar(true);
        setErrorMessage(null);
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) throw new Error('Sessão expirada.');

            const fileExt = file.name.split('.').pop() || 'jpg';
            const fileName = `${user.id}-${Date.now()}.${fileExt}`;
            const { error: uploadError } = await supabase.storage
                .from('avatars')
                .upload(fileName, file, { upsert: true });

            if (uploadError) throw uploadError;

            const { data: { publicUrl } } = supabase.storage
                .from('avatars')
                .getPublicUrl(fileName);

            setAvatarUrl(`${publicUrl}?t=${Date.now()}`);
        } catch (err: unknown) {
            console.error('Avatar upload failed:', err);
            setErrorMessage('Não foi possível carregar a foto agora. Pode concluir o perfil e adicionar mais tarde.');
        } finally {
            setUploadingAvatar(false);
        }
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setErrorMessage(null);

        const cleanFirst = firstName.trim();
        const cleanLast = lastName.trim();
        const phoneDigits = phone.replace(/\D/g, '');

        if (!cleanFirst || !cleanLast) {
            setErrorMessage('Preencha o seu nome e apelido.');
            return;
        }
        if (phoneDigits.length < 8) {
            setErrorMessage('Insira um número de telefone válido com pelo menos 8 dígitos.');
            return;
        }

        setLoading(true);
        try {
            const { data: { user } } = await supabase.auth.getUser();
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

            if (error && (error.code === '42703' || error.code === 'PGRST204' || String(error.message).toLowerCase().includes('role_selected'))) {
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
            <div className="min-h-screen flex items-center justify-center">
                <Loader2 className="animate-spin text-primary" size={40} />
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-white flex flex-col px-6 py-8 pb-safe">
            <div className="max-w-md mx-auto w-full flex-1 flex flex-col">
                <div className="mb-8">
                    <h1 className="text-3xl font-extrabold text-text-main mb-2">
                        Complete o seu perfil
                    </h1>
                    <p className="text-text-muted text-sm">
                        Conte-nos um pouco sobre si para começar a usar o eLift.
                    </p>
                </div>

                <form onSubmit={handleSave} className="space-y-6 flex-1 flex flex-col">
                    {/* Avatar Upload */}
                    <div className="flex justify-center mb-4">
                        <div className="relative">
                            <div className="w-24 h-24 rounded-full bg-gray-100 flex items-center justify-center overflow-hidden border-2 border-gray-50">
                                {avatarUrl ? (
                                    <img src={avatarUrl} alt="Pré-visualização do perfil" className="w-full h-full object-cover" />
                                ) : (
                                    <User size={40} className="text-gray-400" />
                                )}
                            </div>
                            <label
                                htmlFor="complete-profile-avatar"
                                className="absolute bottom-0 right-0 w-8 h-8 bg-black rounded-full flex items-center justify-center text-white border-2 border-white cursor-pointer"
                                aria-label="Carregar foto de perfil"
                            >
                                {uploadingAvatar ? <Loader2 size={14} className="animate-spin" /> : <Camera size={14} />}
                            </label>
                            <input
                                id="complete-profile-avatar"
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={handleAvatarChange}
                                disabled={uploadingAvatar}
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <label className="text-sm font-bold text-text-main ml-1">Nome</label>
                            <Input
                                placeholder="João"
                                value={firstName}
                                onChange={(e) => setFirstName(e.target.value)}
                                required
                            />
                        </div>
                        <div className="space-y-2">
                            <label className="text-sm font-bold text-text-main ml-1">Apelido</label>
                            <Input
                                placeholder="Silva"
                                value={lastName}
                                onChange={(e) => setLastName(e.target.value)}
                                required
                            />
                        </div>
                    </div>

                    <div className="space-y-2">
                        <label className="text-sm font-bold text-text-main ml-1">Telefone</label>
                        <div className="flex gap-3">
                            <div className="shrink-0 h-14 w-16 flex items-center justify-center rounded-2xl border border-gray-200 bg-gray-50 text-sm font-bold text-gray-600">
                                +258
                            </div>
                            <Input
                                placeholder="84 123 4567"
                                type="tel"
                                value={phone}
                                onChange={(e) => setPhone(e.target.value)}
                                required
                                className="flex-1"
                            />
                        </div>
                    </div>

                    <div className="space-y-2">
                        <label className="text-sm font-bold text-text-main ml-1">E-mail (Opcional)</label>
                        <Input
                            placeholder="seu@email.com"
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                        />
                    </div>

                    {errorMessage && (
                        <div role="alert" className="flex items-start gap-2 p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-sm font-medium">
                            <AlertCircle size={18} className="shrink-0 mt-0.5" />
                            <span>{errorMessage}</span>
                        </div>
                    )}

                    <div className="flex-1" />

                    <Button type="submit" size="lg" className="w-full group mb-4" disabled={loading || uploadingAvatar}>
                        {loading ? <Loader2 className="animate-spin" size={20} /> : (
                            <>
                                Concluir Perfil
                                <ArrowRight className="ml-2 group-hover:translate-x-1 transition-transform" size={20} />
                            </>
                        )}
                    </Button>
                </form>
            </div>
        </div>
    );
}
