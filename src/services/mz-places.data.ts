export type PlaceCategory =
    | 'restaurant'
    | 'pharmacy'
    | 'shop'
    | 'transport'
    | 'school'
    | 'health'
    | 'fuel'
    | 'bank'
    | 'landmark'
    | 'neighborhood'
    | 'other';

export interface MzPlaceEntry {
    title: string;
    subtitle: string;
    lat: number;
    lng: number;
    category?: PlaceCategory;
    keywords?: string[];
}

export const MZ_PLACES_CATALOG: readonly MzPlaceEntry[] = [
    // Maputo Cidade — Aeroporto, Terminais, Hospitais, Universidades e Centros Comerciais
    {
        title: 'Aeroporto Internacional de Maputo (MPM)',
        subtitle: 'Mavalane, KaMavota, Cidade de Maputo',
        lat: -25.9208,
        lng: 32.5726,
        category: 'transport',
        keywords: ['aeroporto', 'mpm', 'mavalane', 'terminal aereo'],
    },
    {
        title: 'Baixa de Maputo · Av. 25 de Setembro',
        subtitle: 'Central, KaMpfumo, Cidade de Maputo',
        lat: -25.9741,
        lng: 32.5729,
        category: 'landmark',
        keywords: ['baixa', 'centro', '25 de setembro', 'praia'],
    },
    {
        title: 'Praça dos Trabalhadores (Estação CFM)',
        subtitle: 'Baixa, KaMpfumo, Cidade de Maputo',
        lat: -25.9718,
        lng: 32.5679,
        category: 'transport',
        keywords: ['cfm', 'estacao', 'praca trabalhadores', 'comboio'],
    },
    {
        title: 'Universidade Eduardo Mondlane (Campus Principal UEM)',
        subtitle: 'Sommerschield, KaMpfumo, Cidade de Maputo',
        lat: -25.9508,
        lng: 32.6015,
        category: 'school',
        keywords: ['uem', 'universidade', 'campus', 'julius nyerere'],
    },
    {
        title: 'Hospital Central de Maputo (HCM)',
        subtitle: 'Central, KaMpfumo, Cidade de Maputo',
        lat: -25.9736,
        lng: 32.5876,
        category: 'health',
        keywords: ['hcm', 'hospital central', 'urgencias', 'agostinho neto'],
    },
    {
        title: 'Hospital Privado de Maputo',
        subtitle: 'Rua do Rio Inhamiara, Sommerschield, Cidade de Maputo',
        lat: -25.9598,
        lng: 32.6032,
        category: 'health',
        keywords: ['hospital privado', 'sommerschield', 'clinica'],
    },
    {
        title: 'Instituto do Coração (ICOR)',
        subtitle: 'Av. Kenneth Kaunda, Sommerschield, Cidade de Maputo',
        lat: -25.9612,
        lng: 32.5988,
        category: 'health',
        keywords: ['icor', 'coracao', 'clinica'],
    },
    {
        title: 'Polana Cimento · Av. Julius Nyerere',
        subtitle: 'Polana Cimento, KaMpfumo, Cidade de Maputo',
        lat: -25.9688,
        lng: 32.5964,
        category: 'neighborhood',
        keywords: ['polana', 'julius nyerere'],
    },
    {
        title: 'Polana Shopping Center',
        subtitle: 'Av. 24 de Julho, Polana Cimento, Cidade de Maputo',
        lat: -25.9685,
        lng: 32.5924,
        category: 'shop',
        keywords: ['polana shopping', '24 de julho', 'shopping polana'],
    },
    {
        title: 'Hotel Polana Serena',
        subtitle: 'Av. Julius Nyerere, 1380, Polana Cimento, Maputo',
        lat: -25.9718,
        lng: 32.5982,
        category: 'landmark',
        keywords: ['hotel polana', 'serena', 'julius nyerere'],
    },
    {
        title: 'Radisson Blu Hotel Maputo',
        subtitle: 'Av. da Marginal, 141, Sommerschield, Maputo',
        lat: -25.9562,
        lng: 32.6079,
        category: 'landmark',
        keywords: ['radisson', 'marginal', 'hotel'],
    },
    {
        title: 'Baía Mall',
        subtitle: 'Costa do Sol, KaMpfumo, Cidade de Maputo',
        lat: -25.9325,
        lng: 32.6258,
        category: 'shop',
        keywords: ['baia mall', 'marginal', 'shopping', 'costa do sol'],
    },
    {
        title: 'Mercado do Peixe · Marginal',
        subtitle: 'Costa do Sol, KaMpfumo, Cidade de Maputo',
        lat: -25.9301,
        lng: 32.6295,
        category: 'restaurant',
        keywords: ['mercado do peixe', 'marginal', 'costa do sol', 'triunfo', 'marisco'],
    },
    {
        title: 'Maputo Shopping Center',
        subtitle: 'Baixa, KaMpfumo, Cidade de Maputo',
        lat: -25.9772,
        lng: 32.5812,
        category: 'shop',
        keywords: ['maputo shopping', 'shoprite baixa', '25 de setembro'],
    },
    {
        title: 'Shopping 24',
        subtitle: 'Av. 24 de Julho, Central, Cidade de Maputo',
        lat: -25.9673,
        lng: 32.5794,
        category: 'shop',
        keywords: ['shopping 24', '24 de julho', 'centro'],
    },
    {
        title: 'Mercado Central de Maputo',
        subtitle: 'Av. 25 de Setembro, Baixa, Cidade de Maputo',
        lat: -25.9735,
        lng: 32.5698,
        category: 'shop',
        keywords: ['mercado central', 'baixa', 'bazar'],
    },
    {
        title: 'Mercado Estrela Vermelha',
        subtitle: 'Av. Eduardo Mondlane, Alto Maé, Cidade de Maputo',
        lat: -25.9639,
        lng: 32.5673,
        category: 'shop',
        keywords: ['estrela vermelha', 'alto mae', 'mercado', 'eduardo mondlane'],
    },
    {
        title: 'Mercado do Xipamanine',
        subtitle: 'Xipamanine, Nlhamankulu, Cidade de Maputo',
        lat: -25.9516,
        lng: 32.5582,
        category: 'shop',
        keywords: ['xipamanine', 'mercado', 'chamanculo'],
    },
    {
        title: 'ISCTEM · Instituto Superior de Ciências e Tecnologia',
        subtitle: 'Triunfo / Sommerschield II, Cidade de Maputo',
        lat: -25.9389,
        lng: 32.6164,
        category: 'school',
        keywords: ['isctem', 'faculdade', 'universidade'],
    },
    {
        title: 'ISUTC · Instituto Superior de Transportes',
        subtitle: 'Prolongamento da Av. Kim Il Sung, Sommerschield, Maputo',
        lat: -25.9442,
        lng: 32.6048,
        category: 'school',
        keywords: ['isutc', 'faculdade', 'transcom'],
    },
    {
        title: 'Jardim Tunduru',
        subtitle: 'Central, KaMpfumo, Cidade de Maputo',
        lat: -25.9711,
        lng: 32.5754,
        category: 'landmark',
        keywords: ['tunduru', 'jardim', 'samora machel'],
    },
    {
        title: 'Museu de História Natural',
        subtitle: 'Polana Cimento, KaMpfumo, Cidade de Maputo',
        lat: -25.9739,
        lng: 32.5919,
        category: 'landmark',
        keywords: ['museu', 'paragem museu', 'praca da independência', 'polana'],
    },
    {
        title: 'Praça da OMM · Av. Vladimir Lenine',
        subtitle: 'Alto Maé / Coop, KaMpfumo, Cidade de Maputo',
        lat: -25.9592,
        lng: 32.5839,
        category: 'landmark',
        keywords: ['omm', 'praca da omm', 'sommerschield', 'cooperativa'],
    },
    {
        title: 'Alto Maé · Av. Eduardo Mondlane',
        subtitle: 'Alto Maé, KaMpfumo, Cidade de Maputo',
        lat: -25.9639,
        lng: 32.5673,
        category: 'neighborhood',
        keywords: ['alto mae', 'eduardo mondlane'],
    },
    {
        title: 'Malhangalene · Av. Marien Ngouabi',
        subtitle: 'Malhangalene, KaMpfumo, Cidade de Maputo',
        lat: -25.9548,
        lng: 32.5724,
        category: 'neighborhood',
        keywords: ['malhangalene', 'marien ngouabi'],
    },
    {
        title: 'Terminal Rodoviário da Junta',
        subtitle: 'Luis Cabral, Nlhamankulu, Cidade de Maputo',
        lat: -25.9369,
        lng: 32.5484,
        category: 'transport',
        keywords: ['junta', 'terminal', 'chapa', 'n1', 'n4'],
    },
    {
        title: 'Mercado do Xiquelene',
        subtitle: 'Mavalane, KaMavota, Cidade de Maputo',
        lat: -25.9277,
        lng: 32.5839,
        category: 'shop',
        keywords: ['xiquelene', 'mavalane', 'acordos de lusaka'],
    },
    {
        title: 'Praça dos Heróis Moçambicanos',
        subtitle: 'Mavalane, KaMavota, Cidade de Maputo',
        lat: -25.9336,
        lng: 32.5794,
        category: 'landmark',
        keywords: ['herois', 'praca dos herois', 'aeroporto'],
    },
    {
        title: 'Estádio Nacional do Zimpeto',
        subtitle: 'Zimpeto, KaMubukwana, Cidade de Maputo',
        lat: -25.8267,
        lng: 32.5733,
        category: 'landmark',
        keywords: ['zimpeto', 'estadio nacional', 'mercado grossista'],
    },
    {
        title: 'Benfica / George Dimitrov',
        subtitle: 'George Dimitrov, KaMubukwana, Cidade de Maputo',
        lat: -25.8856,
        lng: 32.5653,
        category: 'neighborhood',
        keywords: ['benfica', 'george dimitrov', 'jardim'],
    },
    {
        title: 'Hulene · Av. Julius Nyerere',
        subtitle: 'Hulene, KaMavota, Cidade de Maputo',
        lat: -25.9041,
        lng: 32.5961,
        category: 'neighborhood',
        keywords: ['hulene', 'mahotas', 'laulane'],
    },
    {
        title: 'Hospital Geral de Mavalane',
        subtitle: 'Mavalane, KaMavota, Cidade de Maputo',
        lat: -25.9219,
        lng: 32.5966,
        category: 'health',
        keywords: ['hospital mavalane', 'fplm'],
    },
    {
        title: 'KaTembe · Ponte Maputo-KaTembe',
        subtitle: 'KaTembe, Cidade de Maputo',
        lat: -26.0042,
        lng: 32.5636,
        category: 'transport',
        keywords: ['katembe', 'catembe', 'ponte'],
    },

    // Matola & Província de Maputo
    {
        title: 'Restaurante Buraco da Velha',
        subtitle: 'EN4, Hanhane / Matola 700, Município da Matola',
        lat: -25.9508,
        lng: 32.4545,
        category: 'restaurant',
        keywords: ['buraco da velha', 'restaurante', 'matola 700', 'hanhane', 'en4'],
    },
    {
        title: 'Shoprite Matola · Cidade da Matola',
        subtitle: 'Matola Sede, Município da Matola, Província de Maputo',
        lat: -25.9625,
        lng: 32.4596,
        category: 'shop',
        keywords: ['shoprite matola', 'matola', 'cinema matola', 'sede'],
    },
    {
        title: 'Rotunda da Liberdade',
        subtitle: 'Liberdade, Município da Matola, Província de Maputo',
        lat: -25.9324,
        lng: 32.4783,
        category: 'transport',
        keywords: ['liberdade', 'matola', 'infulene', 'rotunda'],
    },
    {
        title: 'Fomento · Município da Matola',
        subtitle: 'Fomento, Município da Matola, Província de Maputo',
        lat: -25.9482,
        lng: 32.4718,
        category: 'neighborhood',
        keywords: ['fomento', 'sial', 'matola'],
    },
    {
        title: 'Hospital Geral da Machava',
        subtitle: 'Machava Sede, Município da Matola, Província de Maputo',
        lat: -25.9206,
        lng: 32.5159,
        category: 'health',
        keywords: ['machava', 'hospital machava', 'bunhica'],
    },
    {
        title: 'Novare Mall Matola',
        subtitle: 'Matola Gare, Município da Matola, Província de Maputo',
        lat: -25.8952,
        lng: 32.4631,
        category: 'shop',
        keywords: ['novare', 'matola mall', 'shopping matola', 'n4'],
    },
    {
        title: 'Matola Rio · Portagem N4',
        subtitle: 'Matola Rio, Boane, Província de Maputo',
        lat: -25.9841,
        lng: 32.4265,
        category: 'transport',
        keywords: ['matola rio', 'boane', 'mozal', 'portagem'],
    },
    {
        title: 'Marracuene Vila',
        subtitle: 'Marracuene, Província de Maputo',
        lat: -25.7364,
        lng: 32.6761,
        category: 'landmark',
        keywords: ['marracuene', 'macaneta'],
    },

    // Principais cidades moçambicanas
    {
        title: 'Aeroporto Internacional da Beira (BEW)',
        subtitle: 'Munhava, Cidade da Beira, Sofala',
        lat: -19.7964,
        lng: 34.9076,
        category: 'transport',
        keywords: ['beira', 'sofala', 'aeroporto beira'],
    },
    {
        title: 'Aeroporto Internacional de Nampula (APL)',
        subtitle: 'Muatala, Cidade de Nampula, Nampula',
        lat: -15.1056,
        lng: 39.2818,
        category: 'transport',
        keywords: ['nampula', 'aeroporto nampula'],
    },
    {
        title: 'Cidade de Xai-Xai · Estrada Nacional N1',
        subtitle: 'Baixa de Xai-Xai, Gaza',
        lat: -25.0519,
        lng: 33.6442,
        category: 'landmark',
        keywords: ['xai-xai', 'gaza', 'praia'],
    },
    {
        title: 'Cidade de Inhambane · Tofo / Maxixe',
        subtitle: 'Liberdade, Inhambane',
        lat: -23.8650,
        lng: 35.3833,
        category: 'landmark',
        keywords: ['inhambane', 'tofo', 'maxixe'],
    },
    {
        title: 'Cidade de Tete · Ponte Samora Machel',
        subtitle: 'Chingodzi, Cidade de Tete, Tete',
        lat: -16.1564,
        lng: 33.5867,
        category: 'landmark',
        keywords: ['tete', 'chingodzi', 'zambeze'],
    },
    {
        title: 'Cidade de Chimoio · Centro',
        subtitle: 'Centro, Chimoio, Manica',
        lat: -19.1164,
        lng: 33.4833,
        category: 'landmark',
        keywords: ['chimoio', 'manica'],
    },
    {
        title: 'Cidade de Quelimane · Centro',
        subtitle: 'Centro, Quelimane, Zambézia',
        lat: -17.8786,
        lng: 36.8883,
        category: 'landmark',
        keywords: ['quelimane', 'zambezia'],
    },
    {
        title: 'Cidade de Pemba · Praia do Wimbe',
        subtitle: 'Wimbe, Cidade de Pemba, Cabo Delgado',
        lat: -12.9739,
        lng: 40.5178,
        category: 'landmark',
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
    category: PlaceCategory;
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

        const category: PlaceCategory = entry.category ?? 'other';
        let score = category === 'neighborhood' ? 10 : 28;
        if (titleNorm.startsWith(normalizedQuery)) score += 65;
        else if (titleNorm.includes(normalizedQuery)) score += 40;
        else if (keywordNorm.includes(normalizedQuery)) score += 28;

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
            category,
            score,
        });
    }

    return matches.sort((a, b) => b.score - a.score).slice(0, 8);
}
