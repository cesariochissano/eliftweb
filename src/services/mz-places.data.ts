export interface MzPlaceEntry {
    title: string;
    subtitle: string;
    lat: number;
    lng: number;
    keywords?: string[];
}

export const MZ_PLACES_CATALOG: readonly MzPlaceEntry[] = [
    // Maputo Cidade
    {
        title: 'Aeroporto Internacional de Maputo (MPM)',
        subtitle: 'Mavalane, KaMavota, Cidade de Maputo',
        lat: -25.9208,
        lng: 32.5726,
        keywords: ['aeroporto', 'mpm', 'mavalane', 'terminal aereo'],
    },
    {
        title: 'Baixa de Maputo · Av. 25 de Setembro',
        subtitle: 'Central, KaMpfumo, Cidade de Maputo',
        lat: -25.9741,
        lng: 32.5729,
        keywords: ['baixa', 'centro', '25 de setembro', 'praia'],
    },
    {
        title: 'Praça dos Trabalhadores (Estação CFM)',
        subtitle: 'Baixa, KaMpfumo, Cidade de Maputo',
        lat: -25.9718,
        lng: 32.5679,
        keywords: ['cfm', 'estacao', 'praca trabalhadores', 'comboio'],
    },
    {
        title: 'Universidade Eduardo Mondlane (Campus Principal UEM)',
        subtitle: 'Sommerschield, KaMpfumo, Cidade de Maputo',
        lat: -25.9508,
        lng: 32.6015,
        keywords: ['uem', 'universidade', 'campus', 'julius nyerere'],
    },
    {
        title: 'Hospital Central de Maputo (HCM)',
        subtitle: 'Central, KaMpfumo, Cidade de Maputo',
        lat: -25.9736,
        lng: 32.5876,
        keywords: ['hcm', 'hospital central', 'urgencias', 'agostinho neto'],
    },
    {
        title: 'Polana Cimento · Av. Julius Nyerere',
        subtitle: 'Polana Cimento, KaMpfumo, Cidade de Maputo',
        lat: -25.9688,
        lng: 32.5964,
        keywords: ['polana', 'julius nyerere', 'shopping polana', 'hotel polana'],
    },
    {
        title: 'Baía Mall',
        subtitle: 'Costa do Sol, KaMpfumo, Cidade de Maputo',
        lat: -25.9325,
        lng: 32.6258,
        keywords: ['baia mall', 'marginal', 'shopping', 'costa do sol'],
    },
    {
        title: 'Mercado do Peixe · Marginal',
        subtitle: 'Costa do Sol, KaMpfumo, Cidade de Maputo',
        lat: -25.9301,
        lng: 32.6295,
        keywords: ['mercado do peixe', 'marginal', 'costa do sol', 'triunfo'],
    },
    {
        title: 'Maputo Shopping Center',
        subtitle: 'Baixa, KaMpfumo, Cidade de Maputo',
        lat: -25.9772,
        lng: 32.5812,
        keywords: ['maputo shopping', 'shoprite baixa', '25 de setembro'],
    },
    {
        title: 'Jardim Tunduru',
        subtitle: 'Central, KaMpfumo, Cidade de Maputo',
        lat: -25.9711,
        lng: 32.5754,
        keywords: ['tunduru', 'jardim', 'samora machel'],
    },
    {
        title: 'Museu de História Natural',
        subtitle: 'Polana Cimento, KaMpfumo, Cidade de Maputo',
        lat: -25.9739,
        lng: 32.5919,
        keywords: ['museu', 'praca da independência', 'polana'],
    },
    {
        title: 'Praça da OMM · Av. Vladimir Lenine',
        subtitle: 'Alto Maé, KaMpfumo, Cidade de Maputo',
        lat: -25.9592,
        lng: 32.5839,
        keywords: ['omm', 'praca da omm', 'sommerschield', 'cooperativa'],
    },
    {
        title: 'Alto Maé · Av. Eduardo Mondlane',
        subtitle: 'Alto Maé, KaMpfumo, Cidade de Maputo',
        lat: -25.9639,
        lng: 32.5673,
        keywords: ['alto mae', 'eduardo mondlane', 'estrela vermelha'],
    },
    {
        title: 'Malhangalene · Av. Marien Ngouabi',
        subtitle: 'Malhangalene, KaMpfumo, Cidade de Maputo',
        lat: -25.9548,
        lng: 32.5724,
        keywords: ['malhangalene', 'marien ngouabi'],
    },
    {
        title: 'Terminal Rodoviário da Junta',
        subtitle: 'Luis Cabral, Nlhamankulu, Cidade de Maputo',
        lat: -25.9369,
        lng: 32.5484,
        keywords: ['junta', 'terminal', 'chapa', 'n1', 'n4'],
    },
    {
        title: 'Mercado do Xiquelene',
        subtitle: 'Mavalane, KaMavota, Cidade de Maputo',
        lat: -25.9277,
        lng: 32.5839,
        keywords: ['xiquelene', 'mavalane', 'acordos de lusaka'],
    },
    {
        title: 'Praça dos Heróis Moçambicanos',
        subtitle: 'Mavalane, KaMavota, Cidade de Maputo',
        lat: -25.9336,
        lng: 32.5794,
        keywords: ['herois', 'praca dos herois', 'aeroporto'],
    },
    {
        title: 'Zimpeto · Estádio Nacional',
        subtitle: 'Zimpeto, KaMubukwana, Cidade de Maputo',
        lat: -25.8267,
        lng: 32.5733,
        keywords: ['zimpeto', 'estadio nacional', 'mercado grossista'],
    },
    {
        title: 'Benfica / George Dimitrov',
        subtitle: 'George Dimitrov, KaMubukwana, Cidade de Maputo',
        lat: -25.8856,
        lng: 32.5653,
        keywords: ['benfica', 'george dimitrov', 'jardim'],
    },
    {
        title: 'Hulene · Av. Julius Nyerere',
        subtitle: 'Hulene, KaMavota, Cidade de Maputo',
        lat: -25.9041,
        lng: 32.5961,
        keywords: ['hulene', 'mahotas', 'laulane'],
    },
    {
        title: 'Hospital Geral de Mavalane',
        subtitle: 'Mavalane, KaMavota, Cidade de Maputo',
        lat: -25.9219,
        lng: 32.5966,
        keywords: ['hospital mavalane', 'fplm'],
    },
    {
        title: 'KaTembe · Ponte Maputo-KaTembe',
        subtitle: 'KaTembe, Cidade de Maputo',
        lat: -26.0042,
        lng: 32.5636,
        keywords: ['katembe', 'catembe', 'ponte'],
    },

    // Matola & Província de Maputo
    {
        title: 'Shoprite Matola · Cidade da Matola',
        subtitle: 'Matola Sede, Município da Matola, Província de Maputo',
        lat: -25.9625,
        lng: 32.4596,
        keywords: ['shoprite matola', 'matola', 'cinema matola', 'sede'],
    },
    {
        title: 'Rotunda da Liberdade',
        subtitle: 'Liberdade, Município da Matola, Província de Maputo',
        lat: -25.9324,
        lng: 32.4783,
        keywords: ['liberdade', 'matola', 'infulene'],
    },
    {
        title: 'Fomento · Município da Matola',
        subtitle: 'Fomento, Município da Matola, Província de Maputo',
        lat: -25.9482,
        lng: 32.4718,
        keywords: ['fomento', 'sial', 'matola'],
    },
    {
        title: 'Machava Sede · Hospital Geral da Machava',
        subtitle: 'Machava, Município da Matola, Província de Maputo',
        lat: -25.9206,
        lng: 32.5159,
        keywords: ['machava', 'hospital machava', 'bunhica'],
    },
    {
        title: 'Novare Mall Matola',
        subtitle: 'Matola Gare, Município da Matola, Província de Maputo',
        lat: -25.8952,
        lng: 32.4631,
        keywords: ['novare', 'matola mall', 'shopping matola', 'n4'],
    },
    {
        title: 'Matola Rio · Portagem N4',
        subtitle: 'Matola Rio, Boane, Província de Maputo',
        lat: -25.9841,
        lng: 32.4265,
        keywords: ['matola rio', 'boane', 'mozal'],
    },
    {
        title: 'Marracuene Vila',
        subtitle: 'Marracuene, Província de Maputo',
        lat: -25.7364,
        lng: 32.6761,
        keywords: ['marracuene', 'macaneta'],
    },

    // Principais cidades moçambicanas
    {
        title: 'Aeroporto Internacional da Beira (BEW)',
        subtitle: 'Munhava, Cidade da Beira, Sofala',
        lat: -19.7964,
        lng: 34.9076,
        keywords: ['beira', 'sofala', 'aeroporto beira'],
    },
    {
        title: 'Aeroporto Internacional de Nampula (APL)',
        subtitle: 'Muatala, Cidade de Nampula, Nampula',
        lat: -15.1056,
        lng: 39.2818,
        keywords: ['nampula', 'aeroporto nampula'],
    },
    {
        title: 'Cidade de Xai-Xai · Estrada Nacional N1',
        subtitle: 'Baixa de Xai-Xai, Gaza',
        lat: -25.0519,
        lng: 33.6442,
        keywords: ['xai-xai', 'gaza', 'praia'],
    },
    {
        title: 'Cidade de Inhambane · Tofo / Maxixe',
        subtitle: 'Liberdade, Inhambane',
        lat: -23.8650,
        lng: 35.3833,
        keywords: ['inhambane', 'tofo', 'maxixe'],
    },
    {
        title: 'Cidade de Tete · Ponte Samora Machel',
        subtitle: 'Chingodzi, Cidade de Tete, Tete',
        lat: -16.1564,
        lng: 33.5867,
        keywords: ['tete', 'chingodzi', 'zambeze'],
    },
    {
        title: 'Cidade de Chimoio · Centro',
        subtitle: 'Centro, Chimoio, Manica',
        lat: -19.1164,
        lng: 33.4833,
        keywords: ['chimoio', 'manica'],
    },
    {
        title: 'Cidade de Quelimane · Centro',
        subtitle: 'Centro, Quelimane, Zambézia',
        lat: -17.8786,
        lng: 36.8883,
        keywords: ['quelimane', 'zambezia'],
    },
    {
        title: 'Cidade de Pemba · Praia do Wimbe',
        subtitle: 'Wimbe, Cidade de Pemba, Cabo Delgado',
        lat: -12.9739,
        lng: 40.5178,
        keywords: ['pemba', 'wimbe', 'cabo delgado'],
    },
];

