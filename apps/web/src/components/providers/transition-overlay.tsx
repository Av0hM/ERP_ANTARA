"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

export function TransitionOverlay() {
  const pathname = usePathname();
  const [isPending, setIsPending] = useState(false);
  const timeoutRef = useRef<number | null>(null);

  const clearPending = () => {
    setIsPending(false);
    if (timeoutRef.current) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  };

  const markPending = () => {
    setIsPending(true);
    if (timeoutRef.current) {
      window.clearTimeout(timeoutRef.current);
    }
    timeoutRef.current = window.setTimeout(clearPending, 8000);
  };

  useEffect(() => {
    const onClickCapture = (event: MouseEvent) => {
      if (
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        event.button !== 0
      ) {
        return;
      }

      const target = event.target as HTMLElement | null;
      const link = target?.closest("a[href]") as HTMLAnchorElement | null;
      if (!link) return;

      if (link.download || link.target === "_blank") return;

      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin) return;

      const currentUrl = new URL(window.location.href);
      if (
        url.pathname === currentUrl.pathname &&
        url.search === currentUrl.search
      )
        return;

      markPending();
    };

    window.addEventListener("click", onClickCapture, true);
    return () => {
      window.removeEventListener("click", onClickCapture, true);
      clearPending();
    };
  }, []);

  useEffect(() => {
    clearPending();
  }, [pathname]);

  return (
    <>
      {isPending && (
        <div
          aria-hidden="true"
          className="fixed top-0 left-0 right-0 z-[80] h-[2px] bg-saffron"
        />
      )}
    </>
  );
}
