import {
  BarChart3,
  CalendarRange,
  FileText,
  Gavel,
  LayoutDashboard,
  LayoutGrid,
  Paperclip,
  RadioTower,
  Users,
} from "lucide-react";
import type { UiContext } from "@antara/contracts";

export type NavGroup = "Home" | "Work" | "Engineering" | "Team";

export const navLinks = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, group: "Home" },
  { href: "/tasks", label: "Mission Tasks", icon: RadioTower, group: "Work" },
  { href: "/calendar", label: "Calendar / Meetings", icon: CalendarRange, group: "Work" },
  { href: "/files", label: "Files", icon: Paperclip, group: "Work" },
  { href: "/decisions", label: "Decisions", icon: Gavel, group: "Engineering" },
  { href: "/analytics", label: "Analytics", icon: BarChart3, group: "Engineering" },
  { href: "/reports", label: "Reports", icon: FileText, group: "Engineering" },
  { href: "/people", label: "People", icon: Users, group: "Team" },
  { href: "/resources", label: "Resources", icon: LayoutGrid, group: "Team" },
];
export function visibleNavLinks(data: UiContext) {
  return navLinks.filter(
    (link) =>
      (link.href !== "/people" || data.permissions.viewPeople) &&
      (link.href !== "/resources" || data.permissions.viewResources) &&
      (link.href !== "/reports" || data.permissions.viewReports),
  );
}

const groups = [
  { title: "Work", hrefs: ["/dashboard", "/tasks", "/calendar"] },
  { title: "Mission", hrefs: ["/decisions", "/files"] },
  { title: "Manage", hrefs: ["/people", "/resources", "/analytics", "/reports"] },
];
export function groupedNavLinks(data: UiContext) {
  const visible = visibleNavLinks(data);
  return groups
    .map(({ title, hrefs }) => ({
      title,
      links: hrefs.flatMap((href) => visible.filter((link) => link.href === href)),
    }))
    .filter((group) => group.links.length);
}
