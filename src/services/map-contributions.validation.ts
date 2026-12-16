import { normalizeSearchText, type PlaceCategory } from './mz-places.data.ts';

export type ContributionType =
    | 'add_place'
    | 'edit_place'
    | 'edit_address'
    | 'add_object'
    | 'road_issue'
    | 'comment';

export interface ContributionActionMeta {
    type: ContributionType;
    title: string;
    subtitle: string;
    criterionHint: string;
}

export const PLACE_CATEGORIES: ReadonlyArray<{ id: PlaceCategory; label: string }> = [
    { id: 'restaurant', label: 'Restaurante / Barraca / Café' },
    { id: 'shop', label: 'Loja / Mercado / Shopping' },
    { id: 'pharmacy', label: 'Farmácia' },
    { id: 'transport', label: 'Paragem / Terminal / Chapa' },
    { id: 'health', label: 'Hospital / Clínica' },
    { id: 'school', label: 'Escola / Faculdade' },
    { id: 'fuel', label: 'Bomba de Combustível' },
    { id: 'bank', label: 'Banco / ATM' },
    { id: 'landmark', label: 'Igreja / Hotel / Referência' },
    { id: 'neighborhood', label: 'Bairro / Zona' },
    { id: 'other', label: 'Outra Organização / Serviço' },
];

export const OBJECT_SUBTYPES: readonly string[] = [
    'Paragem de chapa / autocarro',
    'Portão / Entrada principal',
    'Barreira / Cancela',
    'Rotunda / Cruzamento',
    'Lombas / Passadeira',
];

export const ROAD_ISSUE_TYPES: readonly string[] = [
    'Estrada fechada / bloqueada',
    'Obras na estrada',
    'Buraco grave / difícil acesso',
    'Alagamento / lama',
    'Mudança de sentido / trânsito',
];

export const CONTRIBUTION_ACTIONS: readonly ContributionActionMeta[] = [
    {
        type: 'add_place',
        title: 'Adicionar local',
        subtitle: 'Organização, restaurante, farmácia, loja',
        criterionHint: 'Indique o nome público real, seleccione a categoria e posicione o pino exactamente à entrada do local.',
    },
    {
        type: 'edit_place',
        title: 'Editar local',
        subtitle: 'Horário de funcionamento, nome, morada',
        criterionHint: 'Indique qual local precisa de correção, o novo nome/horário e o ponto exacto no mapa.',
    },
    {
        type: 'edit_address',
        title: 'Editar morada',
        subtitle: 'Número de edifício, rua, quarteirão, bairro',
        criterionHint: 'Escreva o nome correcto da rua, quarteirão, número ou bairro para orientar motoristas.',
    },
    {
        type: 'add_object',
        title: 'Adicionar objecto',
        subtitle: 'Portão, paragem, cerca, referência',
        criterionHint: 'Útil para pontos de embarque: escolha o tipo de objecto e dê um nome claro (ex.: Paragem Museu).',
    },
    {
        type: 'road_issue',
        title: 'Problema na estrada',
        subtitle: 'Encerramento, obras na estrada, buraco',
        criterionHint: 'Marque o troço afectado no mapa e descreva o problema para melhorar as rotas.',
    },
    {
        type: 'comment',
        title: 'Deixar comentário',
        subtitle: 'Outros problemas ou pontos em falta no mapa',
        criterionHint: 'Marque a zona no mapa e explique o que deve ser corrigido pela nossa equipa.',
    },
];

const FORBIDDEN_PUBLIC_LABELS = new Set([
    'casa',
    'minha casa',
    'trabalho',
    'meu trabalho',
    'aqui',
    'meu local',
    'teste',
    'local',
    'casa da minha mae',
    'casa da minha tia',
    'casa da tia',
    'casa do meu amigo',
    'casa da namorada',
    'casa do pai',
    'sem nome',
]);

const FORBIDDEN_PREFIXES = [
    'minha casa ',
    'meu trabalho ',
    'casa da minha ',
    'casa do meu ',
];

const ALLOWED_CATEGORY_IDS = new Set<string>(PLACE_CATEGORIES.map((c) => c.id));

export interface MapContributionInput {
    contributionType: ContributionType;
    title: string;
    category?: string | null;
    objectSubtype?: string | null;
    addressDetails?: string | null;
    bairro?: string | null;
    city?: string | null;
    openingHours?: string | null;
    notes?: string | null;
    lat: number | null;
    lng: number | null;
    targetPlaceId?: string | null;
}

export type ContributionValidationResult =
    | { valid: true }
    | { valid: false; error: string };

export function isForbiddenPublicPlaceName(rawTitle: string): boolean {
    const norm = normalizeSearchText(rawTitle).replace(/\s+/g, ' ');
    if (norm.length < 3) return true;
    if (/^[0-9\s.\-/]+$/.test(norm)) return true;
    if (FORBIDDEN_PUBLIC_LABELS.has(norm)) return true;
    return FORBIDDEN_PREFIXES.some((prefix) => norm.startsWith(prefix));
}

export function validateMapContributionInput(input: MapContributionInput): ContributionValidationResult {
    const { lat, lng, contributionType } = input;
    if (
        typeof lat !== 'number'
        || typeof lng !== 'number'
        || !Number.isFinite(lat)
        || !Number.isFinite(lng)
        || lat < -27.1
        || lat > -10.2
        || lng < 30.0
        || lng > 41.2
    ) {
        return { valid: false, error: 'Marque um ponto válido dentro de Moçambique no mapa.' };
    }

    const cleanTitle = (input.title || '').trim();
    if (cleanTitle.length < 3) {
        return { valid: false, error: 'Escreva um título ou nome com pelo menos 3 caracteres.' };
    }

    if (contributionType === 'add_place' || contributionType === 'add_object') {
        if (isForbiddenPublicPlaceName(cleanTitle)) {
            return {
                valid: false,
                error: 'Use um nome público identificável (ex.: Restaurante, Farmácia, Paragem) em vez de um rótulo pessoal.',
            };
        }
    }

    if (contributionType === 'add_place') {
        const cat = (input.category || '').trim();
        if (!cat || !ALLOWED_CATEGORY_IDS.has(cat)) {
            return { valid: false, error: 'Seleccione uma categoria válida para o estabelecimento ou local.' };
        }
    }

    if (contributionType === 'add_object' && !(input.objectSubtype || '').trim()) {
        return { valid: false, error: 'Escolha o tipo de objecto ou referência (ex.: Portão, Paragem).' };
    }

    if (contributionType === 'road_issue' && !(input.objectSubtype || '').trim()) {
        return { valid: false, error: 'Escolha o tipo de problema na estrada.' };
    }

    if (contributionType === 'edit_address') {
        const details = (input.addressDetails || '').trim();
        const bairro = (input.bairro || '').trim();
        if (details.length < 4 && bairro.length < 3) {
            return { valid: false, error: 'Indique os detalhes da morada ou bairro que pretende corrigir.' };
        }
    }

    if (contributionType === 'edit_place' || contributionType === 'comment') {
        const notes = (input.notes || '').trim();
        const details = (input.addressDetails || '').trim();
        const hours = (input.openingHours || '').trim();
        if (notes.length < 5 && details.length < 4 && hours.length < 3) {
            return {
                valid: false,
                error: 'Descreva a alteração pretendida (morada, horário ou comentário com pelo menos 5 caracteres).',
            };
        }
    }

    return { valid: true };
}
