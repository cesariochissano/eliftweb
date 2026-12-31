export type OnboardingDocStatus = 'MISSING' | 'PENDING' | 'APPROVED' | 'REJECTED';

export interface DriverOnboardingSnapshot {
    document_status?: string | null;
    license_url?: string | null;
    license_status?: string | null;
    license_back_url?: string | null;
    license_back_status?: string | null;
    id_card_url?: string | null;
    id_card_status?: string | null;
    id_card_back_url?: string | null;
    id_card_back_status?: string | null;
    vehicle_photo_url?: string | null;
    vehicle_photo_status?: string | null;
    vehicle_make?: string | null;
    vehicle_model?: string | null;
    vehicle_plate?: string | null;
    vehicle_color?: string | null;
}

export type HeaderBadgeTone = 'incomplete' | 'pending' | 'approved' | 'rejected';

export interface DriverOnboardingProgress {
    completedCount: number;
    totalCount: 4;
    missingItems: string[];
    licenseDone: boolean;
    idCardDone: boolean;
    vehicleDetailsDone: boolean;
    vehiclePhotoDone: boolean;
    licenseNeedsBack: boolean;
    idCardNeedsBack: boolean;
    isAllDocsSent: boolean;
    hasRejectedItem: boolean;
    isCompleteForReview: boolean;
    headerBadge: {
        label: 'INCOMPLETO' | 'EM ANÁLISE' | 'APROVADO' | 'REJEITADO';
        tone: HeaderBadgeTone;
    };
}

function cleanText(val: string | null | undefined): string {
    return typeof val === 'string' ? val.trim() : '';
}

function upperStatus(val: string | null | undefined): string {
    return cleanText(val).toUpperCase();
}

export function isPdfDocumentPath(path: string | null | undefined): boolean {
    const clean = cleanText(path).toLowerCase();
    if (!clean) return false;
    const withoutQuery = clean.split('?')[0].split('#')[0];
    return withoutQuery.endsWith('.pdf');
}

export function computeDriverOnboardingProgress(
    driver: DriverOnboardingSnapshot | null | undefined
): DriverOnboardingProgress {
    const d = driver ?? {};
    const globalStatus = upperStatus(d.document_status);

    const licUrl = cleanText(d.license_url);
    const licBackUrl = cleanText(d.license_back_url);
    const idUrl = cleanText(d.id_card_url);
    const idBackUrl = cleanText(d.id_card_back_url);
    const vehPhotoUrl = cleanText(d.vehicle_photo_url);

    const licIsPdf = isPdfDocumentPath(licUrl);
    const idIsPdf = isPdfDocumentPath(idUrl);

    const licStatus = upperStatus(d.license_status);
    const licBackStatus = upperStatus(d.license_back_status);
    const idStatus = upperStatus(d.id_card_status);
    const idBackStatus = upperStatus(d.id_card_back_status);
    const vehPhotoStatus = upperStatus(d.vehicle_photo_status);

    const missingItems: string[] = [];

    const licenseNeedsBack = Boolean(licUrl) && !licIsPdf && !licBackUrl;
    const idCardNeedsBack = Boolean(idUrl) && !idIsPdf && !idBackUrl;

    let licenseDone = false;
    if (!licUrl) {
        missingItems.push('Carta de Condução (frente e verso)');
    } else if (licenseNeedsBack) {
        missingItems.push('Verso da Carta de Condução');
    } else if (licStatus === 'REJECTED') {
        missingItems.push('Nova foto da Carta de Condução (frente)');
    } else if (!licIsPdf && licBackStatus === 'REJECTED') {
        missingItems.push('Nova foto do verso da Carta');
    } else {
        licenseDone = true;
    }

    let idCardDone = false;
    if (!idUrl) {
        missingItems.push('BI (frente e verso)');
    } else if (idCardNeedsBack) {
        missingItems.push('Verso do BI');
    } else if (idStatus === 'REJECTED') {
        missingItems.push('Nova foto do BI (frente)');
    } else if (!idIsPdf && idBackStatus === 'REJECTED') {
        missingItems.push('Nova foto do verso do BI');
    } else {
        idCardDone = true;
    }

    const vehicleDetailsDone = Boolean(
        cleanText(d.vehicle_make) &&
            cleanText(d.vehicle_model) &&
            cleanText(d.vehicle_plate) &&
            cleanText(d.vehicle_color)
    );
    if (!vehicleDetailsDone) {
        missingItems.push('Dados da Viatura');
    }

    let vehiclePhotoDone = false;
    if (!vehPhotoUrl) {
        missingItems.push('Foto da Viatura');
    } else if (vehPhotoStatus === 'REJECTED') {
        missingItems.push('Nova foto da Viatura');
    } else {
        vehiclePhotoDone = true;
    }

    const hasRejectedItem =
        globalStatus === 'REJECTED' ||
        licStatus === 'REJECTED' ||
        (!licIsPdf && licBackStatus === 'REJECTED') ||
        idStatus === 'REJECTED' ||
        (!idIsPdf && idBackStatus === 'REJECTED') ||
        vehPhotoStatus === 'REJECTED';

    const completedCount =
        (licenseDone ? 1 : 0) +
        (idCardDone ? 1 : 0) +
        (vehicleDetailsDone ? 1 : 0) +
        (vehiclePhotoDone ? 1 : 0);

    const isAllDocsSent =
        Boolean(licUrl) &&
        (licIsPdf || Boolean(licBackUrl)) &&
        Boolean(idUrl) &&
        (idIsPdf || Boolean(idBackUrl)) &&
        Boolean(vehPhotoUrl);

    const isCompleteForReview = isAllDocsSent && !hasRejectedItem;

    let headerBadge: DriverOnboardingProgress['headerBadge'];
    if (globalStatus === 'APPROVED') {
        headerBadge = { label: 'APROVADO', tone: 'approved' };
    } else if (hasRejectedItem) {
        headerBadge = { label: 'REJEITADO', tone: 'rejected' };
    } else if (isAllDocsSent) {
        headerBadge = { label: 'EM ANÁLISE', tone: 'pending' };
    } else {
        headerBadge = { label: 'INCOMPLETO', tone: 'incomplete' };
    }

    return {
        completedCount,
        totalCount: 4,
        missingItems,
        licenseDone,
        idCardDone,
        vehicleDetailsDone,
        vehiclePhotoDone,
        licenseNeedsBack,
        idCardNeedsBack,
        isAllDocsSent,
        hasRejectedItem,
        isCompleteForReview,
        headerBadge,
    };
}

