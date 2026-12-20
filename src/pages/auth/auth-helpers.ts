const MZ_MOBILE_PREFIX_RE = /^8[2-7]\d{7}$/;

/** Extracts up to 9 local Mozambican digits, stripping an optional +258 prefix. */
export function normalizeMozPhoneDigits(raw: string): string {
    const digits = raw.replace(/\D/g, '');
    const withoutCountry =
        digits.startsWith('258') && digits.length > 9 ? digits.slice(3) : digits;
    return withoutCountry.slice(0, 9);
}

/** Formats local Mozambican mobile digits into readable "84 123 4567" groups. */
export function formatMozPhoneDisplay(raw: string): string {
    const digits = normalizeMozPhoneDigits(raw);
    if (digits.length <= 2) return digits;
    if (digits.length <= 5) return `${digits.slice(0, 2)} ${digits.slice(2)}`;
    return `${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5)}`;
}

/** Validates 9-digit Mozambican mobile numbers starting with 82-87. */
export function isValidMozPhoneDigits(raw: string): boolean {
    return MZ_MOBILE_PREFIX_RE.test(normalizeMozPhoneDigits(raw));
}

/** Maps common Supabase Auth English error messages into clear Portuguese copy. */
export function formatAuthErrorMessage(error: unknown, fallback: string): string {
    const raw =
        error instanceof Error
            ? error.message
            : typeof error === 'object' && error !== null && 'message' in error
              ? String((error as { message?: unknown }).message ?? '')
              : String(error ?? '');

    const msg = raw.trim();
    if (!msg) return fallback;

    const lower = msg.toLowerCase();
    if (lower.includes('invalid login credentials')) {
        return 'E-mail ou palavra-passe incorrectos. Verifique os seus dados e tente novamente.';
    }
    if (lower.includes('email not confirmed')) {
        return 'Confirme primeiro o seu endereço de e-mail através do link enviado para a sua caixa de entrada.';
    }
    if (lower.includes('user already registered') || lower.includes('already been registered')) {
        return 'Este e-mail já tem uma conta registada. Utilize o separador Entrar.';
    }
    if (lower.includes('password should be at least')) {
        return 'A palavra-passe deve ter pelo menos 6 caracteres.';
    }
    if (lower.includes('unable to validate email address') || lower.includes('invalid email')) {
        return 'Introduza um endereço de e-mail válido.';
    }
    if (lower.includes('for security purposes, you can only request this after')) {
        return 'Por segurança, aguarde alguns segundos antes de tentar novamente.';
    }
    if (lower.includes('failed to fetch') || lower.includes('network')) {
        return 'Sem ligação estável à Internet. Verifique a sua rede e tente novamente.';
    }
    if (/phone|sms|provider|unsupported/i.test(lower)) {
        return 'O envio de SMS está indisponível de momento. Entre com Google ou E-mail.';
    }

    return msg;
}

export const ELIFT_ONBOARDING_SEEN_KEY = 'elift_onboarding_seen_v1';

export function hasSeenWelcomeOnboarding(storage?: Pick<Storage, 'getItem'> | null): boolean {
    try {
        const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
        return target?.getItem(ELIFT_ONBOARDING_SEEN_KEY) === '1';
    } catch {
        return true;
    }
}

export function markWelcomeOnboardingSeen(storage?: Pick<Storage, 'setItem'> | null): void {
    try {
        const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
        target?.setItem(ELIFT_ONBOARDING_SEEN_KEY, '1');
    } catch {
        // Ignore restricted storage contexts.
    }
}
