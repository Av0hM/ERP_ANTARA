import { AttachmentVault } from "@/components/files/attachment-vault";
import { PageHeader } from "@/components/ui/page-header";
export default function FilesPage() {
  return (
    <main>
      <PageHeader
        eyebrow="Files"
        title="Files"
        actions={undefined}
      />
      <AttachmentVault />
    </main>
  );
}
