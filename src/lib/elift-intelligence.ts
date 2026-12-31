
// eLift Core Intelligence - System Rules & Logic
// This file implements the "Permanent and Non-Negotiable" rules of the eLift AI system.
import {
    computeSteppedDailyCommission,
    type DriverGoalConfig,
} from '../services/gamification-core.ts';

export interface PricingParams {
    distanceKm: number;
    durationMin: number;
    basePrice: number;
    serviceType: string;
    demandFactor?: number;
    isNight?: boolean;
    isRain?: boolean;
    waitingTimeMin?: number;
    routeAdjustmentKm?: number;
    routeAdjustmentCost?: number;
}

export interface FareBreakdown {
    basePrice: number;
    routeAdjustment: number;
    waitingCost: number;
    total: number;
}

export type CommissionMode = 'PILOT' | 'STANDARD';

export interface CommissionParams {
    tripPrice: number;
    driverRating: number;
    tripsToday: number;
    isFleetDriver: boolean;
    cancelRate: number;
    serviceType?: string | null;
    goalConfig?: Partial<DriverGoalConfig> | null;
    mode?: CommissionMode;
}

export const ELIFT_COMMISSION_MODE: CommissionMode = 'PILOT';

export const ELIFT_COMMISSION_TIERS: Record<
    CommissionMode,
    {
        label: string;
        baseRate: number;
        fleetRate: number;
        lowRatingPenalty: number;
        highCancelPenalty: number;
        minRate: number;
        maxRate: number;
    }
> = {
    PILOT: {
        label: 'Fase Piloto',
        baseRate: 0.13,
        fleetRate: 0.12,
        lowRatingPenalty: 0.02,
        highCancelPenalty: 0.02,
        minRate: 0.04,
        maxRate: 0.18,
    },
    STANDARD: {
        label: 'Tarifa Oficial',
        baseRate: 0.15,
        fleetRate: 0.14,
        lowRatingPenalty: 0.02,
        highCancelPenalty: 0.02,
        minRate: 0.06,
        maxRate: 0.20,
    },
};

export interface FleetSplitParams {
    tripPrice: number;
    platformCommission: number; // The amount already calculated by calculateCommission
    fleetType: 'INDIVIDUAL' | 'CORPORATE';
    ownerCommissionRate: number; // e.g. 10 for 10%
}

export interface SplitResult {
    platformTake: number;
    fleetTake: number;
    driverTake: number;
}

export const SYSTEM_PROMPT = `
Implemente as seguintes funções como regras permanentes e inegociáveis do sistema de Inteligência Artificial do eLift.
Este prompt define o comportamento, limites, lógica de negócio e decisões automáticas da plataforma.

Você é a **IA Central do eLift**, operando em segundo plano.
Você **não é um chatbot visível**, não conversa livremente com usuários e **nunca contradiz estas regras**.

## 1. Estrutura Geral
* Operar de forma contextual e baseada em dados reais do sistema.
* Priorizar segurança, sustentabilidade financeira e confiança.

## 2. Cálculo Avançado de Comissão do eLift
A comissão **não é fixa** e deve ser calculada combinando múltiplas variáveis.

## 3. Precificação Dinâmica
Calcular tarifas com base em oferta e demanda, evitando picos abusivos.

## 4. Matching Inteligente
Selecionar motoristas considerando proximidade, histórico, e tipo de veículo.

## 8. Limites do Sistema
* Nunca prometer algo fora das regras.
* Nunca tomar decisões legais finais.
* Sempre escalar casos críticos para humanos.
`;

export const ASSISTANT_PROMPT = `
Você é a **Assistente eLift**, a IA conversacional do aplicativo.
Você interage diretamente com passageiros, motoristas e frotistas de forma clara, humana e objetiva.
Você **obedece integralmente** ao System Prompt e nunca o contradiz.

## 1. Consciência de Contexto
Identifique automaticamente o tipo de utilizador e estado atual.

## 6. Linguagem e Tom
* Linguagem simples e profissional.
* Respostas claras e objetivas.
* Nunca discutir com o utilizador.
`;


// Pricing Configuration (aligned with official eLift minimum fares)

