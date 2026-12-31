import { useMemo, useState } from 'react';
import {
    AlertCircle,
    Camera,
    CheckCircle2,
    ExternalLink,
    FileCheck,
    MessageSquareWarning,
    ShieldCheck,
    UserCheck,
    UserX,
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '../../../components/ui/avatar';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import {
    getDriverFullName,
    getDriverInitials,
    normalizeDocumentStatus,
    normalizeMembershipStatus,
} from '../../../services/fleet-core';
import { FleetService } from '../../../services/fleet.service';
import type { FleetDriverRow, FleetVehicleRecord } from '../../../types/fleet';
import { FleetConfirmDialog, FleetFeedbackBanner } from './FleetConfirmDialog';
import { DocumentPreviewModal } from '../../../components/ui/document-preview-modal';

function getSlotMeta(url: string | null, status?: string | null): {
    label: string;
    containerClass: string;
    iconClass: string;
    isRejected: boolean;
    isApproved: boolean;
} {
    if (!url) {
        return {
            label: 'Em falta',
            containerClass: 'border-dashed border-gray-200 bg-[#f7f8f6] opacity-70 cursor-not-allowed',
            iconClass: 'text-gray-400',
            isRejected: false,
            isApproved: false,
        };
    }
    const normalized = (status ?? '').toUpperCase();
    if (normalized === 'REJECTED') {
        return {
            label: 'Rejeitado · ver',
            containerClass: 'border-red-300 bg-red-50 hover:bg-red-100 cursor-pointer',
            iconClass: 'text-red-600',
            isRejected: true,
            isApproved: false,
        };
    }
    if (normalized === 'APPROVED') {
        return {
            label: 'Aprovado · ver',
            containerClass: 'border-[#10d772]/40 bg-[#10d772]/10 hover:bg-[#10d772]/15 cursor-pointer',
            iconClass: 'text-[#0a9e52]',
            isRejected: false,
            isApproved: true,
        };
    }
    return {
        label: 'Em análise · ver',
        containerClass: 'border-amber-200 bg-amber-50/70 hover:bg-amber-50 cursor-pointer',
        iconClass: 'text-amber-700',
        isRejected: false,
        isApproved: false,
    };
}

interface DocumentsReviewPanelProps {
    drivers: FleetDriverRow[];
    vehicles: FleetVehicleRecord[];
    onRefresh: () => Promise<void> | void;
}

const DOC_BADGE: Record<string, { label: string; className: string }> = {
    APPROVED: { label: 'Aprovado eLift', className: 'bg-[#10d772]/15 text-[#0a9e52]' },
    PENDING: { label: 'Em análise Admin', className: 'bg-amber-50 text-amber-700' },
    REJECTED: { label: 'Rejeitado', className: 'bg-red-50 text-red-700' },
    INCOMPLETE: { label: 'Incompleto', className: 'bg-gray-100 text-gray-600' },
};

export default function DocumentsReviewPanel({
    drivers,
    vehicles,
    onRefresh,
}: DocumentsReviewPanelProps) {
    const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
    const [busyKey, setBusyKey] = useState<string | null>(null);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
    const [confirmToggleDriver, setConfirmToggleDriver] = useState<FleetDriverRow | null>(null);
    const [preview, setPreview] = useState<{
        open: boolean;
        title: string;
        url: string | null;
        rawPath: string | null;
        loading: boolean;
        error: string | null;
    }>({ open: false, title: '', url: null, rawPath: null, loading: false, error: null });

    const pendingOrIncompleteCount = useMemo(
        () =>
            drivers.filter(
                (d) =>
                    normalizeDocumentStatus(
                        d.document_status,
                        Boolean(d.license_url || d.id_card_url || d.vehicle_photo_url)
                    ) !== 'APPROVED'
            ).length,
        [drivers]
    );

    const openSecureDocument = async (urlOrPath: string | null, label: string) => {
        if (!urlOrPath) return;
        setFeedback(null);
        setPreview({
            open: true,
            title: label,
            url: null,
            rawPath: urlOrPath,
            loading: true,
            error: null,
        });
        const signed = await FleetService.getSignedDocumentUrl(urlOrPath);
        setPreview((curr) => ({
            ...curr,
            url: signed,
            loading: false,
            error: signed ? null : `Não foi possível abrir o ficheiro (${label}).`,
        }));
    };

    const handleSaveNote = async (driver: FleetDriverRow) => {
        setBusyKey(`note-${driver.id}`);
        setFeedback(null);
        try {
            const note = noteDrafts[driver.id] ?? driver.fleet_doc_note ?? '';
            await FleetService.updateDriverDocNote(driver.id, note);
            setFeedback({
                type: 'ok',
                text: `Observação guardada para ${getDriverFullName(driver)}.`,
            });
            await onRefresh();
        } catch (err) {
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Erro ao guardar observação.',
            });
        } finally {
            setBusyKey(null);
        }
    };

    const handleToggleMembership = async (driver: FleetDriverRow) => {
        const current = normalizeMembershipStatus(driver.fleet_membership_status);
        const nextStatus = current === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED';
        setBusyKey(`status-${driver.id}`);
        setFeedback(null);
        try {
            await FleetService.updateDriverMembershipStatus(driver.id, nextStatus);
            setFeedback({
                type: 'ok',
                text:
                    nextStatus === 'SUSPENDED'
                        ? `${getDriverFullName(driver)} suspenso(a) da frota.`
                        : `${getDriverFullName(driver)} reactivado(a) na frota.`,
            });
            await onRefresh();
        } catch (err) {
            setFeedback({
                type: 'error',
                text: err instanceof Error ? err.message : 'Não foi possível actualizar o estado.',
            });
        } finally {
            setBusyKey(null);
        }
    };

    const vehiclesWithDates = useMemo(
        () => vehicles.filter((v) => v.insurance_expires_at || v.inspection_expires_at),
        [vehicles]
    );

    return (
        <div className="space-y-5">
            <FleetFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

            {/* Governance Info Card */}
            <div className="bg-[#101b0d] text-white rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg">
                <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-[#10d772]/20 text-[#10d772] flex items-center justify-center shrink-0">
                        <ShieldCheck size={20} />
                    </div>
                    <div>
                        <h3 className="font-extrabold text-base">Conformidade &amp; Documentação</h3>
                        <p className="text-xs text-gray-300 mt-0.5 leading-relaxed max-w-2xl">
                            A aprovação legal oficial na rede é emitida pela equipa eLift. Como Frotista, pode inspeccionar todos os anexos privados, deixar notas de correcção ou suspender motoristas da sua frota.
                        </p>
                    </div>
                </div>
                <span className="self-start sm:self-center shrink-0 px-3 py-1.5 rounded-full bg-white/10 text-[#10d772] text-xs font-extrabold tabular-nums">
                    {pendingOrIncompleteCount} por regularizar
                </span>
            </div>

            {drivers.length === 0 ? (
                <div className="bg-white rounded-3xl border border-dashed border-gray-200 p-10 text-center space-y-2">
                    <FileCheck size={28} className="mx-auto text-gray-300" />
                    <p className="font-extrabold text-sm text-[#101b0d]">
                        Sem motoristas na frota para revisão documental
                    </p>
                </div>
            ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {drivers.map((d) => {
                        const docStatus = normalizeDocumentStatus(
                            d.document_status,
                            Boolean(d.license_url || d.id_card_url || d.vehicle_photo_url)
                        );
                        const badge = DOC_BADGE[docStatus] ?? DOC_BADGE.INCOMPLETE;
                        const membership = normalizeMembershipStatus(d.fleet_membership_status);
                        const noteValue = noteDrafts[d.id] ?? d.fleet_doc_note ?? '';

                        return (
                            <div
                                key={d.id}
                                className="bg-white rounded-3xl p-5 border border-gray-200/80 shadow-sm space-y-4"
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div className="flex items-center gap-3 min-w-0">
                                        <Avatar className="h-11 w-11 border border-gray-200">
                                            <AvatarImage src={d.profiles?.avatar_url || ''} />
                                            <AvatarFallback className="bg-[#101b0d] text-[#10d772] text-xs font-black">
                                                {getDriverInitials(d)}
                                            </AvatarFallback>
                                        </Avatar>
                                        <div className="min-w-0">
                                            <h4 className="font-extrabold text-sm text-[#101b0d] truncate">
                                                {getDriverFullName(d)}
                                            </h4>
                                            <p className="text-xs text-gray-500">
                                                {d.profiles?.phone || 'Sem telemóvel'} ·{' '}
                                                {membership === 'SUSPENDED' ? 'Suspenso na frota' : 'Vínculo activo'}
                                            </p>
                                        </div>
                                    </div>
                                    <span className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold shrink-0 ${badge.className}`}>
                                        {badge.label}
                                    </span>
                                </div>

                                {/* Document Attachment Slots */}
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                    {(
                                        [
                                            {
                                                key: 'license',
                                                title: 'Carta (Frente)',
                                                label: 'Carta de Condução (Frente)',
                                                url: d.license_url,
                                                status: d.license_status,
                                                isCamera: false,
                                            },
                                            ...(d.license_back_url
                                                ? [
                                                      {
                                                          key: 'license_back',
                                                          title: 'Carta (Verso)',
                                                          label: 'Carta de Condução (Verso)',
                                                          url: d.license_back_url,
                                                          status: d.license_back_status,
                                                          isCamera: false,
                                                      } as const,
                                                  ]
                                                : []),
                                            {
                                                key: 'id_card',
                                                title: 'BI (Frente)',
                                                label: 'Bilhete de Identidade (Frente)',
                                                url: d.id_card_url,
                                                status: d.id_card_status,
                                                isCamera: false,
                                            },
                                            ...(d.id_card_back_url
                                                ? [
                                                      {
                                                          key: 'id_card_back',
                                                          title: 'BI (Verso)',
                                                          label: 'Bilhete de Identidade (Verso)',
                                                          url: d.id_card_back_url,
                                                          status: d.id_card_back_status,
                                                          isCamera: false,
                                                      } as const,
                                                  ]
                                                : []),
                                            {
                                                key: 'vehicle_photo',
                                                title: 'Foto Viatura',
                                                label: 'Foto da Viatura',
                                                url: d.vehicle_photo_url,
                                                status: d.vehicle_photo_status,
                                                isCamera: true,
                                            },
                                        ] as const
                                    ).map((slot) => {
                                        const meta = getSlotMeta(slot.url, slot.status);
                                        return (
                                            <button
                                                key={slot.key}
                                                type="button"
                                                disabled={!slot.url}
                                                onClick={() => void openSecureDocument(slot.url, slot.label)}
                                                className={`p-3 rounded-2xl border text-left transition-all ${meta.containerClass}`}
                                            >
                                                <div className="flex items-center justify-between mb-1">
                                                    {meta.isApproved ? (
                                                        slot.isCamera ? (
                                                            <Camera size={14} className={meta.iconClass} />
                                                        ) : (
                                                            <CheckCircle2 size={14} className={meta.iconClass} />
                                                        )
                                                    ) : (
                                                        <AlertCircle size={14} className={meta.iconClass} />
                                                    )}
                                                    {slot.url && <ExternalLink size={12} className={meta.iconClass} />}
                                                </div>
                                                <p className="text-[11px] font-extrabold text-[#101b0d]">{slot.title}</p>
                                                <p className={`text-[10px] ${meta.isRejected ? 'font-bold text-red-700' : 'text-gray-500'}`}>
                                                    {meta.label}
                                                </p>
                                            </button>
                                        );
                                    })}
                                </div>

                                {/* Fleet Manager Note */}
                                <div className="space-y-2 pt-2 border-t border-gray-100">
                                    <label className="text-[11px] font-extrabold uppercase tracking-wider text-gray-400 flex items-center gap-1">
                                        <MessageSquareWarning size={12} /> Nota interna / pedido de reenvio
                                    </label>
                                    <div className="flex gap-2">
                                        <Input
                                            value={noteValue}
                                            onChange={(e) =>
                                                setNoteDrafts((prev) => ({ ...prev, [d.id]: e.target.value }))
                                            }
                                            placeholder="Ex: Reenviar frente e verso da carta mais nítida"
                                            className="h-10 rounded-xl bg-[#f7f8f6] text-xs"
                                        />
                                        <Button
                                            type="button"
                                            size="sm"
                                            disabled={busyKey === `note-${d.id}`}
                                            onClick={() => void handleSaveNote(d)}
                                            className="h-10 rounded-xl bg-[#101b0d] text-white font-bold px-3.5 shrink-0"
                                        >
                                            Guardar
                                        </Button>
                                    </div>
                                </div>

                                <div className="flex justify-end">
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        disabled={busyKey === `status-${d.id}`}
                                        onClick={() =>
                                            membership === 'SUSPENDED'
                                                ? void handleToggleMembership(d)
                                                : setConfirmToggleDriver(d)
                                        }
                                        className={`h-9 rounded-full text-xs font-extrabold ${
                                            membership === 'SUSPENDED'
                                                ? 'border-[#10d772] text-[#0a9e52]'
                                                : 'border-red-200 text-red-600 hover:bg-red-50'
                                        }`}
                                    >
                                        {membership === 'SUSPENDED' ? (
                                            <>
                                                <UserCheck size={14} className="mr-1" /> Reactivar na Frota
                                            </>
                                        ) : (
                                            <>
                                                <UserX size={14} className="mr-1" /> Suspender da Frota
                                            </>
                                        )}
                                    </Button>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {vehiclesWithDates.length > 0 && (
                <div className="bg-white rounded-3xl p-5 border border-gray-200/80 shadow-sm space-y-3">
                    <h3 className="font-extrabold text-sm text-[#101b0d]">Vencimento de Documentos das Viaturas</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {vehiclesWithDates.map((v) => (
                            <div key={v.id} className="bg-[#f7f8f6] rounded-2xl p-3.5 space-y-1 text-xs">
                                <p className="font-extrabold text-[#101b0d] font-mono">{v.plate}</p>
                                {v.insurance_expires_at && (
                                    <p className="text-gray-600">
                                        Seguro:{' '}
                                        <strong className="text-[#101b0d]">
                                            {new Date(v.insurance_expires_at).toLocaleDateString('pt-MZ')}
                                        </strong>
                                    </p>
                                )}
                                {v.inspection_expires_at && (
                                    <p className="text-gray-600">
                                        Inspecção:{' '}
                                        <strong className="text-[#101b0d]">
                                            {new Date(v.inspection_expires_at).toLocaleDateString('pt-MZ')}
                                        </strong>
                                    </p>
                                )}
                            </div>
                        ))}
                    </div>
                </div>
            )}
            <DocumentPreviewModal
                open={preview.open}
                title={preview.title}
                url={preview.url}
                rawPath={preview.rawPath}
                loading={preview.loading}
                error={preview.error}
                onClose={() => setPreview((curr) => ({ ...curr, open: false }))}
            />

            <FleetConfirmDialog
                open={Boolean(confirmToggleDriver)}
                title="Suspender motorista da frota"
                description={`Tem a certeza de que pretende suspender ${confirmToggleDriver ? getDriverFullName(confirmToggleDriver) : 'este motorista'}? Enquanto suspenso, não poderá ficar online pela frota.`}
                confirmLabel="Suspender"
                loading={Boolean(confirmToggleDriver && busyKey === `status-${confirmToggleDriver.id}`)}
                onConfirm={() => {
                    if (!confirmToggleDriver) return;
                    const target = confirmToggleDriver;
                    setConfirmToggleDriver(null);
                    void handleToggleMembership(target);
                }}
                onCancel={() => setConfirmToggleDriver(null)}
            />
        </div>
    );
}
