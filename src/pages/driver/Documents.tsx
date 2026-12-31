import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
    FileText,
    CheckCircle,
    Loader2,
    Car,
    Users,
    Camera,
    AlertCircle,
    Eye,
    XCircle,
    Image as ImageIcon,
    HelpCircle,
    Clock,
    ArrowRight,
} from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import {
    DocumentPreviewModal,
    type DocumentItemStatus,
} from '../../components/ui/document-preview-modal';
import { supabase } from '../../lib/supabase';
import { prepareDocumentUploadFile } from '../../lib/image-processing';
import { getSignedStorageDocumentUrl } from '../../services/storage-documents.service';
import { formatSupabaseError } from '../../services/trip-dispatch-core';
import {
    computeDriverOnboardingProgress,
    getApprovedBackSideMissingItems,
    isPdfDocumentPath,
} from '../../services/driver-onboarding-core';
import { MobilePageShell } from '../../components/navigation/MobilePageShell';

const SERVICE_CATEGORIES = [
    { id: 'drive', label: 'Lift Drive' },
    { id: 'txopela', label: 'Lift Txopela' },
    { id: 'bike', label: 'Lift Bike' },
    { id: 'carga', label: 'Lift Carga' },
];

type DocKind = 'license' | 'license_back' | 'id_card' | 'id_card_back' | 'vehicle_photo';

interface DocumentsState {
    license_url: string | null;
    license_status: DocumentItemStatus;
    license_note: string | null;
    license_back_url: string | null;
    license_back_status: DocumentItemStatus;
    license_back_note: string | null;
    id_card_url: string | null;
    id_card_status: DocumentItemStatus;
    id_card_note: string | null;
    id_card_back_url: string | null;
    id_card_back_status: DocumentItemStatus;
    id_card_back_note: string | null;
    vehicle_photo_url: string | null;
    vehicle_photo_status: DocumentItemStatus;
    vehicle_photo_note: string | null;
    status: string;
    review_note: string | null;
    fleet_id: string | null;
}

function normalizeDocItemStatus(raw: unknown, hasFile: boolean, globalStatus: string): DocumentItemStatus {
    const clean = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
    if (clean === 'APPROVED' || clean === 'PENDING' || clean === 'REJECTED' || clean === 'MISSING') {
        return clean;
    }
    if (!hasFile) return 'MISSING';
    if (globalStatus === 'APPROVED') return 'APPROVED';
    if (globalStatus === 'REJECTED') return 'REJECTED';
    return 'PENDING';
}

const ITEM_BADGE_META: Record<DocumentItemStatus, { label: string; className: string }> = {
    MISSING: { label: 'Em falta', className: 'bg-gray-100 text-gray-600' },
    PENDING: { label: 'Em análise', className: 'bg-amber-100 text-amber-800' },
    APPROVED: { label: 'Aprovado', className: 'bg-[#10d772]/15 text-[#0a9e52]' },
    REJECTED: { label: 'Rejeitado', className: 'bg-red-100 text-red-700' },
};

const HEADER_BADGE_STYLE = {
    approved: 'bg-[#10d772]/20 text-[#10d772]',
    rejected: 'bg-red-500/20 text-red-300',
    pending: 'bg-amber-400/20 text-amber-200',
    incomplete: 'bg-white/15 text-white',
} as const;

interface DualUploadControlsProps {
    kind: DocKind;
    allowPdf: boolean;
    hasFile: boolean;
    uploading: DocKind | null;
    onSelectFile: (file: File, kind: DocKind) => void;
    onPreview?: () => void;
}