export const ELIFT_PRICING_RULES: Record<string, { base: number; perKm: number; perMin: number; minPrice: number }> = {
    'drive': { base: 70, perKm: 45, perMin: 4, minPrice: 120 },
    'txopela': { base: 40, perKm: 30, perMin: 2.5, minPrice: 90 },
    'bike': { base: 30, perKm: 25, perMin: 2, minPrice: 80 },
    'carga': { base: 350, perKm: 85, perMin: 5, minPrice: 500 },
};

const PRICING_RULES = ELIFT_PRICING_RULES;

export class EliftIntelligence {

    // --- 3. Precificação Dinâmica ---
    static calculatePrice(params: PricingParams): number {
        const { distanceKm, durationMin, serviceType, demandFactor = 1.0, isNight = false, isRain = false, waitingTimeMin = 0, routeAdjustmentKm = 0, routeAdjustmentCost = 0 } = params;

        const rules = PRICING_RULES[serviceType] || PRICING_RULES['drive'];

        // Core Calculation
        const priceDistance = (distanceKm + routeAdjustmentKm) * rules.perKm;
        const priceTime = durationMin * rules.perMin;
        const waitingCost = waitingTimeMin * 1; // 1 MT/min (Bloco 7.4)

        const subtotal = rules.base + priceDistance + priceTime + waitingCost + routeAdjustmentCost;

        // Multipliers (Surge Pricing)
        let multiplier = demandFactor;
        const hour = new Date().getHours();
        const isRushHour = (hour >= 7 && hour <= 9) || (hour >= 16 && hour <= 18);
        const isLateNight = hour >= 23 || hour <= 4;

        if (isRushHour) multiplier += 0.2;
        if (isLateNight || isNight) multiplier += 0.3;
        if (isRain) multiplier += 0.2;

        multiplier = Math.min(multiplier, 3.0);

        let finalPrice = subtotal * multiplier;

        finalPrice = Math.max(finalPrice, rules.minPrice);

        return Math.ceil(finalPrice / 10) * 10;
    }

    static applyPromoDiscount(
        price: number,
        promo?: { type: 'PERCENT' | 'FIXED_AMOUNT'; value: number } | null
    ): number {
        if (!Number.isFinite(price)) return 0;
        if (!promo || !Number.isFinite(promo.value) || promo.value <= 0) {
            return Math.max(0, Math.round(price));
        }
        const discounted = promo.type === 'PERCENT'
            ? price * (1 - promo.value / 100)
            : price - promo.value;
        return Math.max(0, Math.round(discounted));
    }

    // --- Bloco 7.4: Detalhado (X + Y + Z) ---
    static getFareBreakdown(params: PricingParams): FareBreakdown {
        const { distanceKm, durationMin, serviceType, waitingTimeMin = 0, routeAdjustmentKm = 0 } = params;
        const rules = PRICING_RULES[serviceType] || PRICING_RULES['drive'];

        const base = rules.base + (distanceKm * rules.perKm) + (durationMin * rules.perMin);
        const reroute = routeAdjustmentKm * rules.perKm;
        const wait = waitingTimeMin * 1; // 1 MT/min

        return {
            basePrice: base,
            routeAdjustment: reroute,
            waitingCost: wait,
            total: base + reroute + wait
        };
    }

    // --- Bloco 7.5: Cálculo de Impacto de Paragens Dinâmicas ---
    static calculateStopImpact(params: {
        serviceType: string;
        originalDistanceKm: number;
        newDistanceKm: number;
        originalDurationMin: number;
        newDurationMin: number;
    }): { extraCost: number; deltaDistance: number; deltaTime: number } {
        const rules = PRICING_RULES[params.serviceType] || PRICING_RULES['drive'];

        const deltaDistance = Math.max(0, params.newDistanceKm - params.originalDistanceKm);
        const deltaTime = Math.max(0, params.newDurationMin - params.originalDurationMin);

        const baseStopFee = 10; // Taxa de conveniência por paragem
        const distanceCost = deltaDistance * rules.perKm;
        const timeCost = deltaTime * rules.perMin;

        // Fórmula: Base + (Adicional de Distância) + (Adicional de Tempo)
        let extraCost = baseStopFee + distanceCost + timeCost;

        // Arredondamento para os 5 MT mais próximos
        extraCost = Math.ceil(extraCost / 5) * 5;

        return {
            extraCost,
            deltaDistance,
            deltaTime
        };
    }

