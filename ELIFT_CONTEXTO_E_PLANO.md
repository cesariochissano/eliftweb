# eLift — Contexto de continuidade e plano de finalização

**Actualizado:** 2026-12-15
**Estado:** **FASE 0 e FASE 1 concluídas; FASE 2 em fecho local; App do Passageiro endurecida e concluída em código local (Blocos A–F — remoção de modo Demo, bugs de mapa/pesquisa/fim de viagem, suporte `/passenger/tickets` e alinhamento de carteira).** Falta teste manual no browser + consulta de verificação das colunas vivas no Supabase antes de fechar o gate final e fazer commit. Sem push ou deploy Vercel. A prontidão de produção continua bloqueada pela revisão/correcção da RLS e pagamentos server-side.
- Baseline Git verificado (`d7bfbd0`) e 100% alinhado a `origin/main` no GitHub.
- Deploy activo de produção na Vercel confirmado pelo Director no SHA `d7bfbd0` (`Ready`).
- Supabase identificado (`iovbmppknhispxpzifby`) e auditoria de segurança concluída (Consultas 1, 2, 3, 4 e 5).
- Regressão local executada: `npm test` passou (5/5), `npm run build` passou, `npm audit` passou (0 vulnerabilidades), lint documentado com 139 falhas preexistentes.
- Checkpoint local criado na branch `fix/block-3-trip-request-stability` (commit `5692fe4`).
- No checkpoint da Fase 0 não havia alterações remotas. Na Fase 1, o Director cancelou três pedidos órfãos de 2025 no Supabase e aplicou/confirmou o índice único parcial de viagens activas. Sem push ou deploy Vercel.
- Fase 1 validada por teste manual e evidência Supabase; checkpoint local `19bc78f` na branch `fix/block-3-trip-request-stability`. Sem push ou deploy. A RLS permissiva continua a bloquear produção.

## 1. Objectivo do projecto

Concluir e lançar o MVP do eLift by DigitAfrika para mobilidade urbana em Moçambique. A prioridade é tornar fiáveis os fluxos essenciais de passageiro, motorista e operação, preservando a arquitectura e o desenho existentes. Funcionalidades secundárias ficam para depois do lançamento, salvo quando bloqueiem segurança, operação ou o fluxo principal.

## 2. Regras de colaboração e qualidade

- Antes de implementar: apresentar diagnóstico, impacto, plano, ficheiros e critérios de aceitação; aguardar aprovação explícita.
- Fazer mudanças pequenas e justificadas. Não redesenhar nem refactorizar áreas estáveis sem necessidade demonstrada.
- Não declarar funcionalidade validada apenas por leitura de código ou por diagnóstico de outra IA.
- Para cada mudança, registar evidências, verificações, limitações e instruções de reversão.
- Não guardar segredos, tokens, chaves privadas ou dados pessoais neste ficheiro.
- Codex e Antigravity devem actualizar este documento quando confirmarem um facto relevante, tomarem uma decisão técnica ou detectarem uma regressão recorrente.

## 3. Snapshot e inventário da Fase 0

