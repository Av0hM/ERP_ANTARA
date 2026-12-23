"use client";

import { motion, useReducedMotion } from "framer-motion";

/** Eight short rays. Render inside a `relative` parent, once per completion. */
export function Burst({ onDone }: { onDone: () => void }) {
  const reduced = useReducedMotion();
  if (reduced) return null;
  return (
    <span aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2">
      {Array.from({ length: 8 }, (_, i) => (
        <span key={i} className="absolute" style={{ transform: `rotate(${i * 45}deg)` }}>
          <motion.span
            className="absolute -left-px block h-3 w-0.5 rounded-full bg-saffron"
            initial={{ y: -8, opacity: 1, scaleY: 1 }}
            animate={{ y: -34, opacity: 0, scaleY: 0.3 }}
            transition={{ duration: 0.45, ease: "easeOut" }}
            onAnimationComplete={i === 0 ? onDone : undefined}
          />
        </span>
      ))}
    </span>
  );
}
