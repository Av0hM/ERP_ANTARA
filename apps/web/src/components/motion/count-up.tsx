"use client";

import { animate, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";

const seen = new Set<string>(); // once per page session, per metric

/** Counts up the first time only. Non-numeric values are shown as they are. */
export function CountUp({ id, value }: { id: string; value: string }) {
  const reduced = useReducedMotion();
  const match = /^(\d+(?:\.\d+)?)(\D*)$/.exec(value);
  const [shown, setShown] = useState<string | null>(null);

  useEffect(() => {
    if (!match || reduced || seen.has(id)) return setShown(null);
    const [, digits = "0", suffix = ""] = match;
    const decimals = digits.split(".")[1]?.length ?? 0;
    const controls = animate(0, Number(digits), {
      duration: 0.6,
      ease: "easeOut",
      onUpdate: (n) => setShown(n.toFixed(decimals) + suffix),
      onComplete: () => {
        seen.add(id);
        setShown(null);
      },
    });
    return () => controls.stop();
  }, [id, value, reduced]);

  return (
    <>
      <span aria-hidden="true" className="tabular-nums">{shown ?? value}</span>
      <span className="sr-only">{value}</span>
    </>
  );
}
