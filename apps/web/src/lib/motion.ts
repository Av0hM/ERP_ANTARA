import type { Transition } from "framer-motion";

export const ease = [0.22, 0.8, 0.3, 1] as const; // matches Tailwind ease-premium
export const duration = { fast: 0.12, base: 0.18, slow: 0.28 } as const;
export const spring: Transition = { type: "spring", stiffness: 520, damping: 34 }; // slight overshoot
export const enter = {
  initial: { opacity: 0, y: 8, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, scale: 0.98, transition: { duration: duration.fast } },
} as const;
