-- Phase 4: Hardening RLS, Despacho Sequencial com Heartbeat, Locais Guardados e Fechamento do eLift Driver
-- Script idempotente para execução no Supabase SQL Editor (Project ref: iovbmppknhispxpzifby).
-- Inclui instruções de rollback no final.

BEGIN;

-- ============================================================================
-- 1. TABELA DRIVERS: colunas operacionais, veiculo, documentos e heartbeat
-- ============================================================================
ALTER TABLE public.drivers
    ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS is_online BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS last_seen TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS service_type TEXT NOT NULL DEFAULT 'drive',
    ADD COLUMN IF NOT EXISTS vehicle_make TEXT,
    ADD COLUMN IF NOT EXISTS vehicle_model TEXT,
    ADD COLUMN IF NOT EXISTS vehicle_plate TEXT,
    ADD COLUMN IF NOT EXISTS vehicle_color TEXT,
    ADD COLUMN IF NOT EXISTS vehicle_photo_url TEXT,
    ADD COLUMN IF NOT EXISTS license_url TEXT,
    ADD COLUMN IF NOT EXISTS id_card_url TEXT,
    ADD COLUMN IF NOT EXISTS document_status TEXT NOT NULL DEFAULT 'PENDING',
    ADD COLUMN IF NOT EXISTS total_trips INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS rating NUMERIC(3, 2);

