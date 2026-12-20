import React, { useState } from 'react';
import {
    AlertCircle,
    ArrowRight,
    Building2,
    CheckCircle2,
    Loader2,
    LogOut,
    Percent,
    ShieldCheck,
    Users,
} from 'lucide-react';
import { Logo } from '../../../components/ui/logo';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { FleetService } from '../../../services/fleet.service';
import type { FleetRecord, FleetType } from '../../../types/fleet';

interface FleetOnboardingWizardProps {
    ownerId: string;
    defaultCity?: string | null;
    defaultPhone?: string | null;
    onCreated: (fleet: FleetRecord) => void;
    onLogout: () => Promise<void>;
}

export function FleetOnboardingWizard({
    ownerId,
    defaultCity,
    defaultPhone,
    onCreated,
    onLogout,
}: FleetOnboardingWizardProps) {
    const [fleetType, setFleetType] = useState<FleetType>('INDIVIDUAL');
    const [name, setName] = useState('');
    const [commissionRate, setCommissionRate] = useState('10');
    const [legalName, setLegalName] = useState('');
    const [nuit, setNuit] = useState('');
    const [city, setCity] = useState(defaultCity || 'Maputo');
    const [phone, setPhone] = useState(defaultPhone || '');
    const [requireApproval, setRequireApproval] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (submitting) return;
        setErrorMsg(null);

        if (name.trim().length < 2) {
            setErrorMsg('Indique o nome da sua frota (mínimo 2 caracteres).');
            return;
        }

        const parsedRate = Number(commissionRate);
        if (fleetType === 'INDIVIDUAL' && (!Number.isFinite(parsedRate) || parsedRate < 0 || parsedRate > 60)) {
            setErrorMsg('A comissão da frota deve situar-se entre 0% e 60%.');
            return;
        }

        setSubmitting(true);
        try {
            const created = await FleetService.createFleet(ownerId, {
                name: name.trim(),
                type: fleetType,
                ownerCommissionRate: parsedRate,
                legalName,
                nuit,
                city,
                phone,
                requireDriverApproval: requireApproval,
            });
            onCreated(created);
        } catch (err) {
            setErrorMsg(err instanceof Error ? err.message : 'Não foi possível criar a frota.');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="min-h-dvh bg-[#f7f8f6] flex flex-col">
            <header className="bg-white/95 backdrop-blur-md border-b border-gray-200/75 px-4 sm:px-6 pb-3.5 pt-header-safe sticky top-0 z-20">
                <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                        <Logo className="h-6 sm:h-7" showRegisteredMark={false} />
                        <span className="text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full bg-[#101b0d] text-[#10d772]">
                            Frotista
                        </span>
                    </div>
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => void onLogout()}
                        className="text-gray-500 hover:text-red-600 font-bold text-xs rounded-full"
                    >
                        <LogOut size={15} className="mr-1.5" /> Sair
                    </Button>
                </div>
            </header>

            <main className="flex-1 px-4 sm:px-6 py-6 sm:py-10">
                <div className="max-w-2xl mx-auto space-y-6">
                    {/* Hero Card */}
                    <section className="bg-[#101b0d] text-white rounded-3xl p-6 sm:p-8 shadow-xl relative overflow-hidden">
                        <div className="absolute -right-8 -top-8 w-36 h-36 rounded-full bg-[#10d772]/15 blur-2xl pointer-events-none" />
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider px-3 py-1 rounded-full bg-white/10 text-[#10d772] mb-4">
                            <ShieldCheck size={14} /> Configuração Inicial
                        </span>
                        <h1 className="text-2xl sm:text-3xl font-black tracking-tight leading-tight">
                            Configure a sua frota eLift
                        </h1>
                        <p className="text-sm text-gray-300 mt-2 leading-relaxed max-w-xl">
                            Defina o modelo operacional, gere o seu código de convite único e comece a gerir viaturas, motoristas e receitas reais em minutos.
                        </p>
                    </section>

                    <form
                        onSubmit={handleSubmit}
                        className="bg-white rounded-3xl p-5 sm:p-7 border border-gray-200/80 shadow-sm space-y-6"
                    >
                        {/* 1. Model Picker */}
                        <div>
                            <label className="text-xs font-extrabold uppercase tracking-wider text-gray-500 block mb-2.5">
                                1. Modelo da Frota
                            </label>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <button
                                    type="button"
                                    onClick={() => setFleetType('INDIVIDUAL')}
                                    className={`p-4 rounded-2xl border-2 text-left transition-all ${
                                        fleetType === 'INDIVIDUAL'
                                            ? 'border-[#10d772] bg-[#10d772]/10'
                                            : 'border-gray-200/80 bg-[#f7f8f6]/60 hover:border-gray-300'
                                    }`}
                                >
                                    <div className="flex items-center justify-between mb-2">
                                        <div
                                            className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                                                fleetType === 'INDIVIDUAL'
                                                    ? 'bg-[#101b0d] text-[#10d772]'
                                                    : 'bg-white text-[#101b0d] border border-gray-200'
                                            }`}
                                        >
                                            <Users size={19} />
                                        </div>
                                        {fleetType === 'INDIVIDUAL' && (
                                            <CheckCircle2 size={18} className="text-[#0a9e52]" />
                                        )}
                                    </div>
                                    <p className="font-extrabold text-sm text-[#101b0d]">Frota Individual</p>
                                    <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                                        Motoristas ganham por viagem após retenção de % definida por si.
                                    </p>
                                </button>

                                <button
                                    type="button"
                                    onClick={() => {
                                        setFleetType('CORPORATE');
                                        setRequireApproval(true);
                                    }}
                                    className={`p-4 rounded-2xl border-2 text-left transition-all ${
                                        fleetType === 'CORPORATE'
                                            ? 'border-[#10d772] bg-[#10d772]/10'
                                            : 'border-gray-200/80 bg-[#f7f8f6]/60 hover:border-gray-300'
                                    }`}
                                >
                                    <div className="flex items-center justify-between mb-2">
                                        <div
                                            className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                                                fleetType === 'CORPORATE'
                                                    ? 'bg-[#101b0d] text-[#10d772]'
                                                    : 'bg-white text-[#101b0d] border border-gray-200'
                                            }`}
                                        >
                                            <Building2 size={19} />
                                        </div>
                                        {fleetType === 'CORPORATE' && (
                                            <CheckCircle2 size={18} className="text-[#0a9e52]" />
                                        )}
                                    </div>
                                    <p className="font-extrabold text-sm text-[#101b0d]">Frota Corporativa</p>
                                    <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                                        Receita líquida integral da empresa com motoristas contratados/salariados.
                                    </p>
                                </button>
                            </div>
                        </div>

                        {/* 2. Fleet Identity */}
                        <div className="space-y-4">
                            <label className="text-xs font-extrabold uppercase tracking-wider text-gray-500 block">
                                2. Identificação &amp; Operação
                            </label>

                            <div>
                                <span className="text-xs font-bold text-[#101b0d] block mb-1.5">
                                    Nome da Frota *
                                </span>
                                <Input
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    placeholder="Ex: Maputo Prime Fleet"
                                    required
                                    className="bg-[#f7f8f6] border-gray-200 h-12 rounded-2xl"
                                />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <span className="text-xs font-bold text-[#101b0d] block mb-1.5">Cidade base</span>
                                    <Input
                                        value={city}
                                        onChange={(e) => setCity(e.target.value)}
                                        placeholder="Maputo / Matola"
                                        className="bg-[#f7f8f6] border-gray-200 h-12 rounded-2xl"
                                    />
                                </div>
                                <div>
                                    <span className="text-xs font-bold text-[#101b0d] block mb-1.5">
                                        Telemóvel operacional
                                    </span>
                                    <Input
                                        value={phone}
                                        onChange={(e) => setPhone(e.target.value)}
                                        placeholder="+258 84 000 0000"
                                        className="bg-[#f7f8f6] border-gray-200 h-12 rounded-2xl"
                                    />
                                </div>
                            </div>

                            {fleetType === 'INDIVIDUAL' ? (
                                <div className="bg-[#f7f8f6] rounded-2xl p-4 border border-gray-200/80 flex items-center justify-between gap-4">
                                    <div>
                                        <p className="text-sm font-extrabold text-[#101b0d] flex items-center gap-1.5">
                                            <Percent size={15} className="text-[#0a9e52]" />
                                            Taxa da Frota (%)
                                        </p>
                                        <p className="text-xs text-gray-500 mt-0.5">
                                            Percentagem retida pela frota em cada viagem concluída.
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-1.5 bg-white border border-gray-200 rounded-xl px-3 py-2 shrink-0">
                                        <input
                                            type="number"
                                            min={0}
                                            max={60}
                                            value={commissionRate}
                                            onChange={(e) => setCommissionRate(e.target.value)}
                                            className="w-12 text-center font-black text-[#101b0d] outline-none tabular-nums"
                                        />
                                        <span className="text-xs font-bold text-gray-400">%</span>
                                    </div>
                                </div>
                            ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                        <span className="text-xs font-bold text-[#101b0d] block mb-1.5">
                                            Razão Social (opcional)
                                        </span>
                                        <Input
                                            value={legalName}
                                            onChange={(e) => setLegalName(e.target.value)}
                                            placeholder="Ex: Transportes Sul Lda"
                                            className="bg-[#f7f8f6] border-gray-200 h-12 rounded-2xl"
                                        />
                                    </div>
                                    <div>
                                        <span className="text-xs font-bold text-[#101b0d] block mb-1.5">
                                            NUIT (opcional)
                                        </span>
                                        <Input
                                            value={nuit}
                                            onChange={(e) => setNuit(e.target.value)}
                                            placeholder="400000000"
                                            className="bg-[#f7f8f6] border-gray-200 h-12 rounded-2xl tabular-nums"
                                        />
                                    </div>
                                </div>
                            )}

                            <label className="flex items-start gap-3 p-3.5 rounded-2xl border border-gray-200/80 bg-[#f7f8f6]/70 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={requireApproval}
                                    onChange={(e) => setRequireApproval(e.target.checked)}
                                    className="mt-0.5 h-4 w-4 accent-[#101b0d] rounded"
                                />
                                <div>
                                    <span className="text-sm font-bold text-[#101b0d] block">
                                        Exigir minha aprovação quando motoristas inserirem o código
                                    </span>
                                    <span className="text-xs text-gray-500">
                                        Se activo, novos motoristas ficam pendentes até aceitar na aba Motoristas.
                                    </span>
                                </div>
                            </label>
                        </div>

                        {errorMsg && (
                            <div
                                role="alert"
                                className="flex items-center gap-2.5 p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-sm font-semibold"
                            >
                                <AlertCircle size={17} className="shrink-0" />
                                <span>{errorMsg}</span>
                            </div>
                        )}

                        <Button
                            type="submit"
                            disabled={submitting}
                            className="w-full h-14 rounded-2xl bg-[#101b0d] hover:bg-black text-white font-extrabold text-base justify-between px-5 shadow-lg"
                        >
                            <span>{submitting ? 'A configurar frota…' : 'Criar e Abrir Painel da Frota'}</span>
                            <span className="w-9 h-9 rounded-full bg-[#10d772] text-[#101b0d] flex items-center justify-center">
                                {submitting ? <Loader2 size={18} className="animate-spin" /> : <ArrowRight size={18} />}
                            </span>
                        </Button>
                    </form>
                </div>
            </main>
        </div>
    );
}
