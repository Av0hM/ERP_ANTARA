import { CalendarWorkspace } from "@/components/calendar/calendar-workspace";
import { PageHeader } from "@/components/ui/page-header";

export default function CalendarPage() {
  return (
    <main className="space-y-6">
      <PageHeader
        eyebrow="Calendar"
        title="Milestones and reviews"
        description={
          "Internal schedule surfaces now support event planning, milestone visibility, and FullCalendar-based navigation, ready for Google Calendar sync adapters."
        }
      />

      <CalendarWorkspace />
    </main>
  );
}
