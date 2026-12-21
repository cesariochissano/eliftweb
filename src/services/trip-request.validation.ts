import { GeoService } from './geo.service.ts';

const SUPPORTED_SERVICES = new Set(['drive', 'txopela', 'bike', 'carga']);

export interface TripRequestValidationInput {
    origin: string;
    destination: string;
    price: number;
    distance: string;
    duration: string;
    serviceId: string;
    paymentMethod?: 'CASH' | 'WALLET';
    originLat?: number;
    originLng?: number;
    destLat?: number;
    destLng?: number;
    guestName?: string;
    guestPhone?: string;
    notes?: string;
}

export function parseTripMoney(raw: unknown): number {
    if (typeof raw === 'number') {
        return Number.isFinite(raw) ? raw : Number.NaN;
    }
    if (typeof raw !== 'string') {
        return Number.NaN;
    }

    const compact = raw.replace(/\s+/g, '').replace(/[^0-9.,-]/g, '');
    if (!compact) return Number.NaN;

    let normalized = compact;
    const hasComma = compact.includes(',');
    const hasDot = compact.includes('.');

    if (hasComma && hasDot) {
        // Use the last separator as decimal mark (e.g. 1,250.50 vs 1.250,50)
        if (compact.lastIndexOf(',') > compact.lastIndexOf('.')) {
            normalized = compact.replace(/\./g, '').replace(',', '.');
        } else {
            normalized = compact.replace(/,/g, '');
        }
    } else if (hasComma) {
        normalized = /,\d{3}$/.test(compact)
            ? compact.replace(/,/g, '')
            : compact.replace(',', '.');
    }

    const parsed = Number.parseFloat(normalized);
    return Number.isFinite(parsed) ? parsed : Number.NaN;
}

export function parseTripDistance(value: string): number | null {
    const match = /^\s*(\d+(?:\.\d+)?)\s*(?:km)?\s*$/i.exec(value);
    if (!match) return null;
    const distance = Number(match[1]);
    return Number.isFinite(distance) && distance > 0 ? distance : null;
}

export function parseTripDuration(value: string): number | null {
    const match = /^\s*(\d+)\s*(?:min)?\s*$/i.exec(value);
    if (!match) return null;
    const duration = Number(match[1]);
    return Number.isSafeInteger(duration) && duration > 0 ? duration : null;
}

export function normalizeGuestPhone(raw: string): string | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const digits = trimmed.replace(/\D/g, '');
    if (/^8[2-7]\d{7}$/.test(digits)) {
        return `+258${digits}`;
    }
    if (/^2588[2-7]\d{7}$/.test(digits)) {
        return `+${digits}`;
    }
    if (digits.length >= 8 && digits.length <= 15 && trimmed.startsWith('+')) {
        return `+${digits}`;
    }
    return null;
}

export function validateGuestRiderInput(input: {
    enabled: boolean;
    name: string;
    phone: string;
    notes?: string;
}): string | null {
    if (!input.enabled) return null;
    if (input.name.trim().length < 2) {
        return 'Indique o nome de quem vai viajar (mín. 2 caracteres).';
    }
    if (!normalizeGuestPhone(input.phone)) {
        return 'Indique um número de telemóvel válido para o passageiro (+258 8X XXX XXXX).';
    }
    if ((input.notes?.trim().length ?? 0) > 160) {
        return 'A nota de recolha não pode ultrapassar 160 caracteres.';
    }
    return null;
}

export function validateRouteSetupStep(input: {
    pickup: { lat: number; lng: number; address?: string } | null;
    destination: { lat: number; lng: number; address?: string } | null;
    guestRider?: { enabled: boolean; name: string; phone: string; notes?: string };
}): string | null {
    if (!input.pickup || !GeoService.isValidCoordinates(input.pickup.lat, input.pickup.lng)) {
        return 'Defina um local de partida válido.';
    }
    if (!input.destination || !GeoService.isValidCoordinates(input.destination.lat, input.destination.lng)) {
        return 'Seleccione o seu destino para continuar.';
    }
    if (input.guestRider) {
        return validateGuestRiderInput(input.guestRider);
    }
    return null;
}

export function validateTripRequest(input: TripRequestValidationInput): string | null {
    if (!input.origin?.trim() || !input.destination?.trim()) {
        return 'Seleccione a origem e o destino da viagem.';
    }

    if (
        !GeoService.isValidCoordinates(input.originLat, input.originLng)
        || !GeoService.isValidCoordinates(input.destLat, input.destLng)
    ) {
        return 'Não foi possível validar a localização. Seleccione novamente a origem e o destino.';
    }

    if (!Number.isFinite(input.price) || input.price <= 0) {
        return 'A tarifa calculada é inválida. Seleccione novamente o serviço.';
    }

    if (parseTripDistance(input.distance) === null || parseTripDuration(input.duration) === null) {
        return 'A distância ou duração da viagem é inválida. Seleccione novamente o destino.';
    }

    if (!SUPPORTED_SERVICES.has(input.serviceId)) {
        return 'O serviço seleccionado não está disponível.';
    }

    if (input.paymentMethod === 'WALLET') {
        return 'Pagamento pela carteira está temporariamente indisponível. Seleccione Dinheiro.';
    }

    if (input.paymentMethod !== undefined && input.paymentMethod !== 'CASH') {
        return 'O método de pagamento seleccionado não está disponível.';
    }

    const cleanGuestName = input.guestName?.trim() || '';
    const cleanGuestPhone = input.guestPhone?.trim() || '';
    const cleanNotes = input.notes?.trim() || '';

    if (cleanGuestName || cleanGuestPhone) {
        if (cleanGuestName.length < 2) {
            return 'Indique o nome de quem vai viajar (mín. 2 caracteres).';
        }
        if (!normalizeGuestPhone(cleanGuestPhone)) {
            return 'Indique um número de telemóvel válido para o passageiro (+258 8X XXX XXXX).';
        }
    }

    if (cleanNotes.length > 160) {
        return 'A nota de recolha não pode ultrapassar 160 caracteres.';
    }

    return null;
}
