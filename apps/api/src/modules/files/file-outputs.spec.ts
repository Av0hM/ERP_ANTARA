import { Test } from "@nestjs/testing";
import { fixtureCore } from "../../../test/authorization.fixture";
import { CoreAuthorizationService } from "../../common/authorization/core-authorization.service";
import { FilesService } from "./files.service";
import { MeetingAutomationService } from "../meetings/meetings.service";
import { FileOutputsController } from "./file-outputs.module";

describe("Persisted meeting report scope", () => {
  async function setup(role: "OWNER" | "ADMIN" | "MEMBER") {
    const fixture = await fixtureCore({
      user: {
        findUnique: jest.fn(async () => ({
          id: "actor",
          role,
          isActive: true,
          deletedAt: null,
          memberships:
            role === "OWNER"
              ? []
              : [
                  {
                    subsystemId: "adcs",
                    accessLevel: role === "ADMIN" ? "ADMIN" : "MEMBER",
                  },
                ],
        })),
      },
    });
    const files = { upload: jest.fn(async () => ({ id: "file" })) };
    const meetings = {
      generateMeetingAgenda: jest.fn(async () => ({})),
      generateAgendaMarkdown: jest.fn(async () => "authorized agenda"),
    };
    const module = await Test.createTestingModule({
      controllers: [FileOutputsController],
      providers: [
        { provide: FilesService, useValue: files },
        { provide: MeetingAutomationService, useValue: meetings },
        { provide: CoreAuthorizationService, useValue: fixture.core },
      ],
    }).compile();
    return { controller: module.get(FileOutputsController), files, meetings };
  }

  it("ADMIN can persist a meeting report only in its selected subsystem", async () => {
    const f = await setup("ADMIN");
    await f.controller.meeting({ subsystemId: "adcs" }, { id: "actor" });
    expect(f.files.upload).toHaveBeenCalledWith(
      expect.objectContaining({
        category: "MEETING_REPORT",
        name: "antara-meeting-report.md",
      }),
      "actor",
      ["adcs"],
    );
  });

  it("rejects a meeting report without a selected subsystem", async () => {
    const f = await setup("ADMIN");
    await expect(f.controller.meeting({}, { id: "actor" })).rejects.toThrow(
      "Meeting subsystem required",
    );
    expect(f.files.upload).not.toHaveBeenCalled();
  });

  it("MEMBER cannot persist an administrative meeting report", async () => {
    const f = await setup("MEMBER");
    await expect(
      f.controller.meeting({ subsystemId: "adcs" }, { id: "actor" }),
    ).rejects.toThrow();
    expect(f.files.upload).not.toHaveBeenCalled();
  });
});
