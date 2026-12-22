/* eslint-env jest */
import * as Keychain from "react-native-keychain";
import {
  clearPendingVerifier,
  clearToken,
  readPendingVerifier,
  readRefreshToken,
  readToken,
  savePendingVerifier,
  saveTokens,
  tokenGeneration,
} from "./tokenStore";

// One Keychain item per session, holding both tokens — and the bare token that
// builds from before refresh tokens wrote must still read as a session.

jest.mock("../constant", () => ({ SSO_KEYCHAIN_SERVICE: "khalis_sso" }));
jest.mock("../firebase/crashlytics", () => ({ logError: jest.fn() }));

const items = new Map();

beforeEach(() => {
  items.clear();
  Keychain.setGenericPassword.mockImplementation(async (username, password, options) => {
    items.set(options.service, { username, password, options });
    return true;
  });
  Keychain.getGenericPassword.mockImplementation(
    async ({ service }) => items.get(service) || false
  );
  Keychain.resetGenericPassword.mockImplementation(async ({ service }) => items.delete(service));
});

it("reads a bare token stored by an older build as a session without a refresh token", async () => {
  items.set("khalis_sso", { password: "eyJ.legacy.jwt" });
  expect(await readToken()).toBe("eyJ.legacy.jwt");
  expect(await readRefreshToken()).toBeNull();
});

it("stores both tokens in one item, kept out of backups", async () => {
  await saveTokens({ accessToken: "A", refreshToken: "R" });

  expect(Keychain.setGenericPassword).toHaveBeenCalledTimes(1);
  const { options } = items.get("khalis_sso");
  expect(options.accessible).toBe("AccessibleAfterFirstUnlockThisDeviceOnly");
  expect(await readToken()).toBe("A");
  expect(await readRefreshToken()).toBe("R");
});

it("stores a session from an SSO without refresh tokens", async () => {
  await saveTokens({ accessToken: "A" });
  expect(await readToken()).toBe("A");
  expect(await readRefreshToken()).toBeNull();
});

it("reads a damaged item as signed out", async () => {
  items.set("khalis_sso", { password: "{not json" });
  expect(await readToken()).toBeNull();
  items.set("khalis_sso", { password: JSON.stringify({ v: 1, refresh: "R" }) });
  expect(await readToken()).toBeNull();
});

it("reads a Keychain failure as signed out instead of throwing", async () => {
  Keychain.getGenericPassword.mockRejectedValueOnce(new Error("keystore invalidated"));
  expect(await readToken()).toBeNull();
});

it("clears the session", async () => {
  await saveTokens({ accessToken: "A", refreshToken: "R" });
  await clearToken();
  expect(await readToken()).toBeNull();
  expect(await readRefreshToken()).toBeNull();
});

it("moves the generation on every write and clear", async () => {
  const start = tokenGeneration();
  await saveTokens({ accessToken: "A", refreshToken: "R" });
  await clearToken();
  expect(tokenGeneration()).toBe(start + 2);
});

it("keeps the sign-in verifier apart from the session", async () => {
  await saveTokens({ accessToken: "A", refreshToken: "R" });
  await savePendingVerifier("verifier");

  expect(await readPendingVerifier()).toBe("verifier");
  const { options } = items.get("khalis_sso_pkce");
  expect(options.accessible).toBe("AccessibleAfterFirstUnlockThisDeviceOnly");

  await clearPendingVerifier();
  expect(await readPendingVerifier()).toBeNull();
  expect(await readToken()).toBe("A");
});

it("saves again and again, though the Keychain library writes into the options it is given", async () => {
  // As react-native-keychain does (normalizeOptions), followed by the freeze
  // React Native applies to what it passes to native code in development —
  // which throws on a later write, strict mode or not.
  Keychain.setGenericPassword.mockImplementation(async (username, password, options) => {
    if (Object.isFrozen(options)) {
      throw new Error("You attempted to set the key `authenticationPrompt` on a frozen object");
    }
    // eslint-disable-next-line no-param-reassign
    options.authenticationPrompt = { title: "Authenticate" };
    Object.freeze(options);
    items.set(options.service, { username, password, options });
    return true;
  });

  expect(await saveTokens({ accessToken: "A1", refreshToken: "R1" })).toBe(true);
  expect(await saveTokens({ accessToken: "A2", refreshToken: "R2" })).toBe(true);
  expect(await savePendingVerifier("v1")).toBe(true);
  expect(await savePendingVerifier("v2")).toBe(true);
  expect(await readRefreshToken()).toBe("R2");
});
