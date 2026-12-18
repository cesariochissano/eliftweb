import { useEffect, useState } from 'react';
import { Home, Briefcase, MapPin, Plus, Pencil, Trash2, Search, LocateFixed, Check, X } from 'lucide-react';
import { useTripStore } from '../../stores/useTripStore';
import { GeoService, type LocationResult } from '../../services/geo.service';
import Map from './Map';
import { MapErrorBoundary } from './MapErrorBoundary';
import type { SavedPlace } from '../../types/trip';

interface MyPrivatePlacesSectionProps {
    userCoords: { lat: number; lng: number } | null;
    onBack: () => void;
}

const DEFAULT_COORDS = { lat: -25.9692, lng: 32.5732 };

export function MyPrivatePlacesSection({ userCoords, onBack }: MyPrivatePlacesSectionProps) {
    const { savedPlaces, fetchSavedPlaces, savePlace, updateSavedPlace, deleteSavedPlace } = useTripStore();

    const [editingId, setEditingId] = useState<string | null>(null);
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [placeType, setPlaceType] = useState<'home' | 'work' | 'other'>('home');
    const [name, setName] = useState('Casa');
    const [address, setAddress] = useState('');
    const [coords, setCoords] = useState<{ lat: number; lng: number }>(userCoords || DEFAULT_COORDS);
    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState<LocationResult[]>([]);
    const [saving, setSaving] = useState(false);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        void fetchSavedPlaces();
    }, [fetchSavedPlaces]);

    useEffect(() => {
        const trimmed = searchQuery.trim();
        if (trimmed.length < 2) {
            setSearchResults([]);
            return;
        }
        const controller = new AbortController();
        const timerId = window.setTimeout(async () => {
            try {
                const res = await GeoService.searchPlaces(trimmed, controller.signal, userCoords);
                if (!controller.signal.aborted) {
                    setSearchResults(res.slice(0, 5));
                }
            } catch {
                if (!controller.signal.aborted) setSearchResults([]);
            }
        }, 320);

        return () => {
            window.clearTimeout(timerId);
            controller.abort();
        };
    }, [searchQuery, userCoords]);

    const openCreate = (presetType: 'home' | 'work' | 'other' = 'other') => {
        setEditingId(null);
        setPlaceType(presetType);
        setName(presetType === 'home' ? 'Casa' : presetType === 'work' ? 'Trabalho' : '');
        setAddress('');
        setCoords(userCoords || DEFAULT_COORDS);
        setSearchQuery('');
        setSearchResults([]);
        setError(null);
        setIsFormOpen(true);
    };

    const openEdit = (place: SavedPlace) => {
        setEditingId(place.id);
        setPlaceType(place.type);
        setName(place.name);
        setAddress(place.address);
        setCoords({ lat: place.lat, lng: place.lng });
        setSearchQuery('');
        setSearchResults([]);
        setError(null);
        setIsFormOpen(true);
    };

    const handleTypeChange = (nextType: 'home' | 'work' | 'other') => {
        setPlaceType(nextType);
        if (nextType === 'home') setName('Casa');
        else if (nextType === 'work') setName('Trabalho');
        else if (name === 'Casa' || name === 'Trabalho') setName('');
    };

    const handlePickResult = async (item: LocationResult) => {
        const resolved = await GeoService.resolveLocationSelection(item);
        if (!resolved) return;
        setCoords({ lat: resolved.lat, lng: resolved.lng });
        setAddress(resolved.address);
        if (!name.trim()) {
            setName(resolved.title);
        }
        setSearchQuery('');
        setSearchResults([]);
    };

    const handleMapTap = async (lat: number, lng: number) => {
        setCoords({ lat, lng });
        setError(null);
        const resolved = await GeoService.reverseGeocode(lat, lng);
        if (resolved && !resolved.startsWith('Local (')) {
            setAddress(resolved);
        }
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        const cleanName = name.trim();
        const cleanAddress = address.trim() || `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`;
        if (!cleanName) {
            setError('Indique um nome para este local privado (ex.: Casa, Escritório, Escola).');
            return;
        }
        if (!GeoService.isValidCoordinates(coords.lat, coords.lng)) {
            setError('Seleccione um ponto válido no mapa.');
            return;
        }

        setSaving(true);
        setError(null);
        try {
            const payload: Omit<SavedPlace, 'id'> = {
                name: cleanName,
                address: cleanAddress,
                lat: coords.lat,
                lng: coords.lng,
                type: placeType,
            };
            if (editingId) {
                await updateSavedPlace(editingId, payload);
            } else {
                await savePlace(payload);
            }
            setIsFormOpen(false);
            setEditingId(null);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Não foi possível guardar o local.');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (id: string) => {
        setDeletingId(id);
        setError(null);
        try {
            await deleteSavedPlace(id);
        } catch {
            setError('Não foi possível eliminar este local agora.');
        } finally {
            setDeletingId(null);
        }
    };

    return (
        <div className="space-y-4">
            <div className="rounded-2xl bg-[#f7f8f6] border border-gray-200/80 px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                    <p className="text-sm font-extrabold text-[#101b0d]">Meus Locais (Privados)</p>
                    <p className="text-xs text-gray-500">
                        Visíveis apenas na sua conta. Edite quando mudar de residência ou escritório.
                    </p>
                </div>
                {!isFormOpen && (
                    <button
                        type="button"
                        onClick={() => openCreate('other')}
                        className="shrink-0 h-9 px-3.5 rounded-full bg-[#101b0d] text-white text-xs font-bold flex items-center gap-1 hover:bg-black"
                    >
                        <Plus size={14} />
                        Novo local
                    </button>
                )}
            </div>

            {error && (
                <p role="alert" className="text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                    {error}
                </p>
            )}

            {isFormOpen ? (
                <form onSubmit={(e) => void handleSave(e)} className="space-y-3 rounded-3xl border border-gray-200/80 bg-white p-4 shadow-sm">
                    <div className="flex items-center justify-between">
                        <h3 className="font-extrabold text-sm text-[#101b0d]">
                            {editingId ? 'Editar local guardado' : 'Adicionar local privado'}
                        </h3>
                        <button
                            type="button"
                            onClick={() => setIsFormOpen(false)}
                            aria-label="Fechar formulário"
                            className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-500"
                        >
                            <X size={16} />
                        </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                        {([
                            { id: 'home', label: 'Casa', icon: Home },
                            { id: 'work', label: 'Trabalho', icon: Briefcase },
                            { id: 'other', label: 'Outro', icon: MapPin },
                        ] as const).map((opt) => {
                            const Icon = opt.icon;
                            const active = placeType === opt.id;
                            return (
                                <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => handleTypeChange(opt.id)}
                                    className={`py-2 px-3 rounded-full text-xs font-extrabold border flex items-center justify-center gap-1.5 transition-all ${
                                        active
                                            ? 'bg-[#101b0d] text-white border-[#101b0d]'
                                            : 'bg-[#f7f8f6] text-gray-700 border-gray-200'
                                    }`}
                                >
                                    <Icon size={13} className={active ? 'text-[#10d772]' : ''} />
                                    {opt.label}
                                </button>
                            );
                        })}
                    </div>

                    <div>
                        <label className="block text-[11px] font-bold uppercase text-gray-500 mb-1">Nome do local</label>
                        <input
                            type="text"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="Ex.: Casa da Matola, Escritório, Ginásio..."
                            className="w-full h-11 rounded-2xl bg-[#f7f8f6] border border-gray-200 px-3.5 text-sm font-semibold outline-none focus:border-[#10d772] focus:bg-white"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <label className="block text-[11px] font-bold uppercase text-gray-500">
                            Pesquisar endereço ou tocar no mapa
                        </label>
                        <div className="relative">
                            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Pesquisar bairro, rua ou referência..."
                                className="w-full h-10 rounded-2xl bg-[#f7f8f6] border border-gray-200 pl-9 pr-3.5 text-xs font-semibold outline-none focus:border-[#10d772]"
                            />
                        </div>

                        {searchResults.length > 0 && (
                            <div className="rounded-2xl border border-gray-200 bg-white divide-y divide-gray-100 shadow-sm max-h-40 overflow-y-auto">
                                {searchResults.map((res, idx) => (
                                    <button
                                        key={`${res.title}-${idx}`}
                                        type="button"
                                        onClick={() => void handlePickResult(res)}
                                        className="w-full text-left px-3 py-2 hover:bg-[#f7f8f6]"
                                    >
                                        <p className="text-xs font-bold text-[#101b0d] truncate">{res.title}</p>
                                        <p className="text-[11px] text-gray-500 truncate">{res.address}</p>
                                    </button>
                                ))}
                            </div>
                        )}

                        <div className="h-[190px] w-full rounded-2xl overflow-hidden border border-gray-200 relative">
                            <MapErrorBoundary compact>
                                <Map
                                    userLocation={userCoords}
                                    pickingLocation={coords}
                                    onMapClick={(lat, lng) => void handleMapTap(lat, lng)}
                                />
                            </MapErrorBoundary>
                            {userCoords && (
                                <button
                                    type="button"
                                    onClick={() => void handleMapTap(userCoords.lat, userCoords.lng)}
                                    className="absolute bottom-2.5 right-2.5 z-[420] bg-white/95 border border-gray-200 px-2.5 py-1 rounded-full text-[11px] font-bold text-[#101b0d] shadow-sm flex items-center gap-1"
                                >
                                    <LocateFixed size={12} className="text-[#0a9e52]" />
                                    Usar GPS
                                </button>
                            )}
                        </div>

                        <input
                            type="text"
                            value={address}
                            onChange={(e) => setAddress(e.target.value)}
                            placeholder="Descrição da morada..."
                            className="w-full h-10 rounded-2xl bg-[#f7f8f6] border border-gray-200 px-3.5 text-xs font-medium outline-none focus:border-[#10d772]"
                        />
                    </div>

                    <div className="flex gap-2 pt-1">
                        <button
                            type="button"
                            onClick={() => setIsFormOpen(false)}
                            className="flex-1 h-11 rounded-full border border-gray-200 text-xs font-bold text-gray-600 hover:bg-gray-50"
                        >
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            disabled={saving}
                            className="flex-1 h-11 rounded-full bg-[#101b0d] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 hover:bg-black disabled:opacity-60"
                        >
                            <Check size={14} className="text-[#10d772]" />
                            {saving ? 'A guardar...' : 'Guardar local'}
                        </button>
                    </div>
                </form>
            ) : (
                <div className="space-y-2">
                    {savedPlaces.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-gray-300 bg-[#f7f8f6] p-5 text-center space-y-3">
                            <p className="text-xs font-semibold text-gray-600">
                                Ainda não tem locais privados guardados na sua conta.
                            </p>
                            <div className="flex justify-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => openCreate('home')}
                                    className="px-3.5 py-2 rounded-full bg-white border border-gray-200 text-xs font-bold text-[#101b0d] hover:border-[#10d772]"
                                >
                                    + Definir Casa
                                </button>
                                <button
                                    type="button"
                                    onClick={() => openCreate('work')}
                                    className="px-3.5 py-2 rounded-full bg-white border border-gray-200 text-xs font-bold text-[#101b0d] hover:border-[#10d772]"
                                >
                                    + Definir Trabalho
                                </button>
                            </div>
                        </div>
                    ) : (
                        savedPlaces.map((place) => {
                            const Icon = place.type === 'home' ? Home : place.type === 'work' ? Briefcase : MapPin;
                            return (
                                <div
                                    key={place.id}
                                    className="rounded-2xl border border-gray-200/80 bg-white px-3.5 py-3 flex items-center justify-between gap-3 shadow-sm"
                                >
                                    <div className="flex items-center gap-3 min-w-0">
                                        <span className="w-9 h-9 rounded-full bg-[#10d772]/15 text-[#0a9e52] flex items-center justify-center shrink-0">
                                            <Icon size={16} />
                                        </span>
                                        <div className="min-w-0">
                                            <p className="text-sm font-extrabold text-[#101b0d] truncate">{place.name}</p>
                                            <p className="text-xs text-gray-500 truncate">{place.address}</p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                        <button
                                            type="button"
                                            onClick={() => openEdit(place)}
                                            aria-label={`Editar ${place.name}`}
                                            className="w-8 h-8 rounded-full bg-[#f7f8f6] text-gray-600 hover:text-[#101b0d] flex items-center justify-center"
                                        >
                                            <Pencil size={14} />
                                        </button>
                                        <button
                                            type="button"
                                            disabled={deletingId === place.id}
                                            onClick={() => void handleDelete(place.id)}
                                            aria-label={`Eliminar ${place.name}`}
                                            className="w-8 h-8 rounded-full bg-red-50 text-red-500 hover:bg-red-100 flex items-center justify-center disabled:opacity-50"
                                        >
                                            <Trash2 size={14} />
                                        </button>
                                    </div>
                                </div>
                            );
                        })
                    )}

                    <button
                        type="button"
                        onClick={onBack}
                        className="w-full h-11 rounded-full bg-[#f7f8f6] hover:bg-gray-200/70 text-[#101b0d] text-xs font-extrabold mt-2"
                    >
                        Voltar às opções de Melhorar Mapa
                    </button>
                </div>
            )}
        </div>
    );
}
