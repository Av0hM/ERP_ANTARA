import { expect, test } from "@playwright/test";
import {
  loginCooldownUntil,
  loginCooldownKey,
} from "../src/lib/login-cooldown";

for (const value of [
  "corrupted",
  "-123",
  "99999999999999999999999",
  "9007199254740991",
  null,
]) {
  test(`browser cooldown rejects ${value} and uses the 90s floor`, () => {
    const storage = new Map<string, string>();
    if (value !== null) storage.set(loginCooldownKey, value);
    const original = Object.getOwnPropertyDescriptor(globalThis, "window");
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        sessionStorage: {
          getItem: (key: string) => storage.get(key) ?? null,
          setItem: (key: string, value: string) => storage.set(key, value),
          removeItem: (key: string) => storage.delete(key),
        },
      },
    });
    try {
      const now = Date.parse("2030-01-01T00:00:00Z");
      expect(loginCooldownUntil(now)).toBe(now + 90000);
      expect(loginCooldownUntil(now + 30000)).toBe(now + 90000);
      expect(loginCooldownUntil(now + 90000)).toBe(now + 90000);
      expect(storage.has(loginCooldownKey)).toBe(false);
      expect(loginCooldownUntil(now, now + 3600000)).toBe(now + 3600000);
      expect(loginCooldownUntil(now + 30000, now + 3600000)).toBe(
        now + 3600000,
      );
      storage.set(loginCooldownKey, String(now - 1));
      expect(loginCooldownUntil(now)).toBe(now);
      expect(storage.has(loginCooldownKey)).toBe(false);
    } finally {
      if (original) Object.defineProperty(globalThis, "window", original);
      else Reflect.deleteProperty(globalThis, "window");
    }
  });
}
