-- Phase 7: Maturacao Funcional Passageiro <-> Motorista (PIN real, Avaliacoes c/ Janela Inteligente, Promocoes, SOS e Suporte)
-- Script idempotente e reversivel para execucao no Supabase SQL Editor.

BEGIN;

-- ============================================================================
-- 1. FUNCAO AUXILIAR ADMIN (Idempotente)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_admin(user_uuid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = user_uuid
          AND p.role::text IN ('SERVICE_ADMIN', 'SUPER_ADMIN')
    );
$$;

-- ============================================================================
-- 2. COLUNAS ESSENCIAIS EM TRIPS E PROFILES
-- ============================================================================
ALTER TABLE public.trips ADD COLUMN IF NOT EXISTS security_pin TEXT;
ALTER TABLE public.trips ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS rating NUMERIC(3, 2);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS rating_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS emergency_contacts JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Preencher completed_at automaticamente ao concluir a viagem
CREATE OR REPLACE FUNCTION public.set_trip_completed_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.status = 'COMPLETED' AND (OLD.status IS DISTINCT FROM 'COMPLETED') AND NEW.completed_at IS NULL THEN
        NEW.completed_at := now();
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_trip_completed_timestamp ON public.trips;
CREATE TRIGGER on_trip_completed_timestamp
    BEFORE UPDATE ON public.trips
    FOR EACH ROW EXECUTE FUNCTION public.set_trip_completed_at();

UPDATE public.trips
SET completed_at = COALESCE(updated_at, created_at)
WHERE status = 'COMPLETED' AND completed_at IS NULL;

-- ============================================================================
-- 3. AVALIACOES REAIS (trip_ratings) + JANELA INTELIGENTE (2h / MADRUGADA 09:00)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_trip_rating_window_open(
    p_completed_at TIMESTAMPTZ,
    p_now TIMESTAMPTZ DEFAULT now()
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    v_local TIMESTAMP;
    v_hour INTEGER;
    v_morning_cutoff TIMESTAMPTZ;
    v_deadline TIMESTAMPTZ;
BEGIN
    IF p_completed_at IS NULL THEN
        RETURN FALSE;
    END IF;

    v_local := p_completed_at AT TIME ZONE 'Africa/Maputo';
    v_hour := EXTRACT(HOUR FROM v_local)::INTEGER;

    -- Regra padrao comunicada ao utilizador: 2 horas apos conclusao
    v_deadline := p_completed_at + interval '2 hours';

    -- Extensao silenciosa para corridas nocturnas/madrugada (22:00 - 06:00 hora Maputo):
    -- ex.: viagem concluida as 03:00 fica disponivel ate as 09:00 (+6h)
    IF v_hour >= 22 THEN
        v_morning_cutoff := ((date_trunc('day', v_local) + interval '1 day 9 hours') AT TIME ZONE 'Africa/Maputo');
        v_deadline := GREATEST(v_deadline, v_morning_cutoff);
    ELSIF v_hour < 6 THEN
        v_morning_cutoff := ((date_trunc('day', v_local) + interval '9 hours') AT TIME ZONE 'Africa/Maputo');
        v_deadline := GREATEST(v_deadline, v_morning_cutoff);
    END IF;

    RETURN p_now <= v_deadline;
END;
$$;

CREATE TABLE IF NOT EXISTS public.trip_ratings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
    rater_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    ratee_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    rater_role TEXT NOT NULL CHECK (rater_role IN ('PASSENGER', 'DRIVER')),
    stars SMALLINT NOT NULL CHECK (stars >= 1 AND stars <= 5),
    tags TEXT[] NOT NULL DEFAULT '{}'::text[],
    comment TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (trip_id, rater_id)
);

CREATE INDEX IF NOT EXISTS trip_ratings_ratee_idx ON public.trip_ratings (ratee_id);
CREATE INDEX IF NOT EXISTS trip_ratings_trip_idx ON public.trip_ratings (trip_id);

ALTER TABLE public.trip_ratings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Trip ratings: participants and admins can view" ON public.trip_ratings;
CREATE POLICY "Trip ratings: participants and admins can view" ON public.trip_ratings
    FOR SELECT TO authenticated
    USING (
        rater_id = (SELECT auth.uid())
        OR ratee_id = (SELECT auth.uid())
        OR public.is_admin((SELECT auth.uid()))
    );

