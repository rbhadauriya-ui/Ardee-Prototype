import { beforeEach, describe, expect, it, vi } from "vitest";

// The store saves to localStorage; tests run in Node, so give it an in-memory one.
vi.hoisted(() => {
  const mem = new Map<string, string>();
  Object.assign(globalThis, {
    localStorage: {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
      clear: () => mem.clear(),
    },
  });
});
import { buildDataset } from "@/data/dataset";
import { kmSoFar } from "@/data/trips";
import type { Person, Vehicle } from "@/data/types";
import { useDemo } from "./demo";
import { nextPersonId } from "@/pages/attendance/person-form-dialog";
import { devicesWithout, mergeAttendance, mergePeople, mergeVehicles, tripsWithout, withoutIds } from "./overlay";

// Saturday 28 Nov 2026, mid-morning.
const NOW = new Date(2026, 10, 28, 11, 30);
const data = buildDataset(NOW);
const { vehicles, people } = data.master;

const newPerson = (over: Partial<Person> = {}): Person => ({
  id: "EMP-0999",
  name: "Test Person",
  category: "employee",
  company: "Ardee Engineering Ltd",
  department: "Production",
  role: "Welder",
  hubId: "unit-2",
  shift: "general",
  weeklyOff: 0,
  mobile: "+91 98xxx x1234",
  isDriver: false,
  ...over,
});

const newVehicle = (over: Partial<Vehicle> = {}): Vehicle => ({
  id: "TS10AB4321",
  plate: "TS 10 AB 4321",
  category: "Truck",
  model: "Tata Ultra 1918",
  ownership: "ardee",
  homeSiteId: "unit-2",
  fitment: "not_fitted",
  tareKg: 9000,
  capacityKg: 16500,
  status: "no_gps",
  ...over,
});

describe("overlay helpers", () => {
  it("leave the generated data alone when nothing changed", () => {
    expect(mergeVehicles(vehicles, [], {}, [])).toHaveLength(50);
    expect(mergePeople(people, [], {}, [])).toHaveLength(115);
    expect(tripsWithout(data.trips, [])).toBe(data.trips);
    expect(mergeAttendance(data.attendance, [], {}, [], data.todayStart)).toBe(data.attendance);
  });

  it("add, edit and delete vehicles", () => {
    const first = vehicles[0];
    const merged = mergeVehicles(vehicles, [newVehicle()], { [first.id]: { model: "Edited" } }, [vehicles[1].id]);
    expect(merged).toHaveLength(50);
    expect(merged.find((v) => v.id === first.id)?.model).toBe("Edited");
    expect(merged.some((v) => v.id === vehicles[1].id)).toBe(false);
    expect(merged.some((v) => v.id === "TS10AB4321")).toBe(true);
  });

  it("add, edit and delete people", () => {
    const merged = mergePeople(people, [newPerson()], { [people[0].id]: { role: "Senior Driver" } }, [people[1].id]);
    expect(merged).toHaveLength(115);
    expect(merged.find((p) => p.id === people[0].id)?.role).toBe("Senior Driver");
    expect(merged.some((p) => p.id === people[1].id)).toBe(false);
  });

  it("a deleted vehicle takes its trips with it", () => {
    const fitted = vehicles.find((v) => v.fitment === "fitted")!;
    const kept = tripsWithout(data.trips, [fitted.id]);
    expect(kept.some((t) => t.vehicleId === fitted.id)).toBe(false);
    expect(kept.length).toBe(data.trips.filter((t) => t.vehicleId !== fitted.id).length);
  });

  it("single trips can be deleted", () => {
    const [a, b] = data.trips;
    const kept = tripsWithout(data.trips, [], [a.id]);
    expect(kept).toHaveLength(data.trips.length - 1);
    expect(kept.some((t) => t.id === a.id)).toBe(false);
    expect(kept.some((t) => t.id === b.id)).toBe(true);
  });

  it("a deleted vehicle's devices go with it", () => {
    const fitted = vehicles.find((v) => v.gpsDeviceId && v.fuelSensorId)!;
    const kept = devicesWithout(data.master.devices, [fitted.id]);
    expect(kept.some((d) => d.vehicleId === fitted.id)).toBe(false);
    expect(kept.length).toBe(data.master.devices.length - 2);
    expect(devicesWithout(data.master.devices, [])).toBe(data.master.devices);
  });

  it("a new person's ID never reuses a deleted person's ID (review: TP-0035 / EMP-0080)", () => {
    const visible = people.filter((p) => p.id !== "TP-0035").map((p) => p.id);
    // The visible list alone would hand out TP-0035 again, which stays hidden.
    expect(nextPersonId(visible, "TP")).toBe("TP-0035");
    expect(nextPersonId([...people.map((p) => p.id), "TP-0035"], "TP")).toBe("TP-0036");
    expect(nextPersonId(people.map((p) => p.id), "EMP")).toBe("EMP-0081");
    // And the new id is visible after the merge.
    const merged = mergePeople(people, [newPerson({ id: "TP-0036", category: "third_party" })], {}, ["TP-0035"]);
    expect(merged.some((p) => p.id === "TP-0036")).toBe(true);
  });

  it("withoutIds drops deleted records and leaves the list alone otherwise", () => {
    const list = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(withoutIds(list, [])).toBe(list);
    expect(withoutIds(list, ["b"]).map((x) => x.id)).toEqual(["a", "c"]);
  });

  it("a person added in the demo gets one record today, yet to check in", () => {
    const p = newPerson({ weeklyOff: 3 }); // Wednesday: not today (Saturday).
    const recs = mergeAttendance(data.attendance, [p], {}, [], data.todayStart).filter((r) => r.personId === p.id);
    expect(recs).toHaveLength(1);
    expect(recs[0]).toMatchObject({ status: "yet_to_check_in", dayStart: data.todayStart, hubId: "unit-2", deviceId: "AT-U2" });
  });

  it("…or weekly off when today is their day off, and follows an edited hub", () => {
    const p = newPerson({ weeklyOff: 6 }); // Saturday.
    const [rec] = mergeAttendance(data.attendance, [p], { [p.id]: { hubId: "unit-5" } }, [], data.todayStart).filter((r) => r.personId === p.id);
    expect(rec.status).toBe("weekly_off");
    expect(rec.hubId).toBe("unit-5");
  });

  it("a deleted person's attendance history goes with them", () => {
    const gone = people[0].id;
    const recs = mergeAttendance(data.attendance, [], {}, [gone], data.todayStart);
    expect(recs.some((r) => r.personId === gone)).toBe(false);
    expect(recs.length).toBe(data.attendance.filter((r) => r.personId !== gone).length);
  });
});

