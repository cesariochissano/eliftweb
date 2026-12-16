-- Phase 3: Despacho Sequencial Real de Viagens (1 motorista candidato de cada vez)
-- Executar manualmente no Supabase SQL Editor (Staging/Produção) antes de activar o fluxo completo.
-- Este script é idempotente e inclui instruções de rollback comentadas no final.

BEGIN;

ALTER TABLE public.trips
    ADD COLUMN IF NOT EXISTS offered_driver_id UUID REFERENCES public.drivers(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS offer_expires_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS rejected_driver_ids UUID[] NOT NULL DEFAULT '{}'::uuid[];

-- Índice completo na FK para evitar sequential scans em operações sobre drivers (Supabase FK best practice)
CREATE INDEX IF NOT EXISTS trips_offered_driver_id_idx
    ON public.trips (offered_driver_id);

-- Índice parcial compacto para consultas de ofertas activas no Painel do Motorista e orquestração
CREATE INDEX IF NOT EXISTS trips_active_offer_idx
    ON public.trips (offered_driver_id, offer_expires_at)
    WHERE status = 'REQUESTING' AND offered_driver_id IS NOT NULL;

COMMIT;

-- Garantir payload `old` nos eventos UPDATE de Realtime para o histórico e despacho:
-- ALTER TABLE public.trips REPLICA IDENTITY FULL;

-- ============================================================================
-- ROLLBACK REVERSÍVEL (executar apenas se precisar reverter a Fase 3)
-- ============================================================================
-- BEGIN;
-- DROP INDEX IF EXISTS public.trips_active_offer_idx;
-- DROP INDEX IF EXISTS public.trips_offered_driver_id_idx;
-- ALTER TABLE public.trips
--     DROP COLUMN IF EXISTS rejected_driver_ids,
--     DROP COLUMN IF EXISTS offer_expires_at,
--     DROP COLUMN IF EXISTS offered_driver_id;
-- COMMIT;
