/* eslint-env jest */
import { clearingAccountData, isClearingAccountData } from "./accountBoundary";

describe("accountBoundary", () => {
  it("is marked only while the wipe runs, and hands back its result", () => {
    expect(isClearingAccountData()).toBe(false);
    const result = clearingAccountData(() => isClearingAccountData());
    expect(result).toBe(true);
    expect(isClearingAccountData()).toBe(false);
  });

  // A throwing reducer must not leave every later edit ignored for the rest of
  // the process.
  it("is cleared even when the wipe throws", () => {
    expect(() =>
      clearingAccountData(() => {
        throw new Error("reducer failed");
      })
    ).toThrow("reducer failed");
    expect(isClearingAccountData()).toBe(false);
  });
});
