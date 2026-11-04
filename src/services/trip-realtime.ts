/** Terminal server events must never restore an ended trip into the active UI. */
export function isTerminalTripStatus(status: unknown): status is 'COMPLETED' | 'CANCELLED' {
    return status === 'COMPLETED' || status === 'CANCELLED';
}
