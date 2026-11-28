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
git clone https://github.com/vanshchauhan1310/Ardee-Prototype.git
cd Ardee-Prototype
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
| `config/thresholds.ts` | Alert thresholds (fuel drop, low fuel, ANPR window, tare tolerance, …), editable in Configuration |
| `data/` | **The one sample-data source:** master data, trips, attendance, fuel, weighbridge, signals. Read [docs/DATA-CONTRACT.md](docs/DATA-CONTRACT.md) before you touch it or build a page. |
| `store/demo.ts`, `store/selectors.ts` | Changes made during the demo (saved in the browser), and the read hooks every page uses |
| `store/ui.ts`, `store/filters.ts` | Top-bar state, and `useFilters()`, which every page uses |
| `components/layout/` | SAMPLE DATA banner, sidebar, top bar, page header, app shell |
| `components/common/` | KPI tiles, badges, tables, filters, plate chip and drawn plate |
| `components/ui/` | shadcn components, copied from roqit-web |
| `roqit-theme.css` | ROQIT colours and type, copied from roqit-web's `app/globals.css` |
| `pages/registry.tsx` | One line per page; swap a placeholder for the real page there |
| `pages/` | Signals, Fuel & Energy, Weighbridge (live feed), Reports, Configuration; Live Map shows the 7 hubs; the rest are placeholders |

## Tests

- **Unit tests**, mostly the data layer: the requirements' counts at several times of day, no overlapping trips, fuel balances, no weighing during a trip, attendance reconciliation, signals.
  ```bash
  docker exec -w /app ardee-prototype npm test
  ```
- **End-to-end smoke test** (`tools/smoke/`): drives the running app in Edge or Chrome on your machine and checks the demo flows. These include the fuel counts, acknowledging a signal, and the live weighbridge feed with a misread, a vendor and an unregistered truck. It also checks reports and the CSV, thresholds, roles and reset.
  ```bash
  cd tools/smoke
  npm install
  node smoke.mjs
  ```
  - Set `BROWSER=<path to chrome or edge>` if Edge isn't in its usual Windows place.
  - Results and screenshots go to `tools/smoke/out/`.

## Demo notes

- **Configuration → Demo data → Reset demo data** just before a demo. It makes fresh data for "now" and undoes every demo change.
- **Today's counts.** The requirements' "12 fuel events today" is complete from about **08:30**: the 3 low-fuel events need the vehicles to have driven. "42 weighbridge transactions" holds at any time.
- **Live weighbridge story.** TS 12 UE 0199 and TS 09 UC 5336 have no weighment yet today, so sending them from **Next vehicle** always starts with a first weight.
  - A vehicle picked by plate gets clean weights: no random tare mismatch or overload.
  - Use **Problems to show** for a misread, an unreadable or an unregistered plate.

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
| 1 | Data layer: 50 vehicles, 115 people, 90 days of trips, attendance, fuel, weighbridge and signals, with tests | Done (Vansh) |
| 1b | Map geometry: GPS tracks, live positions, playback | Teammate |
| 2 | Overview, Live Map, Vehicles | Teammate |
| 3 | Drivers, Trips, Hubs, Attendance | Teammate |
| 4 | Signals, Fuel & Energy | Done (Vansh) |
| 5 | Weighbridge (with the simulated live ANPR feed), Reports + CSV, Configuration | Done (Vansh) |
| 6 | Check against the 13 acceptance criteria, then rehearse | |
