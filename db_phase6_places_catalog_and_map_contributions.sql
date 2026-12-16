-- Phase 6: Catalogo Publico de Locais (Moçambique), Locais Privados e Modulo "Melhorar o Mapa" (Estilo Yango)
-- Script idempotente para execucao no Supabase SQL Editor.

BEGIN;

-- ============================================================================
-- 1. FUNCOES AUXILIARES: Normalizacao de texto (IMMUTABLE) e is_admin(uuid)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.normalize_place_text(input TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT trim(
        regexp_replace(
            lower(
                translate(
                    coalesce(input, ''),
                    'ÁÀÂÃÄÅÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑÝáàâãäåéèêëíìîïóòôõöúùûüçñýÿ',
                    'aaaaaaeeeeiiiiooooouuuucnyaaaaaaeeeeiiiiooooouuuucnyy'
                )
            ),
            '\s+',
            ' ',
            'g'
        )
    );
$$;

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
-- 2. MELHORIA EM public.saved_places (Locais Privados de Cada Utilizador)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.saved_places (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    name TEXT NOT NULL,
    address TEXT NOT NULL,
    lat DOUBLE PRECISION NOT NULL,
    lng DOUBLE PRECISION NOT NULL,
    type TEXT DEFAULT 'other',
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.saved_places
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now());

ALTER TABLE public.saved_places ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own saved places" ON public.saved_places;
CREATE POLICY "Users can view own saved places"
    ON public.saved_places FOR SELECT
    USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can insert own saved places" ON public.saved_places;
CREATE POLICY "Users can insert own saved places"
    ON public.saved_places FOR INSERT
    WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can update own saved places" ON public.saved_places;
CREATE POLICY "Users can update own saved places"
    ON public.saved_places FOR UPDATE
    USING ((SELECT auth.uid()) = user_id)
    WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can delete own saved places" ON public.saved_places;
CREATE POLICY "Users can delete own saved places"
    ON public.saved_places FOR DELETE
    USING ((SELECT auth.uid()) = user_id);

-- ============================================================================
-- 3. CATALOGO PUBLICO PARTILHADO: public.places_catalog
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.places_catalog (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL CHECK (char_length(trim(name)) >= 2),
    category TEXT NOT NULL DEFAULT 'other' CHECK (
        category IN (
            'restaurant',
            'pharmacy',
            'shop',
            'transport',
            'school',
            'health',
            'fuel',
            'bank',
            'landmark',
            'neighborhood',
            'other'
        )
    ),
    address TEXT NOT NULL,
    bairro TEXT,
    city TEXT NOT NULL DEFAULT 'Maputo',
    province TEXT NOT NULL DEFAULT 'Maputo',
    lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -27.1 AND -10.2),
    lng DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN 30.0 AND 41.2),
    keywords TEXT[] NOT NULL DEFAULT '{}'::text[],
    opening_hours TEXT,
    is_verified BOOLEAN NOT NULL DEFAULT TRUE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    usage_count INTEGER NOT NULL DEFAULT 0,
    dedupe_key TEXT,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.places_catalog
    ADD COLUMN IF NOT EXISTS dedupe_key TEXT;

CREATE OR REPLACE FUNCTION public.set_places_catalog_dedupe_key()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.dedupe_key := public.normalize_place_text(NEW.name) || '@' || ROUND(NEW.lat::numeric, 3)::text || ',' || ROUND(NEW.lng::numeric, 3)::text;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_set_places_catalog_dedupe_key ON public.places_catalog;
CREATE TRIGGER trg_set_places_catalog_dedupe_key
    BEFORE INSERT OR UPDATE OF name, lat, lng ON public.places_catalog
    FOR EACH ROW
    EXECUTE FUNCTION public.set_places_catalog_dedupe_key();

UPDATE public.places_catalog
SET dedupe_key = public.normalize_place_text(name) || '@' || ROUND(lat::numeric, 3)::text || ',' || ROUND(lng::numeric, 3)::text
WHERE dedupe_key IS NULL;

DROP INDEX IF EXISTS public.places_catalog_dedupe_idx;
CREATE UNIQUE INDEX IF NOT EXISTS places_catalog_dedupe_key_idx
    ON public.places_catalog (dedupe_key);

