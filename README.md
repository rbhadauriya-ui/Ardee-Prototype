# Ardee demo prototype

A clickable prototype for the **Ardee Engineering** demo, in the ROQIT look. All data is sample data, generated in the browser.

- **What it is:** a standalone web app. It has no backend and doesn't call any ROQIT API, roqit-api or roqit-web.
- **What it should do:** see [docs/prototype-requirements-v1.0.pdf](docs/prototype-requirements-v1.0.pdf):
  - 12 pages, filters, the demo counts;
  - the 13 acceptance criteria.

## Setup

You need **one** of these:

| Option | Install | Good for |
|---|---|---|
| **A. Docker** (recommended) | [Docker Desktop](https://www.docker.com/products/docker-desktop/) | Running it exactly as everyone else does. No Node needed. Works on any Windows, macOS or Linux. |
| **B. Node** | Node **22.12+** (24 recommended) | Faster reloads while coding, on macOS, Linux, or Windows **without** Smart App Control (see Troubleshooting) |

### 1. Clone

```bash
git clone https://github.com/AION-TECH-Solutions-LTD/ardee-prototype.git
cd ardee-prototype
```

### 2A. Run with Docker

```bash
docker compose up -d
```

1. Open **http://127.0.0.1:5180**.
2. The first start takes about a minute while it installs packages. Follow it with `docker compose logs -f`, and wait for `VITE … ready`.

| To | Run |
|---|---|
| Stop | `docker compose down` |
| Start again | `docker compose up -d` (it installs any new packages first) |
| Reinstall packages from scratch | `docker compose down -v && docker compose up -d` |

Run the checks inside the container:

```bash
docker exec -w /app ardee-prototype npm run typecheck
docker exec -w /app ardee-prototype npm test
```

### 2B. Run with Node

```bash
cd app
npm ci
npm run dev
```

Open **http://127.0.0.1:5180**.

| To | Run |
|---|---|
| Type check | `npm run typecheck` |
| Tests | `npm test` |
| Production build (into `app/dist/`) | `npm run build` |

### Good to know

- **The app only listens on 127.0.0.1**, so nobody else on your network can open it.
- **Port 5180 busy?**
  - Docker: change the left side of `127.0.0.1:5180:5180` in `compose.yml`.
  - Node: run `npm run dev -- --port 5181`.
- **The map needs internet.** The basemap comes from OpenFreeMap; it is free and needs no key.
- **Filters are remembered** in the browser's localStorage. To start clean, clear site data for `127.0.0.1:5180`.

## Troubleshooting

| Problem | Fix |
|---|---|
| Windows, Node: `An Application Control policy has blocked this file … rolldown-binding.win32-x64-msvc.node`, then `Cannot find native binding` | **Smart App Control** is on, and it blocks Vite's native build tool, which isn't code-signed. Use **Docker (option A)**. Don't turn Smart App Control off for this. |
| Node: "Cannot find module @rolldown/…" or "…lightningcss…", with no Application Control message | Delete `app/node_modules` and run `npm ci` again |
| The map is grey and shows no roads | No internet, or OpenFreeMap is blocked on your network |
| Changes don't show up (Docker) | Wait 1–2 seconds; the container polls for file changes. Still nothing? `docker compose restart`. |
| `docker: command not found`, or compose errors | Start Docker Desktop first. On Windows it needs WSL 2. |

## Where things are (`app/src/`)

| Path | What |
|---|---|
| `config/sites.ts` | The 7 hubs (requirements section 6). Weighbridges at Units 1, 2 and 5. |
| `config/nav.ts` | The 12 menu items, in the requirements' order |
| `config/roles.ts` | 5 demo roles. Each has its own menu and landing page; the Plant Manager is locked to Unit 2. |
| `lib/date-range.ts` | Today / Yesterday / 7 / 30 / 90 days / Custom, within the 90 days of sample data |
| `store/ui.ts`, `store/filters.ts` | Top-bar state, and `useFilters()`, which every page uses |
| `components/layout/` | SAMPLE DATA banner, sidebar, top bar, page header, app shell |
| `components/ui/` | shadcn components, copied from roqit-web |
| `roqit-theme.css` | ROQIT colours and type, copied from roqit-web's `app/globals.css` |
| `pages/` | Live Map (the 7 hubs so far) and placeholders for the other pages |

## Rules

- **Sample data only.** Never connect it to ROQIT's APIs or databases, or to real devices.
- **Keep the SAMPLE DATA banner** on every page. It is a requirement.
- **Fuel alerts say "Fuel drop — review needed", never "theft".**
- **Vendor vehicles never appear as live GPS vehicles**, only as gate / weighbridge visits.
- **Don't host it publicly.** It carries the client's name, sites and vehicle numbers.

## Status

| Step | What | State |
|---|---|---|
| 0 | App shell: banner, navigation, site / date / role filters, ROQIT theme, map | Done |
| 1 | Mock data: 50 vehicles, 115 people, 90 days of history, live updates, reconciliation tests | Next |
| 2 | Overview, Live Map, Vehicles | |
| 3 | Drivers, Trips, Hubs, Attendance | |
| 4 | Signals, Fuel & Energy | |
| 5 | Weighbridge (with the simulated live ANPR feed), Reports + CSV, Configuration | |
| 6 | Check against the 13 acceptance criteria, then rehearse | |
