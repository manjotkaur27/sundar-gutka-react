/* eslint-env jest */
import { webcrypto } from "crypto";
import { base64UrlEncode, challengeFor, createPkce } from "./pkce";

// The native polyfill cannot load under jest; Node's own secure generator
// stands in for it, the same Web Crypto call the app makes.
jest.mock("react-native-get-random-values", () => ({}));

beforeAll(() => {
  global.crypto = { getRandomValues: (bytes) => webcrypto.getRandomValues(bytes) };
});

describe("base64UrlEncode", () => {
  it("matches Node's base64url for every padding case", () => {
    for (let length = 0; length <= 7; length += 1) {
      const bytes = Uint8Array.from({ length }, (_, i) => (i * 97 + 13) % 256);
      expect(base64UrlEncode(bytes)).toBe(Buffer.from(bytes).toString("base64url"));
    }
  });

  it("uses - and _ and never pads", () => {
    const bytes = Uint8Array.from([0xfb, 0xff, 0xbf, 0xfe]);
    const encoded = base64UrlEncode(bytes);
    expect(encoded).toBe("-_-__g");
    expect(encoded).not.toMatch(/[+/=]/);
  });
});

describe("PKCE S256 (RFC 7636)", () => {
  it("reproduces the RFC's worked example (Appendix B)", () => {
    const octets = Uint8Array.from([
      116, 24, 223, 180, 151, 153, 224, 37, 79, 250, 96, 125, 216, 173, 187, 186, 22, 212, 37, 77,
      105, 214, 191, 240, 91, 88, 5, 88, 83, 132, 141, 121,
    ]);
    const verifier = base64UrlEncode(octets);
    expect(verifier).toBe("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk");
    expect(challengeFor(verifier)).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });

  it("makes a 43-character verifier of URL-safe characters, and its challenge", () => {
    const { verifier, challenge } = createPkce();
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(challenge).toBe(challengeFor(verifier));
  });

  it("makes a different verifier every time", () => {
    const seen = new Set(Array.from({ length: 50 }, () => createPkce().verifier));
    expect(seen.size).toBe(50);
  });

  it("fails loudly rather than guessing when there is no secure random source", () => {
    const saved = global.crypto;
    global.crypto = {};
    try {
      expect(() => createPkce()).toThrow();
    } finally {
      global.crypto = saved;
    }
  });
});