function DualUploadControls({
    kind,
    allowPdf,
    hasFile,
    uploading,
    onSelectFile,
    onPreview,
}: DualUploadControlsProps) {
    const busy = uploading === kind;
    const disabled = uploading !== null;
    const camId = `doc-cam-${kind}`;
    const galId = `doc-gal-${kind}`;

    return (
        <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
                <label
                    htmlFor={camId}
                    className={`h-11 rounded-full flex items-center justify-center gap-1.5 text-xs font-extrabold cursor-pointer transition-colors ${
                        busy
                            ? 'bg-gray-200 text-gray-500 cursor-wait'
                            : disabled
                              ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                              : 'bg-[#101b0d] text-white hover:bg-black'
                    }`}
                >
                    {busy ? <Loader2 className="animate-spin" size={14} /> : <Camera size={14} className="text-[#10d772]" />}
                    <span>{busy ? 'A enviar...' : 'Tirar foto'}</span>
                </label>
                <input
                    id={camId}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    disabled={disabled}
                    className="sr-only"
                    onChange={(e) => {
                        const selected = e.target.files?.[0];
                        e.target.value = '';
                        if (selected) onSelectFile(selected, kind);
                    }}
                />

                <label
                    htmlFor={galId}
                    className={`h-11 rounded-full border flex items-center justify-center gap-1.5 text-xs font-extrabold cursor-pointer transition-colors ${
                        disabled
                            ? 'bg-gray-100 border-gray-200 text-gray-400 cursor-not-allowed'
                            : 'bg-[#f7f8f6] border-gray-300 text-[#101b0d] hover:border-[#10d772]'
                    }`}
                >
                    <ImageIcon size={14} className="text-[#0a9e52]" />
                    <span>{allowPdf ? 'Galeria / PDF' : 'Galeria'}</span>
                </label>
                <input
                    id={galId}
                    type="file"
                    accept={allowPdf ? 'image/*,.pdf' : 'image/*'}
                    disabled={disabled}
                    className="sr-only"
                    onChange={(e) => {
                        const selected = e.target.files?.[0];
                        e.target.value = '';
                        if (selected) onSelectFile(selected, kind);
                    }}
                />
            </div>

            {hasFile && onPreview && (
                <button
                    type="button"
                    onClick={onPreview}
                    className="w-full h-9 rounded-full border border-gray-200 bg-white hover:bg-gray-50 flex items-center justify-center gap-1.5 text-xs font-bold text-[#101b0d]"
                >
                    <Eye size={13} className="text-[#0a9e52]" />
                    Ver ficheiro enviado
                </button>
            )}
        </div>
    );
}