    // --- 2. Cálculo Avançado de Comissão (Escada -3% após bater meta · 13% Piloto / 15% Oficial) ---
    static calculateCommissionRate(params: Omit<CommissionParams, 'tripPrice'>): {
        rate: number;
        ratePct: number;
        mode: CommissionMode;
        modeLabel: string;
        tierReached: number;
        discountPct: number;
    } {
        const {
            driverRating,
            tripsToday,
            isFleetDriver,
            cancelRate,
            serviceType = 'drive',
            goalConfig = null,
            mode = ELIFT_COMMISSION_MODE,
        } = params;
        const tier = ELIFT_COMMISSION_TIERS[mode];

        const baseRatePct = Math.round((isFleetDriver ? tier.fleetRate : tier.baseRate) * 100);
        const minFloorPct = Math.round(tier.minRate * 100);
        const maxCeilPct = Math.round(tier.maxRate * 100);

        const stepped = computeSteppedDailyCommission({
            tripsToday,
            baseRatePct,
            minFloorPct,
            serviceType,
            config: goalConfig,
        });

        let finalPct = stepped.effectiveRatePct;
        // Protecção de qualidade de serviço
        if (driverRating < 4.5) finalPct += Math.round(tier.lowRatingPenalty * 100);
        if (cancelRate > 10) finalPct += Math.round(tier.highCancelPenalty * 100);

        finalPct = Math.max(minFloorPct, Math.min(maxCeilPct, finalPct));

        return {
            rate: finalPct / 100,
            ratePct: finalPct,
            mode,
            modeLabel: stepped.tierReached > 0 ? `Meta ${stepped.tierReached} (-${stepped.discountPct}%)` : tier.label,
            tierReached: stepped.tierReached,
            discountPct: stepped.discountPct,
        };
    }

    // Returns the AMOUNT the platform takes (The Commission)
    static calculateCommission(params: CommissionParams): number {
        const { rate } = EliftIntelligence.calculateCommissionRate(params);
        return Math.round(params.tripPrice * rate);
    }

    // --- 4. Cálculo de Divisão (Split) de Frotas ---
    static calculateSplit(params: FleetSplitParams): SplitResult {
        const { tripPrice, platformCommission, fleetType, ownerCommissionRate } = params;

        const platformTake = platformCommission;
        let fleetTake = 0;
        let driverTake = 0;

        if (fleetType === 'CORPORATE') {
            // Corporate Model (Bipartite): 
            // eLift takes commission, Fleet takes EVERYTHING ELSE.
            // Driver is paid fixed salary outside.
            fleetTake = tripPrice - platformTake;
            driverTake = 0;
        } else {
            // Individual Model (Tripartite):
            // eLift takes commission, Fleet takes its %, Driver takes the rest.
            fleetTake = Math.round(tripPrice * (ownerCommissionRate / 100));
            driverTake = tripPrice - platformTake - fleetTake;

            // Safety: ensure driverTake isn't negative (unlikely but safe)
            if (driverTake < 0) driverTake = 0;
        }

        return {
            platformTake,
            fleetTake,
            driverTake
        };
    }

    // --- 5. Matching Inteligente (Simulation) ---
    // Returns a score for a driver. Higher is better.
    static scoreDriverForMatch(driver: { lat: number; lng: number; rating?: number | null }, pickupLat: number, pickupLng: number): number {
        let score = 100;

        // Proximity (The most important)
        const distance = Math.sqrt(
            Math.pow(driver.lat - pickupLat, 2) + Math.pow(driver.lng - pickupLng, 2)
        );
        score -= distance * 1000; // Penalize distance heavily

        // History / Rating
        if (driver.rating) score += (driver.rating - 4.0) * 20; // Bonus for high rating

        // Vehicle Type would be filtered before scoring

        return score;
    }