DROP POLICY IF EXISTS "Trip ratings: participants can insert once within window" ON public.trip_ratings;
CREATE POLICY "Trip ratings: participants can insert once within window" ON public.trip_ratings
    FOR INSERT TO authenticated
    WITH CHECK (
        rater_id = (SELECT auth.uid())
        AND stars BETWEEN 1 AND 5
        AND EXISTS (
            SELECT 1
            FROM public.trips t
            WHERE t.id = trip_id
              AND t.status = 'COMPLETED'
              AND public.is_trip_rating_window_open(COALESCE(t.completed_at, t.updated_at, t.created_at), now())
              AND (
                  (rater_role = 'PASSENGER' AND t.passenger_id = (SELECT auth.uid()) AND t.driver_id = ratee_id)
                  OR
                  (rater_role = 'DRIVER' AND t.driver_id = (SELECT auth.uid()) AND t.passenger_id = ratee_id)
              )
        )
    );

CREATE OR REPLACE FUNCTION public.sync_rating_aggregates()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_avg NUMERIC(3, 2);
    v_count INTEGER;
BEGIN
    SELECT ROUND(AVG(stars)::numeric, 2), COUNT(*)::integer
    INTO v_avg, v_count
    FROM public.trip_ratings
    WHERE ratee_id = NEW.ratee_id;

    UPDATE public.profiles
    SET rating = v_avg,
        rating_count = v_count
    WHERE id = NEW.ratee_id;

    UPDATE public.drivers
    SET rating = v_avg
    WHERE id = NEW.ratee_id;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_trip_rating_sync_aggregates ON public.trip_ratings;
CREATE TRIGGER on_trip_rating_sync_aggregates
    AFTER INSERT OR UPDATE ON public.trip_ratings
    FOR EACH ROW EXECUTE FUNCTION public.sync_rating_aggregates();

-- ============================================================================
-- 4. RPC DE VERIFICACAO DO PIN AO INICIAR VIAGEM (ARRIVED -> IN_PROGRESS)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.verify_and_start_trip(
    p_trip_id UUID,
    p_pin TEXT,
    p_next_version INTEGER
)
RETURNS SETOF public.trips
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_trip public.trips%ROWTYPE;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Utilizador nao autenticado.';
    END IF;

    SELECT *
    INTO v_trip
    FROM public.trips
    WHERE id = p_trip_id
      AND driver_id = v_uid
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Viagem nao encontrada ou nao pertence a este motorista.';
    END IF;

    IF v_trip.status <> 'ARRIVED' THEN
        RAISE EXCEPTION 'A viagem precisa estar no estado ARRIVED antes de iniciar.';
    END IF;

    IF v_trip.security_pin IS NOT NULL AND length(trim(v_trip.security_pin)) = 4 THEN
        IF trim(coalesce(p_pin, '')) <> trim(v_trip.security_pin) THEN
            RAISE EXCEPTION 'Codigo PIN incorrecto. Confirme os 4 digitos com o passageiro.';
        END IF;
    END IF;

    RETURN QUERY
    UPDATE public.trips
    SET status = 'IN_PROGRESS',
        trip_version = GREATEST(coalesce(trip_version, 0) + 1, p_next_version),
        updated_at = now()
    WHERE id = p_trip_id
      AND driver_id = v_uid
      AND status = 'ARRIVED'
    RETURNING *;
END;
$$;

GRANT EXECUTE ON FUNCTION public.verify_and_start_trip(UUID, TEXT, INTEGER) TO authenticated;

-- ============================================================================
-- 5. PROMOCOES: RLS + CONSUMO ATOMICO EM user_promo_usage
-- ============================================================================
ALTER TABLE public.user_promo_usage ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "User promo usage: view own" ON public.user_promo_usage;
CREATE POLICY "User promo usage: view own" ON public.user_promo_usage
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()) OR public.is_admin((SELECT auth.uid())));