export default function DriverDocuments() {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const isOnboarding = searchParams.get('onboarding') === '1';

    const [loading, setLoading] = useState(true);
    const [uploading, setUploading] = useState<DocKind | null>(null);
    const [savingVehicle, setSavingVehicle] = useState(false);
    const [inviteCode, setInviteCode] = useState('');
    const [joiningFleet, setJoiningFleet] = useState(false);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
    const [vehicleError, setVehicleError] = useState<string | null>(null);

    const [vehicleMake, setVehicleMake] = useState('');
    const [vehicleModel, setVehicleModel] = useState('');
    const [vehiclePlate, setVehiclePlate] = useState('');
    const [vehicleColor, setVehicleColor] = useState('');
    const [serviceType, setServiceType] = useState('drive');

    const [preview, setPreview] = useState<{
        open: boolean;
        title: string;
        url: string | null;
        rawPath: string | null;
        loading: boolean;
        error: string | null;
        status?: DocumentItemStatus;
        note?: string | null;
    }>({ open: false, title: '', url: null, rawPath: null, loading: false, error: null });

    const [documents, setDocuments] = useState<DocumentsState>({
        license_url: null,
        license_status: 'MISSING',
        license_note: null,
        license_back_url: null,
        license_back_status: 'MISSING',
        license_back_note: null,
        id_card_url: null,
        id_card_status: 'MISSING',
        id_card_note: null,
        id_card_back_url: null,
        id_card_back_status: 'MISSING',
        id_card_back_note: null,
        vehicle_photo_url: null,
        vehicle_photo_status: 'MISSING',
        vehicle_photo_note: null,
        status: 'PENDING',
        review_note: null,
        fleet_id: null,
    });

    const hydrateDriver = useCallback((data: Record<string, unknown>) => {
        const globalStatus = typeof data.document_status === 'string' ? data.document_status.toUpperCase() : 'PENDING';
        const licUrl = typeof data.license_url === 'string' ? data.license_url : null;
        const licBackUrl = typeof data.license_back_url === 'string' ? data.license_back_url : null;
        const idUrl = typeof data.id_card_url === 'string' ? data.id_card_url : null;
        const idBackUrl = typeof data.id_card_back_url === 'string' ? data.id_card_back_url : null;
        const vehUrl = typeof data.vehicle_photo_url === 'string' ? data.vehicle_photo_url : null;

        setDocuments({
            license_url: licUrl,
            license_status: normalizeDocItemStatus(data.license_status, Boolean(licUrl), globalStatus),
            license_note: typeof data.license_note === 'string' ? data.license_note : null,
            license_back_url: licBackUrl,
            license_back_status: normalizeDocItemStatus(data.license_back_status, Boolean(licBackUrl), globalStatus),
            license_back_note: typeof data.license_back_note === 'string' ? data.license_back_note : null,
            id_card_url: idUrl,
            id_card_status: normalizeDocItemStatus(data.id_card_status, Boolean(idUrl), globalStatus),
            id_card_note: typeof data.id_card_note === 'string' ? data.id_card_note : null,
            id_card_back_url: idBackUrl,
            id_card_back_status: normalizeDocItemStatus(data.id_card_back_status, Boolean(idBackUrl), globalStatus),
            id_card_back_note: typeof data.id_card_back_note === 'string' ? data.id_card_back_note : null,
            vehicle_photo_url: vehUrl,
            vehicle_photo_status: normalizeDocItemStatus(data.vehicle_photo_status, Boolean(vehUrl), globalStatus),
            vehicle_photo_note: typeof data.vehicle_photo_note === 'string' ? data.vehicle_photo_note : null,
            status: globalStatus,
            review_note: typeof data.document_review_note === 'string' ? data.document_review_note : null,
            fleet_id: typeof data.fleet_id === 'string' ? data.fleet_id : null,
        });
        setVehicleMake(typeof data.vehicle_make === 'string' ? data.vehicle_make : '');
        setVehicleModel(typeof data.vehicle_model === 'string' ? data.vehicle_model : '');
        setVehiclePlate(typeof data.vehicle_plate === 'string' ? data.vehicle_plate : '');
        setVehicleColor(typeof data.vehicle_color === 'string' ? data.vehicle_color : '');
        setServiceType(typeof data.service_type === 'string' && data.service_type ? data.service_type : 'drive');
    }, []);

    useEffect(() => {
        const fetchDocuments = async () => {
            const {
                data: { user },
            } = await supabase.auth.getUser();
            if (user) {
                const { data } = await supabase
                    .from('drivers')
                    .select('*')
                    .eq('id', user.id)
                    .maybeSingle();

                if (data) {
                    hydrateDriver(data as Record<string, unknown>);
                }
            }
            setLoading(false);
        };

        void fetchDocuments();
    }, [hydrateDriver]);

    const progress = useMemo(
        () =>
            computeDriverOnboardingProgress({
                document_status: documents.status,
                license_url: documents.license_url,
                license_status: documents.license_status,
                license_back_url: documents.license_back_url,
                license_back_status: documents.license_back_status,
                id_card_url: documents.id_card_url,
                id_card_status: documents.id_card_status,
                id_card_back_url: documents.id_card_back_url,
                id_card_back_status: documents.id_card_back_status,
                vehicle_photo_url: documents.vehicle_photo_url,
                vehicle_photo_status: documents.vehicle_photo_status,
                vehicle_make: vehicleMake,
                vehicle_model: vehicleModel,
                vehicle_plate: vehiclePlate,
                vehicle_color: vehicleColor,
            }),
        [documents, vehicleMake, vehicleModel, vehiclePlate, vehicleColor]
    );

    const handleUpload = async (file: File, type: DocKind) => {
        setUploading(type);
        setFeedback(null);
        try {
            const {
                data: { user },
            } = await supabase.auth.getUser();
            if (!user) throw new Error('Sessão expirada. Inicie sessão novamente.');

            const prepared = await prepareDocumentUploadFile(file);
            const fileName = `${user.id}/${type}_${Date.now()}.${prepared.extension}`;

            const { error: uploadError } = await supabase.storage
                .from('documents')
                .upload(fileName, prepared.blob, {
                    upsert: true,
                    contentType: prepared.contentType,
                    cacheControl: '3600',
                });

            if (uploadError) throw uploadError;

            const { data: rpcRow, error: rpcErr } = await supabase.rpc('submit_driver_document', {
                p_doc_type: type,
                p_storage_path: fileName,
            });

            if (!rpcErr && rpcRow && typeof rpcRow === 'object') {
                hydrateDriver(rpcRow as Record<string, unknown>);
            } else {
                const updates: Record<string, string> = {};
                if (type === 'license') updates.license_url = fileName;
                else if (type === 'license_back') updates.license_back_url = fileName;
                else if (type === 'id_card') updates.id_card_url = fileName;
                else if (type === 'id_card_back') updates.id_card_back_url = fileName;
                else updates.vehicle_photo_url = fileName;

                const { data: upsertedRow, error: upsertErr } = await supabase
                    .from('drivers')
                    .upsert({ id: user.id, ...updates, document_status: 'PENDING' }, { onConflict: 'id' })
                    .select('*')
                    .maybeSingle();

                if (upsertErr) throw upsertErr;
                if (upsertedRow) {
                    hydrateDriver(upsertedRow as Record<string, unknown>);
                } else {
                    setDocuments((prev) => ({
                        ...prev,
                        ...(type === 'license' ? { license_url: fileName, license_status: 'PENDING', license_note: null } : {}),
                        ...(type === 'license_back' ? { license_back_url: fileName, license_back_status: 'PENDING', license_back_note: null } : {}),
                        ...(type === 'id_card' ? { id_card_url: fileName, id_card_status: 'PENDING', id_card_note: null } : {}),
                        ...(type === 'id_card_back' ? { id_card_back_url: fileName, id_card_back_status: 'PENDING', id_card_back_note: null } : {}),
                        ...(type === 'vehicle_photo' ? { vehicle_photo_url: fileName, vehicle_photo_status: 'PENDING', vehicle_photo_note: null } : {}),
                        status: 'PENDING',
                    }));
                }
            }

            setFeedback({
                type: 'ok',
                text: prepared.wasCompressed
                    ? 'Ficheiro optimizado e enviado para análise.'
                    : 'Documento enviado com sucesso para análise.',
            });
        } catch (error) {
            console.error('Error uploading:', error);
            setFeedback({
                type: 'error',
                text: formatSupabaseError(error, 'Erro ao enviar documento. Verifique o formato e tente novamente.'),
            });
        } finally {
            setUploading(null);
        }
    };

    const saveVehicleDetails = async () => {
        setFeedback(null);
        setVehicleError(null);

        const cleanMake = vehicleMake.trim();
        const cleanModel = vehicleModel.trim();
        const cleanPlate = vehiclePlate.trim().toUpperCase();
        const cleanColor = vehicleColor.trim();

        const missing: string[] = [];
        if (!cleanMake) missing.push('Marca');
        if (!cleanModel) missing.push('Modelo');
        if (!cleanPlate) missing.push('Matrícula');
        if (!cleanColor) missing.push('Cor');

        if (missing.length > 0) {
            setVehicleError(`Preencha os campos obrigatórios: ${missing.join(', ')}.`);
            return;
        }

        setSavingVehicle(true);
        try {
            const {
                data: { user },
            } = await supabase.auth.getUser();
            if (!user) return;

            const payload: Record<string, unknown> = {
                id: user.id,
                vehicle_make: cleanMake,
                vehicle_model: cleanModel,
                vehicle_plate: cleanPlate,
                vehicle_color: cleanColor,
                service_type: serviceType,
            };

            const { error } = await supabase.from('drivers').upsert(payload, { onConflict: 'id' });
            if (error) throw error;

            setVehiclePlate(cleanPlate);
            setFeedback({ type: 'ok', text: 'Dados da viatura gravados com sucesso.' });
        } catch (error) {
            setFeedback({ type: 'error', text: formatSupabaseError(error, 'Erro ao gravar dados da viatura.') });
        } finally {
            setSavingVehicle(false);
        }
    };

    const joinFleet = async () => {
        const cleanCode = inviteCode.trim().toUpperCase();
        if (cleanCode.length < 3) {
            setFeedback({ type: 'error', text: 'Insira um código de convite válido.' });
            return;
        }
        setJoiningFleet(true);
        setFeedback(null);
        try {
            const { data, error } = await supabase.rpc('join_fleet_by_invite_code', {
                p_invite_code: cleanCode,
            });

            if (error) throw error;

            const result = (data && typeof data === 'object' ? data : {}) as {
                fleet_id?: string;
                fleet_name?: string;
                membership_status?: string;
            };

            if (result.fleet_id) {
                setDocuments((prev) => ({ ...prev, fleet_id: result.fleet_id ?? null }));
            }
            setInviteCode('');
            const isPending = result.membership_status === 'PENDING';
            setFeedback({
                type: 'ok',
                text: isPending
                    ? `Pedido enviado para a frota ${result.fleet_name || 'parceira'}. Aguarda aprovação do gestor.`
                    : `Entrou na frota ${result.fleet_name || 'parceira'} com sucesso.`,
            });
        } catch (err) {
            setFeedback({ type: 'error', text: formatSupabaseError(err, 'Erro ao entrar na frota.') });
        } finally {
            setJoiningFleet(false);
        }
    };

    const openSignedDoc = async (
        urlOrPath: string | null,
        title: string,
        status?: DocumentItemStatus,
        note?: string | null
    ) => {
        if (!urlOrPath) return;
        setPreview({
            open: true,
            title,
            url: null,
            rawPath: urlOrPath,
            loading: true,
            error: null,
            status,
            note,
        });
        const signed = await getSignedStorageDocumentUrl(urlOrPath);
        setPreview((curr) => ({
            ...curr,
            url: signed,
            loading: false,
            error: signed ? null : `Não foi possível gerar acesso seguro ao ficheiro (${title}).`,
        }));
    };

    if (loading) {
        return (
            <div className="h-dvh flex items-center justify-center bg-[#f7f8f6]">
                <Loader2 className="animate-spin text-[#10d772]" size={32} />
            </div>
        );
    }

    const licenseIsPdf = isPdfDocumentPath(documents.license_url);
    const idCardIsPdf = isPdfDocumentPath(documents.id_card_url);
    const approvedBackMissing =
        documents.status === 'APPROVED'
            ? getApprovedBackSideMissingItems(documents)
            : [];
    const vehicleMeta = ITEM_BADGE_META[documents.vehicle_photo_status];

    const checklistItems = [
        { label: 'Carta', done: progress.licenseDone },
        { label: 'BI', done: progress.idCardDone },
        { label: 'Dados', done: progress.vehicleDetailsDone },
        { label: 'Foto', done: progress.vehiclePhotoDone },
    ];

    const renderDualDocGroup = (opts: {
        groupTitle: string;
        frontKind: DocKind;
        backKind: DocKind;
        frontUrl: string | null;
        frontStatus: DocumentItemStatus;
        frontNote: string | null;
        backUrl: string | null;
        backStatus: DocumentItemStatus;
        backNote: string | null;
        isCombinedPdf: boolean;
    }) => {
        const frontBadge = ITEM_BADGE_META[opts.frontStatus];
        const backBadge = ITEM_BADGE_META[opts.backStatus];

        return (
            <div className="bg-white p-4 rounded-3xl shadow-sm border border-gray-200/80 space-y-4">
                <div>
                    <h3 className="font-extrabold text-sm text-[#101b0d]">{opts.groupTitle}</h3>
                    <p className="text-xs text-gray-500 mt-0.5 leading-snug">
                        Tire foto da <strong>Frente</strong> e do <strong>Verso</strong>. Se já tiver ambos num único PDF, basta carregar na Frente.
                    </p>
                </div>

                {/* FRENTE */}
                <div className="rounded-2xl bg-[#f7f8f6] border border-gray-200/70 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-[#101b0d]">
                            Frente {opts.isCombinedPdf ? '(PDF enviado)' : ''}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase shrink-0 ${frontBadge.className}`}>
                            {frontBadge.label}
                        </span>
                    </div>
                    {opts.frontNote && opts.frontStatus === 'REJECTED' && (
                        <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-100 rounded-xl px-3 py-1.5">
                            Motivo: {opts.frontNote}
                        </p>
                    )}
                    <DualUploadControls
                        kind={opts.frontKind}
                        allowPdf
                        hasFile={Boolean(opts.frontUrl)}
                        uploading={uploading}
                        onSelectFile={(file, kind) => void handleUpload(file, kind)}
                        onPreview={() =>
                            void openSignedDoc(opts.frontUrl, `${opts.groupTitle} (Frente)`, opts.frontStatus, opts.frontNote)
                        }
                    />
                </div>

                {/* VERSO */}
                <div className="rounded-2xl bg-[#f7f8f6] border border-gray-200/70 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-[#101b0d]">
                            Verso {opts.isCombinedPdf && !opts.backUrl ? '(dispensado por PDF)' : ''}
                        </span>
                        <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase shrink-0 ${
                                opts.isCombinedPdf && !opts.backUrl
                                    ? 'bg-[#10d772]/15 text-[#0a9e52]'
                                    : backBadge.className
                            }`}
                        >
                            {opts.isCombinedPdf && !opts.backUrl ? 'OK (PDF)' : backBadge.label}
                        </span>
                    </div>
                    {opts.backNote && opts.backStatus === 'REJECTED' && (
                        <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-100 rounded-xl px-3 py-1.5">
                            Motivo: {opts.backNote}
                        </p>
                    )}
                    <DualUploadControls
                        kind={opts.backKind}
                        allowPdf
                        hasFile={Boolean(opts.backUrl)}
                        uploading={uploading}
                        onSelectFile={(file, kind) => void handleUpload(file, kind)}
                        onPreview={() =>
                            void openSignedDoc(opts.backUrl, `${opts.groupTitle} (Verso)`, opts.backStatus, opts.backNote)
                        }
                    />
                </div>
            </div>
        );
    };

    return (
        <>
            <MobilePageShell
                title="Documentos & Viatura"
                maxWidthClass="max-w-xl"
                rightAction={
                    <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase whitespace-nowrap ${
                            HEADER_BADGE_STYLE[progress.headerBadge.tone]
                        }`}
                    >
                        {progress.headerBadge.label}
                    </span>
                }
            >
                <div className="space-y-5">
                    {/* Onboarding Progress Checklist */}
                    <section className="rounded-3xl bg-[#101b0d] text-white p-4 sm:p-5 space-y-3 shadow-md">
                        <div className="flex items-center justify-between gap-2">
                            <div>
                                <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#10d772]">
                                    Progresso do cadastro
                                </p>
                                <h2 className="text-base font-black leading-tight mt-0.5">
                                    {progress.completedCount} de {progress.totalCount} concluído
                                </h2>
                            </div>
                            <span className="text-xs font-black px-2.5 py-1 rounded-full bg-white/10 text-[#10d772] tabular-nums">
                                {Math.round((progress.completedCount / progress.totalCount) * 100)}%
                            </span>
                        </div>

                        <div className="grid grid-cols-4 gap-2">
                            {checklistItems.map((item) => (
                                <div
                                    key={item.label}
                                    className={`rounded-2xl py-2 px-1 text-center text-[11px] font-extrabold border ${
                                        item.done
                                            ? 'bg-[#10d772]/20 border-[#10d772]/40 text-[#10d772]'
                                            : 'bg-white/5 border-white/10 text-gray-300'
                                    }`}
                                >
                                    {item.done ? '✓ ' : ''}
                                    {item.label}
                                </div>
                            ))}
                        </div>

                        {progress.isCompleteForReview && documents.status !== 'APPROVED' ? (
                            <div className="rounded-2xl bg-[#10d772]/15 border border-[#10d772]/35 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-white">
                                <Clock size={16} className="text-[#10d772] shrink-0 mt-0.5" />
                                <p className="leading-snug">
                                    <strong>Documentação recebida!</strong> A equipa eLift analisa o teu cadastro em até{' '}
                                    <strong>24h úteis</strong>. Avisaremos aqui na app assim que for aprovado.
                                </p>
                            </div>
                        ) : documents.status === 'APPROVED' ? (
                            <div className="rounded-2xl bg-[#10d772]/20 border border-[#10d772]/40 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-white">
                                <CheckCircle size={16} className="text-[#10d772] shrink-0 mt-0.5" />
                                <p className="leading-snug">
                                    {approvedBackMissing.length > 0 ? (
                                        <>
                                            <strong>Conta activa e aprovada (sem qualquer bloqueio).</strong> Quando tiveres um minuto, envia por favor <strong>{approvedBackMissing.join(' e ')}</strong> abaixo para completar o teu arquivo.
                                        </>
                                    ) : (
                                        <strong>Conta aprovada! Já podes ficar online e receber viagens.</strong>
                                    )}
                                </p>
                            </div>
                        ) : null}

                        {isOnboarding && (
                            <button
                                type="button"
                                onClick={() => navigate('/driver/dashboard')}
                                className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-300 hover:text-white underline underline-offset-4"
                            >
                                Explorar painel primeiro
                                <ArrowRight size={13} />
                            </button>
                        )}
                    </section>

                    {documents.status === 'REJECTED' && documents.review_note && (
                        <div role="alert" className="rounded-3xl bg-red-50 border border-red-200 p-4 flex items-start gap-3 text-red-800">
                            <XCircle size={19} className="shrink-0 mt-0.5 text-red-600" />
                            <div className="text-xs space-y-0.5">
                                <p className="font-black uppercase tracking-wider text-red-700">Revisão solicitada pela equipa eLift</p>
                                <p className="font-semibold leading-relaxed">{documents.review_note}</p>
                            </div>
                        </div>
                    )}

                    {feedback && (
                        <div
                            role="alert"
                            className={`rounded-2xl px-4 py-3 text-sm font-semibold border flex items-center gap-2 ${
                                feedback.type === 'ok'
                                    ? 'bg-green-50 border-green-200 text-green-800'
                                    : 'bg-red-50 border-red-200 text-red-700'
                            }`}
                        >
                            {feedback.type === 'ok' ? <CheckCircle size={17} className="shrink-0" /> : <AlertCircle size={17} className="shrink-0" />}
                            <span>{feedback.text}</span>
                        </div>
                    )}

                    {/* 1. DOCUMENTS */}
                    <section>
                        <h2 className="text-base font-extrabold mb-3 flex items-center gap-2 text-[#101b0d]">
                            <FileText className="text-[#0a9e52]" size={18} />
                            Documentação Obrigatória
                        </h2>
                        <div className="space-y-3">
                            {renderDualDocGroup({
                                groupTitle: 'Carta de Condução',
                                frontKind: 'license',
                                backKind: 'license_back',
                                frontUrl: documents.license_url,
                                frontStatus: documents.license_status,
                                frontNote: documents.license_note,
                                backUrl: documents.license_back_url,
                                backStatus: documents.license_back_status,
                                backNote: documents.license_back_note,
                                isCombinedPdf: licenseIsPdf,
                            })}

                            {renderDualDocGroup({
                                groupTitle: 'Bilhete de Identidade (BI)',
                                frontKind: 'id_card',
                                backKind: 'id_card_back',
                                frontUrl: documents.id_card_url,
                                frontStatus: documents.id_card_status,
                                frontNote: documents.id_card_note,
                                backUrl: documents.id_card_back_url,
                                backStatus: documents.id_card_back_status,
                                backNote: documents.id_card_back_note,
                                isCombinedPdf: idCardIsPdf,
                            })}
                        </div>
                    </section>

                    {/* 2. VEHICLE DETAILS */}
                    <section>
                        <h2 className="text-base font-extrabold mb-3 flex items-center gap-2 text-[#101b0d]">
                            <Car className="text-[#0a9e52]" size={18} />
                            Dados &amp; Foto da Viatura
                        </h2>
                        <div className="bg-white p-5 rounded-3xl shadow-sm border border-gray-200/80 space-y-4">
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="text-[11px] font-bold text-gray-500 ml-1">Marca *</label>
                                    <Input
                                        placeholder="Ex: Toyota"
                                        value={vehicleMake}
                                        onChange={(e) => {
                                            setVehicleMake(e.target.value);
                                            setVehicleError(null);
                                        }}
                                        className="bg-[#f7f8f6] rounded-xl"
                                    />
                                </div>
                                <div>
                                    <label className="text-[11px] font-bold text-gray-500 ml-1">Modelo *</label>
                                    <Input
                                        placeholder="Ex: Ractis"
                                        value={vehicleModel}
                                        onChange={(e) => {
                                            setVehicleModel(e.target.value);
                                            setVehicleError(null);
                                        }}
                                        className="bg-[#f7f8f6] rounded-xl"
                                    />
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="text-[11px] font-bold text-gray-500 ml-1">Matrícula *</label>
                                    <Input
                                        placeholder="ABC 123 MC"
                                        value={vehiclePlate}
                                        onChange={(e) => {
                                            setVehiclePlate(e.target.value);
                                            setVehicleError(null);
                                        }}
                                        className="bg-[#f7f8f6] rounded-xl uppercase"
                                    />
                                </div>
                                <div>
                                    <label className="text-[11px] font-bold text-gray-500 ml-1">Cor *</label>
                                    <Input
                                        placeholder="Ex: Branco"
                                        value={vehicleColor}
                                        onChange={(e) => {
                                            setVehicleColor(e.target.value);
                                            setVehicleError(null);
                                        }}
                                        className="bg-[#f7f8f6] rounded-xl"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="text-[11px] font-bold text-gray-500 ml-1 mb-1.5 block">Categoria eLift *</label>
                                <div className="grid grid-cols-2 gap-2">
                                    {SERVICE_CATEGORIES.map((cat) => (
                                        <button
                                            key={cat.id}
                                            type="button"
                                            onClick={() => setServiceType(cat.id)}
                                            className={`py-2 px-3 rounded-xl text-xs font-extrabold border text-left ${
                                                serviceType === cat.id
                                                    ? 'bg-[#101b0d] text-white border-[#101b0d]'
                                                    : 'bg-[#f7f8f6] text-gray-700 border-gray-200'
                                            }`}
                                        >
                                            {cat.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {vehicleError && (
                                <p role="alert" className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                                    {vehicleError}
                                </p>
                            )}

                            <Button
                                className="w-full h-12 rounded-full bg-[#101b0d] hover:bg-black text-white font-extrabold"
                                disabled={savingVehicle}
                                onClick={() => void saveVehicleDetails()}
                            >
                                {savingVehicle ? 'A guardar…' : 'Guardar Dados da Viatura'}
                            </Button>

                            {/* Photo with explicit Camera vs Gallery */}
                            <div className="pt-3 border-t border-gray-100 space-y-2.5">
                                <div className="flex items-center justify-between gap-2">
                                    <div>
                                        <p className="text-xs font-extrabold text-[#101b0d]">Foto da Viatura *</p>
                                        <p className="text-[11px] text-gray-500">Mostre a frente ou lateral com matrícula visível.</p>
                                    </div>
                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase shrink-0 ${vehicleMeta.className}`}>
                                        {vehicleMeta.label}
                                    </span>
                                </div>

                                {documents.vehicle_photo_note && documents.vehicle_photo_status === 'REJECTED' && (
                                    <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-100 rounded-2xl px-3 py-2">
                                        Motivo: {documents.vehicle_photo_note}
                                    </p>
                                )}

                                <DualUploadControls
                                    kind="vehicle_photo"
                                    allowPdf={false}
                                    hasFile={Boolean(documents.vehicle_photo_url)}
                                    uploading={uploading}
                                    onSelectFile={(file, kind) => void handleUpload(file, kind)}
                                    onPreview={() =>
                                        void openSignedDoc(
                                            documents.vehicle_photo_url,
                                            'Foto da Viatura',
                                            documents.vehicle_photo_status,
                                            documents.vehicle_photo_note
                                        )
                                    }
                                />
                            </div>
                        </div>
                    </section>

                    {/* 3. FLEET ASSOCIATION (OPTIONAL) */}
                    <section>
                        <div className="flex items-center justify-between mb-3">
                            <h2 className="text-base font-extrabold flex items-center gap-2 text-[#101b0d]">
                                <Users className="text-[#0a9e52]" size={18} />
                                Associação de Frota
                            </h2>
                            <span className="px-2.5 py-0.5 rounded-full bg-gray-200/80 text-gray-700 text-[10px] font-black uppercase tracking-wider">
                                Opcional
                            </span>
                        </div>
                        <div className="bg-white p-5 rounded-3xl shadow-sm border border-gray-200/80">
                            {documents.fleet_id ? (
                                <div className="bg-[#10d772]/15 p-4 rounded-2xl border border-[#10d772]/35 flex items-center gap-3">
                                    <CheckCircle className="text-[#0a9e52]" size={22} />
                                    <div>
                                        <p className="font-extrabold text-sm text-[#101b0d]">Associado à Frota</p>
                                        <p className="text-xs text-[#0a9e52] font-medium">Conta vinculada à frota parceira.</p>
                                    </div>
                                </div>
                            ) : (
                                <>
                                    <p className="text-xs text-gray-600 mb-3 leading-relaxed">
                                        <strong>Conduzes a tua própria viatura? Ignora este passo.</strong> Só precisas de inserir um código se trabalhares para um frotista parceiro.
                                    </p>
                                    <div className="flex gap-2">
                                        <Input
                                            placeholder="Código da Frota (opcional)"
                                            value={inviteCode}
                                            onChange={(e) => setInviteCode(e.target.value)}
                                            className="uppercase tracking-widest font-bold bg-[#f7f8f6] rounded-xl placeholder:normal-case placeholder:tracking-normal"
                                        />
                                        <Button
                                            onClick={() => void joinFleet()}
                                            disabled={joiningFleet || !inviteCode.trim()}
                                            className="bg-[#101b0d] text-white font-bold rounded-full px-5"
                                        >
                                            {joiningFleet ? <Loader2 className="animate-spin" size={16} /> : 'Entrar'}
                                        </Button>
                                    </div>
                                </>
                            )}
                        </div>
                    </section>

                    {/* 4. HELP / SUPPORT LINK */}
                    <button
                        type="button"
                        onClick={() => navigate('/support')}
                        className="w-full rounded-3xl bg-white border border-gray-200/80 p-4 flex items-center justify-between gap-3 text-left hover:border-[#10d772] transition-colors shadow-sm"
                    >
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-[#f7f8f6] flex items-center justify-center text-[#0a9e52]">
                                <HelpCircle size={19} />
                            </div>
                            <div>
                                <p className="text-sm font-extrabold text-[#101b0d]">Precisa de ajuda com o cadastro?</p>
                                <p className="text-xs text-gray-500">Fale directamente com o suporte eLift</p>
                            </div>
                        </div>
                        <ArrowRight size={17} className="text-gray-400 shrink-0" />
                    </button>
                </div>
            </MobilePageShell>

            <DocumentPreviewModal
                open={preview.open}
                title={preview.title}
                url={preview.url}
                rawPath={preview.rawPath}
                loading={preview.loading}
                error={preview.error}
                status={preview.status}
                note={preview.note}
                onClose={() => setPreview((curr) => ({ ...curr, open: false }))}
            />
        </>
    );
}
