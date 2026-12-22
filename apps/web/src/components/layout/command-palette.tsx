"use client";

import * as Dialog from "@radix-ui/react-dialog";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";

import {
  Search,
  ChevronRight,
  LogOut,
  LayoutDashboard,
  Bell,
  CalendarRange,
  RadioTower,
  ScrollText,
  Paperclip,
  Network,
  Gavel,
  BarChart3,
  FileText,
  Users,
  LayoutGrid,
  Plus,
  X,
} from "lucide-react";

import { useShell } from "./app-shell";
import { useActorProfile } from "@/hooks/use-actor-profile";
import { visibleNavLinks } from "@/lib/nav-links";
import { fetchTasks } from "@/lib/task-api";
import { TaskRecord } from "@/lib/task-types";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const ICON_MAP: Record<string, React.ElementType> = {
  LayoutDashboard,
  Bell,
  RadioTower,
  CalendarRange,
  ScrollText,
  Paperclip,
  Network,
  Gavel,
  BarChart3,
  FileText,
  Users,
  LayoutGrid,
};

const SHORTCUTS = [
  { key: "Cmd/Ctrl + K", label: "Open command palette" },
  { key: "/", label: "Focus search" },
  { key: "c", label: "Create new task" },
  { key: "?", label: "Show this help" },
  { key: "Up / Down", label: "Navigate results" },
  { key: "Enter", label: "Select highlighted item" },
  { key: "Esc", label: "Close palette" },
];

type NavItem = { kind: "nav"; href: string; label: string; icon: string };
type TaskItem = { kind: "task"; id: string; label: string };
type ContextItem = { kind: "context"; id: string; label: string };
type ActionItem = { kind: "action"; label: string; onSelect: () => void };
type PaletteItem = NavItem | TaskItem | ContextItem | ActionItem;

function itemLabel(item: PaletteItem): string {
  return item.label;
}

