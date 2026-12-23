"use client";

import { AnimatePresence, motion } from "framer-motion";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

/** Thin top bar, shown only if a navigation takes longer than 150 ms. */
export function RouteProgress() {
  const pathname = usePathname();
  const [target, setTarget] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as HTMLElement).closest<HTMLAnchorElement>("a[href]");
      if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin === window.location.origin && url.pathname !== window.location.pathname)
        setTarget(url.pathname);
    };
    window.addEventListener("click", onClick, true);
    return () => window.removeEventListener("click", onClick, true);
  }, []);

  useEffect(() => setTarget(null), [pathname]);

  useEffect(() => {
    if (!target) return setVisible(false);
    const show = window.setTimeout(() => setVisible(true), 150);
    const giveUp = window.setTimeout(() => setTarget(null), 10_000);
    return () => {
      window.clearTimeout(show);
      window.clearTimeout(giveUp);
    };
  }, [target]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-0.5 origin-left bg-saffron"
          initial={{ scaleX: 0 }}
          animate={{ scaleX: 0.9, transition: { duration: 6, ease: [0.1, 0.8, 0.2, 1] } }}
          exit={{ scaleX: 1, opacity: 0, transition: { duration: 0.2 } }}
        />
      )}
    </AnimatePresence>
  );
}
