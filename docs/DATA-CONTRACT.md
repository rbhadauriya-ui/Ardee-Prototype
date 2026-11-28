# Data contract

This is how the prototype's data works and who owns which files, so two people can build pages at the same time without breaking each other's numbers.

## The one rule

**Pages never make up data.** Every number on every page comes from the hooks in `src/store/selectors.ts`, filtered by `useFilters()` (role, site, date range). That is what makes the Overview agree with each module, as the requirements ask (section 7: "All counts shown on the Overview page must reconcile with records in the relevant module").

## Who owns what

| Area | Files | Owner |
|---|---|---|
| Data layer | `src/data/*`, `src/store/demo.ts`, `src/store/selectors.ts`, `src/store/clock.ts`, `src/config/thresholds.ts` | Vansh |
| Signals, Fuel & Energy, Weighbridge, Reports, Configuration (steps 4–5) | `src/pages/signals/`, `src/pages/fuel/`, `src/pages/weighbridge/`, `src/pages/reports/`, `src/pages/configuration/` | Vansh |
| Map geometry: GPS tracks, live positions, route playback | `src/map/` (new) | Teammate |
| Overview, Live Map, Vehicles, Drivers, Trips, Hubs, Attendance (steps 2–3) | `src/pages/overview/`, `src/pages/live-map/`, … | Teammate |
| Shared, change with care | `src/pages/registry.tsx` (one line per page), `src/components/`, `src/config/` | Both |

You need something new from the data layer, like a field or a helper? Ask, or add it in a small separate commit, so it doesn't get mixed into page work.

## What's in the data (`src/data/`)

Everything is generated in the browser when the app loads, from fixed seeds. The same day always gives the same data. **Configuration → Reset demo data** makes it again for "now".

