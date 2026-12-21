import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    Camera,
    Check,
    FileText,
    RefreshCw,
    Search,
    ShieldCheck,
    Truck,
    X,
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '../../components/ui/avatar';
import { Button } from '../../components/ui/button';
import { ConfirmDialog, InlineFeedbackBanner } from '../../components/ui/confirm-dialog';
import {
    DocumentPreviewModal,
    type DocumentItemStatus,
} from '../../components/ui/document-preview-modal';
import { supabase } from '../../lib/supabase';
import { ELIFT_SERVICES, normalizeEliftServiceType } from '../../services/fleet-core';
import { getSignedStorageDocumentUrl } from '../../services/storage-documents.service';
import { formatSupabaseError } from '../../services/trip-dispatch-core';

type VerificationTab = 'PENDING' | 'INCOMPLETE' | 'APPROVED' | 'REJECTED';
type DocTarget = 'license' | 'id_card' | 'vehicle_photo';

interface DriverVerificationRow {
    id: string;
    first_name: string;
    last_name: string;
    phone: string;
    avatar_url: string | null;
    fleet_name: string | null;
    service_type: string;
    vehicle_make: string | null;
    vehicle_model: string | null;
    vehicle_plate: string | null;
    vehicle_color: string | null;
    document_status: 'PENDING' | 'APPROVED' | 'REJECTED';
    document_review_note: string | null;
    license_url: string | null;
    license_status: DocumentItemStatus;
    license_note: string | null;
    id_card_url: string | null;
    id_card_status: DocumentItemStatus;
    id_card_note: string | null;
    vehicle_photo_url: string | null;
    vehicle_photo_status: DocumentItemStatus;
    vehicle_photo_note: string | null;
}

function resolveDocStatus(raw: unknown, hasFile: boolean, globalStatus: string): DocumentItemStatus {
    const clean = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
    if (clean === 'APPROVED' || clean === 'PENDING' || clean === 'REJECTED' || clean === 'MISSING') {
        return clean;
    }
    if (!hasFile) return 'MISSING';
    if (globalStatus === 'APPROVED') return 'APPROVED';
    if (globalStatus === 'REJECTED') return 'REJECTED';
    return 'PENDING';
}

const DOC_PILL_STYLE: Record<DocumentItemStatus, string> = {
    MISSING: 'bg-gray-100 text-gray-400 border-gray-200',
    PENDING: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100',
    APPROVED: 'bg-[#10d772]/15 text-[#0a9e52] border-[#10d772]/40 hover:bg-[#10d772]/25',
    REJECTED: 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100',
};

const DOC_LABEL: Record<DocTarget, string> = {
    license: 'Carta de Condução',
    id_card: 'Bilhete de Identidade',
    vehicle_photo: 'Foto da Viatura',
};

