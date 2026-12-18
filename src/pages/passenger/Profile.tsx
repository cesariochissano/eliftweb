import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { ArrowLeft, User, Mail, Phone, Camera, Save, Users } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { EmergencyContactsCard } from '../../components/safety/EmergencyContactsCard';
import { useAuthStore, type AuthProfile } from '../../stores/useAuthStore';

interface EditableProfile extends AuthProfile {
    id: string;
    first_name?: string | null;
    last_name?: string | null;
    phone?: string | null;
    email?: string | null;
    avatar_url?: string | null;
}

export default function PassengerProfile() {
    const navigate = useNavigate();
    const { setProfile: setStoreProfile } = useAuthStore();
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [profile, setProfile] = useState<EditableProfile | null>(null);
    const [msg, setMsg] = useState<{ type: 'success' | 'error', text: string } | null>(null);

    useEffect(() => {
        const fetchProfile = async () => {
            try {
                const { data: { user } } = await supabase.auth.getUser();
                if (!user) return;

                const { data, error } = await supabase
                    .from('profiles')
                    .select('*')
                    .eq('id', user.id)
                    .maybeSingle();

                if (error) throw error;
                if (data) setProfile(data);
            } catch (err) {
                console.error(err);
                setMsg({ type: 'error', text: 'Não foi possível carregar os dados do perfil.' });
            } finally {
                setLoading(false);
            }
        };

        void fetchProfile();
    }, []);

    const handleSave = async () => {
        if (!profile) return;
        const firstName = (profile.first_name || '').trim();
        const lastName = (profile.last_name || '').trim();
        if (!firstName || !lastName) {
            setMsg({ type: 'error', text: 'Nome e sobrenome são obrigatórios.' });
            return;
        }

        setSaving(true);
        setMsg(null);
        try {
            const payload = {
                first_name: firstName,
                last_name: lastName,
                email: (profile.email || '').trim() || null
            };
            const { data: updated, error } = await supabase
                .from('profiles')
                .update(payload)
                .eq('id', profile.id)
                .select('*')
                .single();

            if (error) throw error;
            setProfile(updated);
            setStoreProfile(updated);
            setMsg({ type: 'success', text: 'Perfil atualizado com sucesso!' });
        } catch (err) {
            console.error(err);
            setMsg({ type: 'error', text: 'Erro ao atualizar perfil.' });
        } finally {
            setSaving(false);
        }
    };

    const isAdmin = profile?.role === 'SUPER_ADMIN' || profile?.role === 'SERVICE_ADMIN';

    if (loading) {
        return (
            <div className="min-h-dvh flex items-center justify-center bg-white">
                <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full" />
            </div>
        );
    }

    return (
        <div className="min-h-dvh bg-[#f7f8f6] flex flex-col">
            <header className="bg-white px-4 pb-3.5 pt-header-safe border-b border-gray-200/80 flex items-center gap-3 sticky top-0 z-10">
                <Button variant="ghost" size="icon" onClick={() => navigate(-1)} aria-label="Voltar">
                    <ArrowLeft size={22} />
                </Button>
                <h1 className="text-lg font-extrabold text-[#101b0d]">Meu Perfil</h1>
            </header>

            <main className="flex-1 p-5 sm:p-6 pb-screen-safe">
                <div className="flex flex-col items-center mb-7">
                    <div className="relative group cursor-pointer">
                        <div className="w-24 h-24 bg-[#101b0d] rounded-full flex items-center justify-center overflow-hidden border-2 border-[#10d772] shadow-lg">
                            {profile?.avatar_url ? (
                                <img src={profile.avatar_url} alt="Profile" className="w-full h-full object-cover" />
                            ) : (
                                <User size={40} className="text-[#10d772]" />
                            )}
                        </div>
                        <label htmlFor="file-upload" className="absolute bottom-0 right-0 p-2 bg-[#10d772] text-[#101b0d] rounded-full shadow-md hover:bg-[#0ec266] transition-colors cursor-pointer">
                            <Camera size={16} />
                        </label>
                        <input
                            id="file-upload"
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (e) => {
                                const file = e.target.files?.[0];
                                if (!file || !profile) return;

                                setSaving(true);
                                setMsg(null);
                                try {
                                    const fileExt = file.name.split('.').pop();
                                    const fileName = `${profile.id}-${Date.now()}.${fileExt}`;
                                    const { error: uploadError } = await supabase.storage
                                        .from('avatars')
                                        .upload(fileName, file, { upsert: true });

                                    if (uploadError) throw uploadError;

                                    const { data: { publicUrl } } = supabase.storage
                                        .from('avatars')
                                        .getPublicUrl(fileName);

                                    const publicUrlWithParams = `${publicUrl}?t=${Date.now()}`;

                                    const { data: updated, error: updateError } = await supabase
                                        .from('profiles')
                                        .update({ avatar_url: publicUrlWithParams })
                                        .eq('id', profile.id)
                                        .select('*')
                                        .single();

                                    if (updateError) throw updateError;
                                    setProfile(updated);
                                    setStoreProfile(updated);
                                    setMsg({ type: 'success', text: 'Foto atualizada!' });
                                } catch (error: unknown) {
                                    console.error(error);
                                    setMsg({ type: 'error', text: 'Erro ao carregar foto.' });
                                } finally {
                                    setSaving(false);
                                }
                            }}
                        />
                    </div>
                </div>

                <div className="space-y-6 max-w-md mx-auto">
                    {msg && (
                        <div role="status" className={`p-4 rounded-xl text-sm font-bold text-center ${msg.type === 'success' ? 'bg-green-50 text-green-600' : 'bg-red-50 text-red-600'}`}>
                            {msg.text}
                        </div>
                    )}

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-bold text-gray-500 mb-1 uppercase">Nome</label>
                            <Input
                                value={profile?.first_name || ''}
                                onChange={e => setProfile(profile ? { ...profile, first_name: e.target.value } : null)}
                                className="bg-gray-50"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-gray-500 mb-1 uppercase">Sobrenome</label>
                            <Input
                                value={profile?.last_name || ''}
                                onChange={e => setProfile(profile ? { ...profile, last_name: e.target.value } : null)}
                                className="bg-gray-50"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="block text-xs font-bold text-gray-500 mb-1 uppercase">Telemóvel</label>
                        <div className="relative">
                            <Input
                                value={profile?.phone || ''}
                                disabled
                                className="bg-gray-100 text-gray-500 pl-10"
                            />
                            <Phone size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                        </div>
                        <p className="text-[10px] text-gray-400 mt-1 pl-1">O número de telemóvel não pode ser alterado diretamente.</p>
                    </div>

                    <div>
                        <label className="block text-xs font-bold text-gray-500 mb-1 uppercase">Email de contacto</label>
                        <div className="relative">
                            <Input
                                type="email"
                                value={profile?.email || ''}
                                onChange={e => setProfile(profile ? { ...profile, email: e.target.value } : null)}
                                className="bg-gray-50 pl-10"
                            />
                            <Mail size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                        </div>
                    </div>

                    {profile?.id && <EmergencyContactsCard userId={profile.id} />}

                    {isAdmin && (
                        <Button
                            className="w-full h-14 bg-gray-900 text-white font-bold gap-2 mt-4 hover:bg-black"
                            onClick={() => navigate('/admin')}
                        >
                            <Users size={20} />
                            Painel Admin
                        </Button>
                    )}

                    <Button className="w-full h-14 text-lg font-bold gap-2 mt-8" onClick={() => void handleSave()} disabled={saving}>
                        {saving ? <div className="animate-spin w-5 h-5 border-2 border-white border-t-transparent rounded-full" /> : <Save size={20} />}
                        Guardar Alterações
                    </Button>
                </div>
            </main>
        </div>
    );
}
