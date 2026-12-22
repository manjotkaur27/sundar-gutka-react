/* eslint-disable no-bitwise -- base64 is defined in terms of bit shifts and
   masks; expressing it any other way would be slower and far harder to check
   against the spec. Scoped to this file only. */

// PKCE (RFC 7636, S256) for the app's sign-in. Every sign-in makes a fresh
// secret, the "verifier", and sends only its SHA-256 hash, the "challenge". The
// SSO hands back a one-time code instead of tokens, and swaps that code for
// tokens only alongside the verifier. Any app can register sundargutka://, so a
// code caught by another app is useless to it: it never saw the verifier.

// Installs crypto.getRandomValues backed by the platform's secure generator
// (SecRandomCopyBytes on iOS, SecureRandom on Android). Hermes has no crypto.
import "react-native-get-random-values";
import { sha256 } from "@noble/hashes/sha2";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
// 32 random bytes give the 43-character verifier RFC 7636 recommends (256 bits).
const VERIFIER_BYTES = 32;

/** Unpadded base64url (RFC 4648 §5) of a byte array. */
export const base64UrlEncode = (bytes) => {
  let out = "";
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out += ALPHABET[(n >> 18) & 63] + ALPHABET[(n >> 12) & 63];
    out += ALPHABET[(n >> 6) & 63] + ALPHABET[n & 63];
  }
  const rest = bytes.length - i;
  if (rest > 0) {
    const n = (bytes[i] << 16) | (rest === 2 ? bytes[i + 1] << 8 : 0);
    out += ALPHABET[(n >> 18) & 63] + ALPHABET[(n >> 12) & 63];
    if (rest === 2) out += ALPHABET[(n >> 6) & 63];
  }
  return out;
};

// A verifier is base64url, so plain ASCII: one byte per character.
const asciiBytes = (text) => Uint8Array.from(text, (ch) => ch.charCodeAt(0));

/** The S256 challenge for a verifier: BASE64URL(SHA-256(verifier)). */
export const challengeFor = (verifier) => base64UrlEncode(sha256(asciiBytes(verifier)));

/** A fresh verifier and its challenge. Throws if no secure random source exists. */
export const createPkce = () => {
  const bytes = new Uint8Array(VERIFIER_BYTES);
  global.crypto.getRandomValues(bytes);
  const verifier = base64UrlEncode(bytes);
  return { verifier, challenge: challengeFor(verifier) };
};
