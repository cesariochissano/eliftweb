-- Phase 5: Guarda de Papel e Tela Obrigatoria de Escolha de Perfil (/auth/role)
-- Garante que utilizadores criados sem papel explicito entrem em /auth/role antes de aceder a /home,
-- e corrige contas de motorista (ex: driver@elift.com, driver2@elift.com) para role = 'DRIVER'.
-- Script idempotente para o SQL Editor do Supabase (Project ref: iovbmppknhispxpzifby).

BEGIN;

-- 1. Permitir papel nulo e adicionar indicador explicito de escolha de papel
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS role_selected BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.profiles
    ALTER COLUMN role DROP DEFAULT,
    ALTER COLUMN role DROP NOT NULL;

-- 2. Corrigir contas que ja tem linha em public.drivers (mantendo admins intactos)
UPDATE public.profiles AS p
SET role = 'DRIVER',
    role_selected = TRUE
WHERE p.id IN (SELECT id FROM public.drivers)
  AND (p.role IS NULL OR p.role::text NOT IN ('SUPER_ADMIN', 'SERVICE_ADMIN'));

-- 3. Garantir perfil DRIVER e registo em drivers para driver@elift.com e driver2@elift.com
INSERT INTO public.profiles (id, email, first_name, role, role_selected)
SELECT
    u.id,
    u.email,
    COALESCE(NULLIF(SPLIT_PART(u.email, '@', 1), ''), 'Motorista'),
    'DRIVER',
    TRUE
FROM auth.users u
WHERE LOWER(u.email) IN ('driver@elift.com', 'driver2@elift.com')
ON CONFLICT (id) DO UPDATE
SET role = 'DRIVER',
    role_selected = TRUE
WHERE public.profiles.role IS NULL
   OR public.profiles.role::text NOT IN ('SUPER_ADMIN', 'SERVICE_ADMIN');

INSERT INTO public.drivers (id, is_online)
SELECT p.id, FALSE
FROM public.profiles p
WHERE p.role::text = 'DRIVER'
ON CONFLICT (id) DO NOTHING;

-- 4. Marcar contas existentes ja definidas com papel como confirmadas;
-- contas novas ou com role NULL ficam com role_selected = FALSE e passam por /auth/role.
UPDATE public.profiles
SET role_selected = TRUE
WHERE role IS NOT NULL
  AND role_selected = FALSE;

-- 5. RLS segura em public.profiles (bloqueia auto-promocao a admin no cliente)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Profiles: Authenticated insert own" ON public.profiles;
CREATE POLICY "Profiles: Authenticated insert own" ON public.profiles
    FOR INSERT TO authenticated
    WITH CHECK (
        id = (SELECT auth.uid())
        AND (role IS NULL OR role::text IN ('PASSENGER', 'DRIVER', 'FLEET_MANAGER'))
    );

DROP POLICY IF EXISTS "Profiles: Authenticated update own" ON public.profiles;
CREATE POLICY "Profiles: Authenticated update own" ON public.profiles
    FOR UPDATE TO authenticated
    USING (id = (SELECT auth.uid()))
    WITH CHECK (
        id = (SELECT auth.uid())
        AND (
            role IS NULL
            OR role::text IN ('PASSENGER', 'DRIVER', 'FLEET_MANAGER')
            OR role::text = (
                SELECT p_curr.role::text
                FROM public.profiles AS p_curr
                WHERE p_curr.id = (SELECT auth.uid())
            )
        )
    );

COMMIT;

NOTIFY pgrst, 'reload config';

-- ============================================================================
-- ROLLBACK REVERSIVEL (usar apenas se precisar reverter a Fase 5)
-- ============================================================================
-- BEGIN;
-- DROP POLICY IF EXISTS "Profiles: Authenticated insert own" ON public.profiles;
-- DROP POLICY IF EXISTS "Profiles: Authenticated update own" ON public.profiles;
-- ALTER TABLE public.profiles ALTER COLUMN role SET DEFAULT 'PASSENGER';
-- ALTER TABLE public.profiles DROP COLUMN IF EXISTS role_selected;
-- COMMIT;