export function normalizeMozambiquePhoneForWhatsApp(phone: string | null | undefined): string | null {
    const digits = cleanText(phone).replace(/\D/g, '');
    if (digits.length < 8) return null;
    if (digits.startsWith('258') && digits.length >= 11) {
        return digits;
    }
    if (digits.startsWith('00258') && digits.length >= 13) {
        return digits.slice(2);
    }
    if (digits.length === 9 && /^[89]/.test(digits)) {
        return `258${digits}`;
    }
    return digits;
}

export function buildDriverNudgeMessage(firstName: string | null | undefined, missingItems: string[]): string {
    const name = cleanText(firstName) || 'Motorista';
    const items = missingItems.filter((item) => cleanText(item).length > 0);
    if (items.length === 0) {
        return `Olá ${name}! A equipa eLift está a acompanhar o teu cadastro.`;
    }
    if (items.length === 1) {
        return `Olá ${name}! Falta muito pouco para activares a tua conta na eLift: envia ${items[0]} em Documentos & Viatura para concluirmos a análise (até 24h úteis).`;
    }
    return `Olá ${name}! Para concluirmos a validação da tua conta na eLift (até 24h úteis), falta enviar: ${items.join(', ')}.`;
}

export function buildWhatsAppNudgeUrl(
    phone: string | null | undefined,
    firstName: string | null | undefined,
    missingItems: string[]
): string | null {
    const waPhone = normalizeMozambiquePhoneForWhatsApp(phone);
    if (!waPhone) return null;
    const text = buildDriverNudgeMessage(firstName, missingItems);
    return `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`;
}

export function buildWhatsAppSimpleUrl(phone: string | null | undefined, message?: string): string | null {
    const waPhone = normalizeMozambiquePhoneForWhatsApp(phone);
    if (!waPhone) return null;
    if (!message || !message.trim()) {
        return `https://wa.me/${waPhone}`;
    }
    return `https://wa.me/${waPhone}?text=${encodeURIComponent(message.trim())}`;
}

export function getApprovedBackSideMissingItems(
    driver: DriverOnboardingSnapshot | null | undefined
): string[] {
    const d = driver ?? {};
    const licUrl = cleanText(d.license_url);
    const licBackUrl = cleanText(d.license_back_url);
    const idUrl = cleanText(d.id_card_url);
    const idBackUrl = cleanText(d.id_card_back_url);

    const missing: string[] = [];
    if (licUrl && !isPdfDocumentPath(licUrl) && !licBackUrl) {
        missing.push('Verso da Carta de Condução');
    }
    if (idUrl && !isPdfDocumentPath(idUrl) && !idBackUrl) {
        missing.push('Verso do BI');
    }
    return missing;
}

export function buildApprovedBackSideMessage(
    firstName: string | null | undefined,
    missingBackItems: string[]
): string {
    const name = cleanText(firstName) || 'Motorista';
    const items = missingBackItems.filter((item) => cleanText(item).length > 0);
    if (items.length === 0) {
        return `Olá ${name}! A tua conta na eLift continua activa e aprovada.`;
    }
    return `Olá ${name}! A tua conta na eLift continua activa e aprovada — sem qualquer bloqueio. Melhorámos o envio de documentos para incluir frente e verso: quando tiveres um minuto, envia por favor ${items.join(' e ')} em Documentos & Viatura. Obrigado!`;
}

export function buildApprovedBackSideWhatsAppUrl(
    phone: string | null | undefined,
    firstName: string | null | undefined,
    missingBackItems: string[]
): string | null {
    const waPhone = normalizeMozambiquePhoneForWhatsApp(phone);
    if (!waPhone || missingBackItems.length === 0) return null;
    const text = buildApprovedBackSideMessage(firstName, missingBackItems);
    return `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`;
}

export function isInAppBrowser(userAgent: string | null | undefined): boolean {
    const ua = cleanText(userAgent);
    if (!ua) return false;
    return /(FBAN|FBAV|FB_IAB|FBIOS|Instagram|WhatsApp|BytedanceWebview|TikTok|musical_ly|Line\/)/i.test(ua);
}
