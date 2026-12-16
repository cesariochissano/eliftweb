import { parseTripMoney } from './trip-request.validation.ts';

export interface DriverMetrics {
    tripsToday: number;
    earningsToday: number;
    weekEarnings: number;
    totalTrips: number;
    rating: number | null;
    acceptanceRate: number | null;
}

export interface DriverTripMetricRow {
    status?: string | null;
    price?: number | string | null;
    created_at?: string | null;
}

export function computeDriverMetricsFromTrips(params: {
    trips: readonly DriverTripMetricRow[];
    storedTotalTrips?: number | null;
    storedRating?: number | null;
    rejectedCount?: number;
    now?: Date;
}): DriverMetrics {
    const now = params.now ?? new Date();
    const dayStart = new Date(now);
    dayStart.setHours(0, 0, 0, 0);

    const weekStart = new Date(now);
    weekStart.setDate(weekStart.getDate() - 6);
    weekStart.setHours(0, 0, 0, 0);

    let tripsToday = 0;
    let earningsToday = 0;
    let weekEarnings = 0;
    let completedCount = 0;
    let cancelledByDriverOrAfterAccept = 0;

    for (const trip of params.trips) {
        const status = typeof trip.status === 'string' ? trip.status : '';
        if (status === 'COMPLETED') {
            completedCount += 1;
            const amount = parseTripMoney(trip.price);
            const safeAmount = Number.isFinite(amount) && amount > 0 ? amount : 0;
            const createdAt = trip.created_at ? new Date(trip.created_at) : null;
            if (createdAt && !Number.isNaN(createdAt.getTime())) {
                if (createdAt >= dayStart) {
                    tripsToday += 1;
                    earningsToday += safeAmount;
                }
                if (createdAt >= weekStart) {
                    weekEarnings += safeAmount;
                }
            }
        } else if (status === 'CANCELLED') {
            cancelledByDriverOrAfterAccept += 1;
        }
    }

    const totalFromDriver = typeof params.storedTotalTrips === 'number' && Number.isFinite(params.storedTotalTrips)
        ? Math.max(0, Math.round(params.storedTotalTrips))
        : 0;
    const totalTrips = Math.max(totalFromDriver, completedCount);

    const rating = typeof params.storedRating === 'number' && Number.isFinite(params.storedRating) && params.storedRating > 0
        ? Number(params.storedRating.toFixed(2))
        : null;

    const rejected = Math.max(0, params.rejectedCount ?? 0);
    const totalOffersSeen = completedCount + cancelledByDriverOrAfterAccept + rejected;
    const acceptanceRate = totalOffersSeen > 0
        ? Math.round(((completedCount + cancelledByDriverOrAfterAccept) / totalOffersSeen) * 100)
        : null;

    return {
        tripsToday,
        earningsToday: Math.round(earningsToday),
        weekEarnings: Math.round(weekEarnings),
        totalTrips,
        rating,
        acceptanceRate,
    };
}
