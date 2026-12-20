import { useEffect, useState } from 'react';
import {
    Check,
    X,
    RefreshCw,
    MapPinned,
    Plus,
    Power,
    Search,
} from 'lucide-react';
import { Button } from '../../components/ui/button';
import { ConfirmDialog } from '../../components/ui/confirm-dialog';
import {
    PLACE_CATEGORIES,
} from '../../services/map-contributions.validation';
import {
    MapContributionsService,
    type CatalogPlaceAdminRow,
    type ContributionStatus,
    type MapContributionRow,
} from '../../services/map-contributions.service';
import type { PlaceCategory } from '../../services/mz-places.data';
import Map from '../../components/map/Map';
import { MapErrorBoundary } from '../../components/map/MapErrorBoundary';

export default function AdminMapContributions() {
    const [activeTab, setActiveTab] = useState<'contributions' | 'catalog'>('contributions');
    const [statusFilter, setStatusFilter] = useState<ContributionStatus | 'all'>('pending');
    const [contributions, setContributions] = useState<MapContributionRow[]>([]);
    const [catalog, setCatalog] = useState<CatalogPlaceAdminRow[]>([]);
    const [catalogSearch, setCatalogSearch] = useState('');
    const [loading, setLoading] = useState(true);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [actingId, setActingId] = useState<string | null>(null);
    const [rejectTargetId, setRejectTargetId] = useState<string | null>(null);
    const [previewCoords, setPreviewCoords] = useState<{ lat: number; lng: number } | null>(null);

    // Quick add official place form
    const [showNewPlaceForm, setShowNewPlaceForm] = useState(false);
    const [newName, setNewName] = useState('');
    const [newCategory, setNewCategory] = useState<PlaceCategory>('restaurant');
    const [newAddress, setNewAddress] = useState('');
    const [newBairro, setNewBairro] = useState('');
    const [newCity, setNewCity] = useState('Maputo');
    const [newLat, setNewLat] = useState('-25.9508');
    const [newLng, setNewLng] = useState('32.4545');

    const loadData = async () => {
        setLoading(true);
        setErrorMsg(null);
        try {
            if (activeTab === 'contributions') {
                const rows = await MapContributionsService.listAdminContributions(statusFilter);
                setContributions(rows);
                if (rows.length > 0 && !previewCoords) {
                    setPreviewCoords({ lat: rows[0].lat, lng: rows[0].lng });
                }
            } else {
                const rows = await MapContributionsService.listAdminCatalog(catalogSearch);
                setCatalog(rows);
            }
        } catch (err: unknown) {
            setErrorMsg(err instanceof Error ? err.message : 'Erro ao carregar dados.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        void loadData();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeTab, statusFilter]);

    const handleReview = async (id: string, decision: 'approved' | 'rejected', reason?: string) => {
        setActingId(id);
        setErrorMsg(null);
        try {
            await MapContributionsService.reviewContribution(id, decision, reason, true);
            setRejectTargetId(null);
            await loadData();
        } catch (err: unknown) {
            setRejectTargetId(null);
            setErrorMsg(err instanceof Error ? err.message : 'Erro ao rever contribuição.');
        } finally {
            setActingId(null);
        }
    };

    const handleCreateCatalogPlace = async (e: React.FormEvent) => {
        e.preventDefault();
        setErrorMsg(null);
        const lat = Number(newLat);
        const lng = Number(newLng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
            setErrorMsg('Coordenadas inválidas.');
            return;
        }
        try {
            await MapContributionsService.createAdminCatalogPlace({
                name: newName,
                category: newCategory,
                address: newAddress,
                bairro: newBairro,
                city: newCity,
                lat,
                lng,
            });
            setShowNewPlaceForm(false);
            setNewName('');
            setNewAddress('');
            setNewBairro('');
            await loadData();
        } catch (err: unknown) {
            setErrorMsg(err instanceof Error ? err.message : 'Erro ao criar local.');
        }
    };

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-black text-gray-900 tracking-tighter">Mapa & Catálogo de Locais</h1>
                    <p className="text-sm font-medium text-gray-400">
                        Aprove contribuições de &ldquo;Melhorar o Mapa&rdquo; e gira os pontos oficiais pesquisáveis em Moçambique.
                    </p>
                </div>
                <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void loadData()}
                    disabled={loading}
                    className="gap-2"
                >
                    <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
                    Atualizar
                </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 pb-3">
                <button
                    type="button"
                    onClick={() => setActiveTab('contributions')}
                    className={`px-4 py-2 rounded-xl text-sm font-bold transition-colors ${
                        activeTab === 'contributions'
                            ? 'bg-[#101b0d] text-white'
                            : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
                    }`}
                >
                    Contribuições dos Utilizadores
                </button>
                <button
                    type="button"
                    onClick={() => setActiveTab('catalog')}
                    className={`px-4 py-2 rounded-xl text-sm font-bold transition-colors ${
                        activeTab === 'catalog'
                            ? 'bg-[#101b0d] text-white'
                            : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
                    }`}
                >
                    Catálogo Público (places_catalog)
                </button>
            </div>

            {errorMsg && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm font-semibold text-red-700">
                    {errorMsg}
                </div>
            )}

            {activeTab === 'contributions' ? (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    <div className="lg:col-span-2 space-y-4">
                        <div className="flex flex-wrap gap-2">
                            {(['pending', 'approved', 'rejected', 'all'] as const).map((st) => (
                                <button
                                    key={st}
                                    type="button"
                                    onClick={() => setStatusFilter(st)}
                                    className={`px-3 py-1.5 rounded-full text-xs font-bold capitalize ${
                                        statusFilter === st
                                            ? 'bg-[#10d772] text-[#101b0d]'
                                            : 'bg-white border border-gray-200 text-gray-600'
                                    }`}
                                >
                                    {st === 'pending' ? 'Pendentes' : st === 'approved' ? 'Aprovadas' : st === 'rejected' ? 'Recusadas' : 'Todas'}
                                </button>
                            ))}
                        </div>

                        {loading ? (
                            <div className="bg-white rounded-2xl p-8 text-center text-sm text-gray-400 border border-gray-100">
                                A carregar contribuições...
                            </div>
                        ) : contributions.length === 0 ? (
                            <div className="bg-white rounded-2xl p-8 text-center text-sm text-gray-400 border border-gray-100">
                                Nenhuma contribuição neste filtro.
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {contributions.map((item) => {
                                    const authorName = [item.author?.first_name, item.author?.last_name]
                                        .filter(Boolean)
                                        .join(' ')
                                        .trim() || item.author?.email || 'Utilizador';
                                    return (
                                        <div
                                            key={item.id}
                                            className="bg-white rounded-2xl border border-gray-100 p-4 shadow-sm space-y-2.5"
                                        >
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-gray-100 text-gray-700">
                                                            {item.contribution_type}
                                                        </span>
                                                        {item.category && (
                                                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#10d772]/15 text-[#0a9e52]">
                                                                {item.category}
                                                            </span>
                                                        )}
                                                        <span className="text-xs text-gray-400">por {authorName}</span>
                                                    </div>
                                                    <h3 className="text-base font-extrabold text-gray-900 mt-1">{item.title}</h3>
                                                    <p className="text-xs text-gray-500">
                                                        {[item.address_details, item.bairro, item.city].filter(Boolean).join(', ') || 'Sem morada detalhada'}
                                                    </p>
                                                    {item.notes && (
                                                        <p className="text-xs text-gray-600 mt-1 bg-gray-50 rounded-lg p-2">{item.notes}</p>
                                                    )}
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => setPreviewCoords({ lat: item.lat, lng: item.lng })}
                                                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs font-bold hover:border-[#10d772]"
                                                >
                                                    <MapPinned size={13} /> Ver pino
                                                </button>
                                            </div>

                                            {item.status === 'pending' && (
                                                <div className="flex items-center gap-2 pt-1">
                                                    <Button
                                                        size="sm"
                                                        disabled={actingId === item.id}
                                                        onClick={() => void handleReview(item.id, 'approved')}
                                                        className="bg-[#10d772] text-[#101b0d] hover:bg-[#0bc264] font-bold gap-1"
                                                    >
                                                        <Check size={14} /> Aprovar e Publicar
                                                    </Button>
                                                    <Button
                                                        size="sm"
                                                        variant="outline"
                                                        disabled={actingId === item.id}
                                                        onClick={() => setRejectTargetId(item.id)}
                                                        className="text-red-600 border-red-200 hover:bg-red-50 font-bold gap-1"
                                                    >
                                                        <X size={14} /> Recusar
                                                    </Button>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    <div className="space-y-3">
                        <div className="bg-white rounded-2xl border border-gray-100 p-3 shadow-sm">
                            <p className="text-xs font-extrabold uppercase tracking-wider text-gray-400 mb-2">
                                Pré-visualização no mapa
                            </p>
                            <div className="h-72 rounded-xl overflow-hidden bg-gray-100">
                                <MapErrorBoundary compact>
                                    <Map
                                        pickingLocation={previewCoords}
                                        userLocation={previewCoords}
                                        tripStatus="IDLE"
                                    />
                                </MapErrorBoundary>
                            </div>
                            {previewCoords && (
                                <p className="text-[11px] font-semibold text-gray-500 mt-2">
                                    Coordenadas: {previewCoords.lat.toFixed(5)}, {previewCoords.lng.toFixed(5)}
                                </p>
                            )}
                        </div>
                    </div>
                </div>
            ) : (
                <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2 flex-1 max-w-md">
                            <div className="relative flex-1">
                                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                <input
                                    type="text"
                                    value={catalogSearch}
                                    onChange={(e) => setCatalogSearch(e.target.value)}
                                    onKeyDown={(e) => { if (e.key === 'Enter') void loadData(); }}
                                    placeholder="Pesquisar nome, bairro ou cidade..."
                                    className="w-full h-10 pl-9 pr-3 rounded-xl border border-gray-200 bg-white text-sm"
                                />
                            </div>
                            <Button variant="outline" size="sm" onClick={() => void loadData()}>Buscar</Button>
                        </div>

                        <Button
                            size="sm"
                            onClick={() => setShowNewPlaceForm((v) => !v)}
                            className="bg-[#101b0d] text-white gap-1.5"
                        >
                            <Plus size={15} /> Novo local verificado
                        </Button>
                    </div>

                    {showNewPlaceForm && (
                        <form onSubmit={handleCreateCatalogPlace} className="bg-white rounded-2xl border border-gray-200 p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
                            <input
                                type="text"
                                required
                                placeholder="Nome do estabelecimento/local *"
                                value={newName}
                                onChange={(e) => setNewName(e.target.value)}
                                className="h-10 rounded-xl border border-gray-200 px-3 text-sm"
                            />
                            <select
                                value={newCategory}
                                onChange={(e) => setNewCategory(e.target.value as PlaceCategory)}
                                className="h-10 rounded-xl border border-gray-200 px-3 text-sm bg-white"
                            >
                                {PLACE_CATEGORIES.map((c) => (
                                    <option key={c.id} value={c.id}>{c.label}</option>
                                ))}
                            </select>
                            <input
                                type="text"
                                required
                                placeholder="Morada completa *"
                                value={newAddress}
                                onChange={(e) => setNewAddress(e.target.value)}
                                className="h-10 rounded-xl border border-gray-200 px-3 text-sm"
                            />
                            <input
                                type="text"
                                placeholder="Bairro"
                                value={newBairro}
                                onChange={(e) => setNewBairro(e.target.value)}
                                className="h-10 rounded-xl border border-gray-200 px-3 text-sm"
                            />
                            <input
                                type="text"
                                required
                                placeholder="Cidade *"
                                value={newCity}
                                onChange={(e) => setNewCity(e.target.value)}
                                className="h-10 rounded-xl border border-gray-200 px-3 text-sm"
                            />
                            <div className="grid grid-cols-2 gap-2">
                                <input
                                    type="text"
                                    required
                                    placeholder="Latitude"
                                    value={newLat}
                                    onChange={(e) => setNewLat(e.target.value)}
                                    className="h-10 rounded-xl border border-gray-200 px-3 text-sm"
                                />
                                <input
                                    type="text"
                                    required
                                    placeholder="Longitude"
                                    value={newLng}
                                    onChange={(e) => setNewLng(e.target.value)}
                                    className="h-10 rounded-xl border border-gray-200 px-3 text-sm"
                                />
                            </div>
                            <div className="md:col-span-3 flex justify-end gap-2">
                                <Button type="button" variant="outline" size="sm" onClick={() => setShowNewPlaceForm(false)}>Cancelar</Button>
                                <Button type="submit" size="sm" className="bg-[#10d772] text-[#101b0d] font-bold">Guardar no Catálogo</Button>
                            </div>
                        </form>
                    )}

                    <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden shadow-sm">
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-sm">
                                <thead className="bg-gray-50 border-b border-gray-100 text-xs uppercase text-gray-400">
                                    <tr>
                                        <th className="px-4 py-3">Local</th>
                                        <th className="px-4 py-3">Categoria</th>
                                        <th className="px-4 py-3">Morada</th>
                                        <th className="px-4 py-3">Estado</th>
                                        <th className="px-4 py-3 text-right">Acção</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                    {catalog.map((place) => (
                                        <tr key={place.id} className="hover:bg-gray-50/70">
                                            <td className="px-4 py-3 font-bold text-gray-900">{place.name}</td>
                                            <td className="px-4 py-3 text-xs text-gray-500">{place.category}</td>
                                            <td className="px-4 py-3 text-xs text-gray-500">{place.address}</td>
                                            <td className="px-4 py-3">
                                                <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                                    place.is_active ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-500'
                                                }`}>
                                                    {place.is_active ? 'Activo' : 'Inactivo'}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3 text-right">
                                                <button
                                                    type="button"
                                                    onClick={async () => {
                                                        await MapContributionsService.toggleCatalogPlaceActive(place.id, !place.is_active);
                                                        await loadData();
                                                    }}
                                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-gray-200 text-xs font-bold hover:bg-gray-100"
                                                >
                                                    <Power size={12} /> {place.is_active ? 'Desactivar' : 'Activar'}
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            <ConfirmDialog
                open={Boolean(rejectTargetId)}
                title="Recusar contribuição de mapa"
                description="Esta sugestão não será publicada no catálogo público de Moçambique."
                confirmLabel="Confirmar Recusa"
                promptLabel="Motivo da recusa (opcional)"
                promptPlaceholder="Ex: Nome genérico, duplicado ou coordenadas imprecisas"
                loading={Boolean(rejectTargetId && actingId === rejectTargetId)}
                onConfirm={(reason) => rejectTargetId && void handleReview(rejectTargetId, 'rejected', reason)}
                onCancel={() => setRejectTargetId(null)}
            />
        </div>
    );
}
