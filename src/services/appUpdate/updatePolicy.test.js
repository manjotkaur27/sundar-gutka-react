import {
  DECLINE_COOLDOWN_DAYS,
  RELEASE_SETTLE_DAYS,
  canInstallOn,
  isDeclineActive,
  isNewerVersion,
  isReleaseSettled,
} from "./updatePolicy";

const DAY_MS = 24 * 60 * 60 * 1000;

describe("isNewerVersion", () => {
  it.each([
    ["7.1.0", "7.0.1", true],
    ["7.0.10", "7.0.9", true],
    ["8.0", "7.9.9", true],
    ["7.0.1", "7.0.1", false],
    ["7.1", "7.1.0", false],
    ["7.0.0", "7.0.1", false],
    ["6.9.9", "7.0.0", false],
  ])("%s over %s is %s", (candidate, current, expected) => {
    expect(isNewerVersion(candidate, current)).toBe(expected);
  });

  it("never treats an unparseable answer as newer", () => {
    expect(isNewerVersion("", "7.0.1")).toBe(false);
    expect(isNewerVersion(undefined, "7.0.1")).toBe(false);
    expect(isNewerVersion("beta", "7.0.1")).toBe(false);
    expect(isNewerVersion("7.1.0", "unknown")).toBe(false);
  });
});

describe("isReleaseSettled", () => {
  const now = Date.UTC(2026, 10, 22);

  it("holds back a release the store may not be delivering yet", () => {
    expect(isReleaseSettled(now - 6 * 60 * 60 * 1000, now)).toBe(false);
  });

  it("offers a release once it has been out for the settle period", () => {
    expect(isReleaseSettled(now - RELEASE_SETTLE_DAYS * DAY_MS, now)).toBe(true);
  });

  it("does not let a missing release date switch the offer off", () => {
    expect(isReleaseSettled(null, now)).toBe(true);
    expect(isReleaseSettled(undefined, now)).toBe(true);
  });
});

describe("canInstallOn", () => {
  it.each([
    ["15.1", "16.4", true],
    ["15.1", "15.1", true],
    ["15.1", "15.0", false],
    ["15.1", "12.5.7", false],
    [null, "12.4", true],
  ])("a build needing iOS %s on iOS %s is %s", (minimum, os, expected) => {
    expect(canInstallOn(minimum, os)).toBe(expected);
  });
});

describe("isDeclineActive", () => {
  const now = Date.UTC(2026, 10, 22);

  it("leaves the user alone for the cooldown after declining that version", () => {
    const declined = { version: "7.1.0", at: now - (DECLINE_COOLDOWN_DAYS - 1) * DAY_MS };
    expect(isDeclineActive(declined, "7.1.0", now)).toBe(true);
  });

  it("offers again once the cooldown has passed", () => {
    const declined = { version: "7.1.0", at: now - DECLINE_COOLDOWN_DAYS * DAY_MS };
    expect(isDeclineActive(declined, "7.1.0", now)).toBe(false);
  });

  it("offers a newer version than the one declined straight away", () => {
    expect(isDeclineActive({ version: "7.1.0", at: now }, "7.2.0", now)).toBe(false);
  });

  it("matches Android version codes stored as numbers", () => {
    expect(isDeclineActive({ version: 192, at: now }, 192, now)).toBe(true);
  });

  it("ignores a missing or corrupt record", () => {
    expect(isDeclineActive(null, "7.1.0", now)).toBe(false);
    expect(isDeclineActive({ version: "7.1.0", at: "x" }, "7.1.0", now)).toBe(false);
  });
});
