# Ardee demo prototype (sirf local)

Ardee Engineering ke demo ka clickable prototype. Plan: [../demo/ardee-final-plan.md](../demo/ardee-final-plan.md).

- Is repo ka koi remote nahi hai. Sirf local commit hote hain, push kabhi nahi.
- ROQIT ke repos (roqit-api, roqit-web) aur local DB ko yeh chhoota nahi.

## Chalana

```
docker compose -f local/ardee-engineering/prototype/compose.yml up -d
```

- Browser mein kholo: http://127.0.0.1:5180. Port sirf laptop pe khulta hai.
- Band karna: `docker compose -f local/ardee-engineering/prototype/compose.yml down`.
- Map ke liye internet chahiye (OpenFreeMap).

## Checks

```
docker exec -w /app ardee-prototype npx tsc --noEmit -p .
docker exec -w /app ardee-prototype npx vitest run
docker exec -w /app ardee-prototype npx vite build --outDir /tmp/ardee-dist --emptyOutDir
```

## Code kahan hai (`app/src/`)

| Path | Kya hai |
|---|---|
| `config/sites.ts` | 7 hubs (doc section 6); weighbridge Unit 1, 2, 5 pe |
| `config/nav.ts` | 12 menu items, doc ke order mein |
| `config/roles.ts` | 5 demo roles: menu, landing page, Plant Manager ka Unit 2 lock |
| `lib/date-range.ts` | Today / Yesterday / 7 / 30 / 90 days / Custom (90 din ki history tak) |
| `store/ui.ts`, `store/filters.ts` | Top bar ki state (localStorage mein) aur `useFilters()`, jo har page use karta hai |
| `components/layout/` | Banner, sidebar, top bar, page header, shell |
| `pages/` | Live Map (abhi sirf 7 hubs) aur baaki pages ke placeholders |
| `roqit-theme.css`, `components/ui/` | roqit-web se copy (2026-11-27): rang, fonts aur shadcn components. roqit-web nahi badla. |
