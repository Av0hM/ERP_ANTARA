import { fixtureCore } from "../../../test/authorization.fixture";
import { Logger, ServiceUnavailableException } from "@nestjs/common";
import { CalendarService } from "./calendar.service";

describe("CalendarService", () => {
  const prisma = {
    subsystem: {
      findUniqueOrThrow: jest.fn(),
    },
    calendarEvent: {
      findMany: jest.fn(),
      create: jest.fn(),
    },
  };

  const googleIntegration = {
    isCalendarConfigured: jest.fn(),
    listCalendarEvents: jest.fn(),
    createCalendarEvent: jest.fn(),
  };

  let service: CalendarService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const fixture = await fixtureCore(prisma);
    service = new CalendarService(
      fixture.prisma,
      googleIntegration as never,
      fixture.core,
    );
  });

  it("falls back to prisma events when google calendar is unavailable", async () => {
    googleIntegration.isCalendarConfigured.mockReturnValue(false);
    prisma.calendarEvent.findMany.mockResolvedValue([
      {
        id: "event-1",
        title: "Integration review",
        startsAt: new Date().toISOString(),
      },
    ]);

    await expect(service.list("owner")).resolves.toHaveLength(1);
  });

  it("creates a calendar event with google sync metadata when configured", async () => {
    googleIntegration.isCalendarConfigured.mockReturnValue(true);
    googleIntegration.createCalendarEvent.mockResolvedValue({
      id: "google-event-1",
    });
    prisma.subsystem.findUniqueOrThrow.mockResolvedValue({
      name: "Payload",
    });
    prisma.calendarEvent.create.mockResolvedValue({
      id: "calendar-1",
      title: "Payload review",
    });

    await service.create(
      {
        title: "Payload review",
        description: "Review payload fit checks.",
        startsAt: new Date().toISOString(),
        endsAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        subsystemId: "payload",
        isRecurring: false,
      },
      "owner",
    );

    expect(googleIntegration.createCalendarEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        subsystemName: "Payload",
      }),
    );
    expect(prisma.calendarEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          externalRef: "google-event-1",
          subsystemId: "payload",
        }),
      }),
    );
  });

  it("logs a google failure and saves no event", async () => {
    const log = jest.spyOn(Logger.prototype, "error").mockImplementation();
    googleIntegration.isCalendarConfigured.mockReturnValue(true);
    googleIntegration.createCalendarEvent.mockRejectedValue(
      new Error("Google Calendar create failed: 404"),
    );
    prisma.subsystem.findUniqueOrThrow.mockResolvedValue({ name: "Payload" });

    await expect(
      service.create(
        {
          title: "Review",
          startsAt: "2026-12-22T10:00:00.000Z",
          endsAt: "2026-12-22T11:00:00.000Z",
          subsystemId: "payload",
        },
        "owner",
      ),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);

    expect(prisma.calendarEvent.create).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(
      "Google Calendar sync failed: Google Calendar create failed: 404",
    );
    log.mockRestore();
  });
});
