import { useState, useEffect, useCallback } from 'react';
import {
    Upload,
    FileText,
    CheckCircle,
    Loader2,
    Car,
    Users,
    Camera,
    AlertCircle,
    Eye,
    XCircle,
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
import { MobilePageShell } from '../../components/navigation/MobilePageShell';

const SERVICE_CATEGORIES = [
    { id: 'drive', label: 'Lift Drive' },
    { id: 'txopela', label: 'Lift Txopela' },
    { id: 'bike', label: 'Lift Bike' },
    { id: 'carga', label: 'Lift Carga' },
];

type DocKind = 'license' | 'id_card' | 'vehicle_photo';

interface DocumentsState {
    license_url: string | null;
    license_status: DocumentItemStatus;
    license_note: string | null;
    id_card_url: string | null;
    id_card_status: DocumentItemStatus;
    id_card_note: string | null;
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

export default function DriverDocuments() {
    const [loading, setLoading] = useState(true);
    const [uploading, setUploading] = useState<DocKind | null>(null);
    const [savingVehicle, setSavingVehicle] = useState(false);
    const [inviteCode, setInviteCode] = useState('');
    const [joiningFleet, setJoiningFleet] = useState(false);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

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
        id_card_url: null,
        id_card_status: 'MISSING',
        id_card_note: null,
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
        const idUrl = typeof data.id_card_url === 'string' ? data.id_card_url : null;
        const vehUrl = typeof data.vehicle_photo_url === 'string' ? data.vehicle_photo_url : null;

        setDocuments({
            license_url: licUrl,
            license_status: normalizeDocItemStatus(data.license_status, Boolean(licUrl), globalStatus),
            license_note: typeof data.license_note === 'string' ? data.license_note : null,
            id_card_url: idUrl,
            id_card_status: normalizeDocItemStatus(data.id_card_status, Boolean(idUrl), globalStatus),
            id_card_note: typeof data.id_card_note === 'string' ? data.id_card_note : null,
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
            const { data: { user } } = await supabase.auth.getUser();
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

    const handleUpload = async (file: File, type: DocKind) => {
        setUploading(type);
        setFeedback(null);
        try {
            const { data: { user } } = await supabase.auth.getUser();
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
                // Backward compatibility when legacy schema does not expose submit_driver_document
                const updates: Record<string, string> = {};
                if (type === 'license') updates.license_url = fileName;
                else if (type === 'id_card') updates.id_card_url = fileName;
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
                        ...(type === 'id_card' ? { id_card_url: fileName, id_card_status: 'PENDING', id_card_note: null } : {}),
                        ...(type === 'vehicle_photo' ? { vehicle_photo_url: fileName, vehicle_photo_status: 'PENDING', vehicle_photo_note: null } : {}),
                        status: 'PENDING',
                    }));
                }
            }

            setFeedback({
                type: 'ok',
                text: prepared.wasCompressed
                    ? 'Ficheiro optimizado e enviado para verificação.'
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
        setSavingVehicle(true);
        setFeedback(null);
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) return;

            const payload: Record<string, unknown> = {
                id: user.id,
                vehicle_make: vehicleMake.trim(),
                vehicle_model: vehicleModel.trim(),
                vehicle_plate: vehiclePlate.trim().toUpperCase(),
                vehicle_color: vehicleColor.trim(),
                service_type: serviceType,
            };

            const { error } = await supabase
                .from('drivers')
                .upsert(payload, { onConflict: 'id' });

            if (error) throw error;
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

    const statusBadgeClass =
        documents.status === 'APPROVED'
            ? 'bg-[#10d772]/20 text-[#10d772]'
            : documents.status === 'REJECTED'
                ? 'bg-red-500/20 text-red-300'
                : 'bg-amber-400/20 text-amber-200';

    const docSlots: Array<{
        kind: DocKind;
        inputId: string;
        title: string;
        subtitle: string;
        accept: string;
        url: string | null;
        status: DocumentItemStatus;
        note: string | null;
        uploadLabel: string;
        reuploadLabel: string;
    }> = [
        {
            kind: 'license',
            inputId: 'doc-input-license',
            title: 'Carta de Condução',
            subtitle: 'Frente e verso nítidos (JPG, PNG, WebP ou PDF)',
            accept: 'image/*,.pdf',
            url: documents.license_url,
            status: documents.license_status,
            note: documents.license_note,
            uploadLabel: 'Carregar Carta',
            reuploadLabel: 'Substituir Carta',
        },
        {
            kind: 'id_card',
            inputId: 'doc-input-id-card',
            title: 'Bilhete de Identidade',
            subtitle: 'Documento de Identificação válido',
            accept: 'image/*,.pdf',
            url: documents.id_card_url,
            status: documents.id_card_status,
            note: documents.id_card_note,
            uploadLabel: 'Carregar BI',
            reuploadLabel: 'Substituir BI',
        },
    ];

    const vehicleMeta = ITEM_BADGE_META[documents.vehicle_photo_status];

    return (
        <>
            <MobilePageShell
                title="Documentos & Viatura"
                maxWidthClass="max-w-xl"
                rightAction={
                    <span className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase ${statusBadgeClass}`}>
                        {documents.status}
                    </span>
                }
            >
                <div className="space-y-6">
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
                            {feedback.type === 'ok' ? <CheckCircle size={17} /> : <AlertCircle size={17} />}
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
                            {docSlots.map((slot) => {
                                const badge = ITEM_BADGE_META[slot.status];
                                const busy = uploading === slot.kind;
                                return (
                                    <div key={slot.kind} className="bg-white p-4 rounded-3xl shadow-sm border border-gray-200/80 space-y-3">
                                        <div className="flex items-start justify-between gap-2">
                                            <div>
                                                <h3 className="font-extrabold text-sm text-[#101b0d]">{slot.title}</h3>
                                                <p className="text-xs text-gray-500">{slot.subtitle}</p>
                                            </div>
                                            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase shrink-0 ${badge.className}`}>
                                                {badge.label}
                                            </span>
                                        </div>

                                        {slot.note && slot.status === 'REJECTED' && (
                                            <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-100 rounded-2xl px-3 py-2">
                                                Motivo: {slot.note}
                                            </p>
                                        )}

                                        <div className="flex items-center gap-2">
                                            {slot.url && (
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    onClick={() => void openSignedDoc(slot.url, slot.title, slot.status, slot.note)}
                                                    className="h-11 rounded-full px-4 gap-1.5 text-xs font-bold border-gray-200"
                                                >
                                                    <Eye size={14} className="text-[#0a9e52]" />
                                                    Ver
                                                </Button>
                                            )}

                                            <label
                                                htmlFor={slot.inputId}
                                                className={`flex-1 h-11 rounded-full border border-dashed flex items-center justify-center gap-2 text-xs font-extrabold cursor-pointer transition-colors ${
                                                    busy
                                                        ? 'bg-gray-100 border-gray-200 text-gray-400 cursor-wait'
                                                        : slot.url
                                                          ? 'bg-[#f7f8f6] border-gray-300 text-[#101b0d] hover:border-[#10d772]'
                                                          : 'bg-[#101b0d] border-[#101b0d] text-white hover:bg-black'
                                                }`}
                                            >
                                                {busy ? <Loader2 className="animate-spin" size={15} /> : <Upload size={15} />}
                                                <span>{busy ? 'A enviar...' : slot.url ? slot.reuploadLabel : slot.uploadLabel}</span>
                                            </label>
                                            <input
                                                id={slot.inputId}
                                                type="file"
                                                accept={slot.accept}
                                                disabled={uploading !== null}
                                                className="sr-only"
                                                onChange={(e) => {
                                                    const selected = e.target.files?.[0];
                                                    e.target.value = '';
                                                    if (selected) void handleUpload(selected, slot.kind);
                                                }}
                                            />
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </section>

                    {/* 2. VEHICLE DETAILS */}
                    <section>
                        <h2 className="text-base font-extrabold mb-3 flex items-center gap-2 text-[#101b0d]">
                            <Car className="text-[#0a9e52]" size={18} />
                            Dados da Viatura
                        </h2>
                        <div className="bg-white p-5 rounded-3xl shadow-sm border border-gray-200/80 space-y-4">
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="text-[11px] font-bold text-gray-500 ml-1">Marca</label>
                                    <Input placeholder="Ex: Toyota" value={vehicleMake} onChange={(e) => setVehicleMake(e.target.value)} className="bg-[#f7f8f6] rounded-xl" />
                                </div>
                                <div>
                                    <label className="text-[11px] font-bold text-gray-500 ml-1">Modelo</label>
                                    <Input placeholder="Ex: Ractis" value={vehicleModel} onChange={(e) => setVehicleModel(e.target.value)} className="bg-[#f7f8f6] rounded-xl" />
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="text-[11px] font-bold text-gray-500 ml-1">Matrícula</label>
                                    <Input placeholder="ABC 123 MC" value={vehiclePlate} onChange={(e) => setVehiclePlate(e.target.value)} className="bg-[#f7f8f6] rounded-xl uppercase" />
                                </div>
                                <div>
                                    <label className="text-[11px] font-bold text-gray-500 ml-1">Cor</label>
                                    <Input placeholder="Ex: Branco" value={vehicleColor} onChange={(e) => setVehicleColor(e.target.value)} className="bg-[#f7f8f6] rounded-xl" />
                                </div>
                            </div>

                            <div>
                                <label className="text-[11px] font-bold text-gray-500 ml-1 mb-1.5 block">Categoria eLift</label>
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

                            <div className="space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                    <label className="text-[11px] font-bold text-gray-500 ml-1">Foto da Viatura</label>
                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${vehicleMeta.className}`}>
                                        {vehicleMeta.label}
                                    </span>
                                </div>
                                {documents.vehicle_photo_note && documents.vehicle_photo_status === 'REJECTED' && (
                                    <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-100 rounded-2xl px-3 py-2">
                                        Motivo: {documents.vehicle_photo_note}
                                    </p>
                                )}

                                <div className="flex items-center gap-2">
                                    {documents.vehicle_photo_url && (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            onClick={() =>
                                                void openSignedDoc(
                                                    documents.vehicle_photo_url,
                                                    'Foto da Viatura',
                                                    documents.vehicle_photo_status,
                                                    documents.vehicle_photo_note
                                                )
                                            }
                                            className="h-11 rounded-full px-4 gap-1.5 text-xs font-bold border-gray-200"
                                        >
                                            <Eye size={14} className="text-[#0a9e52]" /> Ver
                                        </Button>
                                    )}
                                    <label
                                        htmlFor="doc-input-vehicle-photo"
                                        className={`flex-1 h-12 rounded-2xl border-2 border-dashed flex items-center justify-center gap-2 text-xs font-extrabold cursor-pointer transition-colors ${
                                            uploading === 'vehicle_photo'
                                                ? 'border-gray-200 bg-gray-100 text-gray-400'
                                                : documents.vehicle_photo_url
                                                  ? 'border-[#10d772]/40 bg-[#10d772]/10 text-[#0a9e52]'
                                                  : 'border-gray-300 bg-[#f7f8f6] text-gray-600 hover:border-[#10d772]'
                                        }`}
                                    >
                                        {uploading === 'vehicle_photo' ? (
                                            <Loader2 className="animate-spin" size={16} />
                                        ) : (
                                            <Camera size={16} />
                                        )}
                                        <span>
                                            {uploading === 'vehicle_photo'
                                                ? 'A optimizar e enviar...'
                                                : documents.vehicle_photo_url
                                                  ? 'Substituir Foto da Viatura'
                                                  : 'Toque para carregar foto'}
                                        </span>
                                    </label>
                                    <input
                                        id="doc-input-vehicle-photo"
                                        type="file"
                                        accept="image/*"
                                        disabled={uploading !== null}
                                        className="sr-only"
                                        onChange={(e) => {
                                            const selected = e.target.files?.[0];
                                            e.target.value = '';
                                            if (selected) void handleUpload(selected, 'vehicle_photo');
                                        }}
                                    />
                                </div>
                            </div>

                            <Button
                                className="w-full h-12 rounded-full bg-[#101b0d] hover:bg-black text-white font-extrabold"
                                disabled={savingVehicle}
                                onClick={() => void saveVehicleDetails()}
                            >
                                {savingVehicle ? 'A guardar…' : 'Guardar Dados da Viatura'}
                            </Button>
                        </div>
                    </section>

                    {/* 3. FLEET ASSOCIATION */}
                    <section>
                        <h2 className="text-base font-extrabold mb-3 flex items-center gap-2 text-[#101b0d]">
                            <Users className="text-[#0a9e52]" size={18} />
                            Associação de Frota
                        </h2>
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
                                    <p className="text-xs text-gray-500 mb-3">
                                        Se trabalha para uma frota, insira o código de convite do gestor.
                                    </p>
                                    <div className="flex gap-2">
                                        <Input
                                            placeholder="Código da Frota (Ex: ELIFT-99)"
                                            value={inviteCode}
                                            onChange={(e) => setInviteCode(e.target.value)}
                                            className="uppercase tracking-widest font-bold bg-[#f7f8f6] rounded-xl"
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