-- Garantir colunas sequenciais em trips caso a Fase 3 ainda nao tenha corrido
ALTER TABLE public.trips
    ADD COLUMN IF NOT EXISTS offered_driver_id UUID REFERENCES public.drivers(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS offer_expires_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS rejected_driver_ids UUID[] NOT NULL DEFAULT '{}'::uuid[];

CREATE INDEX IF NOT EXISTS drivers_online_last_seen_idx
    ON public.drivers (is_online, last_seen DESC)
    WHERE is_online = true;

CREATE INDEX IF NOT EXISTS trips_offered_driver_id_idx
    ON public.trips (offered_driver_id);

CREATE INDEX IF NOT EXISTS trips_active_offer_idx
    ON public.trips (offered_driver_id, offer_expires_at)
    WHERE status = 'REQUESTING' AND offered_driver_id IS NOT NULL;

-- ============================================================================
-- 2. RLS EM DRIVERS: auto-gestao pelo motorista + leitura de online
-- ============================================================================
ALTER TABLE public.drivers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Drivers: Authenticated view online or assigned" ON public.drivers;
CREATE POLICY "Drivers: Authenticated view online or assigned" ON public.drivers
    FOR SELECT TO authenticated
    USING (
        id = (SELECT auth.uid())
        OR is_online = true
        OR id IN (SELECT driver_id FROM public.trips WHERE passenger_id = (SELECT auth.uid()))
        OR fleet_id IN (SELECT id FROM public.fleets WHERE owner_id = (SELECT auth.uid()))
    );

DROP POLICY IF EXISTS "Drivers: Self insert own driver row" ON public.drivers;
CREATE POLICY "Drivers: Self insert own driver row" ON public.drivers
    FOR INSERT TO authenticated
    WITH CHECK (id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Drivers: Self update own driver row" ON public.drivers;
CREATE POLICY "Drivers: Self update own driver row" ON public.drivers
    FOR UPDATE TO authenticated
    USING (id = (SELECT auth.uid()))
    WITH CHECK (id = (SELECT auth.uid()));

-- ============================================================================
-- 3. RLS EM TRIPS: permitir oferta REQUESTING + aceite atomico + proprio driver
-- ============================================================================
ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Trips: Passengers view own trips" ON public.trips;
DROP POLICY IF EXISTS "Trips: Passengers manage own trips" ON public.trips;
CREATE POLICY "Trips: Passengers manage own trips" ON public.trips
    FOR ALL TO authenticated
    USING (passenger_id = (SELECT auth.uid()))
    WITH CHECK (passenger_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Trips: Drivers view own trips" ON public.trips;
DROP POLICY IF EXISTS "Trips: Drivers view own or open offers" ON public.trips;
CREATE POLICY "Trips: Drivers view own or open offers" ON public.trips
    FOR SELECT TO authenticated
    USING (
        driver_id = (SELECT auth.uid())
        OR status = 'REQUESTING'
    );

DROP POLICY IF EXISTS "Trips: Drivers accept open or update own" ON public.trips;
CREATE POLICY "Trips: Drivers accept open or update own" ON public.trips
    FOR UPDATE TO authenticated
    USING (
        driver_id = (SELECT auth.uid())
        OR (status = 'REQUESTING' AND driver_id IS NULL)
    )
    WITH CHECK (
        driver_id = (SELECT auth.uid())
        OR (status = 'REQUESTING' AND driver_id IS NULL)
    );

-- ============================================================================
-- 4. TRIGGER SET_TRIP_FLEET_ID: preencher fleet_id no INSERT e no ACEITE
-- ============================================================================
CREATE OR REPLACE FUNCTION public.set_trip_fleet_id()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF NEW.driver_id IS NOT NULL THEN
        NEW.fleet_id := (SELECT fleet_id FROM public.drivers WHERE id = NEW.driver_id);
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_trip_create_set_fleet ON public.trips;
CREATE TRIGGER on_trip_create_set_fleet
    BEFORE INSERT OR UPDATE OF driver_id ON public.trips
    FOR EACH ROW EXECUTE FUNCTION public.set_trip_fleet_id();

-- ============================================================================
-- 5. SAVED_PLACES & DRIVER_WALLETS: politica UPDATE e init segura a 0 MT
-- ============================================================================
ALTER TABLE public.saved_places ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS saved_places_user_id_idx ON public.saved_places (user_id);

DROP POLICY IF EXISTS "Users can update own saved places" ON public.saved_places;
CREATE POLICY "Users can update own saved places" ON public.saved_places
    FOR UPDATE TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

ALTER TABLE public.driver_wallets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Drivers can view own wallet" ON public.driver_wallets;
CREATE POLICY "Drivers can view own wallet" ON public.driver_wallets
    FOR SELECT TO authenticated
    USING (driver_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Drivers can initialize own zero wallet" ON public.driver_wallets;
CREATE POLICY "Drivers can initialize own zero wallet" ON public.driver_wallets
    FOR INSERT TO authenticated
    WITH CHECK (driver_id = (SELECT auth.uid()) AND balance = 0);

DROP POLICY IF EXISTS "Vehicles: Drivers view assigned vehicles" ON public.vehicles;
CREATE POLICY "Vehicles: Drivers view assigned vehicles" ON public.vehicles
    FOR SELECT TO authenticated
    USING (
        id IN (
            SELECT vehicle_id
            FROM public.assignments
            WHERE driver_id = (SELECT auth.uid()) AND status = 'ACTIVE'
        )
    );

COMMIT;

NOTIFY pgrst, 'reload config';

-- ============================================================================
-- ROLLBACK REVERSIVEL (usar apenas se precisar desfazer a Fase 4)
-- ============================================================================
-- BEGIN;
-- DROP INDEX IF EXISTS public.drivers_online_last_seen_idx;
-- DROP INDEX IF EXISTS public.saved_places_user_id_idx;
-- DROP POLICY IF EXISTS "Drivers: Authenticated view online or assigned" ON public.drivers;
-- DROP POLICY IF EXISTS "Drivers: Self insert own driver row" ON public.drivers;
-- DROP POLICY IF EXISTS "Drivers: Self update own driver row" ON public.drivers;
-- DROP POLICY IF EXISTS "Trips: Passengers manage own trips" ON public.trips;
-- DROP POLICY IF EXISTS "Trips: Drivers view own or open offers" ON public.trips;
-- DROP POLICY IF EXISTS "Trips: Drivers accept open or update own" ON public.trips;
-- DROP POLICY IF EXISTS "Users can update own saved places" ON public.saved_places;
-- DROP POLICY IF EXISTS "Drivers can initialize own zero wallet" ON public.driver_wallets;
-- COMMIT;