export default function AdminVerifications() {
    const [allDrivers, setAllDrivers] = useState<DriverVerificationRow[]>([]);
    const [tab, setTab] = useState<VerificationTab>('PENDING');
    const [searchTerm, setSearchTerm] = useState('');
    const [loading, setLoading] = useState(true);
    const [busyId, setBusyId] = useState<string | null>(null);
    const [confirmReject, setConfirmReject] = useState<DriverVerificationRow | null>(null);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

    const [preview, setPreview] = useState<{
        open: boolean;
        driver: DriverVerificationRow | null;
        target: DocTarget | null;
        title: string;
        subtitle: string;
        url: string | null;
        rawPath: string | null;
        loading: boolean;
        error: string | null;
        status: DocumentItemStatus;
        note: string | null;
    }>({
        open: false,
        driver: null,
        target: null,
        title: '',
        subtitle: '',
        url: null,
        rawPath: null,
        loading: false,
        error: null,
        status: 'MISSING',
        note: null,
    });

    const fetchDrivers = useCallback(async () => {
        setLoading(true);
        try {
            const { data, error } = await supabase
                .from('drivers')
                .select(
                    `
                    id,
                    service_type,
                    vehicle_make,
                    vehicle_model,
                    vehicle_plate,
                    vehicle_color,
                    document_status,
                    document_review_note,
                    license_url,
                    license_status,
                    license_note,
                    id_card_url,
                    id_card_status,
                    id_card_note,
                    vehicle_photo_url,
                    vehicle_photo_status,
                    vehicle_photo_note,
                    profiles!drivers_id_fkey (
                        first_name,
                        last_name,
                        phone,
                        avatar_url
                    ),
                    fleets:fleet_id (
                        name
                    )
                `
                );

            if (error) throw error;

            const rows = ((data ?? []) as Array<Record<string, unknown>>).map((d) => {
                const prof = Array.isArray(d.profiles)
                    ? (d.profiles[0] as Record<string, unknown> | undefined)
                    : (d.profiles as Record<string, unknown> | null);
                const fleetRaw = Array.isArray(d.fleets)
                    ? (d.fleets[0] as Record<string, unknown> | undefined)
                    : (d.fleets as Record<string, unknown> | null);
                const globalStatus: 'PENDING' | 'APPROVED' | 'REJECTED' =
                    d.document_status === 'APPROVED' || d.document_status === 'REJECTED'
                        ? d.document_status
                        : 'PENDING';
                const licUrl = typeof d.license_url === 'string' ? d.license_url : null;
                const idUrl = typeof d.id_card_url === 'string' ? d.id_card_url : null;
                const vehUrl = typeof d.vehicle_photo_url === 'string' ? d.vehicle_photo_url : null;

                return {
                    id: String(d.id),
                    first_name: typeof prof?.first_name === 'string' && prof.first_name ? prof.first_name : 'Motorista',
                    last_name: typeof prof?.last_name === 'string' ? prof.last_name : '',
                    phone: typeof prof?.phone === 'string' && prof.phone ? prof.phone : 'Sem telemóvel',
                    avatar_url: typeof prof?.avatar_url === 'string' ? prof.avatar_url : null,
                    fleet_name: typeof fleetRaw?.name === 'string' ? fleetRaw.name : null,
                    service_type: typeof d.service_type === 'string' ? d.service_type : 'drive',
                    vehicle_make: typeof d.vehicle_make === 'string' ? d.vehicle_make : null,
                    vehicle_model: typeof d.vehicle_model === 'string' ? d.vehicle_model : null,
                    vehicle_plate: typeof d.vehicle_plate === 'string' ? d.vehicle_plate : null,
                    vehicle_color: typeof d.vehicle_color === 'string' ? d.vehicle_color : null,
                    document_status: globalStatus,
                    document_review_note: typeof d.document_review_note === 'string' ? d.document_review_note : null,
                    license_url: licUrl,
                    license_status: resolveDocStatus(d.license_status, Boolean(licUrl), globalStatus),
                    license_note: typeof d.license_note === 'string' ? d.license_note : null,
                    id_card_url: idUrl,
                    id_card_status: resolveDocStatus(d.id_card_status, Boolean(idUrl), globalStatus),
                    id_card_note: typeof d.id_card_note === 'string' ? d.id_card_note : null,
                    vehicle_photo_url: vehUrl,
                    vehicle_photo_status: resolveDocStatus(d.vehicle_photo_status, Boolean(vehUrl), globalStatus),
                    vehicle_photo_note: typeof d.vehicle_photo_note === 'string' ? d.vehicle_photo_note : null,
                };
            });

            setAllDrivers(rows);
        } catch (err) {
            setFeedback({
                type: 'error',
                text: formatSupabaseError(err, 'Erro ao carregar verificações de motoristas.'),
            });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        const timer = window.setTimeout(() => {
            void fetchDrivers();
        }, 0);
        return () => window.clearTimeout(timer);
    }, [fetchDrivers]);

    const openDocument = async (driver: DriverVerificationRow, target: DocTarget) => {
        const urlOrPath =
            target === 'license'
                ? driver.license_url
                : target === 'id_card'
                  ? driver.id_card_url
                  : driver.vehicle_photo_url;
        if (!urlOrPath) return;

        const docStatus =
            target === 'license'
                ? driver.license_status
                : target === 'id_card'
                  ? driver.id_card_status
                  : driver.vehicle_photo_status;
        const docNote =
            target === 'license'
                ? driver.license_note
                : target === 'id_card'
                  ? driver.id_card_note
                  : driver.vehicle_photo_note;

        setPreview({
            open: true,
            driver,
            target,
            title: DOC_LABEL[target],
            subtitle: `${driver.first_name} ${driver.last_name}`.trim() + ` · ${driver.phone}`,
            url: null,
            rawPath: urlOrPath,
            loading: true,
            error: null,
            status: docStatus,
            note: docNote,
        });

        const signed = await getSignedStorageDocumentUrl(urlOrPath);
        setPreview((curr) => ({
            ...curr,
            url: signed,
            loading: false,
            error: signed ? null : `Não foi possível gerar acesso ao documento (${DOC_LABEL[target]}).`,
        }));
    };

    const runReview = async (
        driver: DriverVerificationRow,
        target: DocTarget | 'driver',
        decision: 'APPROVED' | 'REJECTED',
        note?: string
    ) => {
        setBusyId(driver.id);
        setFeedback(null);
        try {
            const { error: rpcErr } = await supabase.rpc('review_driver_verification', {
                p_driver_id: driver.id,
                p_target: target,
                p_decision: decision,
                p_note: note?.trim() || null,
            });

            if (rpcErr) {
                if (rpcErr.code === 'PGRST202' || rpcErr.code === '42883') {
                    // Fallback for legacy schema / mocked REST endpoints
                    if (target === 'driver') {
                        const { error: directErr } = await supabase
                            .from('drivers')
                            .update({ document_status: decision })
                            .eq('id', driver.id);
                        if (directErr) throw directErr;
                    } else {
                        const patch: Record<string, unknown> = {};
                        patch[`${target}_status`] = decision;
                        if (decision === 'REJECTED') patch.document_status = 'REJECTED';
                        const { error: directErr } = await supabase
                            .from('drivers')
                            .update(patch)
                            .eq('id', driver.id);
                        if (directErr) throw directErr;
                    }
                } else {
                    throw rpcErr;
                }
            }

            await fetchDrivers();
            setConfirmReject(null);
            setPreview((curr) => ({ ...curr, open: false }));

            const label =
                target === 'driver'
                    ? decision === 'APPROVED'
                        ? `Motorista ${driver.first_name} aprovado com sucesso!`
                        : `Documentação de ${driver.first_name} rejeitada. Notificação enviada.`
                    : decision === 'APPROVED'
                      ? `${DOC_LABEL[target]} aceite com sucesso.`
                      : `${DOC_LABEL[target]} rejeitado. O motorista será notificado para reenviar.`;

            setFeedback({ type: 'ok', text: label });
        } catch (err) {
            setConfirmReject(null);
            setFeedback({
                type: 'error',
                text: formatSupabaseError(err, 'Erro ao actualizar decisão documental.'),
            });
        } finally {
            setBusyId(null);
        }
    };

    const counts = useMemo(() => {
        let pending = 0;
        let incomplete = 0;
        let approved = 0;
        let rejected = 0;
        for (const d of allDrivers) {
            const hasFiles = Boolean(d.license_url || d.id_card_url || d.vehicle_photo_url);
            if (d.document_status === 'APPROVED') approved += 1;
            else if (d.document_status === 'REJECTED') rejected += 1;
            else if (hasFiles) pending += 1;
            else incomplete += 1;
        }
        return { pending, incomplete, approved, rejected };
    }, [allDrivers]);

    const filteredDrivers = useMemo(() => {
        const q = searchTerm.trim().toLowerCase();
        return allDrivers.filter((d) => {
            const hasFiles = Boolean(d.license_url || d.id_card_url || d.vehicle_photo_url);
            const matchesTab =
                tab === 'APPROVED'
                    ? d.document_status === 'APPROVED'
                    : tab === 'REJECTED'
                      ? d.document_status === 'REJECTED'
                      : tab === 'PENDING'
                        ? d.document_status === 'PENDING' && hasFiles
                        : d.document_status === 'PENDING' && !hasFiles;
            if (!matchesTab) return false;
            if (!q) return true;
            const hay = `${d.first_name} ${d.last_name} ${d.phone} ${d.vehicle_plate || ''} ${d.vehicle_make || ''} ${d.vehicle_model || ''}`.toLowerCase();
            return hay.includes(q);
        });
    }, [allDrivers, tab, searchTerm]);

    const canApproveWholeDriver = (d: DriverVerificationRow) =>
        Boolean(d.license_url && d.id_card_url && d.vehicle_photo_url)
        && d.license_status !== 'REJECTED'
        && d.id_card_status !== 'REJECTED'
        && d.vehicle_photo_status !== 'REJECTED';

    const renderDocChip = (driver: DriverVerificationRow, target: DocTarget, shortLabel: string) => {
        const url =
            target === 'license'
                ? driver.license_url
                : target === 'id_card'
                  ? driver.id_card_url
                  : driver.vehicle_photo_url;
        const st =
            target === 'license'
                ? driver.license_status
                : target === 'id_card'
                  ? driver.id_card_status
                  : driver.vehicle_photo_status;

        if (!url) {
            const missingLabel =
                target === 'license'
                    ? 'Carta em falta'
                    : target === 'id_card'
                      ? 'BI em falta'
                      : 'Foto em falta';
            return (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full border border-dashed border-gray-200 text-gray-400">
                    {missingLabel}
                </span>
            );
        }

        const Icon = target === 'vehicle_photo' ? Camera : FileText;
        return (
            <button
                type="button"
                onClick={() => void openDocument(driver, target)}
                className={`inline-flex items-center gap-1 text-[11px] font-extrabold px-2.5 py-1 rounded-full border transition-colors ${DOC_PILL_STYLE[st]}`}
            >
                <Icon size={12} />
                <span>{shortLabel}</span>
                {st === 'APPROVED' && <Check size={11} />}
                {st === 'REJECTED' && <X size={11} />}
            </button>
        );
    };

    const renderVehicleSummary = (d: DriverVerificationRow) => {
        const serviceLabel = ELIFT_SERVICES[normalizeEliftServiceType(d.service_type)].shortLabel;
        const carText = [d.vehicle_make, d.vehicle_model].filter(Boolean).join(' ');
        return (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-gray-600 mt-1">
                <span className="px-2 py-0.5 rounded-full bg-[#101b0d] text-[#10d772] font-extrabold">
                    Lift {serviceLabel}
                </span>
                {d.vehicle_plate && (
                    <span className="font-mono font-bold px-2 py-0.5 rounded-full bg-gray-100 text-[#101b0d]">
                        {d.vehicle_plate}
                    </span>
                )}
                {carText && <span className="font-medium">{carText}</span>}
                {d.fleet_name && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-bold">
                        <Truck size={10} /> {d.fleet_name}
                    </span>
                )}
            </div>
        );
    };

    return (
        <div className="space-y-6">
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-black text-[#101b0d] tracking-tight">Verificação de Motoristas</h1>
                    <p className="text-sm text-gray-500">
                        Inspeccione Carta, BI e Foto da Viatura individualmente antes de aprovar a entrada online.
                    </p>
                </div>
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void fetchDrivers()}
                    disabled={loading}
                    className="h-10 rounded-full border-gray-200 bg-white font-extrabold text-xs px-4 self-start sm:self-auto"
                >
                    <RefreshCw size={14} className={`mr-1.5 ${loading ? 'animate-spin' : ''}`} />
                    Actualizar
                </Button>
            </header>

            <InlineFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                    {(
                        [
                            { id: 'PENDING', label: `Pendentes (${counts.pending})` },
                            { id: 'INCOMPLETE', label: `Incompletos (${counts.incomplete})` },
                            { id: 'APPROVED', label: `Aprovados (${counts.approved})` },
                            { id: 'REJECTED', label: `Rejeitados (${counts.rejected})` },
                        ] as const
                    ).map((item) => (
                        <button
                            key={item.id}
                            type="button"
                            onClick={() => setTab(item.id)}
                            className={`px-4 py-2 rounded-full text-xs font-extrabold whitespace-nowrap transition-all ${
                                tab === item.id
                                    ? 'bg-[#101b0d] text-white'
                                    : 'bg-white border border-gray-200/80 text-gray-600'
                            }`}
                        >
                            {item.label}
                        </button>
                    ))}
                </div>

                <div className="relative w-full sm:w-64">
                    <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                        type="search"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="Nome, telemóvel ou matrícula..."
                        className="w-full h-10 pl-9 pr-3 rounded-full bg-white border border-gray-200 text-xs font-semibold outline-none focus:border-[#10d772]"
                    />
                </div>
            </div>

            {loading ? (
                <div className="bg-white rounded-3xl p-10 text-center text-sm text-gray-400 border border-gray-200/80">
                    A carregar verificações…
                </div>
            ) : filteredDrivers.length === 0 ? (
                <div className="bg-white rounded-3xl p-10 text-center border border-dashed border-gray-200 space-y-2.5">
                    <ShieldCheck size={30} className="mx-auto text-[#0a9e52]" />
                    <p className="font-extrabold text-sm text-[#101b0d]">
                        {tab === 'PENDING'
                            ? 'Nenhum documento por aprovar neste momento.'
                            : 'Nenhum motorista encontrado nesta secção.'}
                    </p>
                    {tab === 'PENDING' && counts.incomplete > 0 && (
                        <div className="space-y-2 pt-1">
                            <p className="text-xs text-gray-500">
                                {counts.incomplete}{' '}
                                {counts.incomplete === 1
                                    ? 'motorista ainda não carregou os 3 documentos obrigatórios.'
                                    : 'motoristas ainda não carregaram os 3 documentos obrigatórios.'}
                            </p>
                            <button
                                type="button"
                                onClick={() => setTab('INCOMPLETE')}
                                className="inline-flex items-center px-4 py-2 rounded-full bg-[#101b0d] text-white text-xs font-extrabold hover:bg-black transition-colors"
                            >
                                Ver incompletos ({counts.incomplete})
                            </button>
                        </div>
                    )}
                </div>
            ) : (
                <>
                    {/* Desktop Table */}
                    <div className="hidden md:block bg-white rounded-3xl shadow-sm overflow-hidden border border-gray-200/80">
                        <div className="overflow-x-auto">
                            <table className="w-full text-left">
                                <thead className="bg-[#f7f8f6] border-b border-gray-200/70 text-[11px] font-extrabold uppercase tracking-wider text-gray-500">
                                    <tr>
                                        <th className="p-4">Motorista &amp; Viatura</th>
                                        <th className="p-4">Documentos Privados (Clique para rever)</th>
                                        <th className="p-4 text-right">Decisão Final</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                    {filteredDrivers.map((driver) => {
                                        const approvable = canApproveWholeDriver(driver);
                                        return (
                                            <tr key={driver.id} className="hover:bg-[#f7f8f6]/60 transition-colors">
                                                <td className="p-4">
                                                    <div className="flex items-start gap-3">
                                                        <Avatar className="h-10 w-10 border border-gray-200 shrink-0">
                                                            <AvatarImage src={driver.avatar_url || ''} />
                                                            <AvatarFallback className="bg-[#101b0d] text-[#10d772] text-xs font-black">
                                                                {driver.first_name.charAt(0).toUpperCase()}
                                                            </AvatarFallback>
                                                        </Avatar>
                                                        <div className="min-w-0">
                                                            <div className="font-extrabold text-sm text-[#101b0d]">
                                                                {driver.first_name} {driver.last_name}
                                                            </div>
                                                            <div className="text-xs text-gray-500">{driver.phone}</div>
                                                            {renderVehicleSummary(driver)}
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="p-4">
                                                    <div className="flex flex-wrap gap-2">
                                                        {renderDocChip(driver, 'license', 'Carta')}
                                                        {renderDocChip(driver, 'id_card', 'BI')}
                                                        {renderDocChip(driver, 'vehicle_photo', 'Viatura')}
                                                    </div>
                                                </td>
                                                <td className="p-4 text-right">
                                                    <div className="flex justify-end gap-2">
                                                        {driver.document_status !== 'REJECTED' && (
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                variant="outline"
                                                                disabled={busyId === driver.id}
                                                                className="rounded-full border-red-200 text-red-600 hover:bg-red-50 text-xs font-bold"
                                                                onClick={() => setConfirmReject(driver)}
                                                            >
                                                                <X size={14} className="mr-1" /> Rejeitar
                                                            </Button>
                                                        )}
                                                        {driver.document_status !== 'APPROVED' && (
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                disabled={busyId === driver.id || !approvable}
                                                                title={approvable ? 'Aprovar todos os anexos e libertar motorista' : 'Faltam anexos ou existem documentos rejeitados'}
                                                                className="rounded-full bg-[#101b0d] hover:bg-black text-white text-xs font-extrabold disabled:opacity-45"
                                                                onClick={() => void runReview(driver, 'driver', 'APPROVED')}
                                                            >
                                                                <Check size={14} className="mr-1 text-[#10d772]" /> Aprovar Motorista
                                                            </Button>
                                                        )}
                                                    </div>
                                                    {!approvable && driver.document_status !== 'APPROVED' && (
                                                        <p className="text-[10px] font-semibold text-gray-400 mt-1.5">
                                                            Requer Carta, BI e Foto sem rejeições
                                                        </p>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Mobile Cards */}
                    <div className="md:hidden space-y-3">
                        {filteredDrivers.map((driver) => {
                            const approvable = canApproveWholeDriver(driver);
                            return (
                                <div
                                    key={driver.id}
                                    className="bg-white p-4 rounded-3xl border border-gray-200/80 shadow-sm space-y-3.5"
                                >
                                    <div className="flex items-start gap-3">
                                        <Avatar className="h-10 w-10 border border-gray-200 shrink-0">
                                            <AvatarImage src={driver.avatar_url || ''} />
                                            <AvatarFallback className="bg-[#101b0d] text-[#10d772] text-xs font-black">
                                                {driver.first_name.charAt(0).toUpperCase()}
                                            </AvatarFallback>
                                        </Avatar>
                                        <div className="min-w-0 flex-1">
                                            <div className="font-extrabold text-sm text-[#101b0d] truncate">
                                                {driver.first_name} {driver.last_name}
                                            </div>
                                            <div className="text-xs text-gray-500">{driver.phone}</div>
                                            {renderVehicleSummary(driver)}
                                        </div>
                                    </div>

                                    <div className="flex flex-wrap gap-2">
                                        {renderDocChip(driver, 'license', 'Carta')}
                                        {renderDocChip(driver, 'id_card', 'BI')}
                                        {renderDocChip(driver, 'vehicle_photo', 'Viatura')}
                                    </div>

                                    {!approvable && driver.document_status !== 'APPROVED' && (
                                        <p className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200/70 rounded-2xl px-3 py-2">
                                            Carregue os 3 documentos obrigatórios (Carta, BI e Foto da Viatura) sem rejeições para activar a aprovação.
                                        </p>
                                    )}

                                    <div className="flex gap-2 pt-2 border-t border-gray-100">
                                        {driver.document_status !== 'REJECTED' && (
                                            <Button
                                                type="button"
                                                variant="outline"
                                                disabled={busyId === driver.id}
                                                className="flex-1 h-10 rounded-full border-red-200 text-red-600 text-xs font-bold"
                                                onClick={() => setConfirmReject(driver)}
                                            >
                                                Rejeitar
                                            </Button>
                                        )}
                                        {driver.document_status !== 'APPROVED' && (
                                            <Button
                                                type="button"
                                                disabled={busyId === driver.id || !approvable}
                                                className="flex-1 h-10 rounded-full bg-[#101b0d] text-white text-xs font-extrabold disabled:opacity-45"
                                                onClick={() => void runReview(driver, 'driver', 'APPROVED')}
                                            >
                                                Aprovar
                                            </Button>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </>
            )}

            <DocumentPreviewModal
                open={preview.open}
                title={preview.title}
                subtitle={preview.subtitle}
                url={preview.url}
                rawPath={preview.rawPath}
                loading={preview.loading}
                error={preview.error}
                status={preview.status}
                note={preview.note}
                canReview={Boolean(preview.driver && preview.target)}
                reviewBusy={Boolean(preview.driver && busyId === preview.driver.id)}
                onApprove={
                    preview.driver && preview.target
                        ? () => void runReview(preview.driver!, preview.target!, 'APPROVED')
                        : undefined
                }
                onReject={
                    preview.driver && preview.target
                        ? (reason) => void runReview(preview.driver!, preview.target!, 'REJECTED', reason)
                        : undefined
                }
                onClose={() => setPreview((curr) => ({ ...curr, open: false }))}
            />

            <ConfirmDialog
                open={Boolean(confirmReject)}
                title="Rejeitar documentação do motorista"
                description={`O motorista ${confirmReject?.first_name ?? ''} receberá notificação para corrigir e reenviar os documentos.`}
                confirmLabel="Confirmar Rejeição"
                tone="danger"
                promptLabel="Motivo para o motorista (opcional)"
                promptPlaceholder="Ex.: Carta expirada, foto desfocada ou verso do BI em falta"
                loading={Boolean(confirmReject && busyId === confirmReject.id)}
                onConfirm={(reason) => confirmReject && void runReview(confirmReject, 'driver', 'REJECTED', reason)}
                onCancel={() => setConfirmReject(null)}
            />
        </div>
    );
}