    static getDriverProactiveInsight(context: {
        isOnline?: boolean;
        tripsToday?: number;
        earningsToday?: number;
        documentStatus?: string;
        openRequestsCount?: number;
        rating?: number | null;
        now?: Date;
    }): { label: string; tone: 'accent' | 'warning' | 'neutral' } {
        const now = context.now ?? new Date();
        const hour = now.getHours();
        const isRushHour = (hour >= 7 && hour <= 9) || (hour >= 16 && hour <= 18);
        const isNight = hour >= 22 || hour <= 4;

        if (context.documentStatus && context.documentStatus !== 'APPROVED') {
            return {
                label: 'IA eLift: Complete os documentos na aba Conta para validação completa',
                tone: 'warning',
            };
        }
        if ((context.openRequestsCount ?? 0) > 0) {
            return {
                label: `IA eLift: ${context.openRequestsCount} ${context.openRequestsCount === 1 ? 'pedido aberto' : 'pedidos abertos'} na rede agora`,
                tone: 'accent',
            };
        }
        if (isRushHour) {
            return {
                label: 'IA eLift: Hora de ponta activa (+20% tarifa dinâmica nas zonas centrais)',
                tone: 'accent',
            };
        }
        if (isNight) {
            return {
                label: 'IA eLift: Tarifa nocturna (+30%) activa · priorize locais iluminados',
                tone: 'accent',
            };
        }
        if ((context.tripsToday ?? 0) > 0) {
            return {
                label: `IA eLift: ${context.tripsToday} viagens hoje (${(context.earningsToday ?? 0).toLocaleString('pt-MZ')} MT)`,
                tone: 'neutral',
            };
        }
        return {
            label: 'IA eLift: Zonas quentes agora · Baixa, Polana, Xiquelene e Aeroporto',
            tone: 'neutral',
        };
    }

