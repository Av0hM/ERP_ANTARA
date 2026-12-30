import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

// Worklogs are hidden from the UI. The workspace component, hooks and API
// are intentionally kept so this page can be re-enabled later.
export default function WorklogsPage() {
  notFound();
}