export function normalizeSearchText(input: string): string {
    return input
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

export interface LocalSearchResult {
    lat: number;
    lng: number;
    title: string;
    subtitle: string;
    address: string;
    score: number;
}

function haversineApproxKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const rad = Math.PI / 180;
    const dLat = (lat2 - lat1) * rad;
    const dLng = (lng2 - lng1) * rad;
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2)
        + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function searchLocalMzPlaces(
    query: string,
    biasCoords?: { lat: number; lng: number } | null
): LocalSearchResult[] {
    const normalizedQuery = normalizeSearchText(query);
    if (normalizedQuery.length < 2) return [];

    const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
    const matches: LocalSearchResult[] = [];

    for (const entry of MZ_PLACES_CATALOG) {
        const titleNorm = normalizeSearchText(entry.title);
        const subNorm = normalizeSearchText(entry.subtitle);
        const keywordNorm = normalizeSearchText((entry.keywords ?? []).join(' '));
        const haystack = `${titleNorm} ${subNorm} ${keywordNorm}`;

        if (!tokens.every((token) => haystack.includes(token))) continue;

        let score = 10;
        if (titleNorm.startsWith(normalizedQuery)) score += 60;
        else if (titleNorm.includes(normalizedQuery)) score += 35;
        else if (keywordNorm.includes(normalizedQuery)) score += 25;

        if (biasCoords) {
            const km = haversineApproxKm(biasCoords.lat, biasCoords.lng, entry.lat, entry.lng);
            score += Math.max(0, 20 - km * 0.4);
        }

        matches.push({
            lat: entry.lat,
            lng: entry.lng,
            title: entry.title,
            subtitle: entry.subtitle,
            address: `${entry.title}, ${entry.subtitle}`,
            score,
        });
    }

    return matches.sort((a, b) => b.score - a.score).slice(0, 6);
}
