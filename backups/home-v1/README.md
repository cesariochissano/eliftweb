# Backup — Home V1 (Pré-Redesign Home V2)

Este directório preserva na íntegra os ficheiros da versão anterior da Home do Passageiro antes da implementação da Nova Home (`Home V2`), Navbar e Despacho Sequencial.

- **Branch:** `fix/block-3-trip-request-stability`
- **Commit checkpoint:** `53b5b0bfa2584dbfed2a8e10cf3297c77897a9a4` (`53b5b0b`)

## Inventário dos Ficheiros Guardados

- `pages/passenger/Home.tsx`
- `components/home/DestinationHeader.tsx`
- `components/home/DynamicHeader.tsx`
- `components/home/HomeDashboard.tsx`
- `components/home/HomeSkeleton.tsx`
- `components/home/NewServiceCard.tsx`
- `components/home/RecentActivityList.tsx`
- `components/home/ServiceGrid.tsx`
- `components/home/TripActiveView.tsx`
- `components/home/TripRequestForm.tsx`
- `components/map/Map.tsx`
- `components/map/VehicleMarker.tsx`
- `components/ui/logo.tsx`
- `components/ui/unified-bottom-sheet.tsx`

## Como Restaurar (se necessário)

### Opção 1 — Cópia directa da pasta de backup (PowerShell)
```powershell
Copy-Item "backups\home-v1\pages\passenger\Home.tsx" "src\pages\passenger\Home.tsx" -Force
Copy-Item "backups\home-v1\components\home\*" "src\components\home\" -Force
Copy-Item "backups\home-v1\components\map\*" "src\components\map\" -Force
Copy-Item "backups\home-v1\components\ui\*" "src\components\ui\" -Force
```

### Opção 2 — Via Git a partir do checkpoint
```powershell
git checkout 53b5b0b -- src/pages/passenger/Home.tsx src/components/home src/components/map src/components/ui/logo.tsx src/components/ui/unified-bottom-sheet.tsx
```

> Nota: `backups/` está excluído do ESLint em `eslint.config.js` e fora de `tsconfig.app.json` (`include: ["src"]`), pelo que não afecta builds nem typecheck.
