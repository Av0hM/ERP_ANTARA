import { backendSignIn } from "../../../../web/src/lib/backend-sign-in";
import { INestApplication, Logger, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { ThrottlerModule } from "@nestjs/throttler";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { GoogleIdentityService } from "./google-identity.service";
import { IdentityThrottleGuard } from "./identity-throttle.guard";
import { IdentityThrottleStorage } from "./identity-throttle.storage";
import { RefreshThrottleGuard } from "./refresh-throttle.guard";
import { JwtAuthGuard } from "./guards/jwt-auth.guard";

(process.env.AUTH_LIMITER_LONGEVITY === "true" ? describe : describe.skip)(
  "Real-timer auth limiter longevity (about 190 seconds)",
  () => {
    let app: INestApplication;
    let origin: string;
    beforeAll(async () => {
      jest.useRealTimers();
      jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
      const module = await Test.createTestingModule({
        imports: [ThrottlerModule.forRoot([{ ttl: 60000, limit: 20 }])],
        controllers: [AuthController],
        providers: [
          IdentityThrottleGuard,
          IdentityThrottleStorage,
          {
            provide: AuthService,
            useValue: {
              login: async () => ({ ok: true }),
              googleCallback: jest.fn(async () => ({
                user: {
                  id: "db-id",
                  email: "fixture@example.invalid",
                  name: "Fixture",
                  role: "MEMBER",
                },
                accessToken: "access",
                refreshToken: "refresh",
                accessTokenExpiresAt: "2030-01-01T00:00:00.000Z",
              })),
            },
          },
          {
            provide: GoogleIdentityService,
            useValue: {
              verify: async (token: string) => ({
                email: `${token.split(":")[0]}@fixture.invalid`,
              }),
            },
          },
        ],
      })
        .overrideGuard(RefreshThrottleGuard)
        .useValue({ canActivate: () => true })
        .overrideGuard(JwtAuthGuard)
        .useValue({ canActivate: () => true })
        .compile();
      app = module.createNestApplication();
      app.setGlobalPrefix("api");
      app.useGlobalPipes(
        new ValidationPipe({
          whitelist: true,
          forbidNonWhitelisted: true,
          transform: true,
        }),
      );
      await app.listen(0, "127.0.0.1");
      origin = await app.getUrl();
    });
    afterAll(async () => {
      await app?.close();
      jest.restoreAllMocks();
    });
    const post = (route: string, body: object) =>
      fetch(`${origin}/api/auth/${route}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Forwarded-For": "forged",
        },
        body: JSON.stringify(body),
      });
    it("recovers three times in the same Nest process, with no requests during each 62s wait", async () => {
      const storage = app.get(IdentityThrottleStorage);
      const service = app.get(AuthService);
      let sequence = 0;
      const login = () =>
        backendSignIn(
          `${origin}/api`,
          { id: "fixture" },
          {
            provider: "google",
            providerAccountId: "fixture",
            type: "oidc",
            id_token: `longevity:${sequence++}`,
          },
        );
      let hits = 0;
      let bootId: unknown;
      for (let cycle = 0; cycle < 3; cycle++) {
        for (; hits < 20; hits++) expect(await login()).toBe(true);
        const rejected = await login();
        expect(rejected).toMatch(/^\/login\/rate-limited\?retryAt=\d+$/);
        const retryAt = Number(String(rejected).split("=")[1]);
        expect(retryAt - Date.now()).toBeGreaterThan(58000);
        expect(retryAt - Date.now()).toBeLessThanOrEqual(60000);
        const log = (Logger.prototype.warn as jest.Mock).mock.calls.at(-1)![0];
        expect(log).toMatchObject({
          event: "auth_rate_limited",
          operation: "googleCallback",
          bucket: "identity",
          retryAfterSeconds: 60,
        });
        if (bootId) expect(log.processBootId).toBe(bootId);
        bootId = log.processBootId;
        const count = (service.googleCallback as jest.Mock).mock.calls.length;
        const started = Date.now();
        await new Promise((resolve) => setTimeout(resolve, 62000));
        expect(Date.now() - started).toBeGreaterThanOrEqual(62000);
        const fetchSpy = jest.spyOn(globalThis, "fetch");
        try {
          expect(await login()).toBe(true); // True, never a cooldown redirect.
          expect(fetchSpy).toHaveBeenCalledTimes(1);
        } finally {
          fetchSpy.mockRestore();
        }
        expect((service.googleCallback as jest.Mock).mock.calls.length).toBe(
          count + 1,
        );
        expect(app.get(IdentityThrottleStorage)).toBe(storage);
        hits = 1; // Recovery request belongs to the next window.
        console.info({
          event: "limiter_longevity_cycle",
          cycle: cycle + 1,
          processBootId: bootId,
          elapsedMs: Date.now() - started,
        });
      }
    }, 210000);
  },
);