CREATE INDEX IF NOT EXISTS places_catalog_active_cat_idx
    ON public.places_catalog (is_active, category, is_verified DESC);

ALTER TABLE public.places_catalog ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Places catalog: Public read active" ON public.places_catalog;
CREATE POLICY "Places catalog: Public read active"
    ON public.places_catalog FOR SELECT
    USING (is_active = TRUE OR public.is_admin((SELECT auth.uid())));

DROP POLICY IF EXISTS "Places catalog: Admin manage" ON public.places_catalog;
CREATE POLICY "Places catalog: Admin manage"
    ON public.places_catalog FOR ALL
    TO authenticated
    USING (public.is_admin((SELECT auth.uid())))
    WITH CHECK (public.is_admin((SELECT auth.uid())));

-- Seed inicial rico de estabelecimentos, paragens e referencias em Mocambique
INSERT INTO public.places_catalog (name, category, address, bairro, city, province, lat, lng, keywords, is_verified)
VALUES
    ('Restaurante Buraco da Velha', 'restaurant', 'EN4, Hanhane / Matola 700, Município da Matola', 'Hanhane / Matola 700', 'Matola', 'Província de Maputo', -25.9508, 32.4545, ARRAY['buraco da velha', 'restaurante', 'matola 700', 'hanhane', 'en4'], TRUE),
    ('Aeroporto Internacional de Maputo (MPM)', 'transport', 'Mavalane, KaMavota, Cidade de Maputo', 'Mavalane', 'Maputo', 'Maputo Cidade', -25.9208, 32.5726, ARRAY['aeroporto', 'mpm', 'mavalane', 'terminal aereo'], TRUE),
    ('Universidade Eduardo Mondlane (Campus Principal UEM)', 'school', 'Av. Julius Nyerere, Sommerschield, KaMpfumo', 'Sommerschield', 'Maputo', 'Maputo Cidade', -25.9508, 32.6015, ARRAY['uem', 'universidade', 'campus', 'julius nyerere'], TRUE),
    ('Hospital Central de Maputo (HCM)', 'health', 'Av. Agostinho Neto, Central, KaMpfumo', 'Central', 'Maputo', 'Maputo Cidade', -25.9736, 32.5876, ARRAY['hcm', 'hospital central', 'urgencias', 'agostinho neto'], TRUE),
    ('Baía Mall', 'shop', 'Av. da Marginal, Costa do Sol, KaMpfumo', 'Costa do Sol', 'Maputo', 'Maputo Cidade', -25.9325, 32.6258, ARRAY['baia mall', 'marginal', 'shopping', 'costa do sol'], TRUE),
    ('Mercado do Peixe', 'restaurant', 'Av. da Marginal, Costa do Sol, KaMpfumo', 'Costa do Sol', 'Maputo', 'Maputo Cidade', -25.9301, 32.6295, ARRAY['mercado do peixe', 'marginal', 'costa do sol', 'triunfo', 'marisco'], TRUE),
    ('Maputo Shopping Center', 'shop', 'Av. 25 de Setembro, Baixa, KaMpfumo', 'Baixa', 'Maputo', 'Maputo Cidade', -25.9772, 32.5812, ARRAY['maputo shopping', 'shoprite baixa', '25 de setembro'], TRUE),
    ('Polana Shopping Center', 'shop', 'Av. 24 de Julho, Polana Cimento, KaMpfumo', 'Polana Cimento', 'Maputo', 'Maputo Cidade', -25.9685, 32.5924, ARRAY['polana shopping', '24 de julho', 'polana'], TRUE),
    ('Praça dos Trabalhadores (Estação CFM)', 'transport', 'Praça dos Trabalhadores, Baixa, KaMpfumo', 'Baixa', 'Maputo', 'Maputo Cidade', -25.9718, 32.5679, ARRAY['cfm', 'estacao', 'comboio', 'trabalhadores'], TRUE),
    ('Terminal Rodoviário da Junta', 'transport', 'Luis Cabral, Nlhamankulu, Cidade de Maputo', 'Luis Cabral', 'Maputo', 'Maputo Cidade', -25.9369, 32.5484, ARRAY['junta', 'terminal', 'chapa', 'n1', 'n4'], TRUE),
    ('Mercado do Xiquelene', 'shop', 'Av. Acordos de Lusaka, Mavalane, KaMavota', 'Mavalane', 'Maputo', 'Maputo Cidade', -25.9277, 32.5839, ARRAY['xiquelene', 'mavalane', 'mercado'], TRUE),
    ('Mercado Estrela Vermelha', 'shop', 'Av. Eduardo Mondlane, Alto Maé, KaMpfumo', 'Alto Maé', 'Maputo', 'Maputo Cidade', -25.9639, 32.5673, ARRAY['estrela vermelha', 'alto mae', 'mercado', 'eduardo mondlane'], TRUE),
    ('Mercado do Xipamanine', 'shop', 'Xipamanine, Nlhamankulu, Cidade de Maputo', 'Xipamanine', 'Maputo', 'Maputo Cidade', -25.9516, 32.5582, ARRAY['xipamanine', 'mercado', 'chamanculo'], TRUE),
    ('Mercado Central de Maputo', 'shop', 'Av. 25 de Setembro, Baixa, KaMpfumo', 'Baixa', 'Maputo', 'Maputo Cidade', -25.9735, 32.5698, ARRAY['mercado central', 'baixa', 'bazar'], TRUE),
    ('Shopping 24', 'shop', 'Av. 24 de Julho, Central, KaMpfumo', 'Central', 'Maputo', 'Maputo Cidade', -25.9673, 32.5794, ARRAY['shopping 24', '24 de julho', 'centro'], TRUE),
    ('Jardim Tunduru', 'landmark', 'Av. Samora Machel, Central, KaMpfumo', 'Central', 'Maputo', 'Maputo Cidade', -25.9711, 32.5754, ARRAY['tunduru', 'jardim', 'samora machel', 'baixa'], TRUE),
    ('Museu de História Natural', 'landmark', 'Praça da Travessia do Zambeze, Polana Cimento', 'Polana Cimento', 'Maputo', 'Maputo Cidade', -25.9739, 32.5919, ARRAY['museu', 'paragem museu', 'polana'], TRUE),
    ('Praça da OMM', 'landmark', 'Av. Vladimir Lenine, Coop / Sommerschield', 'Coop', 'Maputo', 'Maputo Cidade', -25.9592, 32.5839, ARRAY['omm', 'praca da omm', 'coop', 'vladimir lenine'], TRUE),
    ('Praça dos Heróis Moçambicanos', 'landmark', 'Av. Acordos de Lusaka, Mavalane', 'Mavalane', 'Maputo', 'Maputo Cidade', -25.9336, 32.5794, ARRAY['herois', 'praca dos herois', 'aeroporto'], TRUE),
    ('Estádio Nacional do Zimpeto', 'landmark', 'Zimpeto, KaMubukwana, Cidade de Maputo', 'Zimpeto', 'Maputo', 'Maputo Cidade', -25.8267, 32.5733, ARRAY['zimpeto', 'estadio nacional', 'mercado grossista'], TRUE),
    ('Hospital Geral de Mavalane', 'health', 'Av. das FPLM, Mavalane, KaMavota', 'Mavalane', 'Maputo', 'Maputo Cidade', -25.9219, 32.5966, ARRAY['hospital mavalane', 'fplm'], TRUE),
    ('Hospital Privado de Maputo', 'health', 'Rua do Rio Inhamiara, Sommerschield', 'Sommerschield', 'Maputo', 'Maputo Cidade', -25.9598, 32.6032, ARRAY['hospital privado', 'sommerschield', 'clinica'], TRUE),
    ('Instituto do Coração (ICOR)', 'health', 'Av. Kenneth Kaunda, Sommerschield', 'Sommerschield', 'Maputo', 'Maputo Cidade', -25.9612, 32.5988, ARRAY['icor', 'coracao', 'clinica'], TRUE),
    ('Hotel Polana Serena', 'landmark', 'Av. Julius Nyerere, 1380, Polana Cimento', 'Polana Cimento', 'Maputo', 'Maputo Cidade', -25.9718, 32.5982, ARRAY['hotel polana', 'serena', 'julius nyerere'], TRUE),
    ('Radisson Blu Hotel Maputo', 'landmark', 'Av. da Marginal, 141, Sommerschield', 'Sommerschield', 'Maputo', 'Maputo Cidade', -25.9562, 32.6079, ARRAY['radisson', 'marginal', 'hotel'], TRUE),
    ('ISCTEM - Instituto Superior de Ciências e Tecnologia', 'school', 'Rua 1.394, Bairro Triunfo / Sommerschield II', 'Sommerschield II', 'Maputo', 'Maputo Cidade', -25.9389, 32.6164, ARRAY['isctem', 'faculdade', 'universidade'], TRUE),
    ('ISUTC - Instituto Superior de Transportes e Comunicações', 'school', 'Prolongamento da Av. Kim Il Sung, Zimpeto / Sommerschield', 'Sommerschield', 'Maputo', 'Maputo Cidade', -25.9442, 32.6048, ARRAY['isutc', 'faculdade', 'transcom'], TRUE),
    ('Shoprite Matola', 'shop', 'Matola Sede, Município da Matola', 'Matola Sede', 'Matola', 'Província de Maputo', -25.9625, 32.4596, ARRAY['shoprite matola', 'cinema matola', 'matola sede'], TRUE),
    ('Novare Mall Matola', 'shop', 'EN4, Matola Gare, Município da Matola', 'Matola Gare', 'Matola', 'Província de Maputo', -25.8952, 32.4631, ARRAY['novare', 'matola mall', 'shopping matola', 'n4'], TRUE),
    ('Hospital Geral da Machava', 'health', 'Machava Sede, Município da Matola', 'Machava Sede', 'Matola', 'Província de Maputo', -25.9206, 32.5159, ARRAY['machava', 'hospital machava', 'bunhica'], TRUE),
    ('Rotunda da Liberdade', 'transport', 'Liberdade, Município da Matola', 'Liberdade', 'Matola', 'Província de Maputo', -25.9324, 32.4783, ARRAY['liberdade', 'rotunda', 'matola', 'infulene'], TRUE),
    ('Fomento SIAL', 'neighborhood', 'Fomento, Município da Matola', 'Fomento', 'Matola', 'Província de Maputo', -25.9482, 32.4718, ARRAY['fomento', 'sial', 'matola'], TRUE),
    ('Portagem da Matola Rio (N4)', 'transport', 'Matola Rio, Boane, Província de Maputo', 'Matola Rio', 'Boane', 'Província de Maputo', -25.9841, 32.4265, ARRAY['matola rio', 'portagem', 'boane', 'mozal'], TRUE),
    ('Ponte Maputo-KaTembe (KaTembe)', 'transport', 'KaTembe, Cidade de Maputo', 'KaTembe', 'Maputo', 'Maputo Cidade', -26.0042, 32.5636, ARRAY['katembe', 'catembe', 'ponte'], TRUE),
    ('Vila de Marracuene', 'landmark', 'EN1, Marracuene, Província de Maputo', 'Centro', 'Marracuene', 'Província de Maputo', -25.7364, 32.6761, ARRAY['marracuene', 'macaneta', 'en1'], TRUE),
    ('Aeroporto Internacional da Beira (BEW)', 'transport', 'Munhava, Cidade da Beira', 'Munhava', 'Beira', 'Sofala', -19.7964, 34.9076, ARRAY['beira', 'sofala', 'aeroporto beira'], TRUE),
    ('Aeroporto Internacional de Nampula (APL)', 'transport', 'Muatala, Cidade de Nampula', 'Muatala', 'Nampula', 'Nampula', -15.1056, 39.2818, ARRAY['nampula', 'aeroporto nampula'], TRUE)
