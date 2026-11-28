import { describe, expect, it } from "vitest";
import { formatPlate, isOneCharMisread, isValidPlate, misread, normalizePlate, suggestPlate } from "./plates";

describe("plates", () => {
  it("normalises and formats", () => {
    expect(normalizePlate(" ts 09-uc 5336 ")).toBe("TS09UC5336");
    expect(formatPlate("TS09UC5336")).toBe("TS 09 UC 5336");
    expect(formatPlate("ka01m1234")).toBe("KA 01 M 1234");
    expect(formatPlate("22BH1234AB")).toBe("22 BH 1234 AB");
  });

  it("checks the Indian formats", () => {
    expect(isValidPlate("TS 09 UC 5336")).toBe(true);
    expect(isValidPlate("AP 23 AD 1555")).toBe(true);
    expect(isValidPlate("22 BH 1234 AB")).toBe(true);
    expect(isValidPlate("TS 09 UC 533")).toBe(false);
    expect(isValidPlate("1234")).toBe(false);
  });

  it("spots one-character OCR mix-ups only", () => {
    expect(isOneCharMisread("TS09UC5336", "TS09UC5336")).toBe(false);
    expect(isOneCharMisread("TSO9UC5336", "TS09UC5336")).toBe(true);
    expect(isOneCharMisread("TS09UC5386", "TS09UC5336")).toBe(false); // 8 vs 3 isn't a known mix-up
    expect(isOneCharMisread("TSO9UC5S36", "TS09UC5336")).toBe(false); // two differences
  });

  it("makes a misread that suggests the real plate back", () => {
    const real = "TS12UE0199";
    const read = misread(real, () => 0);
    expect(read).not.toBe(real);
    expect(suggestPlate(read, [real, "TS09UC5336"])).toBe(real);
    expect(suggestPlate("TS99XX0000", [real])).toBeUndefined();
  });
});
