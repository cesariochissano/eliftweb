export type PermissionCapability = 'geolocation' | 'notifications' | 'camera';
export type PermissionUiStatus = 'granted' | 'prompt' | 'denied' | 'unsupported';
export type MobilePlatform = 'android' | 'ios' | 'desktop';

export const NOTIFICATIONS_PREF_KEY = 'settings_notifications';
export const PERMISSION_ONBOARDING_DISMISS_KEY = 'elift_permission_onboarding_dismissed_at_v2';
const PERMISSION_ONBOARDING_COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000;

export function detectMobilePlatform(userAgent?: string): MobilePlatform {
    const ua = (userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '')).toLowerCase();
    if (/iphone|ipad|ipod/.test(ua)) return 'ios';
    if (/android/.test(ua)) return 'android';
    return 'desktop';
}

export function getNotificationsPermissionStatus(): PermissionUiStatus {
    if (typeof window === 'undefined' || !('Notification' in window)) {
        return 'unsupported';
    }
    const perm = window.Notification.permission;
    if (perm === 'granted') return 'granted';
    if (perm === 'denied') return 'denied';
    return 'prompt';
}

export function isNotificationsPreferenceEnabled(): boolean {
    if (typeof window === 'undefined') return true;
    try {
        return window.localStorage.getItem(NOTIFICATIONS_PREF_KEY) !== 'false';
    } catch {
        return true;
    }
}

export function setNotificationsPreferenceEnabled(enabled: boolean): void {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.setItem(NOTIFICATIONS_PREF_KEY, JSON.stringify(enabled));
    } catch {
        // Ignore private mode / storage quota issues
    }
}

export async function getGeolocationPermissionStatus(): Promise<PermissionUiStatus> {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
        return 'unsupported';
    }
    if (typeof navigator.permissions?.query !== 'function') {
        return 'prompt';
    }
    try {
        const res = await navigator.permissions.query({ name: 'geolocation' });
        if (res.state === 'granted' || res.state === 'denied' || res.state === 'prompt') {
            return res.state;
        }
    } catch {
        // Safari / legacy WebViews may reject permissions.query
    }
    return 'prompt';
}

export async function requestNotificationPermission(): Promise<PermissionUiStatus> {
    if (typeof window === 'undefined' || !('Notification' in window)) {
        return 'unsupported';
    }
    if (window.Notification.permission === 'granted') {
        return 'granted';
    }
    if (window.Notification.permission === 'denied') {
        return 'denied';
    }
    try {
        const result = await window.Notification.requestPermission();
        if (result === 'granted') return 'granted';
        if (result === 'denied') return 'denied';
        return 'prompt';
    } catch {
        return getNotificationsPermissionStatus();
    }
}

export function requestExactGeolocationFix(): Promise<{
    status: PermissionUiStatus;
    accuracy: number | null;
    error?: string;
}> {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
        return Promise.resolve({ status: 'unsupported', accuracy: null, error: 'Geolocalização não suportada.' });
    }

    return new Promise((resolve) => {
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                resolve({
                    status: 'granted',
                    accuracy: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null,
                });
            },
            (err) => {
                if (err.code === err.PERMISSION_DENIED) {
                    resolve({
                        status: 'denied',
                        accuracy: null,
                        error: 'Permissão de localização recusada no dispositivo.',
                    });
                    return;
                }
                resolve({
                    status: 'granted',
                    accuracy: null,
                    error: 'GPS indisponível no momento. Tente num espaço aberto.',
                });
            },
            {
                enableHighAccuracy: true,
                timeout: 12000,
                maximumAge: 0,
            }
        );
    });
}

export function getPermissionRecoveryInstructions(
    capability: PermissionCapability,
    platform: MobilePlatform = detectMobilePlatform()
): string {
    if (capability === 'geolocation') {
        if (platform === 'ios') {
            return 'No iPhone: Definições → Privacidade e Segurança → Serviços de Localização → Safari/eLift e active "Localização Exacta".';
        }
        if (platform === 'android') {
            return 'No Android: toque no ícone de informações/cadeado da app ou em Definições → Apps → eLift / Chrome → Permissões → Localização → "Permitir durante a utilização" com "Usar localização exacta".';
        }
        return 'Nas definições do navegador, permita o acesso à Localização para este site e tente novamente.';
    }

    if (capability === 'notifications') {
        if (platform === 'ios') {
            return 'No iPhone: instale a app no Ecrã Principal e active as Notificações em Definições → eLift → Notificações.';
        }
        if (platform === 'android') {
            return 'No Android: mantenha o ícone da eLift premido → Informações da app → Notificações → Permitir.';
        }
        return 'Nas definições do navegador, altere Notificações de Bloqueadas para Permitir.';
    }

    return 'Active a permissão de câmara nas definições do navegador ou da aplicação.';
}

export function isPermissionOnboardingCoolingDown(nowMs: number = Date.now()): boolean {
    if (typeof window === 'undefined') return false;
    try {
        const raw = window.localStorage.getItem(PERMISSION_ONBOARDING_DISMISS_KEY);
        if (!raw) return false;
        const ts = Number(raw);
        return Number.isFinite(ts) && nowMs - ts < PERMISSION_ONBOARDING_COOLDOWN_MS;
    } catch {
        return false;
    }
}

export function dismissPermissionOnboarding(nowMs: number = Date.now()): void {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.setItem(PERMISSION_ONBOARDING_DISMISS_KEY, String(nowMs));
    } catch {
        // Ignore storage errors
    }
}