ON CONFLICT DO NOTHING;

-- RPC de pesquisa rapida tolerante a acentos e com prioridade para POIs
CREATE OR REPLACE FUNCTION public.search_places_catalog(
    search_query TEXT,
    user_lat DOUBLE PRECISION DEFAULT NULL,
    user_lng DOUBLE PRECISION DEFAULT NULL,
    max_results INTEGER DEFAULT 10
)
RETURNS TABLE (
    id UUID,
    name TEXT,
    category TEXT,
    address TEXT,
    bairro TEXT,
    city TEXT,
    province TEXT,
    lat DOUBLE PRECISION,
    lng DOUBLE PRECISION,
    is_verified BOOLEAN,
    usage_count INTEGER,
    score DOUBLE PRECISION
)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    norm_query TEXT := public.normalize_place_text(search_query);
    tokens TEXT[];
    effective_limit INTEGER := GREATEST(1, LEAST(COALESCE(max_results, 10), 25));
BEGIN
    IF char_length(norm_query) < 2 THEN
        RETURN;
    END IF;

    tokens := regexp_split_to_array(norm_query, '\s+');

    RETURN QUERY
    WITH candidates AS (
        SELECT
            pc.id,
            pc.name,
            pc.category,
            pc.address,
            pc.bairro,
            pc.city,
            pc.province,
            pc.lat,
            pc.lng,
            pc.is_verified,
            pc.usage_count,
            public.normalize_place_text(pc.name) AS norm_name,
            public.normalize_place_text(array_to_string(pc.keywords, ' ')) AS norm_keywords,
            public.normalize_place_text(
                pc.name || ' ' || coalesce(pc.bairro, '') || ' ' || pc.address || ' ' || pc.city || ' ' || pc.province || ' ' || array_to_string(pc.keywords, ' ')
            ) AS haystack
        FROM public.places_catalog pc
        WHERE pc.is_active = TRUE
    )
    SELECT
        c.id,
        c.name,
        c.category,
        c.address,
        c.bairro,
        c.city,
        c.province,
        c.lat,
        c.lng,
        c.is_verified,
        c.usage_count,
        (
            CASE
                WHEN c.norm_name = norm_query THEN 140
                WHEN c.norm_name LIKE norm_query || '%' THEN 95
                WHEN c.norm_name LIKE '%' || norm_query || '%' THEN 65
                WHEN c.norm_keywords LIKE '%' || norm_query || '%' THEN 50
                ELSE 25
            END
            + CASE WHEN c.category <> 'neighborhood' THEN 35 ELSE 0 END
            + CASE WHEN c.is_verified THEN 15 ELSE 0 END
            + LEAST(COALESCE(c.usage_count, 0), 30) * 0.5
            + CASE
                WHEN user_lat IS NOT NULL AND user_lng IS NOT NULL THEN
                    GREATEST(
                        0,
                        25 - (
                            6371 * 2 * asin(
                                sqrt(
                                    GREATEST(
                                        0.0,
                                        LEAST(
                                            1.0,
                                            pow(sin(radians(c.lat - user_lat) / 2), 2)
                                            + cos(radians(user_lat)) * cos(radians(c.lat)) * pow(sin(radians(c.lng - user_lng) / 2), 2)
                                        )
                                    )
                                )
                            )
                        ) * 0.45
                    )
                ELSE 0
            END
        )::DOUBLE PRECISION AS score
    FROM candidates c
    WHERE NOT EXISTS (
        SELECT 1
        FROM unnest(tokens) AS tok
        WHERE tok <> '' AND position(tok IN c.haystack) = 0
    )
    ORDER BY score DESC, c.usage_count DESC, c.name ASC
    LIMIT effective_limit;