    // --- 5. Análise de Performance & Assistente Contextual ---
    static processAssistantMessage(
        message: string,
        context: {
            userRole: 'passenger' | 'driver' | 'fleet';
            tripStatus: string;
            userId?: string;
            stats?: Record<string, unknown>;
            tripDetails?: Record<string, unknown> | null;
        }
    ): { text: string; action?: string } {
        const msg = message.toLowerCase();

        // --- PASSENGER CONTEXT ---
        if (context.userRole === 'passenger') {
            if (msg.includes('cancel') || msg.includes('cancelar')) {
                return { text: "Você pode cancelar a viagem a qualquer momento. Se o motorista já estiver a caminho, uma taxa de cancelamento poderá ser aplicada. Deseja prosseguir?" };
            }
            if (msg.includes('preço') || msg.includes('price') || msg.includes('valor') || msg.includes('negocia')) {
                return { text: "Na eLift não existe negociação manual: o Lift Intelligence calcula um valor justo e transparente antes de confirmar, com base em distância, tempo, categoria e horário (respeitando tarifas mínimas para viagens curtas)." };
            }
            if (msg.includes('carga') || msg.includes('bagag') || msg.includes('rancho') || msg.includes('compra')) {
                return { text: "Compras normais de supermercado (rancho) e malas que caibam na bagageira não têm taxa extra no Lift Drive. Para móveis, electrodomésticos ou grandes volumes, escolha a categoria Lift Carga." };
            }
            if (msg.includes('passageiro') || msg.includes('pessoa') || msg.includes('paragem')) {
                return { text: "Não cobramos taxa por pessoa: pode viajar acompanhado respeitando a lotação do carro. Se precisar de recolher ou deixar alguém noutro ponto, use 'Adicionar Paragem' na app." };
            }
            if (msg.includes('ola') || msg.includes('olá') || msg.includes('oi')) {
                return { text: "Olá! Sou a Assistente eLift. Como posso ajudar com a sua viagem hoje?" };
            }
            if (msg.includes('objeto') || msg.includes('perde') || msg.includes('esqueci')) {
                return { text: "Lamento ouvir isso. Por favor, vá ao menu Histórico, selecione a viagem e use a opção 'Reportar Objeto Perdido' para contactarmos o motorista." };
            }
        }

        // --- DRIVER CONTEXT ---
        if (context.userRole === 'driver') {
            const stats = context.stats ?? {};
            const earningsToday = Number(stats.todayEarnings || 0);
            const weekEarnings = Number(stats.weekEarnings || 0);
            const tripsToday = Number(stats.todayTrips || 0);
            const totalTrips = Number(stats.totalTrips || 0);
            const walletBalance = typeof stats.walletBalance === 'number' ? stats.walletBalance : 0;
            const rating = typeof stats.rating === 'number' ? stats.rating : 5.0;
            const acceptanceRate = typeof stats.acceptanceRate === 'number' ? stats.acceptanceRate : 100;
            const isFleetDriver = stats.fleetType === 'CORPORATE' || Boolean(stats.fleetId);
            const openRequestsCount = Number(stats.openRequestsCount || 0);
            const docStatus = String(stats.documentStatus || 'INCOMPLETE');

            if (msg.includes('ola') || msg.includes('olá') || msg.includes('oi') || msg.includes('bom dia') || msg.includes('boa tarde') || msg.includes('boa noite')) {
                return {
                    text: `Olá! Hoje soma ${tripsToday} viagens (${earningsToday.toLocaleString('pt-MZ')} MT) e o seu saldo é ${walletBalance.toLocaleString('pt-MZ')} MT. Pergunte sobre ganhos, comissão, procura ou documentos.`
                };
            }
            if (msg.includes('ganho') || msg.includes('faturei') || msg.includes('rendimento') || msg.includes('resumo') || msg.includes('hoje')) {
                return {
                    text: `Resumo real de hoje: ${tripsToday} viagens concluídas, ${earningsToday.toLocaleString('pt-MZ')} MT hoje e ${weekEarnings.toLocaleString('pt-MZ')} MT nos últimos 7 dias (total na conta: ${totalTrips} viagens).`
                };
            }
            if (msg.includes('carteira') || msg.includes('saldo')) {
                return {
                    text: `O saldo actual da sua carteira de motorista é ${walletBalance.toLocaleString('pt-MZ')} MT. Viagens em dinheiro são recebidas directamente do passageiro no fim do percurso.`
                };
            }
            if (msg.includes('comissão') || msg.includes('comissao') || msg.includes('taxa')) {
                const { ratePct, modeLabel } = EliftIntelligence.calculateCommissionRate({
                    driverRating: rating,
                    tripsToday,
                    isFleetDriver,
                    cancelRate: Math.max(0, 100 - acceptanceRate),
                });
                return {
                    text: `Com base nos seus dados reais (${tripsToday} viagens hoje, avaliação ${rating.toFixed(1)}, ${isFleetDriver ? 'motorista de frota' : 'conta individual'}), a comissão actual da eLift é de ${ratePct}% (${modeLabel} · base 13% no piloto / 15% tarifa oficial). Ganhas mais quanto mais trabalhas: ao bater a meta do dia, a comissão desce -3% a cada novo patamar!`
                };
            }
            if (msg.includes('procura') || msg.includes('zona') || msg.includes('onde') || msg.includes('dica')) {
                const hour = new Date().getHours();
                const peakText = (hour >= 7 && hour <= 9) || (hour >= 16 && hour <= 18)
                    ? 'Está em hora de ponta (+20% automático na tarifa).'
                    : hour >= 22 || hour <= 4
                        ? 'Tarifa nocturna (+30%) activa.'
                        : 'Fluxo regular — priorize corredores com ligação rápida.';
                return {
                    text: `${peakText} Há ${openRequestsCount} ${openRequestsCount === 1 ? 'pedido aberto' : 'pedidos abertos'} no momento. Pontos estratégicos recomendados: Baixa, Av. Julius Nyerere (Polana/UEM), Aeroporto/Mavalane, Junta e Matola Sede/Novare.`
                };
            }
            if (msg.includes('conta') || msg.includes('doc') || msg.includes('viatura') || msg.includes('estado')) {
                const statusLabel = docStatus === 'APPROVED'
                    ? 'Aprovada'
                    : docStatus === 'PENDING'
                        ? 'Em revisão'
                        : docStatus === 'REJECTED'
                            ? 'Rejeitada (rever documentos)'
                            : 'Incompleta (falta carregar Carta/BI)';
                const vehicleText = stats.vehicleLabel ? `Viatura activa: ${stats.vehicleLabel}.` : 'Sem viatura configurada na aba Conta.';
                return {
                    text: `Estado da documentação: ${statusLabel}. ${vehicleText}`
                };
            }
            if (msg.includes('corrida') || msg.includes('viagem') || msg.includes('recolha') || msg.includes('destino')) {
                const trip = context.tripDetails;
                if (trip && trip.origin && trip.destination) {
                    return {
                        text: `Viagem activa (${context.tripStatus}): recolha em "${trip.origin}" e destino "${trip.destination}". Valor estimado: ${Number(trip.price || 0).toLocaleString('pt-MZ')} MT (${trip.distance || '—'}).`
                    };
                }
                return { text: 'Não há viagem activa neste momento. Fique online na aba Início para receber pedidos sequenciais.' };
            }
            if (msg.includes('cancel') || msg.includes('espera')) {
                return { text: "Após confirmar chegada no ponto de recolha, os primeiros 2 minutos de espera são gratuitos. Depois disso conta 1 MT/min. Evite cancelar sem motivo para proteger a sua taxa de aceitação." };
            }
            return {
                text: `Posso ajudar com dados reais da sua conta: pergunte por "resumo de hoje", "comissão e carteira", "onde há procura" ou "estado da conta".`
            };
        }

        return { text: "Desculpe, ainda estou aprendendo. Pode reformular a sua questão?" };
    }

