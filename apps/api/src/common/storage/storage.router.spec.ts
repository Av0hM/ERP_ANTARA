import { Logger, ServiceUnavailableException } from "@nestjs/common";
import { StorageRouter } from "./storage.router";

describe("StorageRouter.run", () => {
  it("logs the provider error and returns 503", async () => {
    const log = jest.spyOn(Logger.prototype, "error").mockImplementation();
    const router = new StorageRouter({} as never, {} as never);

    await expect(
      router.run(async () => {
        throw new Error("Drive upload failed");
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);

    expect(log).toHaveBeenCalledWith(
      "Storage operation failed: Error: Drive upload failed",
    );
    log.mockRestore();
  });
});
