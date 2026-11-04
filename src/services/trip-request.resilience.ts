/**
 * Reuses an already active passenger trip and reconciles inserts whose response
 * may have been lost after the database committed them.
 */
export async function createOrRecoverActiveTrip<T>(
    getActiveTrip: () => Promise<T | null>,
    createTrip: () => Promise<T>
): Promise<{ trip: T; recovered: boolean }> {
    const activeTrip = await getActiveTrip();
    if (activeTrip) return { trip: activeTrip, recovered: true };

    try {
        return { trip: await createTrip(), recovered: false };
    } catch (creationError) {
        try {
            const recoveredTrip = await getActiveTrip();
            if (recoveredTrip) return { trip: recoveredTrip, recovered: true };
        } catch {
            // Preserve the original insert error; the UI will offer a safe retry.
        }
        throw creationError;
    }
}
