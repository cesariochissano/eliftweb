import { GeoService } from './geo.service.ts';

export interface TripLocation {
    lat: number;
    lng: number;
    address: string;
}

/** Build the default pickup from browser GPS so a visible "current location" has coordinates. */
export function currentPickupFromGps(
    latitude: number | null,
    longitude: number | null
): TripLocation | null {
    if (
        latitude === null
        || longitude === null
        || !GeoService.isValidCoordinates(latitude, longitude)
    ) {
        return null;
    }

    return {
        lat: latitude,
        lng: longitude,
        address: 'Sua localização atual'
    };
}