describe("demo store actions", () => {
  beforeEach(() => {
    useDemo.getState().resetDemo();
  });
  const st = () => useDemo.getState();
  const vehiclesNow = () => mergeVehicles(st().dataset.master.vehicles, st().addedVehicles, st().vehicleEdits, st().deletedVehicles);
  const peopleNow = () => mergePeople(st().dataset.master.people, st().addedPeople, st().personEdits, st().deletedPeople);

  it("addPerson and editPerson", () => {
    st().addPerson(newPerson());
    st().editPerson("EMP-0999", { role: "Fitter" });
    expect(peopleNow()).toHaveLength(116);
    expect(peopleNow().find((p) => p.id === "EMP-0999")?.role).toBe("Fitter");
  });

  it("deleting a generated vehicle unlinks its driver; reset brings it back", () => {
    const v = st().dataset.master.vehicles.find((x) => x.driverId)!;
    st().deleteVehicle(v.id);
    expect(st().deletedVehicles).toEqual([v.id]);
    expect(vehiclesNow()).toHaveLength(49);
    expect(peopleNow().find((p) => p.id === v.driverId)?.vehicleId).toBe("");
    st().resetDemo();
    expect(vehiclesNow()).toHaveLength(50);
  });

  it("deleting a vehicle added in the demo just removes it", () => {
    st().addVehicle(newVehicle());
    st().editVehicle("TS10AB4321", { model: "x" });
    st().deleteVehicle("TS10AB4321");
    expect(st().addedVehicles).toHaveLength(0);
    expect(st().deletedVehicles).toHaveLength(0);
    expect(st().vehicleEdits.TS10AB4321).toBeUndefined();
  });

  it("deleting a driver leaves their vehicle without a driver", () => {
    const driver = st().dataset.master.people.find((p) => p.isDriver && p.vehicleId)!;
    st().deletePerson(driver.id);
    expect(peopleNow()).toHaveLength(114);
    expect(vehiclesNow().find((v) => v.id === driver.vehicleId)?.driverId).toBe("");
  });

  it("deleting a person added in the demo just removes them", () => {
    st().addPerson(newPerson());
    st().deletePerson("EMP-0999");
    expect(st().addedPeople).toHaveLength(0);
    expect(st().deletedPeople).toHaveLength(0);
  });

  it("trip distance still adds up after a delete (Overview = Trips page)", () => {
    const fitted = st().dataset.master.vehicles.find((v) => v.fitment === "fitted")!;
    const now = st().dataset.generatedAt;
    const before = st().dataset.trips.reduce((s, t) => s + kmSoFar(t, now), 0);
    const own = st().dataset.trips.filter((t) => t.vehicleId === fitted.id).reduce((s, t) => s + kmSoFar(t, now), 0);
    st().deleteVehicle(fitted.id);
    const after = tripsWithout(st().dataset.trips, st().deletedVehicles).reduce((s, t) => s + kmSoFar(t, now), 0);
    expect(after).toBeCloseTo(before - own, 6);
  });

  it("deleteTrip, deleteWeighment and deleteSignal hide the record; reset brings them back", () => {
    const trip = st().dataset.trips[0];
    const ticket = st().dataset.weighbridge.weighments[0];
    st().setSignalStatus("sig-x", "acknowledged", "Test");
    st().deleteTrip(trip.id);
    st().deleteWeighment(ticket.id);
    st().deleteSignal("sig-x");
    expect(tripsWithout(st().dataset.trips, st().deletedVehicles, st().deletedTrips).some((t) => t.id === trip.id)).toBe(false);
    expect(withoutIds(st().dataset.weighbridge.weighments, st().deletedWeighments).some((w) => w.id === ticket.id)).toBe(false);
    expect(st().deletedSignals).toEqual(["sig-x"]);
    expect(st().signalActions["sig-x"]).toBeUndefined();
    st().resetDemo();
    expect(st().deletedTrips).toEqual([]);
    expect(st().deletedWeighments).toEqual([]);
    expect(st().deletedSignals).toEqual([]);
  });

  it("deleting a live weighment removes it and unlinks its ANPR read", () => {
    const w = { ...st().dataset.weighbridge.weighments[0], id: "LIVE-1", live: true };
    st().addLiveWeighment(w);
    st().addLiveDetection({ id: "D-LIVE-1", siteId: w.siteId, cameraId: "x", time: w.first.time, plateRead: w.plate, confidence: 0.9, weighmentId: "LIVE-1", live: true });
    st().deleteWeighment("LIVE-1");
    expect(st().liveWeighments).toHaveLength(0);
    expect(st().deletedWeighments).toHaveLength(0);
    expect(st().liveDetections[0].weighmentId).toBeUndefined();
  });
});