DROP POLICY IF EXISTS "User promo usage: insert own" ON public.user_promo_usage;
CREATE POLICY "User promo usage: insert own" ON public.user_promo_usage
    FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE UNIQUE INDEX IF NOT EXISTS user_promo_usage_trip_unique_idx
    ON public.user_promo_usage (promo_code_id, trip_id)
    WHERE trip_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.consume_promo_code_for_trip(
    p_promo_id UUID,
    p_trip_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_promo public.promo_codes%ROWTYPE;
    v_user_uses INTEGER;
    v_global_uses INTEGER;
BEGIN
    IF v_uid IS NULL OR p_promo_id IS NULL OR p_trip_id IS NULL THEN
        RETURN FALSE;
    END IF;

    SELECT * INTO v_promo
    FROM public.promo_codes
    WHERE id = p_promo_id
    FOR UPDATE;

    IF NOT FOUND OR NOT coalesce(v_promo.is_active, FALSE) THEN
        RETURN FALSE;
    END IF;

    IF v_promo.starts_at IS NOT NULL AND v_promo.starts_at > now() THEN
        RETURN FALSE;
    END IF;
    IF v_promo.expires_at IS NOT NULL AND v_promo.expires_at < now() THEN
        RETURN FALSE;
    END IF;

    SELECT COUNT(*)::integer INTO v_user_uses
    FROM public.user_promo_usage
    WHERE user_id = v_uid AND promo_code_id = p_promo_id;

    IF v_user_uses >= coalesce(v_promo.max_uses_per_user, 1) THEN
        RETURN FALSE;
    END IF;

    IF v_promo.max_uses_global IS NOT NULL THEN
        SELECT COUNT(*)::integer INTO v_global_uses
        FROM public.user_promo_usage
        WHERE promo_code_id = p_promo_id;
        IF v_global_uses >= v_promo.max_uses_global THEN
            RETURN FALSE;
        END IF;
    END IF;

    INSERT INTO public.user_promo_usage (user_id, promo_code_id, trip_id)
    VALUES (v_uid, p_promo_id, p_trip_id)
    ON CONFLICT DO NOTHING;

    RETURN TRUE;
END;
$$;

GRANT EXECUTE ON FUNCTION public.consume_promo_code_for_trip(UUID, UUID) TO authenticated;

-- ============================================================================
-- 6. SOS EM VIAGEM (safety_alerts) & SUPORTE (support_tickets DDL guard)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.support_tickets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    trip_id UUID REFERENCES public.trips(id) ON DELETE SET NULL,
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    type TEXT DEFAULT 'general',
    status TEXT NOT NULL DEFAULT 'OPEN',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Support tickets: users manage own" ON public.support_tickets;
CREATE POLICY "Support tickets: users manage own" ON public.support_tickets
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()) OR public.is_admin((SELECT auth.uid())));

DROP POLICY IF EXISTS "Support tickets: users insert own" ON public.support_tickets;
CREATE POLICY "Support tickets: users insert own" ON public.support_tickets
    FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Support tickets: admins update" ON public.support_tickets;
CREATE POLICY "Support tickets: admins update" ON public.support_tickets
    FOR UPDATE TO authenticated
    USING (public.is_admin((SELECT auth.uid())));

CREATE TABLE IF NOT EXISTS public.safety_alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trip_id UUID REFERENCES public.trips(id) ON DELETE SET NULL,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    user_role TEXT NOT NULL CHECK (user_role IN ('PASSENGER', 'DRIVER')),
    lat DOUBLE PRECISION,
    lng DOUBLE PRECISION,
    contacts_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'ACKNOWLEDGED', 'RESOLVED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.safety_alerts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Safety alerts: users insert own" ON public.safety_alerts;
CREATE POLICY "Safety alerts: users insert own" ON public.safety_alerts
    FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Safety alerts: view own or admin" ON public.safety_alerts;
CREATE POLICY "Safety alerts: view own or admin" ON public.safety_alerts
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()) OR public.is_admin((SELECT auth.uid())));

DROP POLICY IF EXISTS "Safety alerts: admins update" ON public.safety_alerts;
CREATE POLICY "Safety alerts: admins update" ON public.safety_alerts
    FOR UPDATE TO authenticated
    USING (public.is_admin((SELECT auth.uid())));

-- ============================================================================
-- 7. REPLICA IDENTITY FULL PARA REALTIME CONFIAVEL
-- ============================================================================
ALTER TABLE public.trips REPLICA IDENTITY FULL;
ALTER TABLE public.messages REPLICA IDENTITY FULL;
ALTER TABLE public.trip_ratings REPLICA IDENTITY FULL;

COMMIT;

-- ============================================================================
-- ROLLBACK REFERENCIAL (executar manualmente apenas se precisar reverter):
-- DROP TRIGGER IF EXISTS on_trip_rating_sync_aggregates ON public.trip_ratings;
-- DROP FUNCTION IF EXISTS public.sync_rating_aggregates();
-- DROP FUNCTION IF EXISTS public.verify_and_start_trip(UUID, TEXT, INTEGER);
-- DROP FUNCTION IF EXISTS public.consume_promo_code_for_trip(UUID, UUID);
-- DROP FUNCTION IF EXISTS public.is_trip_rating_window_open(TIMESTAMPTZ, TIMESTAMPTZ);
-- DROP TRIGGER IF EXISTS on_trip_completed_timestamp ON public.trips;
-- DROP FUNCTION IF EXISTS public.set_trip_completed_at();
-- DROP TABLE IF EXISTS public.safety_alerts;
-- DROP TABLE IF EXISTS public.trip_ratings;
-- ALTER TABLE public.trips DROP COLUMN IF EXISTS completed_at;
-- ALTER TABLE public.profiles DROP COLUMN IF EXISTS emergency_contacts, DROP COLUMN IF EXISTS rating_count, DROP COLUMN IF EXISTS rating;
-- ============================================================================
