"use client";

import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MoreHorizontal } from "lucide-react";
import React, { useState } from "react";
import { useShell } from "./app-shell";
import { visibleNavLinks } from "@/lib/nav-links";

const MOBILE_VISIBLE_HREFS = [
  "/dashboard",
  "/tasks",
  "/calendar",
  "/worklogs",
];

export function MobileNav() {
  const pathname = usePathname();
  const { data } = useShell();
  const [open, setOpen] = useState(false);
  const links = visibleNavLinks(data);
  const visibleLinks = links.filter((link) =>
    MOBILE_VISIBLE_HREFS.includes(link.href),
  );
  const moreLinks = links.filter(
    (link) => !MOBILE_VISIBLE_HREFS.includes(link.href),
  );

  const groups = [...new Set(moreLinks.map((link) => link.group))];

  return (
    <>
      <nav
        aria-label="Mobile navigation"
        className={`fixed inset-x-0 bottom-[env(safe-area-inset-bottom)] z-40 mx-auto flex max-w-[calc(100vw-1.5rem)] gap-1 rounded-full border border-white/10 bg-slate-950/95 p-2 pb-4 shadow-glass backdrop-blur-xl lg:hidden`}
      >
        <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
          {visibleLinks.map(({ href, label, icon: Icon }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                data-transition="true"
                aria-current={active ? "page" : undefined}
                className={`flex min-w-20 shrink-0 flex-col items-center justify-center gap-1 rounded-full px-2 py-2 text-[10px] uppercase tracking-[0.18em] transition ${
                  active
                    ? "border-saffron/40 bg-saffron/10 text-text"
                    : "border-transparent text-muted"
                }`}
              >
                <Icon className="size-4" />
                <span className="whitespace-nowrap">{label}</span>
              </Link>
            );
          })}
          {moreLinks.length > 0 && (
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="flex min-w-20 shrink-0 flex-col items-center justify-center gap-1 rounded-full px-2 py-2 text-[10px] uppercase tracking-[0.18em] border border-white/10 text-muted hover:border-white/20 hover:text-text"
              aria-label="More navigation"
            >
              <MoreHorizontal className="size-4" />
              <span className="whitespace-nowrap">More</span>
            </button>
          )}
        </div>
      </nav>

      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Overlay
            className="fixed inset-0 z-[90] bg-black/40 backdrop-blur-sm"
          />
          <Dialog.Content
            className="fixed bottom-0 left-0 right-0 z-[100] w-full max-w-md mx-auto rounded-t-[2rem] border border-white/10 bg-slate-950 p-6 shadow-2xl pb-[env(safe-area-inset-bottom)]"
            aria-label="More navigation"
          >
            <div className="space-y-4">
              {groups.map((group) => (
                <React.Fragment key={group}>
                  <h2 className="px-2 py-1 text-[10px] uppercase tracking-[0.2em] text-muted">
                    {group}
                  </h2>
                  {moreLinks
                    .filter((link) => link.group === group)
                    .map(({ href, label, icon: Icon }) => {
                      const active =
                        pathname === href || pathname.startsWith(`${href}/`);
                      return (
                        <Link
                          key={href}
                          href={href}
                          onClick={() => setOpen(false)}
                          data-transition="true"
                          aria-current={active ? "page" : undefined}
                          className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-sm transition ${
                            active
                              ? "border-saffron/40 bg-saffron/10 text-text shadow-glass"
                              : "border-transparent text-muted hover:border-steel/30 hover:bg-white/5 hover:text-text"
                          }`}
                        >
                          <Icon className="size-4" />
                          <span>{label}</span>
                        </Link>
                      );
                    })}
                </React.Fragment>
              ))}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
