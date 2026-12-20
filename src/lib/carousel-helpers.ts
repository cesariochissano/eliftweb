export function stepCarouselIndex(current: number, delta: 1 | -1, total: number): number {
    if (total <= 0) return 0;
    return (((current + delta) % total) + total) % total;
}

export function resolveHorizontalSwipeDelta(
    startX: number,
    startY: number,
    endX: number,
    endY: number,
    thresholdPx = 38
): 1 | -1 | 0 {
    const dx = endX - startX;
    const dy = endY - startY;
    if (Math.abs(dx) < thresholdPx) return 0;
    // Ignore vertical scrolls diagonalized slightly horizontally
    if (Math.abs(dy) > Math.abs(dx) * 0.85) return 0;
    return dx < 0 ? 1 : -1;
}
