-- Phase 1: enforce at most one active trip per passenger at the database boundary.
-- Run first in staging. This migration does not repair the broader trips RLS policies;
-- the current live audit found permissive policies and grants that still require a
-- separately reviewed access-control migration before production release.
BEGIN;

DO $preflight$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM public.trips
        WHERE status IN ('REQUESTING', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS')
        GROUP BY passenger_id
        HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION USING
            ERRCODE = '23505',
            MESSAGE = 'Cannot add one-active-trip guard: duplicate active trips exist',
            DETAIL = 'Review active trips grouped by passenger_id and resolve duplicates explicitly before retrying.';
    END IF;
END;
$preflight$;

CREATE UNIQUE INDEX IF NOT EXISTS trips_one_active_per_passenger_uq
    ON public.trips (passenger_id)
    WHERE status IN ('REQUESTING', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS');

COMMIT;