export function CommandPalette() {
  const { data, select, logout } = useShell();
  const actor = useActorProfile();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [tasksLoading, setTasksLoading] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const items = useMemo<PaletteItem[]>(() => {
    const result: PaletteItem[] = [];

    const navLinks = visibleNavLinks(data);
    result.push(
      ...navLinks.map((link) => ({
        kind: "nav" as const,
        href: link.href,
        label: link.label,
        icon: link.icon.name,
      })),
    );

    result.push(
      ...tasks.map((task) => ({
        kind: "task" as const,
        id: task.id,
        label: task.title,
      })),
    );

    result.push(
      ...data.contexts.map((context) => ({
        kind: "context" as const,
        id: context.id,
        label: context.label,
      })),
    );

    result.push(
      { kind: "action" as const, label: "Sign out", onSelect: logout },
    );

    if (data.permissions.manageOperations) {
      result.push({
        kind: "action" as const,
        label: "Create task",
        onSelect: () => {
          router.push("/tasks?create=1");
          setOpen(false);
        },
      });
    }

    return result;
  }, [data, visibleNavLinks, tasks, router, logout]);

  const filteredItems = useMemo(() => {
    const q = query.toLowerCase();
    if (!q) return items;
    return items.filter((item) => item.label.toLowerCase().includes(q));
  }, [items, query]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement ||
        (event.target as HTMLElement).isContentEditable
      ) {
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key === "k") {
        event.preventDefault();
        setOpen((prev) => !prev);
        return;
      }

      if (!open) return;

      if (event.key === "/") {
        event.preventDefault();
        inputRef.current?.focus();
        return;
      }

      if (event.key === "c" && data.permissions.manageOperations) {
        event.preventDefault();
        router.push("/tasks?create=1");
        setOpen(false);
        return;
      }

      if (event.key === "?") {
        event.preventDefault();
        setShowShortcuts((prev) => !prev);
        return;
      }

      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        setShowShortcuts(false);
        return;
      }

      if (event.key === "ArrowDown") {
        event.preventDefault();
        setHighlightedIndex((prev) =>
          prev < filteredItems.length - 1 ? prev + 1 : 0,
        );
        return;
      }

      if (event.key === "ArrowUp") {
        event.preventDefault();
        setHighlightedIndex((prev) =>
          prev > 0 ? prev - 1 : filteredItems.length - 1,
        );
        return;
      }

      if (event.key === "Enter") {
        event.preventDefault();
        const active = filteredItems[highlightedIndex];
        if (!active) return;
        if (active.kind === "nav") {
          router.push(active.href);
          setOpen(false);
        } else if (active.kind === "task") {
          router.push(`/tasks?task=${active.id}`);
          setOpen(false);
        } else if (active.kind === "context") {
          select(active.id);
          setOpen(false);
        } else if (active.kind === "action") {
          active.onSelect();
          setOpen(false);
        }
        return;
      }
    };

    const onOpenPalette = () => setOpen(true);

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("antara:open-command-palette", onOpenPalette);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(
        "antara:open-command-palette",
        onOpenPalette,
      );
    };
  }, [open, data, query, filteredItems, highlightedIndex, router]);

  useEffect(() => {
    if (!open || !actor) return;
    setTasksLoading(true);
    fetchTasks(actor.accessToken)
      .then((fetched) => {
        setTasks(fetched);
        setTasksLoading(false);
      })
      .catch(() => setTasksLoading(false));
  }, [open, actor]);

  const handleItemSelect = (item: PaletteItem) => {
    if (item.kind === "nav") {
      router.push(item.href);
    } else if (item.kind === "task") {
      router.push(`/tasks?task=${item.id}`);
    } else if (item.kind === "context") {
      select(item.id);
    } else if (item.kind === "action") {
      item.onSelect();
    }
    setOpen(false);
    setShowShortcuts(false);
  };

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[100] bg-black/40 backdrop-blur-sm" />
        <Dialog.Content
          className="fixed left-1/2 top-1/2 z-[101] max-h-[90dvh] w-[calc(100vw-2rem)] max-w-3xl -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border border-steel/30 bg-slate-950 shadow-2xl shadow-black/50 flex flex-col"
          aria-label="Command palette"
        >
          <Dialog.Title className="sr-only">Command palette</Dialog.Title>

          <div className="flex items-center justify-between p-4 border-b border-steel/20 bg-slate-950/50">
            <div className="flex items-center gap-2">
              <Search className="size-5 text-saffron" />
              <h2 className="text-sm font-semibold text-text">Command palette</h2>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg p-2 text-muted hover:bg-white/10 hover:text-text"
              aria-label="Close command palette"
            >
              <X className="size-5" />
            </button>
          </div>

          <div className="relative w-full px-4 pb-2">
            <input
              ref={inputRef}
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-controls="command-palette-listbox"
              aria-activedescendant={
                highlightedIndex >= 0
                  ? `command-palette-option-${highlightedIndex}`
                  : undefined
              }
              autoFocus
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setHighlightedIndex(-1);
              }}
              placeholder="Search tasks, pages, contexts…"
              className="w-full bg-white/5 border border-steel/30 rounded-xl px-4 py-3 text-sm text-text placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-saffron"
            />
            {showShortcuts && (
              <div className="absolute -top-10 left-4 w-full text-[10px] uppercase tracking-[0.2em] text-muted">
                {SHORTCUTS.map((s) => (
                  <div key={s.key} className="flex justify-between">
                    <span>{s.label}</span>
                    <kbd className="rounded border border-steel/30 bg-white/5 px-1.5 py-0.5 text-[9px] text-muted">
                      {s.key}
                    </kbd>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div
            id="command-palette-listbox"
            role="listbox"
            aria-multiselectable="false"
            className="overflow-y-auto max-h-[60vh] px-2"
          >
            {showShortcuts ? (
              <div className="px-4 py-2">
                <p className="mb-2 text-xs font-semibold text-muted">
                  Keyboard shortcuts
                </p>
                <ul className="space-y-1">
                  {SHORTCUTS.map((s) => (
                    <li key={s.key} className="flex justify-between">
                      <span>{s.label}</span>
                      <kbd className="rounded border border-steel/30 bg-white/5 px-1.5 py-0.5 text-[9px] text-muted">
                        {s.key}
                      </kbd>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-xs text-muted">
                  Cmd/Ctrl + K to open this palette
                </p>
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <p className="text-sm text-muted">No results</p>
              </div>
            ) : (
              filteredItems.map((item, index) => {
                const Icon = item.kind === "nav" ? ICON_MAP[item.icon] : undefined;
                const isHighlighted = highlightedIndex === index;
                const isActive =
                  item.kind === "nav" &&
                  typeof window !== "undefined" &&
                  window.location.pathname === item.href;

                return (
                  <button
                    key={`${item.kind}-${item.label}-${index}`}
                    role="option"
                    id={`command-palette-option-${index}`}
                    aria-selected={isHighlighted || isActive}
                    onClick={() => handleItemSelect(item)}
                    className={cn(
                      "flex items-center gap-3 rounded-lg px-4 py-3 text-sm text-text transition cursor-pointer outline-none focus:bg-white/10 data-[highlighted]:bg-white/10",
                      isHighlighted && "bg-white/10",
                      isActive && "border-saffron/40 bg-saffron/10",
                      item.kind === "nav" && "border-transparent",
                    )}
                  >
                    {Icon && (
                      <span className="w-6 h-6 shrink-0 text-saffron">
                        <Icon className="size-5" />
                      </span>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="font-medium truncate">
                        {itemLabel(item)}
                      </div>
                      {item.kind === "nav" && (
                        <span className="text-xs text-muted">
                          {item.href.replace("/", "")}
                        </span>
                      )}
                      {item.kind === "task" && (
                        <span className="text-xs text-muted">Task</span>
                      )}
                    </div>
                    <ChevronRight className="size-4 text-muted shrink-0" />
                  </button>
                );
              })
            )}
          </div>

          <div className="px-4 pt-2 border-t border-steel/10 bg-slate-950/30">
            <p className="text-[10px] uppercase tracking-[0.2em] text-muted">
              Cmd/Ctrl + K to open · / to search · Esc to close
            </p>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
