"use client";

import { useEffect, useState } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import Link from "next/link";
import { motion } from "framer-motion";
import { usePathname } from "next/navigation";
import React from "react";
import { Brand } from "./brand";
import { useShell } from "./app-shell";
import { groupedNavLinks } from "@/lib/nav-links";
import { spring } from "@/lib/motion";

export function Sidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(true);
  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem("antara.sidebar.collapsed") !== "false");
    } catch {
      /* Storage is optional. */
    }
  }, []);
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem("antara.sidebar.collapsed", String(next));
    } catch {
      /* Keep the in-memory preference. */
    }
  };
  const { data } = useShell();

  return (
    <aside
      className={`sticky top-4 hidden max-h-[calc(100vh-2rem)] shrink-0 flex-col gap-4 self-start overflow-y-auto [scrollbar-width:none] lg:flex ${collapsed ? "w-16" : "w-60"}`}
    >
      <div className="flex w-16 shrink-0 justify-center">
        <Brand compact />
      </div>

      <div className="glass-panel rounded-[1.25rem] p-[9px]">
        <nav aria-label="Main navigation" className="space-y-3">
          {groupedNavLinks(data).map((group) => (
            <ul key={group.title} aria-label={group.title} className="space-y-1">
              {!collapsed && (
                <li aria-hidden="true" className="px-3 text-xs text-steel">
                  {group.title}
                </li>
              )}
              {group.links.map(({ href, label, icon: Icon }) => {
                const active =
                  pathname === href || pathname.startsWith(`${href}/`);
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      title={collapsed ? label : undefined}
                      aria-label={label}
                      aria-current={active ? "page" : undefined}
                      className={`relative flex h-11 items-center rounded-xl text-sm ${
                        active
                          ? "text-text"
                          : "text-muted hover:bg-white/5 hover:text-text"
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="nav-active"
                          transition={spring}
                          className="absolute inset-0 rounded-xl border border-saffron/40 bg-saffron/10"
                        />
                      )}
                      <span className="relative grid size-11 shrink-0 place-items-center">
                        <Icon className="size-5" />
                      </span>
                      <span className={collapsed ? "sr-only" : "relative"}>
                        {label}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ))}
        </nav>
      </div>

      <div className="flex w-16 shrink-0 justify-center">
        <button
          type="button"
          onClick={toggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          className="grid size-11 place-items-center rounded-xl hover:bg-white/10"
        >
          {collapsed ? (
            <PanelLeftOpen className="size-5" />
          ) : (
            <PanelLeftClose className="size-5" />
          )}
        </button>
      </div>
    </aside>
  );
}
