-- Wallet security hardening for the live SECURITY DEFINER functions audited on 2026-11-03.
-- Review on staging first. This migration disables client-side top-ups; provider payment
-- confirmation and wallet credit must be implemented in a trusted server/Edge Function.
BEGIN;

CREATE OR REPLACE FUNCTION public.get_driver_balance(driver_uuid uuid)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
BEGIN
    RETURN (
        SELECT COALESCE(SUM(wt.amount), 0)
        FROM public.wallet_transactions AS wt
        WHERE wt.user_id = driver_uuid
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.increment_balance(user_id uuid, amount numeric)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
BEGIN
    IF amount IS NULL OR amount <= 0 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Wallet credit must be positive';
    END IF;

    UPDATE public.driver_wallets AS dw
    SET balance = dw.balance + amount,
        updated_at = pg_catalog.now()
    WHERE dw.driver_id = user_id;

    IF NOT FOUND THEN
        INSERT INTO public.driver_wallets (driver_id, balance)
        VALUES (user_id, amount);
    END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.increment_passenger_balance(user_id uuid, amount numeric)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
BEGIN
    IF amount IS NULL OR amount <= 0 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Wallet credit must be positive';
    END IF;

    INSERT INTO public.passenger_wallets (passenger_id, balance, updated_at)
    VALUES (user_id, amount, pg_catalog.now())
    ON CONFLICT (passenger_id)
    DO UPDATE SET
        balance = public.passenger_wallets.balance + EXCLUDED.balance,
        updated_at = pg_catalog.now();
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_trip_fleet_id()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
BEGIN
    SELECT d.fleet_id
    INTO NEW.fleet_id
    FROM public.drivers AS d
    WHERE d.id = NEW.driver_id;
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.sync_profile_fleet()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
BEGIN
    UPDATE public.profiles AS p
    SET fleet_id = NEW.fleet_id
    WHERE p.id = NEW.id;
    RETURN NEW;
END;
$function$;

-- No browser role may query arbitrary balances or mint wallet credit.
REVOKE ALL ON FUNCTION public.get_driver_balance(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.increment_balance(uuid, numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.increment_passenger_balance(uuid, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_driver_balance(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.increment_balance(uuid, numeric) TO service_role;
GRANT EXECUTE ON FUNCTION public.increment_passenger_balance(uuid, numeric) TO service_role;

-- Trigger helpers are callable only through their existing database triggers.
REVOKE ALL ON FUNCTION public.set_trip_fleet_id() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_profile_fleet() FROM PUBLIC, anon, authenticated;

-- Wallet rows are readable by their signed-in owners through the existing SELECT policies.
-- Browser clients cannot create, update, delete, truncate, or directly credit wallets.
REVOKE ALL ON TABLE public.driver_wallets, public.passenger_wallets
    FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.driver_wallets, public.passenger_wallets TO authenticated;
DROP POLICY IF EXISTS "Users can update own wallet (via RPC only strictly speaking, but handy for dev)"
    ON public.passenger_wallets;

-- Keep the transaction ledger read-only to browser clients. Server-side trusted code retains
-- service_role access; client-created entries cannot be used to forge financial history.
REVOKE ALL ON TABLE public.transactions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.transactions TO authenticated;
DROP POLICY IF EXISTS "Drivers can insert transactions (for simulation only - ideally restricted)"
    ON public.transactions;

COMMIT;
