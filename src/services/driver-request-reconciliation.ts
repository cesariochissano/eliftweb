export function reconcileDriverRequestIds(
    currentIds: readonly string[],
    availableIds: readonly string[],
    ignoredIds: ReadonlySet<string> = new Set()
): { removeIds: string[]; addIds: string[] } {
    const current = new Set(currentIds);
    const available = new Set(availableIds.filter((id) => !ignoredIds.has(id)));

    return {
        removeIds: [...current].filter((id) => !available.has(id)),
        addIds: [...available].filter((id) => !current.has(id))
    };
}
