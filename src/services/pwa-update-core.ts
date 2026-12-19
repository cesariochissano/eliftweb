export interface PwaUpdateSafetyInput {
    visibilityState?: string;
    tripStatus?: string | null;
    offlineQueueLength?: number;
    activeElementTag?: string | null;
}

const INTERACTIVE_INPUT_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/**
 * Determines when an already-downloaded Service Worker update can reload the PWA
 * safely without interrupting an active ride, pending offline sync, or typing.
 */
export function isSafeToApplyPwaUpdate({
    visibilityState,
    tripStatus,
    offlineQueueLength = 0,
    activeElementTag,
}: PwaUpdateSafetyInput): boolean {
    if ((tripStatus && tripStatus !== 'IDLE') || offlineQueueLength > 0) {
        return false;
    }

    const normalizedTag = activeElementTag?.toUpperCase() ?? '';
    if (INTERACTIVE_INPUT_TAGS.has(normalizedTag)) {
        return false;
    }

    return visibilityState === 'visible' || visibilityState === 'hidden' || !visibilityState;
}
