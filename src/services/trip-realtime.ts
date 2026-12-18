import type { TripStatus } from '../types/trip';

/** Terminal server events must never restore an ended trip into the active UI. */
export function isTerminalTripStatus(status: unknown): status is 'COMPLETED' | 'CANCELLED' {
    return status === 'COMPLETED' || status === 'CANCELLED';
}

const TRIP_STATUS_STAGE: Record<TripStatus, number> = {
    IDLE: 0,
    REQUESTING: 1,
    ACCEPTED: 2,
    ARRIVED: 3,
    IN_PROGRESS: 4,
    COMPLETED: 5,
    CANCELLED: 5,
};

/**
 * Accepts realtime/reconciliation updates whenever:
 * - the lifecycle stage genuinely advances (e.g. ARRIVED -> IN_PROGRESS or IN_PROGRESS -> COMPLETED),
 *   preventing dropped transitions when client/server versions drift; OR
 * - the server version is equal to or newer than our local version.
 */
export function shouldAcceptTripSyncUpdate(
    currentStatus: TripStatus,
    currentVersion: number,
    nextStatus: TripStatus,
    nextVersion: number
): boolean {
    const currentStage = TRIP_STATUS_STAGE[currentStatus] ?? 0;
    const nextStage = TRIP_STATUS_STAGE[nextStatus] ?? 0;
    if (nextStage > currentStage) {
        return true;
    }
    if (nextStage < currentStage) {
        return false;
    }
    return nextVersion >= currentVersion;
}
