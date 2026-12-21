import { GoogleIntegrationService } from "./google.integration.service";

describe("GoogleIntegrationService.isCalendarConfigured", () => {
  const check = (value: string) =>
    new GoogleIntegrationService({
      get: () => value,
    } as never).isCalendarConfigured();

  it("rejects blank and placeholder values", () => {
    expect(check("")).toBe(false);
    expect(check("   ")).toBe(false);
    expect(check("replace-me")).toBe(false);
  });

  it("accepts real values", () => {
    expect(check("value")).toBe(true);
  });
});
