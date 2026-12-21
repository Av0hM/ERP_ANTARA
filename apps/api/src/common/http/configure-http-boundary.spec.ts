import { Controller, Get, INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { configureHttpBoundary } from "./configure-http-boundary";
import { normalizeReleaseSha, releaseSha } from "./release-metadata";

const env = (values: Record<string, string>) => values as NodeJS.ProcessEnv;

@Controller("auth")
class FixtureController {
  @Get("me")
  me() {
    return { fixture: true };
  }
}

describe("bootstrap CORS and release metadata", () => {
  let app: INestApplication;
  let base: string;
  const origin = "https://erp.project-antara.space";
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [FixtureController],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix("api");
    configureHttpBoundary(app, origin);
    await app.listen(0, "127.0.0.1");
    base = await app.getUrl();
  });
  afterAll(async () => {
    await app?.close();
  });

  it("authorizes the exact production origin and reports safe release metadata", async () => {
    const res = await fetch(`${base}/api/auth/me`, {
      headers: { Origin: origin },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe(origin);
    expect(res.headers.get("access-control-allow-credentials")).toBe("true");
    expect(res.headers.get("x-antara-release")).toBe(releaseSha);
    expect(releaseSha).toMatch(/^(unknown|[a-f0-9]{7,8})$/);
  });
  it("does not authorize an unknown origin", async () => {
    for (const method of ["GET", "OPTIONS"]) {
      const res = await fetch(`${base}/api/auth/me`, {
        method,
        headers: {
          Origin: "https://evil.example",
          "Access-Control-Request-Method": "GET",
        },
      });
      // cors with a fixed string sends that string, not the requesting origin.
      // The browser refuses access because it does not match evil.example.
      expect(res.headers.get("access-control-allow-origin")).toBe(origin);
      expect(res.headers.get("access-control-allow-origin")).not.toBe("*");
    }
  });
  it("handles legitimate JSON/bearer preflight without reaching route auth", async () => {
    const res = await fetch(`${base}/api/auth/me`, {
      method: "OPTIONS",
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "authorization,content-type",
      },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe(origin);
    expect(res.headers.get("access-control-allow-credentials")).toBe("true");
    expect(res.headers.get("access-control-allow-methods")).toBe(
      "GET,HEAD,PUT,PATCH,POST,DELETE",
    );
    expect(res.headers.get("access-control-allow-headers")).toBe(
      "authorization,content-type",
    );
    expect(res.headers.get("x-antara-release")).toBe(releaseSha);
  });
});

it("release metadata prefers RELEASE_SHA, normalizes and never echoes arbitrary values", () => {
  expect(
    normalizeReleaseSha(env({
      RELEASE_SHA: "ABCDEF1234567",
      RENDER_GIT_COMMIT: "123456789",
    })),
  ).toBe("abcdef12");
  expect(normalizeReleaseSha(env({ RENDER_GIT_COMMIT: "123456789" }))).toBe(
    "12345678",
  );
  expect(normalizeReleaseSha(env({}))).toBe("unknown");
  expect(
    normalizeReleaseSha(env({ RELEASE_SHA: "private-value\r\nheader" })),
  ).toBe(
    "unknown",
  );
});
