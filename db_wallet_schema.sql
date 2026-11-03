-- =============================================
-- eLift Wallet System — reference schema
-- =============================================
-- This file is not a migration for the currently audited live wallet tables.
-- Review it with the project schema before applying; public.transactions has
-- multiple incompatible definitions in this repository.

CREATE TABLE IF NOT EXISTS public.wallets (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid REFERENCES auth.users(id) NOT NULL UNIQUE,
    balance numeric(12, 2) DEFAULT 0.00 NOT NULL,
    currency varchar(3) DEFAULT 'MZN',
    status varchar(20) DEFAULT 'active' CHECK (status IN ('active', 'frozen')),
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.transactions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    wallet_id uuid REFERENCES public.wallets(id) NOT NULL,
    amount numeric(12, 2) NOT NULL,
    type varchar(50) NOT NULL CHECK (
        type IN ('TRIP_PAYMENT', 'TOPUP', 'WITHDRAWAL', 'COMMISSION_DEDUCTION', 'REFUND')
    ),
    reference_id uuid,
    description text,
    status varchar(20) DEFAULT 'COMPLETED' CHECK (status IN ('PENDING', 'COMPLETED', 'FAILED')),
    created_at timestamptz DEFAULT now()
);

ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own wallet" ON public.wallets;
CREATE POLICY "Users can view own wallet" ON public.wallets
    FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view own transactions" ON public.transactions;
CREATE POLICY "Users can view own transactions" ON public.transactions
    FOR SELECT TO authenticated
    USING (
        wallet_id IN (
            SELECT w.id FROM public.wallets AS w WHERE w.user_id = auth.uid()
        )
    );

REVOKE ALL ON TABLE public.wallets, public.transactions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.wallets, public.transactions TO authenticated;

-- The only client-callable RPC here creates the caller's own wallet.
CREATE OR REPLACE FUNCTION public.create_wallet_if_not_exists()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Authentication required';
    END IF;

    INSERT INTO public.wallets (user_id)
    VALUES (auth.uid())
    ON CONFLICT (user_id) DO NOTHING;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_wallet_if_not_exists() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_wallet_if_not_exists() TO authenticated;

-- Deliberately no client-callable top-up, transfer, or commission RPC is defined here.
-- Those operations require server-verified payment events and trusted authorization.
