import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    ChevronRight,
    Copy,
    FileText,
    HelpCircle,
    LogOut,
    MapPin,
    RefreshCw,
    Save,
    Share2,
    ShieldCheck,
} from 'lucide-react';
import { OtherSessionsRevokeAction } from '../../../components/auth/OtherSessionsRevokeAction';
import { DevicePermissionsSection } from '../../../components/permissions/DevicePermissionsSection';
import { PwaInstallCard } from '../../../components/pwa/PwaInstallCard';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { FleetService } from '../../../services/fleet.service';
import type { FleetRecord, FleetType } from '../../../types/fleet';
import { FleetConfirmDialog, FleetFeedbackBanner } from './FleetConfirmDialog';

interface FleetAccountPanelProps {
    fleet: FleetRecord;
    ownerEmail: string | null;
    ownerName: string;
    onFleetUpdated: (fleet: FleetRecord) => void;
    onLogout: () => Promise<void>;
}

export default function FleetAccountPanel({
    fleet,
    ownerEmail,
    ownerName,
    onFleetUpdated,
    onLogout,
}: FleetAccountPanelProps) {
    const navigate = useNavigate();
    const [name, setName] = useState(fleet.name);
    const [type, setType] = useState<FleetType>(fleet.type);
    const [commissionRate, setCommissionRate] = useState(String(fleet.owner_commission_rate ?? 10));
    const [legalName, setLegalName] = useState(fleet.legal_name ?? '');
    const [nuit, setNuit] = useState(fleet.nuit ?? '');
    const [city, setCity] = useState(fleet.city ?? '');
    const [phone, setPhone] = useState(fleet.phone ?? '');
    const [requireApproval, setRequireApproval] = useState(Boolean(fleet.require_driver_approval));
    const [saving, setSaving] = useState(false);
    const [regenerating, setRegenerating] = useState(false);
    const [confirmRegenOpen, setConfirmRegenOpen] = useState(false);
    const [loggingOut, setLoggingOut] = useState(false);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

    const handleSaveSettings = async (e: React.FormEvent) => {
        e.preventDefault();
        if (saving) return;
        const rate = Number(commissionRate);
        if (type === 'INDIVIDUAL' && (!Number.isFinite(rate) || rate < 0 || rate > 60)) {
            setFeedback({ type: 'error', text: 'A comissão da frota deve estar entre 0% e 60%.' });
            return;
        }
        setSaving(true);
        setFeedback(null);
        try {
            const updated = await FleetService.updateFleetSettings(fleet.id, {
                name: name.trim(),
                type,
                owner_commission_rate: type === 'INDIVIDUAL' ? rate : 0,
                legal_name: type === 'CORPORATE' ? legalName.trim() || null : null,
                nuit: type === 'CORPORATE' ? nuit.trim() || null : null,
                city: city.trim() || null,
                phone: phone.trim() || null,
                require_driver_approval: requireApproval,
            });
            onFleetUpdated(updated);
            setFeedback({ type: 'ok', text: 'Configurações da frota actualizadas com sucesso.' });
        } catch (err) {
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Não foi possível guardar alterações.',
            });
        } finally {
            setSaving(false);
        }
    };

    const handleCopyInvite = async () => {
        if (!fleet.invite_code) return;
        try {
            await navigator.clipboard.writeText(fleet.invite_code);
            setFeedback({ type: 'ok', text: `Código ${fleet.invite_code} copiado.` });
        } catch {
            setFeedback({ type: 'error', text: 'Copie manualmente o código exibido acima.' });
        }
    };

    const handleShareInvite = async () => {
        if (!fleet.invite_code) return;
        const message = `Junte-se à frota ${fleet.name} na eLift usando o código de convite: ${fleet.invite_code}`;
        if (navigator.share) {
            try {
                await navigator.share({ title: `Convite Frota ${fleet.name}`, text: message });
                return;
            } catch {
                // Fallback to clipboard copy
            }
        }
        await handleCopyInvite();
    };

    const handleConfirmRegenerate = async () => {
        setRegenerating(true);
        setFeedback(null);
        try {
            const nextCode = await FleetService.regenerateInviteCode(fleet.id);
            onFleetUpdated({ ...fleet, invite_code: nextCode });
            setConfirmRegenOpen(false);
            setFeedback({ type: 'ok', text: `Novo código gerado: ${nextCode}` });
        } catch (err) {
            setConfirmRegenOpen(false);
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Erro ao regenerar código.',
            });
        } finally {
            setRegenerating(false);
        }
    };

    const handleLogout = async () => {
        setLoggingOut(true);
        try {
            await onLogout();
        } finally {
            setLoggingOut(false);
        }
    };

    return (
        <div className="space-y-5 max-w-3xl">
            <FleetFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

            {/* Invite Code Management Card */}
            <section className="bg-[#101b0d] text-white rounded-3xl p-5 sm:p-6 shadow-xl space-y-4">
                <div className="flex items-start justify-between gap-3">
                    <div>
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#10d772]">
                            <ShieldCheck size={14} /> Convite de Motoristas
                        </span>
                        <h3 className="text-xl font-black mt-1 tracking-wider font-mono">
                            {fleet.invite_code || 'Sem código'}
                        </h3>
                        <p className="text-xs text-gray-300 mt-1">
                            {ownerName} · {ownerEmail || 'Gestor Principal'}
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap gap-2">
                    <Button
                        type="button"
                        onClick={() => void handleCopyInvite()}
                        className="h-10 rounded-full bg-[#10d772] hover:bg-[#0ec367] text-[#101b0d] font-extrabold text-xs px-4"
                    >
                        <Copy size={14} className="mr-1.5" /> Copiar Código
                    </Button>
                    <Button
                        type="button"
                        variant="outline"
                        onClick={() => void handleShareInvite()}
                        className="h-10 rounded-full bg-white/10 hover:bg-white/15 border-white/15 text-white font-extrabold text-xs px-4"
                    >
                        <Share2 size={14} className="mr-1.5" /> Partilhar
                    </Button>
                    <Button
                        type="button"
                        variant="outline"
                        onClick={() => setConfirmRegenOpen(true)}
                        className="h-10 rounded-full bg-transparent hover:bg-white/10 border-white/20 text-gray-200 font-bold text-xs px-4 ml-auto"
                    >
                        <RefreshCw size={13} className="mr-1.5" /> Gerar Novo Código
                    </Button>
                </div>
            </section>

            {/* Fleet Configuration Form */}
            <form
                onSubmit={handleSaveSettings}
                className="bg-white rounded-3xl p-5 border border-gray-200/80 shadow-sm space-y-4"
            >
                <h3 className="font-extrabold text-base text-[#101b0d]">Dados &amp; Regras da Frota</h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label className="text-xs font-bold text-[#101b0d] block mb-1">Nome da Frota</label>
                        <Input
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            required
                            className="h-11 rounded-2xl bg-[#f7f8f6]"
                        />
                    </div>
                    <div>
                        <label className="text-xs font-bold text-[#101b0d] block mb-1">Modelo de Gestão</label>
                        <select
                            value={type}
                            onChange={(e) => setType(e.target.value as FleetType)}
                            className="w-full h-11 rounded-2xl bg-[#f7f8f6] border border-gray-200 px-3.5 text-sm font-bold text-[#101b0d] outline-none"
                        >
                            <option value="INDIVIDUAL">Individual (Comissão %)</option>
                            <option value="CORPORATE">Corporativa (Salário Externo)</option>
                        </select>
                    </div>
                </div>

                {type === 'INDIVIDUAL' ? (
                    <div>
                        <label className="text-xs font-bold text-[#101b0d] block mb-1">
                            Comissão da Frota (%)
                        </label>
                        <Input
                            type="number"
                            min={0}
                            max={60}
                            value={commissionRate}
                            onChange={(e) => setCommissionRate(e.target.value)}
                            className="h-11 rounded-2xl bg-[#f7f8f6] tabular-nums max-w-[180px]"
                        />
                    </div>
                ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label className="text-xs font-bold text-[#101b0d] block mb-1">Razão Social</label>
                            <Input
                                value={legalName}
                                onChange={(e) => setLegalName(e.target.value)}
                                className="h-11 rounded-2xl bg-[#f7f8f6]"
                            />
                        </div>
                        <div>
                            <label className="text-xs font-bold text-[#101b0d] block mb-1">NUIT</label>
                            <Input
                                value={nuit}
                                onChange={(e) => setNuit(e.target.value)}
                                className="h-11 rounded-2xl bg-[#f7f8f6] tabular-nums"
                            />
                        </div>
                    </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label className="text-xs font-bold text-[#101b0d] block mb-1">Cidade</label>
                        <Input
                            value={city}
                            onChange={(e) => setCity(e.target.value)}
                            placeholder="Maputo"
                            className="h-11 rounded-2xl bg-[#f7f8f6]"
                        />
                    </div>
                    <div>
                        <label className="text-xs font-bold text-[#101b0d] block mb-1">Contacto Operacional</label>
                        <Input
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="+258 …"
                            className="h-11 rounded-2xl bg-[#f7f8f6]"
                        />
                    </div>
                </div>

                <label className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-[#f7f8f6] text-xs cursor-pointer">
                    <input
                        type="checkbox"
                        checked={requireApproval}
                        onChange={(e) => setRequireApproval(e.target.checked)}
                        className="mt-0.5 h-4 w-4 accent-[#101b0d]"
                    />
                    <span>
                        <strong className="text-[#101b0d] block">Exigir aprovação manual de entrada</strong>
                        <span className="text-gray-500">
                            Novos motoristas ficam como pendentes na aba Motoristas antes de receberem viatura.
                        </span>
                    </span>
                </label>

                <div className="flex justify-end">
                    <Button
                        type="submit"
                        disabled={saving}
                        className="h-11 rounded-full bg-[#101b0d] hover:bg-black text-white font-extrabold px-6"
                    >
                        <Save size={15} className="mr-1.5 text-[#10d772]" />
                        {saving ? 'A guardar…' : 'Guardar Configurações'}
                    </Button>
                </div>
            </form>

            {/* Quick Improve Map & Legal Links */}
            <div className="bg-white rounded-3xl border border-gray-200/80 shadow-sm divide-y divide-gray-100 overflow-hidden">
                <button
                    type="button"
                    onClick={() => navigate('/improve-map')}
                    className="w-full p-4 flex items-center justify-between hover:bg-gray-50 text-left"
                >
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-[#101b0d] text-[#10d772] flex items-center justify-center">
                            <MapPin size={17} />
                        </div>
                        <div>
                            <p className="text-sm font-extrabold text-[#101b0d]">Melhorar Mapa eLift</p>
                            <p className="text-xs text-gray-500">Sugira pontos e referências locais na sua zona</p>
                        </div>
                    </div>
                    <ChevronRight size={17} className="text-gray-400" />
                </button>
                <button
                    type="button"
                    onClick={() => navigate('/support')}
                    className="w-full p-4 flex items-center justify-between hover:bg-gray-50 text-left"
                >
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-[#f7f8f6] text-[#0a9e52] flex items-center justify-center">
                            <HelpCircle size={17} />
                        </div>
                        <div>
                            <p className="text-sm font-extrabold text-[#101b0d]">Ajuda &amp; Suporte</p>
                            <p className="text-xs text-gray-500">Perguntas frequentes e abrir ticket com a equipa eLift</p>
                        </div>
                    </div>
                    <ChevronRight size={17} className="text-gray-400" />
                </button>
                <button
                    type="button"
                    onClick={() => navigate('/terms?sec=frotas')}
                    className="w-full p-4 flex items-center justify-between hover:bg-gray-50 text-left"
                >
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-[#f7f8f6] text-[#101b0d] flex items-center justify-center">
                            <FileText size={17} />
                        </div>
                        <div>
                            <p className="text-sm font-extrabold text-[#101b0d]">Regras de Frotas, Comissões &amp; Termos</p>
                            <p className="text-xs text-gray-500">Modelos Individual/Corporativo, tarifas e documentação legal</p>
                        </div>
                    </div>
                    <ChevronRight size={17} className="text-gray-400" />
                </button>
            </div>

            {/* PWA Install, Permissions & Session Security */}
            <PwaInstallCard compact />
            <DevicePermissionsSection role="fleet" />

            <div className="space-y-3 pb-4">
                <OtherSessionsRevokeAction variant="card" />
                <Button
                    type="button"
                    variant="outline"
                    disabled={loggingOut}
                    onClick={() => void handleLogout()}
                    className="h-12 w-full rounded-2xl border-red-200 font-extrabold text-red-600 hover:bg-red-50 bg-white"
                >
                    <LogOut size={17} className="mr-2" />
                    {loggingOut ? 'A terminar sessão…' : 'Terminar sessão neste dispositivo'}
                </Button>
            </div>

            <FleetConfirmDialog
                open={confirmRegenOpen}
                title="Gerar novo código de convite"
                description="O código actual deixará de aceitar novos pedidos. Motoristas já vinculados permanecem na frota normalmente."
                confirmLabel="Gerar Novo Código"
                tone="primary"
                loading={regenerating}
                onConfirm={() => void handleConfirmRegenerate()}
                onCancel={() => setConfirmRegenOpen(false)}
            />
        </div>
    );
}