| Data | Hook | Notes |
|---|---|---|
| Vehicles (50) | `useVehicles()` | 35 Ardee GPS-fitted (28 online: 18 `moving`, 6 `stopped`, 4 `idle`; 7 `offline`), 3 Ardee not fitted, 12 vendor. `status` is the status right now. Includes vehicles added during the demo. |
| People (115) | `usePeople()` | 80 employees (30 drivers) + 35 third-party (15 vendor drivers). `isDriver`, `vehicleId`, `hubId`, `shift`. Mobile numbers are masked on purpose. Includes people added during the demo (they get one attendance record for today: yet to check in). |
| Devices | `useDevices()` | 35 dash cams, 20 fuel sensors, 7 attendance devices (Unit 4's is offline), 3 ANPR cameras, 3 weighbridge indicators |
| Vendors, contractors | `useVendors()`, `useContractors()` | Siddhi Vinayaka Transport is real; the other names are made up. |
| Trips | `useTrips()` | 90 days for the 35 fitted vehicles: `start`, `end`, `from`/`to` places with coordinates, `km`, `maxSpeedKmh`, `status`. Moving vehicles have exactly one `in_progress` trip, which spans now. Use `kmSoFar(trip, now)` for a trip in progress. |
| Attendance | `useAttendance()` | One record per person per day. Today: `checked_in` / `checked_out` / `yet_to_check_in` / `absent` / `leave` / `weekly_off`. Past days: `present` / `missed_check_in` / `missed_check_out` / `absent` / `leave` / `weekly_off`. `pendingSync` marks Unit 4's records, because its device is offline. |
| Fuel | `useFuelData()`, `useFuelEvents()`, `useFuelDays()` | 20 sensor vehicles. The level follows each vehicle's own trips. `levelAt(points, t)` gives the level at any time. |
| Weighbridge | `useWeighbridge()` | `detections` and `weighments`, with class, links, tare/gross/net and exceptions already worked out |
| Signals | `useSignals()` | Every alert and event, with its current status |
| Thresholds | `useThresholds()` | Editable in Configuration. Fuel drop, low fuel and the weighbridge exceptions are worked out with them. |

### The requirements' "today" counts

These are built in, and tested in `src/data/data.test.ts`:

| Count | Value |
|---|---|
| Vehicles | 50 (35 fitted / 15 without GPS) |
| Online / offline | 28 / 7 |
| Moving / stopped-idle | 18 / 10 |
| People | 115 |
| Drivers | 45 |
| Hubs | 7 |
| Fuel events today | 12: 6 refuels, 3 drops, 3 low fuel |
| Weighbridge transactions today | 42: Unit 2 20, Unit 1 14, Unit 5 8 |

The 3 low-fuel events need the vehicles to have driven a little, so the 12 is complete from about **08:30**. Earlier in the day there are fewer low-fuel events.

TS 12 UE 0199 and TS 09 UC 5336 are kept off today's generated weighments. That way, in the live weighbridge demo they always start with a first weight. They still appear in earlier days.

### Definitions for the Overview cards (requirements 4.2)

| Card | Computed from |
|---|---|
| Vehicles Online | `useVehicles()` with `fitment === "fitted"` and `status !== "offline"`, in the site filter |
| Vehicles Offline | Fitted vehicles with `status === "offline"` |
| Moving / Stopped | `status === "moving"`; `status` is `"stopped"` or `"idle"` |
| Total Fleet | All vehicles, split by `fitment` |
| Trips | `useTrips()` with `start` in the range; split by `status` |
| Distance Travelled | Sum of `kmSoFar(trip, now)` over the same trips. It must equal the Trips page total. |
| Hubs | `SITES` (7) |
| Attendance | Today's `useAttendance()` records: checked in / checked out / yet to check in |
| Fuel Alerts | `useSignals()` with `type` in `fuel.refuel`, `fuel.drop`, `fuel.low`, `status === "open"`, time in range: the requirements' "open fuel drain/drop, refuelling and low-fuel alerts" (12 today). Sensor health (`fuel.sensor_offline`) and `fuel.abnormal` aren't counted; show sensors offline on their own line. |
| Weighbridge | `useWeighbridge().weighments` with `first.time` in range |

Filter with `inRange(t, range)` and `inSite(siteId, site)` from `selectors.ts`, and `range` / `site` from `useFilters()`.

## Map geometry (teammate)

Trips carry `from` and `to` places with coordinates. Draw each route between them; a gently curved or waypointed polyline is fine, since there's no routing API locally. Place each vehicle on its route:

| Status | Where it is |
|---|---|
| `moving` | Along its `in_progress` trip, at share `(now − start) / (end − start)` |
| `stopped` / `idle` | At the `to` of its last trip, or its home hub if it has none today |
| `offline` | Where it was at `now − offlineForMin` |
| No GPS (`fitment !== "fitted"`) | Never on the live map. Vendor vehicles appear only in the "Recent site visits" layer, from `useWeighbridge().detections`, labelled "last detected at gate". |

Keep `status` as it is: the requirements' counts depend on it. Positions can move every tick; statuses don't.

## Links other pages use

Signals and other pages link to these. Please keep them working:

- `/vehicles/:vehicleId`: vehicle detail (`vehicleId` is the normalised plate, e.g. `TS09UC5336`)
- `/trips?trip=:tripId`
- `/attendance?person=:personId`, `/attendance?hub=:siteId`
- `/fuel-energy?vehicle=:vehicleId`
- `/weighbridge?ticket=:ticketId`, `/weighbridge?tab=detections&detection=:id`

## Changing data from a page

Use the actions on `useDemo()` (in `store/demo.ts`):

- `addVehicle`, `editVehicle`
- `addPerson`, `editPerson` (employees, third party, drivers; Add/Edit on Attendance and Drivers)
- `deleteVehicle`, `deletePerson`, `deleteTrip`, `deleteWeighment`, `deleteSignal` (Delete is shown to Management only). The rules, in `store/overlay.ts`:
  - A deleted vehicle takes its trips, fuel events and devices (dash camera, fuel sensor) with it, so totals still reconcile. Its driver is unassigned. Its past weighments read as "Unregistered vehicle".
  - A deleted person takes their attendance records with it; a vehicle they drove is left without a driver.
  - A record added during the demo is simply removed. A generated record is hidden until Reset, so its plate or person ID can't be reused until then.
- `setSignalStatus`
- `correctDetectionPlate`, `correctTicketPlate`, `tagPlate`
- `setThresholds`
- `resetDemo`

They are saved in localStorage, and everything that depends on them updates.
