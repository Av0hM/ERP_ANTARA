import type { INestApplication } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";
import { releaseSha } from "./release-metadata";

/** Shared with HTTP integration tests; preserves the bootstrap CORS policy. */
export function configureHttpBoundary(
  app: INestApplication,
  frontendUrl: string | undefined,
) {
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader("X-ANTARA-Release", releaseSha);
    next();
  });
  app.enableCors({ origin: frontendUrl, credentials: true });
}