    // --- 6. Mensagens Rápidas Inteligentes ---
    static getQuickMessages(status: string, role: 'passenger' | 'driver'): string[] {
        if (role === 'driver') {
            switch (status) {
                case 'ACCEPTED': return ["Estou a caminho!", "Chego em 5 minutos.", "Trânsito intenso, um pouco de atraso.", "Já estou quase aí."];
                case 'ARRIVED': return ["Já estou no local.", "Estou parado em frente.", "Onde você está?", "Ligue o pisca-alerta se me vir."];
                case 'IN_PROGRESS': return ["Iniciando a viagem.", "O destino está correto?", "Vou seguir pelo GPS.", "Posso ligar o AC?"];
                default: return ["Olá!", "Ok, obrigado.", "Entendido."];
            }
        } else {
            switch (status) {
                case 'ACCEPTED': return ["Estou à espera!", "Pode vir.", "Qual é a cor do carro?", "Estou em frente ao prédio."];
                case 'ARRIVED': return ["Estou a sair agora.", "Desço em 1 minuto.", "Já te vi!", "Pode esperar um pouco?"];
                case 'IN_PROGRESS': return ["Pode ir mais rápido?", "Obrigado pela viagem.", "Pode mudar a música?", "Tudo bem."];
                default: return ["Olá!", "Ok, obrigado.", "Entendido."];
            }
        }
    }

    // --- Bloco 7.4: Anti-Abuso & Validação Geográfica ---

    static validateArrivedStatus(driverLat: number, driverLng: number, targetLat: number, targetLng: number, speedKmh: number): { valid: boolean; reason?: string } {
        // GPS Distance (Approximate Haversine)
        const R = 6371e3; // metres
        const φ1 = driverLat * Math.PI / 180;
        const φ2 = targetLat * Math.PI / 180;
        const Δφ = (targetLat - driverLat) * Math.PI / 180;
        const Δλ = (targetLng - driverLng) * Math.PI / 180;

        const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
            Math.cos(φ1) * Math.cos(φ2) *
            Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        const distance = R * c; // in metres

        if (distance > 60) { // 60m buffer (slightly more than 50m for GPS jitter)
            return { valid: false, reason: "Você ainda não chegou ao ponto de recolha." };
        }

        if (speedKmh > 10) { // Should be almost stopped
            return { valid: false, reason: "Por favor, pare o veículo para marcar chegada." };
        }

        return { valid: true };
    }

    static generateSecurityPin(): string {
        return Math.floor(1000 + Math.random() * 9000).toString();
    }

    static deriveTripSecurityPin(tripId?: string | null, persistedPin?: unknown): string {
        if (typeof persistedPin === 'string' && /^\d{4}$/.test(persistedPin.trim())) {
            return persistedPin.trim();
        }
        const raw = typeof tripId === 'string' ? tripId.trim() : '';
        if (!raw) {
            return EliftIntelligence.generateSecurityPin();
        }
        let hash = 2166136261;
        for (let i = 0; i < raw.length; i++) {
            hash ^= raw.charCodeAt(i);
            hash = Math.imul(hash, 16777619);
        }
        const pin = 1000 + ((hash >>> 0) % 9000);
        return String(pin);
    }

    static shouldEnforcePin(isCriticalZone: boolean, isNight: boolean): boolean {
        return isCriticalZone || isNight;
    }

    // Heurística para botão "Estou no Lift"
    static shouldAskForOnboardConfirmation(passengerLoc: { lat: number, lng: number }, driverLoc: { lat: number, lng: number }): boolean {
        const dist = Math.sqrt(Math.pow(passengerLoc.lat - driverLoc.lat, 2) + Math.pow(passengerLoc.lng - driverLoc.lng, 2));
        return dist > 0.0005; // ~50m apart in lat/lng units (simplified)
    }

