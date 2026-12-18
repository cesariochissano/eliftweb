import { useState, useEffect } from 'react';
import { ArrowLeft, Upload, FileText, CheckCircle, Loader2, Car, Users, Camera, AlertCircle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { supabase } from '../../lib/supabase';
import { formatSupabaseError } from '../../services/trip-dispatch-core';

const SERVICE_CATEGORIES = [
    { id: 'drive', label: 'Lift Drive' },
    { id: 'txopela', label: 'Lift Txopela' },
    { id: 'bike', label: 'Lift Bike' },
    { id: 'carga', label: 'Lift Carga' },
];

export default function DriverDocuments() {
    const navigate = useNavigate();
    const [loading, setLoading] = useState(true);
    const [uploading, setUploading] = useState<string | null>(null);
    const [savingVehicle, setSavingVehicle] = useState(false);
    const [inviteCode, setInviteCode] = useState('');
    const [joiningFleet, setJoiningFleet] = useState(false);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

    const [vehicleMake, setVehicleMake] = useState('');
    const [vehicleModel, setVehicleModel] = useState('');
    const [vehiclePlate, setVehiclePlate] = useState('');
    const [vehicleColor, setVehicleColor] = useState('');
    const [serviceType, setServiceType] = useState('drive');

    const [documents, setDocuments] = useState({
        license_url: null as string | null,
        id_card_url: null as string | null,
        vehicle_photo_url: null as string | null,
        status: 'PENDING',
        fleet_id: null as string | null,
    });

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
                    setDocuments({
                        license_url: data.license_url ?? null,
                        id_card_url: data.id_card_url ?? null,
                        vehicle_photo_url: data.vehicle_photo_url ?? null,
                        status: data.document_status || 'PENDING',
                        fleet_id: data.fleet_id ?? null,
                    });
                    setVehicleMake(data.vehicle_make || '');
                    setVehicleModel(data.vehicle_model || '');
                    setVehiclePlate(data.vehicle_plate || '');
                    setVehicleColor(data.vehicle_color || '');
                    setServiceType(data.service_type || 'drive');
                }
            }
            setLoading(false);
        };

        void fetchDocuments();
    }, []);

    const handleUpload = async (file: File, type: 'license' | 'id_card' | 'vehicle_photo') => {
        setUploading(type);
        setFeedback(null);
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) return;

            const fileExt = file.name.split('.').pop();
            const fileName = `${user.id}/${type}_${Date.now()}.${fileExt}`;

            const { error: uploadError } = await supabase.storage
                .from('documents')
                .upload(fileName, file, { upsert: true });

            if (uploadError) throw uploadError;

            const { data: { publicUrl } } = supabase.storage
                .from('documents')
                .getPublicUrl(fileName);

            const updates: Record<string, string> = {};
            if (type === 'license') updates.license_url = publicUrl;
            else if (type === 'id_card') updates.id_card_url = publicUrl;
            else if (type === 'vehicle_photo') updates.vehicle_photo_url = publicUrl;

            const { error: upsertErr } = await supabase
                .from('drivers')
                .upsert({ id: user.id, ...updates, document_status: 'PENDING' }, { onConflict: 'id' });

            if (upsertErr) throw upsertErr;

            setDocuments((prev) => ({ ...prev, ...updates, status: 'PENDING' }));
            setFeedback({ type: 'ok', text: 'Documento enviado com sucesso para análise.' });
        } catch (error) {
            console.error('Error uploading:', error);
            setFeedback({ type: 'error', text: formatSupabaseError(error, 'Erro ao enviar documento. Tente novamente.') });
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

            const nextStatus = documents.status === 'APPROVED' ? 'APPROVED' : 'PENDING';
            const payload: Record<string, unknown> = {
                id: user.id,
                vehicle_make: vehicleMake.trim(),
                vehicle_model: vehicleModel.trim(),
                vehicle_plate: vehiclePlate.trim().toUpperCase(),
                vehicle_color: vehicleColor.trim(),
                service_type: serviceType,
                document_status: nextStatus,
            };

            const { error } = await supabase
                .from('drivers')
                .upsert(payload, { onConflict: 'id' });

            if (error) throw error;
            setDocuments((prev) => ({ ...prev, status: nextStatus }));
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
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) return;

            const { data: fleet, error: fleetError } = await supabase
                .from('fleets')
                .select('id, name')
                .eq('invite_code', cleanCode)
                .maybeSingle();

            if (fleetError || !fleet) {
                setFeedback({ type: 'error', text: 'Frota não encontrada com este código.' });
                return;
            }

            const { error: updateError } = await supabase
                .from('drivers')
                .upsert({ id: user.id, fleet_id: fleet.id }, { onConflict: 'id' });

            if (updateError) throw updateError;

            setDocuments((prev) => ({ ...prev, fleet_id: fleet.id }));
            setInviteCode('');
            setFeedback({ type: 'ok', text: `Entrou na frota ${fleet.name} com sucesso.` });
        } catch (err) {
            setFeedback({ type: 'error', text: formatSupabaseError(err, 'Erro ao entrar na frota.') });
        } finally {
            setJoiningFleet(false);
        }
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
            ? 'bg-[#10d772]/15 text-[#0a9e52]'
            : documents.status === 'REJECTED'
                ? 'bg-red-50 text-red-700'
                : 'bg-amber-50 text-amber-800';

    return (
        <div className="min-h-dvh bg-[#f7f8f6] flex flex-col">
            <header className="bg-white px-4 pb-3.5 pt-header-safe border-b border-gray-200/80 flex items-center justify-between gap-3 sticky top-0 z-10">
                <div className="flex items-center gap-3">
                    <Button variant="ghost" size="icon" onClick={() => navigate(-1)} aria-label="Voltar">
                        <ArrowLeft size={22} />
                    </Button>
                    <h1 className="text-lg font-extrabold text-[#101b0d]">Documentos & Viatura</h1>
                </div>
                <span className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold uppercase ${statusBadgeClass}`}>
                    {documents.status}
                </span>
            </header>

            <main className="flex-1 p-4 sm:p-6 space-y-6 pb-10 max-w-xl w-full mx-auto">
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
                        Documentação
                    </h2>
                    <div className="space-y-3">
                        <div className="bg-white p-4 rounded-3xl shadow-sm border border-gray-200/80">
                            <div className="flex items-start justify-between mb-3">
                                <div>
                                    <h3 className="font-bold text-sm text-[#101b0d]">Carta de Condução</h3>
                                    <p className="text-xs text-gray-500">Frente e Verso</p>
                                </div>
                                {documents.license_url && <CheckCircle className="text-[#0a9e52]" size={18} />}
                            </div>
                            {documents.license_url && (
                                <a href={documents.license_url} target="_blank" rel="noreferrer" className="text-xs text-[#0a9e52] font-bold underline mb-3 block">
                                    Ver ficheiro enviado
                                </a>
                            )}
                            <div className="relative">
                                <input
                                    type="file"
                                    accept="image/*,.pdf"
                                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                    onChange={(e) => e.target.files?.[0] && void handleUpload(e.target.files[0], 'license')}
                                    disabled={uploading === 'license'}
                                />
                                <Button variant="outline" className="w-full h-11 border-dashed rounded-2xl gap-2 font-bold text-xs">
                                    {uploading === 'license' ? <Loader2 className="animate-spin" size={16} /> : <Upload size={16} />}
                                    {documents.license_url ? 'Reenviar Carta' : 'Carregar Carta'}
                                </Button>
                            </div>
                        </div>

                        <div className="bg-white p-4 rounded-3xl shadow-sm border border-gray-200/80">
                            <div className="flex items-start justify-between mb-3">
                                <div>
                                    <h3 className="font-bold text-sm text-[#101b0d]">Bilhete de Identidade</h3>
                                    <p className="text-xs text-gray-500">Documento de Identificação</p>
                                </div>
                                {documents.id_card_url && <CheckCircle className="text-[#0a9e52]" size={18} />}
                            </div>
                            {documents.id_card_url && (
                                <a href={documents.id_card_url} target="_blank" rel="noreferrer" className="text-xs text-[#0a9e52] font-bold underline mb-3 block">
                                    Ver ficheiro enviado
                                </a>
                            )}
                            <div className="relative">
                                <input
                                    type="file"
                                    accept="image/*,.pdf"
                                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                    onChange={(e) => e.target.files?.[0] && void handleUpload(e.target.files[0], 'id_card')}
                                    disabled={uploading === 'id_card'}
                                />
                                <Button variant="outline" className="w-full h-11 border-dashed rounded-2xl gap-2 font-bold text-xs">
                                    {uploading === 'id_card' ? <Loader2 className="animate-spin" size={16} /> : <Upload size={16} />}
                                    {documents.id_card_url ? 'Reenviar BI' : 'Carregar BI'}
                                </Button>
                            </div>
                        </div>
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

                        <div>
                            <label className="text-[11px] font-bold text-gray-500 ml-1 mb-1.5 block">Foto da Viatura</label>
                            <div className="relative">
                                <input
                                    type="file"
                                    accept="image/*"
                                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                    onChange={(e) => e.target.files?.[0] && void handleUpload(e.target.files[0], 'vehicle_photo')}
                                    disabled={uploading === 'vehicle_photo'}
                                />
                                <div className={`w-full h-28 rounded-2xl border-2 border-dashed flex items-center justify-center flex-col gap-1.5 transition-colors ${documents.vehicle_photo_url ? 'border-green-300 bg-green-50' : 'border-gray-200 bg-[#f7f8f6]'}`}>
                                    {documents.vehicle_photo_url ? (
                                        <>
                                            <CheckCircle className="text-[#0a9e52]" size={22} />
                                            <span className="text-xs font-bold text-[#0a9e52]">Foto carregada</span>
                                        </>
                                    ) : (
                                        <>
                                            {uploading === 'vehicle_photo' ? <Loader2 className="animate-spin text-gray-400" /> : <Camera className="text-gray-400" size={22} />}
                                            <span className="text-xs text-gray-500 font-medium">Toque para carregar foto</span>
                                        </>
                                    )}
                                </div>
                            </div>
                        </div>

                        <Button
                            className="w-full h-12 rounded-2xl bg-[#101b0d] hover:bg-black text-white font-extrabold"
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
                                        className="bg-[#101b0d] text-white font-bold rounded-xl"
                                    >
                                        {joiningFleet ? <Loader2 className="animate-spin" size={16} /> : 'Entrar'}
                                    </Button>
                                </div>
                            </>
                        )}
                    </div>
                </section>
            </main>
        </div>
    );
}
