import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import { FileCategory, StorageProviderKind } from "@prisma/client";
import { GoogleDriveStorageProvider } from "./google-drive-storage.provider";
import { S3StorageProvider } from "./s3-storage.provider";
import { providerFor, StorageProvider } from "./storage.types";
@Injectable()
export class StorageRouter {
  private readonly logger = new Logger(StorageRouter.name);
  constructor(
    private readonly drive: GoogleDriveStorageProvider,
    private readonly s3: S3StorageProvider,
  ) {}
  provider(kind: StorageProviderKind): StorageProvider {
    return kind === "DRIVE" ? this.drive : this.s3;
  }
  forCategory(category: FileCategory) {
    return this.provider(providerFor(category));
  }
  async run<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      const status = (error as { $metadata?: { httpStatusCode?: number } })
        ?.$metadata?.httpStatusCode;
      this.logger.error(
        `Storage operation failed: ${error instanceof Error ? `${error.name}: ${error.message}` : "unknown"}${status ? ` (HTTP ${status})` : ""}`,
      );
      if (error instanceof ServiceUnavailableException) throw error;
      throw new ServiceUnavailableException({
        code: "STORAGE_UNAVAILABLE",
        message: "Storage operation failed; retry or contact an administrator",
      });
    }
  }
}