### 3.1. Baseline Git e repositório
- **Repositório oficial:** [cesariochissano/eliftweb](https://github.com/cesariochissano/eliftweb.git)
- **Branch remota de produção:** `main`
- **SHA remoto verificado:** `d7bfbd0dedfa604e54bfea4c71135838a59b09ea` (`fix(home): stabilize map, refine bottom sheet interactivity and visibility`, 2026-02-24, verificado via `git ls-remote origin`).
- **Branch local de trabalho:** `fix/block-3-trip-request-stability`
- **SHA local base:** `d7bfbd0dedfa604e54bfea4c71135838a59b09ea` (idêntico a `origin/main`).
- **Commit local de Checkpoint:** `5692fe4` (`chore(phase-0): baseline checkpoint, block-3 stability and financial security hardening`).
- **Divergência remota:** 0 commits de divergência no baseline de produção (`main`). A branch de trabalho contém o checkpoint local com alterações de segurança e estabilidade, sem push para o remoto.
- **Estado no fecho da Fase 0:** Working tree limpo e congelado no commit `5692fe4`. As alterações da Fase 1 em curso ainda não estão commitadas.

### 3.2. Deploy de produção Vercel
- **Estado:** **CONFIRMADO INDEPENDENTEMENTE**.
- **Evidência:** Captura do painel Vercel (Team Deployments) fornecida pelo Director em 2026-11-03.
- **Projecto:** `eliftweb` (Workspace `jccchissano-9056`).
- **Deploy activo de Produção:**
  - **Commit SHA:** `d7bfbd0` (`d7bfbd0dedfa604e54bfea4c71135838a59b09ea`) — mensagem `fix(home): stabilize map, refine bottom sheet interactivity and visibility` (Feb 24).
  - **Ambiente:** `Production` (Current).
  - **Status:** `Ready`.
  - **Alinhamento:** Corresponde exactamente a `origin/main` (`d7bfbd0`). A branch local já contém o checkpoint `5692fe4` e não está publicada na produção.

### 3.3. Ambiente Supabase
- **Identificação do Projecto (não sensível):**
  - Project Reference: `iovbmppknhispxpzifby`
  - URL da API: `https://iovbmppknhispxpzifby.supabase.co`
  - Estado: Projecto original retomado após ter estado pausado por desuso (não foi recriado; schema e dados preservados).
  - Segredos/Chaves: Nenhuma secret ou service_role exposta na documentação.

### 3.4. Inventário de variáveis de ambiente
| Nome da Variável | Presença em `.env.example` | Presença em `import.env` | Produção (Vercel) | Papel |
|---|---|---|---|---|
| `VITE_SUPABASE_URL` | Presente (template) | Presente (configurado) | Obrigatória | Endpoint REST/Realtime Supabase |
| `VITE_SUPABASE_ANON_KEY` | Presente (template) | Presente (configurado) | Obrigatória | Chave anónima pública Supabase |
| `VITE_GOOGLE_MAPS_API_KEY` | Presente (template) | Presente (configurado) | Obrigatória | Autocomplete / Geocodificação Google |
| `VITE_APP_URL` | Ausente | Presente (configurado) | Opcional | URL base da aplicação web |
| `VITE_ENVIRONMENT` | Ausente | Presente (configurado) | Opcional | Indicador de ambiente |

### 3.5. Inventário de tabelas, funções e migrações SQL
- **Tabelas do ecossistema:** `profiles`, `drivers`, `driver_wallets`, `passenger_wallets`, `wallets`, `wallet_transactions`, `transactions`, `trips`, `messages`, `vehicles`, `assignments`, `fleets`, `saved_places`, `support_tickets`, `support_replies`, `audit_logs`.
- **Funções críticas auditadas (SECURITY DEFINER sem search_path e com EXECUTE amplo):**
  - `get_driver_balance(driver_uuid uuid)`
  - `increment_balance(user_id uuid, amount numeric)`
  - `increment_passenger_balance(user_id uuid, amount numeric)`
  - `set_trip_fleet_id()` (trigger helper)
  - `sync_profile_fleet()` (trigger helper)
- **Ficheiros SQL no repositório:**
  - Base: `supabase_schema.sql`
  - Migrações: `bloco_7_4_intelligence.sql`, `db_admin_rbac.sql`, `db_assignments_rls.sql`, `db_chat_receipts.sql`, `db_fix_all.sql`, `db_fix_rbac.sql`, `db_fix_replica.sql`, `db_fleet_financials.sql`, `db_fleet_status.sql`, `db_fleet_v4_migration.sql`, `db_passenger_wallet.sql`, `db_recovery_complete.sql`, `db_resilience_schema.sql`, `db_saved_places.sql`, `db_schema_mpesa_update.sql`, `db_schema_tips.sql`, `db_schema_trips_coords.sql`, `db_schema_update_v2.sql`, `db_support_replies.sql`, `db_trips_fleet_rls.sql`, `db_trip_service_type.sql`, `db_vehicles_rls.sql`, `db_wallet_schema.sql`.
  - Auditoria read-only: `SUPABASE_RLS_AUDIT.sql`
  - Hardening local (não aplicado): `db_security_wallet_hardening.sql`, `db_phase1_trip_request_guard.sql`

### 3.6. Auditoria de permissões Supabase — Consulta 3
- **Estado:** **CONFIRMADO E CONCLUÍDO**.
- **Data da execução:** 2026-11-03 (executado pelo Director no Supabase SQL Editor do projecto `iovbmppknhispxpzifby`).
- **Diagnóstico Crítico dos Resultados:**
  Todas as 14 tabelas no schema `public` (`assignments`, `driver_wallets`, `drivers`, `fleets`, `messages`, `passenger_wallets`, `profiles`, `promo_codes`, `saved_places`, `transactions`, `trip_events`, `trips`, `user_promo_usage`, `vehicles`) possuem permissões completas (`DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE`) concedidas a **`anon`** e **`authenticated`** (permissão padrão ampla de schema do Postgres/Supabase).
- **Implicação de Segurança:** A integridade de todo o sistema depende **exclusivamente de Row Level Security (RLS)** estar activo e de as políticas não serem permissivas por `PUBLIC`/`true`. Qualquer falha ou brecha em política RLS (como as detectadas na consulta 2 em tabelas operacionais e financeiras) expõe a tabela directamente a manipulação pelo cliente anónimo ou autenticado. Isto comprova a necessidade estrita do endurecimento planeado e da migration `db_security_wallet_hardening.sql` (a ser aplicada em staging).

#### Tabela de Resultados da Consulta 3:
| Tabela (`object_name`) | Papel (`grantee`) | Privilégios Concedidos |
|---|---|---|
| `assignments` | `anon`, `authenticated` | `DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE` |
| `driver_wallets` | `anon`, `authenticated` | `DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE` |
| `drivers` | `anon`, `authenticated` | `DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE` |
| `fleets` | `anon`, `authenticated` | `DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE` |
| `messages` | `anon`, `authenticated` | `DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE` |
| `passenger_wallets` | `anon`, `authenticated` | `DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE` |
| `profiles` | `anon`, `authenticated` | `DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE` |
| `promo_codes` | `anon`, `authenticated` | `DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE` |
| `saved_places` | `anon`, `authenticated` | `DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE` |
| `transactions` | `anon`, `authenticated` | `DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE` |
| `trip_events` | `anon`, `authenticated` | `DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE` |
| `trips` | `anon`, `authenticated` | `DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE` |
| `user_promo_usage` | `anon`, `authenticated` | `DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE` |
| `vehicles` | `anon`, `authenticated` | `DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE` |

### 3.7. Resultados reais da regressão local (executada em 2026-11-03)
| Comando | Resultado | Limitações e Observações |
|---|---|---|
| `npm test` | **PASSOU** (5/5 testes passaram, 0 falhas, 240ms) | Cobre validação de coordenadas geográficas (`GeoService`) e bloqueio seguro client-side de mocks de pagamento (M-Pesa, eMola, Cartão). |
| `npm run build` | **PASSOU** (`tsc -b && vite build`, 8.59s) | 3123 módulos transformados; bundle gerado em `dist/`. Alerta informativo de chunk JS > 500 kB (846 kB), comportamento padrão do Vite. |
| `npm run lint` | **FALHOU** (126 erros, 13 avisos, 139 no total) | **Problemas 100% preexistentes** no repositório (`@typescript-eslint/no-explicit-any`, regras de pureza com `Math.random` em animações de fundo e dependências de React hooks). Nenhuma regressão foi introduzida na branch. |
| `npm audit` | **PASSOU** (0 vulnerabilidades) | Executado contra o registry oficial `registry.npmjs.org`. Dependências transitivas corrigidas via overrides em `package.json` (`minimatch@^11.0.1`, `postcss-selector-parser@^6.1.5`). |

### 3.8. Procedimentos de Rollback e Recuperação
1. **Rollback de código na branch local `fix/block-3-trip-request-stability`:**
   - Para reverter qualquer alteração e regressar ao commit original limpo:
     `git checkout main` (ou `git reset --hard d7bfbd0dedfa604e54bfea4c71135838a59b09ea` apenas em cópia de trabalho se o utilizador aprovar explicitamente descarte de alterações).
   - Como nenhum push foi efectuado, o remoto `origin/main` permanece intocado no commit `d7bfbd0dedfa604e54bfea4c71135838a59b09ea`.
2. **Rollback de futura aplicação da migration `db_security_wallet_hardening.sql`:**
   - Caso a migration venha a ser aplicada e precise de ser revertida:
     1. Restaurar os corpos das funções a partir dos ficheiros versionados `db_schema_mpesa_update.sql`, `db_passenger_wallet.sql` e `db_recovery_complete.sql`.
     2. Reatribuir os privilégios de execução: `GRANT EXECUTE ON FUNCTION public.get_driver_balance(uuid), public.increment_balance(uuid, numeric), public.increment_passenger_balance(uuid, numeric) TO authenticated, anon, PUBLIC;`.
     3. Reverter os grants restritivos de tabela: `GRANT ALL ON TABLE public.driver_wallets, public.passenger_wallets, public.transactions TO authenticated;`.
     4. Recriar a política permissiva de update de dev em `passenger_wallets` e insert em `transactions` a partir de `db_recovery_complete.sql`.


## 4. Diagnóstico independente do Bloco 3 — Pedido de viagem

Ficheiros centrais observados:

- `src/stores/useTripStore.ts`
- `src/services/trip.service.ts`
- `src/components/home/TripRequestForm.tsx`
- `src/services/geo.service.ts`
- `src/components/home/TripActiveView.tsx`

### Constatações

1. `isActionLoading` existe na store e é usado por acções de aceitar, chegar, iniciar, concluir e cancelar viagem, geralmente com `try/finally`. `requestTrip` não o activa. O botão Confirmar já lê essa propriedade e fica desactivado enquanto ela for verdadeira.
2. Desactivar o botão melhora a interface, mas não é uma trava concorrente suficiente. A guarda tem de ocorrer sincronamente na store antes do primeiro `await`; chamadas duplicadas devem ser ignoradas ou rejeitadas sem inserir uma segunda viagem. Uma guarda baseada apenas em estado React pode não impedir dois eventos já despachados.
3. A inserção Supabase precede a actualização Zustand. Se a inserção tiver sucesso e a resposta se perder por falha de rede, a interface pode concluir que falhou e permitir nova inserção, embora a viagem exista. O cliente não consegue resolver com certeza esse caso apenas com `finally`; avaliar reconciliação/idempotência no servidor conforme schema e políticas disponíveis. **Não reintroduzir `request_key` sem verificar o schema:** o commit `ddd911a` removeu esse campo explicitamente para corrigir uma regressão crítica no pedido, indício forte de que a coluna não era compatível com a base existente.
4. A submissão actual envia coordenadas recebidas pelo formulário directamente para `requestTrip`. `GeoService.resolveGooglePlaceId` pode retornar `null`, enquanto `searchPlaces` retorna coordenadas numéricas do Nominatim. O tipo `TripDetails` marca coordenadas como opcionais. Validar presença, `Number.isFinite`, intervalos latitude/longitude e rejeitar (0,0), sem quebrar a origem legítima seleccionada pelo mapa/GPS.
5. `handleRequest` não captura erros; o store relança-os. O erro pode resultar em rejeição não tratada e feedback insuficiente. A falha tem de preservar o formulário e os dados para nova tentativa, limpar sempre o estado de carregamento e só transitar a store para `REQUESTING` quando houver confirmação/reconciliação da criação.
6. A store verifica saldo da carteira, mas não inspecciona o erro da consulta Supabase de forma explícita. A interface também verifica saldo com base no estado local. Confirmar a autoridade do saldo e o comportamento quando a consulta falha; não tratar falha de leitura como saldo válido.
7. `TripService.createTrip` lança erro de Supabase e não implementa idempotência. Necessário verificar schema, RLS, índices e constraints antes de definir correcção final.
8. `TripActiveView` mostra estado `REQUESTING` e permite cancelar; o ciclo do pedido deve ser testado com Realtime, cancelamento, actualização de página e recuperação de sessão para detectar divergências entre servidor e store.
9. O schema de referência `supabase_schema.sql` declara política `Public Usage` para `trips`; confirmar no projecto real se continua activa. Se estiver, utilizadores podem aceder/modificar dados fora do seu papel. Tratar como gate de segurança prioritário.

### Plano executado para o Bloco 3

1. A store valida endereços e coordenadas para todos os chamadores e rejeita valores ausentes, não finitos, fora do intervalo e (0,0). Os 2 testes de `GeoService.isValidCoordinates` cobrem limites, coordenadas inválidas e Moçambique.
2. `requestTrip` verifica sincronamente `isActionLoading` e estado `IDLE`, activa loading antes do primeiro `await` e limpa em `finally`; o botão já ficava desactivado durante o loading.
3. O formulário captura falhas, preserva selecções e mostra mensagem útil; erros de consulta de saldo são tratados explicitamente.
4. Não foi reintroduzido `request_key`, devido à remoção histórica em `ddd911a`. Uma perda da resposta após inserção bem-sucedida ainda pode deixar resultado incerto; idempotência/reconciliação do lado do servidor está pendente de validar o schema e Supabase de staging.
5. Falta testar em staging a criação, duplo clique real, falhas de rede/servidor, retry, Realtime e refresh antes de marcar o bloco como validado.

### Escopo provável, sujeito à inspecção do schema

- `src/stores/useTripStore.ts`
- `src/components/home/TripRequestForm.tsx`
- `src/services/trip.service.ts` apenas se a estratégia de idempotência/reconciliação exigir mudança no serviço.
- Migração SQL apenas se a solução escolhida necessitar de constraint ou RPC e após rever schema, RLS e compatibilidade do deploy.
- Testes correspondentes, após aprovação do plano de implementação.

## 5. Plano de finalização por fases

As fases são gates de lançamento. As páginas já existirem não significa que estejam operacionais ou seguras.

### Fase 0 — Recuperar baseline e tornar mudanças reversíveis

- Confirmar o repositório Git correcto, remote, branch de produção, commit publicado e estado de trabalho; recuperar o clone com histórico se o ZIP/pasta não o incluir.
- Identificar ambientes Supabase/Vercel, variáveis obrigatórias, migrações já aplicadas e domínio de produção sem expor segredos.
- Registar baseline de build/lint e erros conhecidos. Definir ambiente de staging e procedimento de rollback.
- **Saída:** concluída localmente. Clone limpo de `main` no commit `d7bfbd0`; director confirmou que Vercel está alinhada ao Git; mudanças isoladas em branch local. Falta apenas confirmar SHA do deploy via Vercel se for necessária prova independente.

### Fase 1 — Pedido de viagem do passageiro

- Estabilizar Bloco 3: origem/destino, cotação, pagamento escolhido, prevenção de duplicados, erro/retry e persistência do estado.
- **Saída:** viagem criada uma única vez em condições de repetição/rede incerta; feedback de falha e recuperação sem perder selecções.
- **Estado actual (implementação local em curso):** validação comum de rota/tarifa/métricas; pagamento em dinheiro como única opção; pedidos para terceiros/notas suspensos enquanto os eventos da viagem tiverem leitura demasiado ampla; pesquisa de viagem activa antes da criação e reconciliação após erro de resposta; migration de índice único parcial preparada para impedir duas viagens activas por passageiro. Capturas do fluxo revelaram tarifa `--- MT`: o ecrã mostrava “Sua localização atual”, mas a origem GPS não era fornecida ao cálculo. A origem agora deriva das coordenadas GPS válidas e pode ser editada; partida e destino têm acções de edição independentes. Se a geolocalização falhar, o pedido fica sem tarifa até seleccionar manualmente uma partida. **Teste manual do Director em 2026-11-04:** tarifa calculada e formulário avançou até ao ecrã `REQUESTING` / “Procurando Motorista”. Isto confirma o envio do pedido pelo fluxo visual, mas não confirma recepção pelo motorista nem persistência/atribuição verificada no banco.
- **Fase 1 concluída (2026-11-04):** Director confirmou manualmente tarifa e ecrã `REQUESTING`, cinco cliques produziram um único pedido persistido para a conta de teste, F5 sincroniza e recupera a viagem sem travar, cancelamento corrigido retorna ao início, três pedidos antigos sem motorista foram cancelados, preflight devolveu zero duplicados e o índice `trips_one_active_per_passenger_uq` foi confirmado no catálogo. Regressão local 16/16 e build/TypeScript passaram. Commit local `19bc78f`; sem push/deploy.
- **Gate de produção continua separado:** rever/corrigir a RLS permissiva de `trips` e demais tabelas antes de usar dados reais ou lançar. Esta fase não validou recepção/aceitação do motorista, concorrência entre sessões nem falha real de rede; esses cenários são Fase 2/segurança transversal.

#### Ordem de fecho da Fase 1

1. **Teste manual do passageiro no browser local — concluído em 2026-11-04.** Com conta de teste, o Director confirmou tarifa e `REQUESTING`, clicou cerca de cinco vezes e a consulta Supabase mostrou um único novo pedido. Após F5, a app sincronizou e a viagem reapareceu sem travar. Após a correcção do cancelamento, confirmou que a app retorna ao início. O ID antes/depois do F5 não foi registado; a consulta posterior correlacionou o pedido com a conta de teste. O Codex tentou inspeccionar o browser, mas a ferramenta bloqueou a automação por não conseguir determinar o URL; a evidência ficou manual.
2. **Confirmar persistência e preflight no Supabase — concluído.** Consulta por passageiro confirmou um pedido novo da conta de teste; após cancelar os três pedidos órfãos de 2025, o preflight global devolveu zero linhas.

   ```sql
   SELECT passenger_id, COUNT(*) AS active_trip_count,
          ARRAY_AGG(id ORDER BY created_at DESC) AS trip_ids
   FROM public.trips
   WHERE status IN ('REQUESTING', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS')
   GROUP BY passenger_id
   HAVING COUNT(*) > 1;
   ```

3. **Aplicar e verificar a guarda.** O Director executou `db_phase1_trip_request_guard.sql` após o preflight vazio. A consulta de catálogo confirmou `trips_one_active_per_passenger_uq` como índice único parcial em `public.trips(passenger_id)` para os estados activos. O gate DB de prevenção de duplicados está concluído. Esse índice não corrige a RLS permissiva, que continua a bloquear o lançamento com utilizadores/dados reais.

   ```sql
   SELECT indexname, indexdef
   FROM pg_indexes
   WHERE schemaname = 'public'
     AND indexname = 'trips_one_active_per_passenger_uq';
   ```

   Esse índice protege duplicação; não corrige a RLS permissiva, que continua a bloquear o lançamento com utilizadores/dados reais.
4. **Rever e criar checkpoint Git local — concluído.** Diff revisto; `npm test` 16/16; `npm run build` (inclui `tsc -b`) passou; `git diff --check` passou. Commit local `19bc78f` na branch `fix/block-3-trip-request-stability`. Reversível; sem push/deploy.
5. **Fechar o gate — concluído para o fluxo passageiro.** Pedido confirmado no browser; um insert sob cinco cliques; recuperação visual após F5; persistência associada à conta; índice único confirmado; regressão/build aprovados. RLS permanece bloqueador separado de produção.

**Fora da Fase 1:** verificar que o pedido chega ao motorista, aceitação exclusiva, chegada, início, conclusão e cancelamento. São trabalho da Fase 2. O fluxo financeiro seguro e as permissões RLS continuam gates transversais; o botão de carteira permanece indisponível.

### Fase 2 — Ciclo operacional passageiro ↔ motorista

- Descoberta e aceitação exclusiva foram confirmadas manualmente em duas sessões locais; código agora reconcilia pedidos, remove conflitos imediatamente e usa polling de recuperação de 4s. Fecho final requer reteste no browser e valores persistidos coerentes.
- **Teste manual adicional do Director (2026-11-04):** ciclo desde o pedido, aceitação, chegada, início com movimento simulado e conclusão foi percorrido nas duas sessões; o Director relata que esse fluxo está correcto. Capturas mostram mensagens nos dois sentidos, nomes dos perfis e recibos visuais no chat. Os estados no banco não foram consultados individualmente.
- **Diagnóstico confirmado em 2026-11-04:** o painel aceitava via `useDriverStore`, mas o estado de navegação lê `useTripStore`; a aceitação limpava a lista sem activar a viagem nessa store. A subscrição do motorista só ouvia INSERT e não carregava pedidos já existentes quando ficava online. A tela do passageiro e do motorista também continha nome, carro, matrícula, rating, distância, telefone e acções de interface fictícios/inertes.
- **Histórico disponível:** clone local começa no commit `d50eebd` de 2026-01-08, tem `origin/main` até `d7bfbd0` de 2026-02-24 e não contém branches/tags/commits de Dezembro de 2025. A varredura de objectos não encontrou commits antigos recuperáveis. Não é possível reconstruir pelo Git local a versão anterior à regressão relatada; solicitar futuramente backup, export do Antigravity ou cópia de implantação antiga.
- **Incidente de descoberta e divergência de versões (2026-11-04):** Director reportou pedido não visível; a consulta confirmou uma linha recente `REQUESTING` sem motorista. Em captura posterior, dois motoristas (browser local e domínio Vercel no telemóvel) receberam simultaneamente o mesmo percurso, com temporizadores de 18s/17s; passageiro ainda estava `REQUESTING`, logo o teste foi capturado antes de aceitar. Isso confirma fan-out aos motoristas, não falha de entrega nessa tentativa. Vercel mostra rating/distance placeholders do snapshot antigo, enquanto o local mostra o preço `0 MT` contra `110 MT` no Vercel. Versões/backend exactos e preço persistido ainda precisam ser comparados; não usar teste cruzado para validar a aceitação atómica, pois o Vercel não tem as alterações locais de aceitação. A correcção local de descoberta original (backfill pós-SUBSCRIBED, poll 8s, disponibilidade por viagem realmente atribuída, erro visível) passou testes/build e recebeu reteste manual; a reconciliação mais recente ainda precisa reteste. Sem commit/push/deploy.
- **Reteste manual local (2026-11-04):** Director testou novamente com dois motoristas na mesma versão local. A viagem foi aceite por apenas um; o outro recebeu conflito e a tela actualizou depois de algum tempo. Confirma exclusividade e recuperação eventual no cenário observado. O atraso percebido deve ser refinado: preservar Realtime como via primária, remover imediatamente o pedido da lista do motorista perdedor após conflito e fazer o polling de recuperação reconciliar também pedidos que já não estão `REQUESTING`; avaliar intervalo de fallback de 3–5s com atenção à carga Supabase. A consulta de preço não encontrou linhas por não existir pedido activo naquele momento; os campos persistidos continuam pendentes numa nova corrida.
- **Chat no código actual:** há envio optimista, canal Realtime e estados `sent`/`delivered`/`read`; a captura manual mostra conversa cruzada e recibos visuais. A consulta de código detectou risco de duplicar a mensagem local quando INSERT Realtime chegava antes da resposta do INSERT, e falha de envio desaparecia sem feedback. A correcção local deduplica esse caso, preserva o texto e informa a falha. Não há indicador Realtime de “a escrever” nesta cópia; os estados exactos persistidos ainda não foram auditados no banco.
- **Correcção local em curso (2026-11-04):** aceitação usa UPDATE condicional `id + status REQUESTING + driver_id IS NULL`, retorna a linha confirmada e activa imediatamente a navegação. Chegada, início e conclusão agora exigem estado anterior correcto e `driver_id` do utilizador, e só actualizam a store com a linha retornada. Cancelamento exige conta autenticada participante, estado activo e linha afectada. Botões de transição bloqueiam repetição enquanto carregam e apresentam falha. O painel carrega pedidos existentes quando online, deduplica por ID e processa INSERT/UPDATE/DELETE. Dados de motorista e passageiro vêm dos perfis/veículo activo quando disponíveis; telefone só aparece com número real. Partilha usa Web Share/clipboard, SOS do motorista liga para 112 e o passageiro abre o fluxo de acidente. O mapa ainda requer configurar um provedor de tiles válido.
- **Verificação local após alterações (2026-11-04):** `npm test` passou 16/16; `npx tsc -b` passou; `npm run build` passou fora da sandbox com 3127 módulos e aviso do bundle JS de 1,025.89 kB (>500 kB); `git diff --check` passou. Testes existentes não cobrem aceitação concorrente, transições de estado ou recibos do chat.
- **Base versionada tinha chamadas incompletas:** no passageiro, o ícone de telefone não tinha handler; no motorista, usava um número fixo `+258840000000`. A versão anterior também mostrava acções de share/SOS sem handler. As funcionalidades foram ligadas a perfil/rotas disponíveis ou deixadas fora quando sem dados reais; confirmar no browser.
- **Limite de segurança:** o UPDATE condicional impede dois vencedores para o mesmo pedido, mas as políticas RLS anteriormente auditadas continuam demasiado permissivas. Esta alteração não corrige a autorização no servidor e não torna a fase pronta para produção.
- Confirmar cancelamento e regras de transição para ambos os papéis; verificar que nenhum estado local afirma sucesso antes de confirmação adequada.
- **Saída:** fluxo completo testado ponta a ponta em duas sessões autenticadas e dados persistidos coerentes.
- **Estado do gate após reteste (2026-11-04):** fluxo completo e concorrência de aceite foram exercitados manualmente antes da última correcção local. A UX de conflito e reconciliação foram corrigidas no código; gate permanece aberto até reteste manual pós-correcção e confirmação dos estados/valores persistidos. Regressão mínima: solicitação; entrega em ambas sessões; um vencedor; perdedor sem cartão obsoleto; preço/nome conforme dados disponíveis; chegada/início/conclusão; refresh em ambos os papéis; cancelamento permitido/bloqueado conforme estado; chat e recibos visíveis. Segurança/RLS permanece um gate separado para produção.
- **Correcção de reconciliação e cartão do motorista (2026-11-04):** polling de 4s substitui 8s; cada resposta do Supabase agora reconcilia add/remove e protege contra respostas antigas que tentem ressuscitar uma viagem aceita/cancelada. O motorista que perde remove o cartão na hora e faz uma consulta pontual após falha de aceite para distinguir conflito de pedido ainda aberto. Cartões obsoletos são removidos antes da consulta de perfil. Realtime continua a via primária. O cartão usa nome de perfil quando a RLS permite, deixa de inventar avaliação/viagens e mostra “Preço indisponível” para valores nulos/inválidos em vez de convertê-los silenciosamente em `0 MT`; zero gravado continua visível para investigação da tarifa. Adicionados testes unitários da reconciliação. Verificação nesta sessão: `npm test` passou 19/19; `npm run build` passou com 3128 módulos transformados e aviso de bundle JS de 1,030.15 kB (>500 kB); `git diff --check` passou. Persistência/preço precisa de consulta Supabase, pois não há conector de banco nesta sessão.

### Fase 3 — Segurança e prontidão do motorista/frotista

- Validar aprovação documental, activação, disponibilidade, veículos, associação motorista-veículo, permissões e RLS.
- Rever painéis do motorista e frotista contra operações reais e dados Supabase, incluindo estados vazios/erro.
- **Saída:** apenas utilizadores e veículos autorizados recebem/operam viagens; gestão de frota essencial demonstrada.

### Fase 4 — Administração e suporte operacional

- Validar papéis admin/service admin, autorização de cada operação no servidor/RLS, aprovação de contas/documentos, gestão de frotas, tickets e visão de viagens.
- Rever trilho de auditoria, erros accionáveis e capacidade de suporte durante uma viagem.
- **Saída:** equipa consegue aprovar, suspender, acompanhar e resolver operações essenciais sem privilégios indevidos.

### Fase 5 — Pagamentos e reconciliação

- Confirmar política de cobrança (dinheiro/carteira), RPCs, comissão, atomicidade, repetição segura, reembolsos/erros e reconciliação administrativa.
- Testar saldo desactualizado, pagamentos duplicados, falha parcial e conclusão offline; não assumir que avisos de erro equivalem a liquidação.
- **Saída:** cada viagem concluída tem estado e registo financeiro reconciliáveis; fluxos não suportados ficam explicitamente desactivados no MVP.

### Fase 6 — Gate de lançamento e estabilização

- Rever autenticação e recuperação de sessão, RLS, chaves e configuração por ambiente, domínio/redirects, erros de console, experiência móvel e desempenho básico.
- Executar regressão completa em staging, checklist de produção e smoke test após deploy; manter rollback disponível e monitorização de falhas.
- **Saída:** evidência assinada por fluxo, versão implantada identificável e plano de suporte/rollback pronto.

### Pós-lançamento (fora do gate inicial)

Melhorias guiadas por dados e feedback: optimização de mapas/rotas, notificações, promoções avançadas, carteira e experiência adicional. Só entram antes do lançamento se forem dependências comprovadas dos gates acima.

## 6. Registo de regressões, decisões e reversões

Manter entradas novas no topo. Usar commit/hash ou identificador de incidente quando disponível; não substituir uma ocorrência antiga por uma nova.

| Data | Área/versão | Sintoma e passos para reproduzir | Causa confirmada (ou hipótese) | Correcção/decisão | Evidência de regressão | Reversão |
|---|---|---|---|---|---|---|
| 2026-12-15 | App do Passageiro (Blocos A–F) — eliminação de modo Demo e fluxos incompletos | Endereços saíam como `Local (-25.xxxx, 32.xxxx)`; mapa usava tiles CARTO com aviso de chave e simulação de 90s em `IN_PROGRESS` ignorando o motorista real; editar Partida/Destino nunca mostrava sugestões; conclusão `COMPLETED` fechava tudo sem recibo/avaliação; rota `/passenger/tickets` inexistente; Wallet consultava `wallets` inexistente; `Home.tsx`, `Auth`, `Settings.tsx`, `FAQ.tsx` e `Menu.tsx` tinham botões inertes, loops de papel ou texto inconsistente | `GeoService` tratava o placeholder `INSERIR_API_KEY_AQUI` como chave Google válida sem cair para Nominatim; `Map.tsx` tinha `useTripSimulation` e `useMemo` em eventos; `Home.tsx` enviava `driverLocation={undefined}`; `TripRequestForm.tsx` condicionava sugestões a `!destination`; `useTripStore.ts` chamava `resetTrip()` no `COMPLETED`; `WalletService` consultava `wallets` em vez de `passenger_wallets`; `App.tsx`/`ProtectedRoute` entravam em conflito para papéis não-passageiro | Aplicados os Blocos A–F localmente: validação de chave placeholder + fallback Nominatim/OSRM (`GeoService`, `useGoogleMapsLoader`); remoção de simulação e ligação real a `drivers` + OSM default (`Map.tsx`, `Home.tsx`); correcção de roteamento por papel e sync `useAuthStore` (`App.tsx`, `ProtectedRoute`, Auth, `Menu`, `Profile`, `DynamicHeader`); correcção de edição/debounce/favoritos `saved_places`/promoções/repetir viagem (`TripRequestForm`, `HomeDashboard`, `RecentActivityList`, `Promotions`); recibo final + avaliação `PASSENGER_RATING` em `trip_events` + notificações `TripNotification` (`TripActiveView`, `useTripStore`, `Trips`); criação de `Tickets.tsx` + correcção `ContactSupport`/`ReportAccident`/`Settings`/`FAQ`/`Terms`; alinhamento read-only de `WalletService` a `passenger_wallets` e métodos `Em breve` | `npm test` passou **22/22** (inclui 3 novos testes de chave/bearing/promo); `npx tsc -b` passou (0 erros); `npm run build` fora da sandbox passou (3129 módulos em 9.36s, chunk JS 1,067.79 kB); `git diff --check` passou. `npm run lint` global falha com 149 problemas (140 erros, 9 avisos preexistentes `@typescript-eslint/no-explicit-any` / `set-state-in-effect`), com 0 erros nos ecrãs principais reescritos (`Home.tsx`, `Map.tsx`, `Tickets.tsx`, `Menu.tsx`, `Settings.tsx`, `ProtectedRoute.tsx`). Falta validação manual no browser e inspeção SQL das colunas vivas no Supabase (conector MCP sem permissão `-32600`) | Reverter por `git checkout -- ...` / branch local `fix/block-3-trip-request-stability` e remover `src/pages/passenger/Tickets.tsx` + `tests/elift-intelligence.promo.test.mjs`; nenhuma migration, escrita Supabase ou deploy foi executada |
| 2026-11-04 | Fase 2 — transições e chat | Director confirma ciclo pedido → aceite → chegada → início com movimento simulado → conclusão; captura seguinte mostra chat funcional nos dois sentidos, nomes reais e checks de recibo | Transições de serviço actualizavam por ID sem estado de origem, driver atribuído ou confirmação de linha; no chat, corrida INSERT/Realtime podia duplicar a mensagem e falha removia-a sem aviso | UPDATEs de chegada/início/conclusão agora são condicionais a estado e motorista, retornam linha e propagam erros; cancelamento confere participante + estado activo. UI bloqueia repetição, mostra erro de conflito no radar quando outro motorista aceita e informa falhas nas transições. Chat deduplica e preserva rascunho quando falha. Captura valida chat visualmente, não os valores exactos no banco | `npm test` 16/16; TypeScript/build passaram. Ainda falta disputar aceitação em duas sessões e inspeccionar persistência dos estados de mensagem. RLS continua ampla e bloqueia uso de produção | Checkpoint local da Fase 2; sem migration, mutação Supabase ou deploy |
| 2026-11-04 | Gate Fase 2 — validação local do código | Após corrigir aceitação, transições, sincronização de pedidos, perfil, chamada e chat, executar regressão e build | O primeiro build dentro da sandbox falhou em Vite `realpath` com `EPERM`; a execução local autorizada fora da sandbox concluiu | `npm test` passou 16/16; `npx tsc -b` passou; `npm run build` passou com 3127 módulos e aviso de bundle JS 1,026.56 kB (>500 kB); `git diff --check` passou. Testes existentes não cobrem as operações de viagem nem recibos | Logs dos comandos nesta sessão; nenhuma alteração no Supabase ou deploy. Director confirmou manualmente fluxo completo e chat. Faltam reteste de descoberta, concorrência de aceitação e verificação no banco dos recibos | Nenhuma reversão necessária; bundle grande fica registado como optimização posterior |
| 2026-11-04 | Fase 2 — aceitação, ciclo completo, chat e mapa | Motorista Paulo aceitou a viagem; primeiro painel voltou ao radar. Depois, Director percorreu chegada, início, movimento simulado e conclusão; abriu chat durante a viagem. Mapa mostra `API KEY REQUIRED` | Aceitação actualizava `trips` por ID e limpava `incomingRequests`, mas não actualizava `useTripStore`; escuta cobria só INSERT. Perfil do motorista era falso. Git local não contém histórico de Dez-2025. Chat tem recibos, mas podia duplicar mensagem por corrida INSERT/Realtime e não mostrava falha. Chamadas no snapshot Git eram ausente/fixa; CARTO sem credencial válida/configurada | Implementação local: aceitação condicional e estado imediato; pedidos existentes + Realtime; dados reais quando disponíveis; telefone vinculado ao perfil, partilha funcional, SOS do motorista para 112, reporte de acidente no passageiro; deduplicação de chat e feedback de envio. Recuperação histórica pendente de backup/export antigo. Provedor do mapa continua pendente | Director confirma ciclo de viagem ponta-a-ponta e chat aberto; fontes confirmam código dos recibos. As novas alterações ainda não foram verificadas por build/teste/browser. RLS permanece bloqueador de produção | Reverter as alterações nos ficheiros listados pelo `git diff`; nenhum dado Supabase, migration ou deploy foi alterado |
| 2026-11-04 | Fase 1 — atribuição e contagem Lift Carga | Consultada a actividade recente por passageiro após os cinco cliques | Uma viagem das 09:12 e a anterior das 08:43 pertencem à mesma conta de teste; ambas estão agora `CANCELLED`. A viagem das 09:12 é o único novo registo no teste de cinco cliques; as três viagens órfãs de 2025 pertenciam a outro passageiro | Persistência e um único pedido no teste de cinco cliques confirmados; ambas as viagens de teste estão canceladas. Guarda DB permanece activa | Director enviou consulta SQL com contagem, serviço, estados e timestamps; IDs e UUIDs omitidos do documento de continuidade | Nenhuma reversão necessária; preservar os registos e seus estados terminais |
| 2026-11-04 | Fase 1 — atribuição da viagem de teste | Uma consulta recente filtrada por um UUID antigo devolveu zero linhas | O UUID usado era dos pedidos órfãos de 2025, não da conta autenticada do teste; a consulta posterior identificou a conta correcta e confirmou os dois pedidos | Atribuição resolvida por consulta recente de Lift Carga com `passenger_id`; registar apenas estado e contagem, sem identificadores pessoais | Director enviou consulta SQL com ambos os registos e o mesmo `passenger_id` da conta de teste; identificadores omitidos | Nenhuma alteração; não expor endereços ou identificadores pessoais na consulta |
| 2026-11-04 | Fase 1 — migration de guarda de duplicados | Após o preflight global retornar zero linhas, aplicada a migration e consultado o catálogo de índices de `public.trips` | Índice `trips_one_active_per_passenger_uq` aparece como UNIQUE parcial em `passenger_id` para `REQUESTING`, `ACCEPTED`, `ARRIVED`, `IN_PROGRESS` | Marcar guarda DB aplicada e confirmada; preservar o rollback `DROP INDEX IF EXISTS public.trips_one_active_per_passenger_uq`, após avaliar dependências | Director enviou definição de `pg_indexes` mostrando a condição parcial correcta | Reversão técnica remove apenas o índice; não altera registos de viagem |
| 2026-11-04 | Fase 1 — preflight antes do índice | Consulta de duplicados activos executada depois da limpeza dirigida dos três registos antigos | Não existiam duplicados activos no resultado desse preflight | Preflight elegível para a guarda de índice parcial; execução da migration foi reportada depois. Consultar o catálogo para confirmar o índice | Director enviou resultado `Success. No rows returned` da consulta agrupada por `passenger_id` | Nenhuma alteração nesta verificação; se repetir e encontrar linhas, parar a migration e investigar |
| 2026-11-04 | Fase 1 — cliques repetidos no pedido Lift Carga | Após cancelar uma viagem, Director pediu outra Lift Carga e clicou cerca de cinco vezes no botão de confirmação | Código da mesma aba verifica `isActionLoading` e estado `IDLE` sincronamente antes de qualquer `await`; ao primeiro envio activa o bloqueio, e o botão fica desactivado | Consulta por passageiro confirmou um pedido anterior e um único novo pedido às 09:12; ambos estão cancelados. Três pedidos órfãos `REQUESTING` sem motorista de 2025 foram cancelados e o preflight global devolveu zero. Índice parcial depois aplicado e confirmado | SQL read-only confirmou dois pedidos da conta de teste, não cinco novos inserts; identificadores omitidos do contexto | Sem regressão observada no teste de cinco cliques; a guarda de banco pode ser revertida apenas removendo o índice, após avaliar risco |
| 2026-11-04 | Fase 1 — pós-cancelamento passageiro | Depois de cancelar, o mapa continuava preso à rota, o painel mostrava o badge `CANCELLED` e ainda oferecia “Cancelar” | O código permitia que um evento Realtime terminal reescrevesse o estado global após o reset; o painel não tinha vista para estados terminais/offline | Ignorar actualizações Realtime `CANCELLED`/`COMPLETED` como viagens activas; após cancelamento confirmado limpar a rota local; mostrar estado terminal/pendente e erro de cancelamento de forma explícita | Director confirmou manualmente que, após cancelar novamente, a app retorna ao início. Correcção passou `npm test` 16/16, `npm run build` e TypeScript (3127 módulos, JS 1,022.02 kB, aviso de chunk >500 kB); `git diff --check` passou | Reverter mudanças em `src/services/trip-realtime.ts`, `src/stores/useTripStore.ts`, `src/components/home/TripActiveView.tsx`, `src/pages/passenger/Home.tsx` e `tests/trip-realtime.test.mjs` |
| 2026-11-04 | Fase 1 — recuperação após F5 | Passageiro pediu uma viagem, actualizou a página e aguardou sincronização | Recuperação da viagem activa funciona no browser local; a confirmação foi visual e ainda não foi comparado o ID da linha no Supabase | Marcar recuperação visual após F5 como teste manual aprovado; manter persistência/identidade da mesma linha pendente até consultar o banco | Director observou sincronização e reaparecimento da viagem sem travamento após F5 | Sem alteração de código; se regressar, verificar `rehydrateActiveTrip` e `TripService.getActiveTrip` |
| 2026-11-04 | Fase 1 → descoberta do motorista | Director submeteu uma viagem e viu a tarifa calculada e o ecrã “Procurando Motorista” | Teste manual confirma apenas a transição visual para `REQUESTING`; recepção do motorista e persistência não foram verificadas. Inspecção adicional: `TripService.acceptTrip` faz update por ID, sem guarda condicional de estado/atribuição | Registar evidência como validação manual parcial; próximo passo é garantir aceitação atómica no servidor/RLS e validar com passageiro + motorista em duas sessões | Director confirma o teste manual no ambiente local; código mostra subscrição INSERT no dashboard do motorista e update de aceitação sem condição de concorrência. Confirmação no Supabase/staging pendente | Ainda sem alteração de código para aceitação; solução futura deve usar RPC/UPDATE condicional com autorização e teste concorrente, depois migração reversível |
| 2026-11-04 | Home UI — Responsividade e ServiceGrid | Imagens 3D colapsadas em cartões de serviço (Bike e Txopela como traços de 1px, Drive cortado pelo badge CONFORTO); vazio branco de >300px ao rolar a página até ao fundo | `NewServiceCard` usava `h-[70%]` dentro de `flex-1 h-full` sem `min-h-0` e `ServiceGrid` tinha `aspect-square`/`aspect-[21/9]` que espremiam a altura útil para <15px em ecrãs estreitos; vazio inferior vinha do acúmulo triplo de padding fantasma (`pb-[120px]` no scroll container + `pb-24` no wrapper motion + `mb-24` em `RecentActivityList`, mesmo vazia) | Altura explícita e fluida nos cartões (`h-[105px] xs:h-[115px] sm:h-[130px]`), padding `p-2.5 sm:p-3`, imagem com `min-h-0` e `max-h-[85px] object-contain`; remoção do `pb-24` e `mb-24` redundantes, fixando `pb-24 sm:pb-28` apenas para a barra flutuante; Hero banner com altura e padding responsivos | `npm test`: 14/14 passaram; `npx tsc -b`: passou limpo (0 erros); layout sem cortes em resoluções compactas (299px-428px) e desktop | Desfazer alterações nos 4 ficheiros (`NewServiceCard.tsx`, `ServiceGrid.tsx`, `HomeDashboard.tsx`, `RecentActivityList.tsx`) via git checkout |
| 2026-11-03 | Fase 1 — pedido de viagem | Pedido podia usar carteira sem liquidação segura; timeout após insert podia induzir duplicação; métricas do payload eram parseadas permissivamente; capturas mostraram `--- MT` apesar de “Sua localização atual” | Carteira não tem backend seguro; store só travava no estado local; não havia constraint de uma viagem activa por passageiro; `trip_events` tem leitura ampla; pickup GPS era exibido como texto, sem coordenadas no cálculo | Dinheiro como único método seleccionável; validação tipada; recuperação idempotente; suspensão de pedido para terceiros/notas para não expor PII em eventos; migration `db_phase1_trip_request_guard.sql` adiciona índice único parcial após preflight, sem apagar duplicados; pickup passa a derivar de GPS válido; partida e destino editáveis individualmente | `npm test`: 14/14; `npx tsc -b`: passou; `npm run build`: passou (3126 módulos, JS 1,020.69 kB e aviso Vite >500 kB); `git diff --check`: passou. Browser não automatizado (URL não confirmado pela ferramenta); teste manual duplo clique/F5, migration e persistência continuam pendentes. RLS pública de `trips` continua bloqueador de produção | Branch `fix/block-3-trip-request-stability`; migration reversível removendo índice `trips_one_active_per_passenger_uq`; código local ainda sem commit |
| 2026-11-03 | Bloco 3 — pedido de viagem | Duplo clique, locais inválidos e erros sem feedback/retry | Store não tinha trava nem validação comum; formulário deixava a rejeição escapar | Validação em `GeoService`, guarda/loading e `finally` no store, captura de erro no formulário e verificação de erro de saldo | Build passou; 2 testes unitários passaram; lint continua com 138 erros/13 avisos no repo; sem E2E. Ainda pendente de staging | Branch local `fix/block-3-trip-request-stability`; alterações em 3 ficheiros de código |
| 2026-11-03 | Dependências | `npm audit` inicial encontrou 22 advisories (15 altas) | Lockfile incluía versões transitivas vulneráveis | `npm audit fix` sem `--force` e overrides transitivos `minimatch@^11.0.1` e `postcss-selector-parser@^6.1.5` | `npm audit` encontrou 0 vulnerabilidades; build e testes passaram após actualização | `package-lock.json` e overrides em `package.json`; reverter juntos se surgir incompatibilidade comprovada |
| 2026-11-03 | Segurança Supabase | Schemas/migrações locais incluem políticas `Public Usage` em tabelas operacionais | Políticas permissivas não são anuladas por políticas restritas aditivas; migração de mensagens remove nome divergente | Criado `SUPABASE_RLS_AUDIT.sql` só de leitura; não foram aplicadas mudanças remotas sem acesso ao projecto | Código SQL local inspeccionado; estado real das políticas ainda não consultado; automação do browser não conseguiu validar URL para leitura | Nenhuma alteração ao banco |
| 2026-11-03 | Supabase pausado | Projecto ficou pausado por falta de uso | Director confirma que será retomado o mesmo projecto e preservado o ambiente existente | Após resume, executar auditoria read-only RLS e validar Bloco 3 no ambiente restaurado; não assumir que o schema ficou limpo | Estado informado pelo director; políticas reais ainda pendentes de consulta | Sem alterações de banco nesta etapa |
| 2026-11-03 | Supabase Studio no Chrome | `Failed to execute 'removeChild' on 'Node': The node to be removed is not a child of this node` ao abrir o painel; director desactivou todas as extensões e o erro persistiu | Pode haver tradução nativa/cache ou incompatibilidade do Studio/browser; a mensagem isolada não confirma avaria do banco nem causa única | Próximo diagnóstico: hard reload; abrir no modo incógnito/outro browser actualizado; se persistir, limpar dados do site supabase.com e contactar suporte Supabase com captura e browser/versão | Captura de ecrã + confirmação de que extensões foram desactivadas sem resolver; estado do projecto/banco não alterado ou verificado por esse erro | Não aplicável; incidente da interface do dashboard |
| 2026-11-03 | Supabase — funções de saldo | Resultado live reporta `EXECUTE` de `PUBLIC`, `anon` e `authenticated` para `increment_balance`, `increment_passenger_balance` e `get_driver_balance` | Corpos versionados mostram funções `SECURITY DEFINER` que aceitam ID/valor do chamador sem validação de identidade; confirmar corpo live e permissões das tabelas | Tratar como bloqueador financeiro: remover crédito cliente não verificado, permitir execução apenas ao backend confiável e proteger a leitura de saldos. Migration depende das saídas restantes do audit e da estratégia de pagamento | Resultado live enviado pelo director; definições locais em `db_schema_mpesa_update.sql`, `db_passenger_wallet.sql` e `db_recovery_complete.sql`; resto do audit pendente | Não aplicar rollback por nome sem conhecer overloads, corpo live, políticas e dependências dos chamadores |
| 2026-11-03 | Repositório e produção | `.git` ausente na pasta `eliftweb-main`; correspondência com Vercel precisava confirmação | Cópia corresponde a `main`; director confirma Vercel alinhada ao Git | Clone separado e branch local `fix/block-3-trip-request-stability`; produção continua no baseline de `main` | Comparação local de 230 ficheiros e captura/declaração do director; SHA da implantação não verificado independentemente | Reverter alterações no clone com commit/branch depois de validar o efeito |
| 2026-11-03 | Histórico do pedido | Commit `ddd911a` lista `remove request_key` como correcção de regressão crítica | Campo de payload/schema provocou regressão anterior; causa detalhada e schema remoto ainda não revistos | Não reintroduzir `request_key` sem confirmar migração e compatibilidade | Diff do commit GitHub mostra a remoção explícita do campo no payload de criação de viagem | Reverter qualquer tentativa de reinserção sem schema/rollback comprovados |
| 2026-11-03 | Segurança financeira — wallet RPCs/cartões | Auditoria real encontrou EXECUTE público em cinco funções SECURITY DEFINER; incrementos recebem utilizador/valor; query 2 tem políticas públicas permissivas e query 3 foi recebida truncada | Confirmado nos resultados 2, 4 e 5; function_settings é NULL nas cinco funções. Incrementos aceitam crédito sem identidade/pagamento; getter aceita UUID arbitrário. Providers client-side simulam SUCCESS; cliente tinha fallback para update directo de carteira; formulário guardava PAN/validade em localStorage | Implementação local: top-ups M-Pesa/eMola/cartão desactivados com aviso; formulário de cartão removido e cartões locais antigos apagados; removidos RPC/direct update, gravação de ledger e tentativas client-side de liquidar viagem; stubs falsos agora falham explicitamente; criada `db_security_wallet_hardening.sql` para fixar search_path, validar montante, revogar execução client-side e reduzir grants de wallets/transactions. `db_wallet_schema.sql` já não define top-up simulado nem RPC inseguro de pagamento. Nenhuma migration aplicada no Supabase | `npm test`: 5 testes passaram; `npx tsc -b`: passou; build passou com warning de chunk JS >500 KB; `npm audit`: 0 vulnerabilidades confirmadas contra o registry. Query 3 completa, revisão SQL e aplicação em staging ainda pendentes. Outras políticas públicas de `profiles`, `drivers`, `messages` e `trips` continuam a exigir desenho por papel | Branch `fix/block-3-trip-request-stability`; reverter commit correspondente ou migration reversa validada. Reactivar pagamentos depende de webhook/Edge Function verificado e idempotente; processamento financeiro de viagens ainda não existe |

### Modelo de nova entrada

| AAAA-MM-DD | Área/versão | Sintoma e passos para reproduzir | Causa confirmada (ou hipótese) | Correcção/decisão | Evidência de regressão | Reversão |
|---|---|---|---|---|---|---|

## 7. Matriz mínima de regressão do MVP

Marcar **Passou** apenas com evidência observável (resultado esperado, ambiente, contas de teste e commit/deploy). Caso contrário usar **Pendente**, **Falhou** ou **Bloqueado**.

| ID | Cenário | Resultado esperado | Estado inicial |
|---|---|---|---|
| AUTH-01 | Entrar e actualizar a página | Sessão e papel correctos; acesso respeita papel | Pendente |
| SEC-01 | Consultar políticas RLS activas no Supabase | Passageiros, motoristas, frotistas e admins acedem apenas aos registos e operações autorizados | Falhou na auditoria — permissões ALL concedidas a anon/authenticated em 14 tabelas (consulta 3 concluída); políticas permissivas e RPCs públicos confirmados; migration local criada, ainda não aplicada; teste em staging pendente |
| TRIP-01 | Passageiro selecciona origem/destino e solicita viagem | Uma viagem persistida com endereços/coordenadas correctos | **Passou no teste manual:** tarifa e `REQUESTING` confirmados; consulta ligou o pedido persistido à conta de teste; após F5 reapareceu sem travar. ID antes/depois não registado; a viagem de teste está agora `CANCELLED` |
| TRIP-02 | Duplo clique/chamadas repetidas | No máximo uma viagem activa criada | **Passou no teste manual da mesma aba:** cinco cliques produziram apenas um novo pedido; índice único parcial aplicado e confirmado. Preflight global ficou limpo após cancelamento dirigido dos três pedidos antigos |
| TRIP-03 | Coordenadas ausentes, não numéricas, fora de intervalo ou (0,0) | Pedido bloqueado com mensagem útil e formulário preservado | Testes unitários passaram; E2E pendente |
| TRIP-04 | Erro Supabase e nova tentativa | Sem estado parcial falso; retry possível sem duplicação | Reconciliação da resposta incerta implementada; teste com falha real de rede e staging pendentes |
| TRIP-05 | Motorista aceita pedido enquanto outra sessão tenta aceitar | Uma atribuição vencedora, visível coerentemente a ambas as partes | Pendente |
| TRIP-06 | Chegada, início, conclusão e cancelamento | Transições permitidas persistidas e sincronizadas | Correcção da UI após cancelamento implementada; teste manual pendente. Restantes transições ainda pendentes |
| TRIP-07 | Refresh/reconexão em viagem activa | Estado recuperado do servidor sem regressão ou duplicação | **Parcial — Director confirmou que após F5 sincroniza e reaparece sem travamento;** confirmar mesma linha/ID no Supabase e testar reconexão pendente |
| FLEET-01 | Frotista gere motorista/veículo/associação | Alterações autorizadas e persistidas | Pendente |
| ADMIN-01 | Admin aprova/consulta operação | Permissão no servidor e trilho de auditoria coerentes | Pendente |
| PAY-01 | Pagamento/carteira/comissão com repetição e falha | Sem débito duplicado; total reconciliável | Bloqueado para produção — simulações client-side desactivadas localmente; integração server-side e staging pendentes |
| REL-01 | Build, lint e smoke test no deploy candidato | Build limpo e rotas críticas acessíveis | Build passou (tsc + vite); testes unitários passaram (5/5); audit passou (0 vuln); lint falha com 139 problemas preexistentes; smoke test pendente |

## 8. Regra para declarações de estado

- **Inspeccionado:** confirmado por leitura do código/configuração.
- **Verificado:** comando/teste executado no ambiente indicado, com resultado registado.
- **Validado ponta a ponta:** cenário realista completado por papéis/sessões relevantes, persistência e recuperação conferidas.
- **Lançado:** deploy identificado por versão/commit e smoke test de produção documentado.

Não elevar um item de estado apenas porque foi implementado ou porque outra ferramenta o declarou concluído.
