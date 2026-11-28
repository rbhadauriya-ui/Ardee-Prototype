// End-to-end smoke test: drives the running prototype in a real browser and
// checks the demo flows (fuel counts, signals, the live weighbridge feed with a
// misread / vendor / unregistered truck, reports + CSV, thresholds, roles, reset).
//
//   cd tools/smoke && npm install && node smoke.mjs
//
// Needs the app on http://127.0.0.1:5180 (APP_URL to change it) and Edge or
// Chrome (BROWSER = path to the browser, if Edge isn't in its usual Windows
// place). Run it after about 08:30: the "3 low fuel today" check needs the
// vehicles to have driven. Screenshots, the CSV and results.json go to out/.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "out");
fs.mkdirSync(OUT, { recursive: true });
const EDGE = process.env.BROWSER ?? "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const BASE = process.env.APP_URL ?? "http://127.0.0.1:5180";

const results = [];
const errors = [];
const ok = (name, cond, info = "") => {
  results.push({ name, pass: Boolean(cond), info });
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${info ? `  [${info}]` : ""}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

fs.rmSync(path.join(OUT, "profile"), { recursive: true, force: true });
const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: true,
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--hide-scrollbars"],
  defaultViewport: { width: 1440, height: 1000 },
  userDataDir: path.join(OUT, "profile"),
});
const page = await browser.newPage();
page.on("console", (m) => {
  if (m.type() === "error" && !/favicon|DevTools/.test(m.text())) errors.push(m.text());
});
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
const cdp = await page.createCDPSession();
await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: OUT });

const go = async (p) => {
  await page.goto(BASE + p, { waitUntil: "networkidle2" });
  await sleep(600);
};
const text = () => page.evaluate(() => document.body.innerText);
const waitText = async (t, timeout = 20_000) => {
  try {
    // innerText follows CSS text-transform, so compare without case.
    await page.waitForFunction((x) => document.body.innerText.toLowerCase().includes(x.toLowerCase()), { timeout }, t);
    return true;
  } catch {
    return false;
  }
};
/** Click the first visible element of `sel` whose text includes (or equals, with exact) `t`. */
const click = async (t, { sel = "button", exact = false, last = false } = {}) => {
  const hs = await page.$$(sel);
  const matches = [];
  for (const h of hs) {
    const [txt, visible] = await h.evaluate((e) => [e.textContent?.trim() ?? "", e.getBoundingClientRect().width > 0]);
    if (visible && (exact ? txt === t : txt.includes(t))) matches.push(h);
  }
  const h = last ? matches[matches.length - 1] : matches[0];
  if (!h) return false;
  await h.click();
  await sleep(250);
  return true;
};
const stat = (label) =>
  page.evaluate((l) => {
    const el = [...document.querySelectorAll("div,button")].find((e) => e.children.length >= 2 && e.firstElementChild?.textContent?.trim() === l);
    return el ? el.children[1].textContent.trim() : null;
  }, label);
const shot = (name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });

try {
  // ---- shell
  await go("/overview");
  ok("banner on every page", await waitText("SAMPLE DATA – Demo data only; not live hardware readings."));

  // ---- fuel
  await go("/fuel-energy");
  await waitText("Fuel sensors");
  ok("fuel: 20 sensors", (await stat("Fuel sensors")) === "20", await stat("Fuel sensors"));
  ok("fuel: 6 refuels today", (await stat("Refuels")) === "6", await stat("Refuels"));
  ok("fuel: 3 drops today", (await stat("Drops to review")) === "3", await stat("Drops to review"));
  ok("fuel: 3 low fuel today", (await stat("Low fuel")) === "3", await stat("Low fuel"));
  await click("History");
  ok("fuel: history sheet opens", await waitText("Daily balance"));
  await sleep(800);
  ok("fuel: level chart drawn", (await page.$$(".recharts-line")).length > 0);
  await shot("fuel-history");
  await page.keyboard.press("Escape");

  // ---- signals
  await go("/signals");
  await waitText("needs action");
  const firstTitle = await page.evaluate(() => document.querySelector("tbody tr td:nth-child(3) .font-medium")?.textContent);
  await click("Review");
  ok("signals: detail opens", await waitText("Status history"), firstTitle ?? "");
  await page.type("#signal-note", "Called the driver; checking the bunk register.");
  await click("Acknowledge", { exact: true });
  ok("signals: acknowledged with a note", await waitText("Called the driver; checking the bunk register."));
  await click("Resolve", { exact: true });
  ok("signals: resolved", (await page.$$eval("[role=dialog] li", (ls) => ls.map((l) => l.textContent))).some((t) => t.includes("Resolved")));
  await page.keyboard.press("Escape");
  await sleep(300);

  // ---- weighbridge live feed
  await go("/weighbridge");
  await waitText("Live feed (simulated)");
  const before = Number((await stat("Weighbridge transactions")) ?? 0);
  ok("weighbridge: 42 transactions today", before === 42, String(before));
  await click("Pause");
  await click("Speed 1×");
  const sendNext = async (label) => {
    // Wait for the bridge to be empty first.
    await page.waitForFunction(() => document.body.innerText.includes("EMPTY"), { timeout: 30_000 }).catch(() => {});
    await click("Next vehicle");
    await sleep(300);
    return click(label, { sel: "[data-radix-popper-content-wrapper] button" });
  };

  ok("live: misread sent", await sendNext("Plate read one character wrong"));
  ok("live: misread shows 'Probably …'", await waitText("Probably", 20_000));
  await shot("live-misread");
  ok("live: confirm the suggestion", await click("Confirm "));
  ok("live: plate corrected", await waitText("Plate set to"));

  ok("live: TS 12 UE 0199 sent (first)", await sendNext("TS 12 UE 0199"));
  ok("live: ticket opened", await waitText("opened", 20_000));
  await sleep(300);
  ok("live: card says Vendor", (await text()).includes("Siddhi Vinayaka Transport"));
  await shot("live-vendor-first");

  ok("live: TS 12 UE 0199 sent (second)", await sendNext("TS 12 UE 0199"));
  ok("live: ticket closed with a net weight", await waitText("closed", 20_000));
  await shot("live-vendor-second");

  ok("live: unregistered sent", await sendNext("Unregistered truck"));
  await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => b.textContent?.trim() === "Tag to vendor / visitor"), { timeout: 20_000 }).catch(() => {});
  await shot("live-unregistered");
  ok("live: tag button shown", await click("Tag to vendor / visitor", { exact: true }));
  ok("live: tag dialog", await waitText("Mark as visitor"));
  ok("live: tag to vendor", await click("Tag to vendor", { exact: true }));
  ok("live: tagged", await waitText("is now a vendor vehicle"));
  // The ticket is saved when the weight is stable, a few seconds after the read.
  await page
    .waitForFunction(
      (want) => [...document.querySelectorAll("div,button")].some((e) => e.firstElementChild?.textContent?.trim() === "Weighbridge transactions" && e.children[1]?.textContent?.trim() === String(want)),
      { timeout: 20_000 },
      before + 3,
    )
    .catch(() => {});
  const after = Number((await stat("Weighbridge transactions")) ?? 0);
  ok("weighbridge: count went up with the live weighments", after === before + 3, `${before} → ${after}`);

  await click("Weighments (");
  await sleep(400);
  await page.click("tbody tr");
  ok("weighbridge: ticket sheet opens", await waitText("First weight"));
  await shot("ticket-sheet");
  await page.keyboard.press("Escape");
  await sleep(700);
  await click("Exceptions (");
  ok("weighbridge: exceptions tab", await waitText("Plates to check"));

  // ---- signals see the live events
  await go("/signals");
  // Informational events are closed automatically, so look at every status.
  await page.click("[aria-label='Status']");
  await sleep(300);
  await click("All", { sel: "[role=option]", exact: true });
  await page.type("input[aria-label='Search vehicle, person, event']", "TS 12 UE 0199");
  await sleep(400);
  ok("signals: live weighment events appear", (await text()).includes("Weighment completed") || (await text()).includes("Number plate recognised"));

  // ---- reports
  await go("/reports");
  for (const title of ["Fleet Status", "Vehicle Utilisation", "Trip Details", "Attendance", "Fuel Events", "Fuel Consumption", "Signals", "ANPR / Weighbridge", "Hub Summary"]) {
    await click(title, { sel: "nav[aria-label=Reports] button" });
    await sleep(300);
    const btn = await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Export CSV ("))?.textContent ?? "");
    const rows = Number(btn.replace(/[^\d]/g, ""));
    ok(`report: ${title}`, rows > 0, btn);
  }
  await click("ANPR / Weighbridge", { sel: "nav[aria-label=Reports] button" });
  await click("Export CSV (");
  let csv = [];
  for (let i = 0; i < 40 && csv.length === 0; i++) {
    await sleep(250);
    csv = fs.readdirSync(OUT).filter((f) => f.startsWith("ardee-anpr-weighbridge") && f.endsWith(".csv"));
  }
  await sleep(300);
  const firstLine = csv.length ? fs.readFileSync(path.join(OUT, csv[0]), "utf8").replace(/^\uFEFF/, "").split(/\r?\n/)[0] : "";
  ok("report: CSV downloaded, first line says SAMPLE DATA", firstLine.startsWith("SAMPLE DATA"), firstLine);

  // ---- thresholds change the derived events
  await go("/configuration?tab=thresholds");
  await page.click("#th-fuelDropL", { clickCount: 3 });
  await page.type("#th-fuelDropL", "50");
  await click("Save", { exact: true });
  await go("/fuel-energy");
  const drops50 = await stat("Drops to review");
  ok("thresholds: a 50 L drop threshold leaves fewer drops", Number(drops50) < 3, `drops = ${drops50}`);
  await go("/configuration?tab=thresholds");
  await click("Back to defaults");
  await click("Save", { exact: true });

  // ---- roles
  await page.click("[aria-label='View as role']");
  await sleep(300);
  await click("Security", { sel: "[role=option]" });
  await sleep(600);
  ok("role: Security lands on Weighbridge", page.url().endsWith("/weighbridge"), page.url());
  ok("role: Security has no Vehicles menu", !(await page.$$eval("nav[aria-label=Main] a", (as) => as.map((a) => a.textContent))).includes("Vehicles"));
  await page.click("[aria-label='View as role']");
  await sleep(300);
  await click("Management", { sel: "[role=option]" });

  // ---- reset
  await go("/configuration?tab=demo");
  await click("Reset demo data");
  await click("Reset", { exact: true, sel: "[role=dialog] button" });
  ok("demo: reset", await waitText("Demo data reset"));
  ok("demo: live changes cleared", (await text()).includes("Live weighments: 0"));
} catch (e) {
  ok("no crash", false, String(e?.stack ?? e));
  await shot("crash").catch(() => {});
}

ok("no console errors", errors.length === 0, errors.slice(0, 5).join(" | "));
fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify({ results, errors }, null, 2));
await browser.close();
const failed = results.filter((r) => !r.pass).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
