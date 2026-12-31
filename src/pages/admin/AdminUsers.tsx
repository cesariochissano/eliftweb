import { useCallback, useEffect, useMemo, useState } from 'react';
import { MessageCircle, RefreshCw, Search, Users } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '../../components/ui/avatar';
import { Button } from '../../components/ui/button';
import { InlineFeedbackBanner } from '../../components/ui/confirm-dialog';
import { supabase } from '../../lib/supabase';
import { buildWhatsAppSimpleUrl } from '../../services/driver-onboarding-core';
import { formatSupabaseError } from '../../services/trip-dispatch-core';

interface AdminUserRow {
    id: string;
    first_name: string | null;
    last_name: string | null;
    phone: string | null;
    email: string | null;
    role: string | null;
    avatar_url: string | null;
    created_at: string | null;
}

const ROLE_META: Record<string, { label: string; className: string }> = {
    SUPER_ADMIN: { label: 'Super Admin', className: 'bg-[#101b0d] text-[#10d772]' },
    SERVICE_ADMIN: { label: 'Gestor Admin', className: 'bg-emerald-50 text-emerald-700' },
    FLEET_MANAGER: { label: 'Frotista', className: 'bg-blue-50 text-blue-700' },
    DRIVER: { label: 'Motorista', className: 'bg-amber-50 text-amber-800' },
    PASSENGER: { label: 'Passageiro', className: 'bg-gray-100 text-gray-700' },
};

export default function AdminUsers() {
    const [users, setUsers] = useState<AdminUserRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [roleFilter, setRoleFilter] = useState<string>('ALL');
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

    const fetchUsers = useCallback(async () => {
        setLoading(true);
        try {
            const { data, error } = await supabase
                .from('profiles')
                .select('id, first_name, last_name, phone, email, role, avatar_url, created_at')
                .order('created_at', { ascending: false })
                .limit(300);

            if (error) throw error;
            setUsers((data ?? []) as AdminUserRow[]);
        } catch (err) {
            setFeedback({
                type: 'error',
                text: formatSupabaseError(err, 'Erro ao carregar lista de utilizadores.'),
            });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        const timer = window.setTimeout(() => {
            void fetchUsers();
        }, 0);
        return () => window.clearTimeout(timer);
    }, [fetchUsers]);

    const filtered = useMemo(() => {
        const q = searchTerm.trim().toLowerCase();
        return users.filter((u) => {
            const r = (u.role || 'PASSENGER').toUpperCase();
            if (roleFilter !== 'ALL' && r !== roleFilter) return false;
            if (!q) return true;
            const hay = `${u.first_name || ''} ${u.last_name || ''} ${u.phone || ''} ${u.email || ''}`.toLowerCase();
            return hay.includes(q);
        });
    }, [users, searchTerm, roleFilter]);

    return (
        <div className="space-y-6">
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-black text-[#101b0d] tracking-tight">Utilizadores</h1>
                    <p className="text-sm text-gray-500">Contas reais registadas na plataforma eLift ({users.length}).</p>
                </div>
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void fetchUsers()}
                    disabled={loading}
                    className="h-10 rounded-full border-gray-200 bg-white font-extrabold text-xs px-4 self-start sm:self-auto"
                >
                    <RefreshCw size={14} className={`mr-1.5 ${loading ? 'animate-spin' : ''}`} />
                    Actualizar
                </Button>
            </header>

            <InlineFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {[
                        { id: 'ALL', label: `Todos (${users.length})` },
                        { id: 'DRIVER', label: 'Motoristas' },
                        { id: 'PASSENGER', label: 'Passageiros' },
                        { id: 'FLEET_MANAGER', label: 'Frotistas' },
                    ].map((tab) => (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => setRoleFilter(tab.id)}
                            className={`px-3.5 py-2 rounded-full text-xs font-extrabold whitespace-nowrap transition-all ${
                                roleFilter === tab.id
                                    ? 'bg-[#101b0d] text-white'
                                    : 'bg-white border border-gray-200/80 text-gray-600'
                            }`}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>

                <div className="relative w-full sm:w-64">
                    <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                        type="search"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="Nome, telefone ou e-mail..."
                        className="w-full h-10 pl-9 pr-3 rounded-full bg-white border border-gray-200 text-xs font-semibold outline-none focus:border-[#10d772]"
                    />
                </div>
            </div>

            {loading ? (
                <div className="bg-white rounded-3xl p-10 text-center text-sm text-gray-400 border border-gray-200/80">
                    A carregar utilizadores…
                </div>
            ) : filtered.length === 0 ? (
                <div className="bg-white rounded-3xl p-10 text-center border border-dashed border-gray-200 space-y-2">
                    <Users size={30} className="mx-auto text-gray-300" />
                    <p className="font-extrabold text-sm text-[#101b0d]">Nenhum utilizador encontrado.</p>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {filtered.map((u) => {
                        const fullName = [u.first_name, u.last_name].filter(Boolean).join(' ').trim() || 'Sem nome';
                        const roleKey = (u.role || 'PASSENGER').toUpperCase();
                        const roleMeta = ROLE_META[roleKey] ?? ROLE_META.PASSENGER;
                        const waUrl = buildWhatsAppSimpleUrl(u.phone, `Olá ${u.first_name || ''}, falamos da equipa eLift.`.trim());

                        return (
                            <div
                                key={u.id}
                                className="bg-white rounded-3xl p-4 border border-gray-200/80 shadow-sm flex items-center justify-between gap-3"
                            >
                                <div className="flex items-center gap-3 min-w-0">
                                    <Avatar className="h-11 w-11 border border-gray-200 shrink-0">
                                        <AvatarImage src={u.avatar_url || ''} />
                                        <AvatarFallback className="bg-[#101b0d] text-[#10d772] text-xs font-black">
                                            {fullName.charAt(0).toUpperCase()}
                                        </AvatarFallback>
                                    </Avatar>
                                    <div className="min-w-0">
                                        <p className="font-extrabold text-sm text-[#101b0d] truncate">{fullName}</p>
                                        <p className="text-xs text-gray-500 truncate">{u.phone || u.email || 'Sem contacto'}</p>
                                        <div className="flex items-center gap-2 mt-1">
                                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${roleMeta.className}`}>
                                                {roleMeta.label}
                                            </span>
                                            {u.created_at && (
                                                <span className="text-[10px] text-gray-400 font-semibold">
                                                    {new Date(u.created_at).toLocaleDateString('pt-MZ')}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </div>
                                {waUrl && (
                                    <a
                                        href={waUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        aria-label={`Enviar WhatsApp para ${fullName}`}
                                        className="w-10 h-10 rounded-full bg-[#10d772]/15 text-[#0a9e52] hover:bg-[#10d772]/25 flex items-center justify-center shrink-0"
                                    >
                                        <MessageCircle size={18} />
                                    </a>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