END;
$$;

-- ============================================================================
-- 4. MODULO "MELHORAR O MAPA" (ESTILO YANGO): public.map_contributions
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.map_contributions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    contribution_type TEXT NOT NULL CHECK (
        contribution_type IN ('add_place', 'edit_place', 'edit_address', 'add_object', 'road_issue', 'comment')
    ),
    title TEXT NOT NULL CHECK (char_length(trim(title)) >= 3),
    category TEXT,
    object_subtype TEXT,
    address_details TEXT,
    bairro TEXT,
    city TEXT,
    opening_hours TEXT,
    notes TEXT,
    lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -27.1 AND -10.2),
    lng DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN 30.0 AND 41.2),
    target_place_id UUID REFERENCES public.places_catalog(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    rejection_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS map_contributions_user_idx
    ON public.map_contributions (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS map_contributions_status_idx
    ON public.map_contributions (status, created_at DESC);

-- Validacao servidor contra nomes pessoais / lixo ao adicionar locais publicos
CREATE OR REPLACE FUNCTION public.validate_map_contribution_entry()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    norm_title TEXT := public.normalize_place_text(NEW.title);
BEGIN
    IF char_length(norm_title) < 3 THEN
        RAISE EXCEPTION 'O nome do local deve ter pelo menos 3 caracteres validos.';
    END IF;

    IF NEW.contribution_type IN ('add_place', 'add_object') THEN
        IF norm_title IN ('casa', 'minha casa', 'trabalho', 'meu trabalho', 'aqui', 'meu local', 'teste', 'local', 'casa da minha mae', 'casa da tia')
           OR norm_title ~ '^[0-9\s\.\-\/]+$' THEN
            RAISE EXCEPTION 'Use um nome publico identificavel (ex.: loja, restaurante, paragem, referencia) em vez de rotulo pessoal.';
        END IF;

        IF NEW.contribution_type = 'add_place' AND coalesce(trim(NEW.category), '') = '' THEN
            RAISE EXCEPTION 'Seleccione uma categoria para o local.';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_map_contribution_entry ON public.map_contributions;
CREATE TRIGGER trg_validate_map_contribution_entry
    BEFORE INSERT ON public.map_contributions
    FOR EACH ROW
    EXECUTE FUNCTION public.validate_map_contribution_entry();

ALTER TABLE public.map_contributions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Map contributions: Users view own or admin" ON public.map_contributions;
CREATE POLICY "Map contributions: Users view own or admin"
    ON public.map_contributions FOR SELECT
    TO authenticated
    USING (user_id = (SELECT auth.uid()) OR public.is_admin((SELECT auth.uid())));

DROP POLICY IF EXISTS "Map contributions: Users insert own pending" ON public.map_contributions;
CREATE POLICY "Map contributions: Users insert own pending"
    ON public.map_contributions FOR INSERT
    TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()) AND status = 'pending');