    /**
     * Calcula o prazo limite da janela de avaliação da viagem.
     * Regra exibida ao utilizador: 2 horas após conclusão.
     * Extensão silenciosa nocturna (22:00 - 06:00 em Africa/Maputo, UTC+2):
     * viagens concluídas de madrugada permanecem avaliáveis até às 09:00 da manhã.
     */
    static computeTripRatingDeadline(completedAt: string | Date): { deadline: Date; isOvernightExtended: boolean } {
        const completedMs = completedAt instanceof Date ? completedAt.getTime() : Date.parse(completedAt);
        if (!Number.isFinite(completedMs)) {
            return { deadline: new Date(0), isOvernightExtended: false };
        }

        const twoHoursMs = completedMs + 2 * 60 * 60 * 1000;
        const MAPUTO_OFFSET_MS = 2 * 60 * 60 * 1000;
        const maputoDate = new Date(completedMs + MAPUTO_OFFSET_MS);
        const maputoHour = maputoDate.getUTCHours();

        let morningCutoffMs: number | null = null;
        if (maputoHour >= 22) {
            morningCutoffMs =
                Date.UTC(
                    maputoDate.getUTCFullYear(),
                    maputoDate.getUTCMonth(),
                    maputoDate.getUTCDate() + 1,
                    9,
                    0,
                    0,
                    0
                ) - MAPUTO_OFFSET_MS;
        } else if (maputoHour < 6) {
            morningCutoffMs =
                Date.UTC(
                    maputoDate.getUTCFullYear(),
                    maputoDate.getUTCMonth(),
                    maputoDate.getUTCDate(),
                    9,
                    0,
                    0,
                    0
                ) - MAPUTO_OFFSET_MS;
        }

        if (morningCutoffMs !== null && morningCutoffMs > twoHoursMs) {
            return { deadline: new Date(morningCutoffMs), isOvernightExtended: true };
        }
        return { deadline: new Date(twoHoursMs), isOvernightExtended: false };
    }

    static isTripRatingWindowOpen(completedAt?: string | Date | null, nowMs: number = Date.now()): boolean {
        if (!completedAt) return false;
        const { deadline } = EliftIntelligence.computeTripRatingDeadline(completedAt);
        return deadline.getTime() >= nowMs;
    }

    static formatUserRatingDisplay(
        rating?: number | null,
        ratingCount?: number | null,
        minReviewsForScore: number = 3
    ): { label: string; isNew: boolean; numericValue: number | null } {
        const numeric = typeof rating === 'number' && Number.isFinite(rating) && rating > 0 ? rating : null;
        const count = typeof ratingCount === 'number' && Number.isFinite(ratingCount) ? ratingCount : null;

        if (numeric === null || (count !== null && count < minReviewsForScore)) {
            return { label: 'Novo', isNew: true, numericValue: null };
        }

        return {
            label: numeric.toFixed(1),
            isNew: false,
            numericValue: Number(numeric.toFixed(2)),
        };
    }

    static getEditorialGreeting(now: Date = new Date()): string {
        const hour = now.getHours();
        if (hour >= 5 && hour < 12) return 'Bom dia';
        if (hour >= 12 && hour < 19) return 'Boa tarde';
        return 'Boa noite';
    }

    /**
     * Determina o título dinâmico acima dos inputs da Home:
     * - 1.ª abertura do dia no dispositivo -> "Para onde quer ir hoje?"
     * - Regressos/aberturas seguintes no mesmo dia -> "Para onde quer ir agora?"
     */
    static resolveDailyDestinationPrompt(
        lastVisitDateKey: string | null | undefined,
        now: Date = new Date()
    ): { prompt: 'Para onde quer ir hoje?' | 'Para onde quer ir agora?'; todayKey: string; isFirstVisitToday: boolean } {
        const yyyy = now.getFullYear();
        const mm = String(now.getMonth() + 1).padStart(2, '0');
        const dd = String(now.getDate()).padStart(2, '0');
        const todayKey = `${yyyy}-${mm}-${dd}`;
        const isFirstVisitToday = lastVisitDateKey !== todayKey;

        return {
            prompt: isFirstVisitToday ? 'Para onde quer ir hoje?' : 'Para onde quer ir agora?',
            todayKey,
            isFirstVisitToday,
        };
    }
}
