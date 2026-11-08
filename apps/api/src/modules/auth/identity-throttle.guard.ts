import { limiterProcessMetadata } from "./auth-limiter-diagnostics";
import {
  CanActivate,
  ExecutionContext,
  HttpException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import { isEmail } from "class-validator";
import { createHmac, randomBytes } from "node:crypto";
import { Request, Response } from "express";
import { GoogleIdentityService } from "./google-identity.service";
import { refreshLimits } from "./refresh-throttle.guard";
import { IdentityThrottleStorage } from "./identity-throttle.storage";

/** Identity budgets are independent of the server-to-server proxy. Source quota
 * is only a flood ceiling, using the existing refresh infrastructure allowance.
 * Never use unverified JWT claims or forwarded headers as identity. */
@Injectable()
export class IdentityThrottleGuard implements CanActivate {
  private readonly secret = randomBytes(32);
  private readonly logger = new Logger(IdentityThrottleGuard.name);
  constructor(
    private readonly google: GoogleIdentityService,
    private readonly storage: IdentityThrottleStorage,
  ) {}

  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<Request>();
    const res = context.switchToHttp().getResponse<Response>();
    const operation = context.getHandler().name;
    const source = req.socket.remoteAddress ?? "unknown";
    await this.consume(operation, "source", source, refreshLimits.source, res);
    const body: unknown = req.body;
    if (operation === "googleCallback") {
      const token =
        body && typeof body === "object" && "idToken" in body
          ? body.idToken
          : undefined;
      if (typeof token !== "string" || !token || token.length > 16384) {
        await this.consume(operation, "malformed", source, 20, res);
        return true; // Existing DTO validation rejects malformed input.
      }
      // Bound repeated token use, not single-use replay prevention. Changing tokens cannot evade
      // the verified-account budget below; random garbage remains source bounded.
      await this.consume(operation, "credential", token, 20, res);
      const identity = await this.google.verify(token);
      await this.consume(operation, "identity", identity.email, 20, res);
    } else {
      const email =
        body && typeof body === "object" && "email" in body
          ? body.email
          : undefined;
      if (
        typeof email !== "string" ||
        email.length > 320 ||
        !isEmail(email.trim().toLowerCase())
      ) {
        await this.consume(operation, "malformed", source, 20, res);
      } else {
        // Target-account brute-force protection, even across different IPs.
        await this.consume(
          operation,
          "identity",
          email.trim().toLowerCase(),
          20,
          res,
        );
      }
    }
    return true;
  }

  private async consume(
    operation: string,
    kind: string,
    value: string,
    limit: number,
    res: Response,
  ) {
    const digest = createHmac("sha256", this.secret)
      .update(value)
      .digest("hex");
    const result = await this.storage
      .increment(
        `identity:${operation}:${kind}:${digest}`,
        60000,
        limit,
        60000,
        "identity",
      )
      .catch((error: unknown) => {
        if (error instanceof ServiceUnavailableException)
          res.setHeader("Retry-After", 60);
        throw error;
      });
    if (result.isBlocked) {
      // No email, token, source address or raw exception enters logs.
      this.logger.warn({
        event: "auth_rate_limited",
        operation,
        bucket: kind,
        limit,
        windowMs: 60000,
        retryAfterSeconds: Math.max(1, result.timeToBlockExpire),
        timeToExpire: result.timeToExpire,
        timeToBlockExpire: result.timeToBlockExpire,
        ...limiterProcessMetadata(),
      });
      res.setHeader("Retry-After", Math.max(1, result.timeToBlockExpire));
      throw new HttpException(
        {
          statusCode: 429,
          code: "AUTH_RATE_LIMITED",
          message: "Too many authentication attempts",
          error: "Too Many Requests",
        },
        429,
      );
    }
  }
}
