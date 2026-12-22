import { WorklogWorkspace } from "@/components/worklogs/worklog-workspace";
import { AttachmentVault } from "@/components/files/attachment-vault";
import { PageHeader } from "@/components/ui/page-header";

export const dynamic = "force-dynamic";

export default function WorklogsPage() {
  return (
    <main className="space-y-6">
      <PageHeader
        eyebrow="Worklogs"
        title="Engineering effort tracking"
        description={
          "Timer sessions, manual logs, and contribution analytics now flow through a working operational surface with recent sessions and summary metrics."
        }
      />

      <WorklogWorkspace />
      <AttachmentVault />
    </main>
  );
}