DROP POLICY IF EXISTS "Map contributions: Admins update" ON public.map_contributions;
CREATE POLICY "Map contributions: Admins update"
    ON public.map_contributions FOR UPDATE
    TO authenticated
    USING (public.is_admin((SELECT auth.uid())))
    WITH CHECK (public.is_admin((SELECT auth.uid())));

-- Gamificacao: progresso individual rumo a "Especialista da Cidade (20 melhorias)"
CREATE OR REPLACE FUNCTION public.get_my_map_contribution_stats()
RETURNS TABLE (
    total_submitted BIGINT,
    approved_count BIGINT,
    pending_count BIGINT,
    rejected_count BIGINT,
    is_city_specialist BOOLEAN
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT
        COUNT(*)::BIGINT AS total_submitted,
        COUNT(*) FILTER (WHERE status = 'approved')::BIGINT AS approved_count,
        COUNT(*) FILTER (WHERE status = 'pending')::BIGINT AS pending_count,
        COUNT(*) FILTER (WHERE status = 'rejected')::BIGINT AS rejected_count,
        (COUNT(*) FILTER (WHERE status = 'approved') >= 20) AS is_city_specialist
    FROM public.map_contributions
    WHERE user_id = auth.uid();
$$;

-- Aprovacao/Recusa Admin + publicacao automatica no places_catalog
CREATE OR REPLACE FUNCTION public.review_map_contribution(
    p_contribution_id UUID,
    p_decision TEXT,
    p_reason TEXT DEFAULT NULL,
    p_publish_to_catalog BOOLEAN DEFAULT TRUE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_admin_id UUID := auth.uid();
    v_row public.map_contributions%ROWTYPE;
    v_category TEXT;
    v_address TEXT;
    v_city TEXT;
    v_place_id UUID;
BEGIN
    IF v_admin_id IS NULL OR NOT public.is_admin(v_admin_id) THEN
        RAISE EXCEPTION 'Apenas administradores podem rever contribuicoes do mapa.';
    END IF;

    IF p_decision NOT IN ('approved', 'rejected') THEN
        RAISE EXCEPTION 'Decisao invalida. Use approved ou rejected.';
    END IF;

    SELECT * INTO v_row
    FROM public.map_contributions
    WHERE id = p_contribution_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Contribuicao nao encontrada.';
    END IF;

    UPDATE public.map_contributions
    SET
        status = p_decision,
        reviewed_by = v_admin_id,
        reviewed_at = timezone('utc'::text, now()),
        rejection_reason = CASE WHEN p_decision = 'rejected' THEN NULLIF(trim(coalesce(p_reason, '')), '') ELSE NULL END
    WHERE id = p_contribution_id;

    IF p_decision = 'approved'
       AND p_publish_to_catalog
       AND v_row.contribution_type IN ('add_place', 'edit_place', 'add_object') THEN

        v_category := CASE
            WHEN v_row.category IN ('restaurant', 'pharmacy', 'shop', 'transport', 'school', 'health', 'fuel', 'bank', 'landmark', 'neighborhood', 'other')
                THEN v_row.category
            WHEN v_row.contribution_type = 'add_object' THEN 'transport'
            ELSE 'other'
        END;

        v_city := coalesce(NULLIF(trim(coalesce(v_row.city, '')), ''), 'Maputo');
        v_address := trim(
            concat_ws(
                ', ',
                NULLIF(trim(coalesce(v_row.address_details, '')), ''),
                NULLIF(trim(coalesce(v_row.bairro, '')), ''),
                v_city
            )
        );
        IF v_address = '' THEN
            v_address := v_city;
        END IF;

        IF v_row.contribution_type = 'edit_place' AND v_row.target_place_id IS NOT NULL THEN
            UPDATE public.places_catalog
            SET
                name = coalesce(NULLIF(trim(v_row.title), ''), name),
                category = CASE WHEN v_row.category IS NOT NULL THEN v_category ELSE category END,
                address = CASE WHEN v_address <> '' THEN v_address ELSE address END,
                bairro = coalesce(NULLIF(trim(coalesce(v_row.bairro, '')), ''), bairro),
                city = v_city,
                opening_hours = coalesce(NULLIF(trim(coalesce(v_row.opening_hours, '')), ''), opening_hours),
                lat = v_row.lat,
                lng = v_row.lng,
                is_verified = TRUE,
                updated_at = timezone('utc'::text, now())
            WHERE id = v_row.target_place_id
            RETURNING id INTO v_place_id;
        ELSE
            INSERT INTO public.places_catalog (
                name,
                category,
                address,
                bairro,
                city,
                lat,
                lng,
                keywords,
                opening_hours,
                is_verified,
                is_active,
                created_by
            )
            VALUES (
                trim(v_row.title),
                v_category,
                v_address,
                NULLIF(trim(coalesce(v_row.bairro, '')), ''),
                v_city,
                v_row.lat,
                v_row.lng,
                ARRAY[public.normalize_place_text(v_row.title), public.normalize_place_text(coalesce(v_row.bairro, ''))],
                NULLIF(trim(coalesce(v_row.opening_hours, '')), ''),
                TRUE,
                TRUE,
                v_row.user_id
            )
            ON CONFLICT (dedupe_key) DO UPDATE
            SET
                address = EXCLUDED.address,
                bairro = coalesce(EXCLUDED.bairro, public.places_catalog.bairro),
                opening_hours = coalesce(EXCLUDED.opening_hours, public.places_catalog.opening_hours),
                is_verified = TRUE,
                is_active = TRUE,
                updated_at = timezone('utc'::text, now())
            RETURNING id INTO v_place_id;
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'ok', TRUE,
        'contribution_id', p_contribution_id,
        'status', p_decision,
        'published_place_id', v_place_id
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.is_admin(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.normalize_place_text(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_places_catalog(TEXT, DOUBLE PRECISION, DOUBLE PRECISION, INTEGER) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_map_contribution_stats() TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_map_contribution(UUID, TEXT, TEXT, BOOLEAN) TO authenticated;

NOTIFY pgrst, 'reload config';

COMMIT;
