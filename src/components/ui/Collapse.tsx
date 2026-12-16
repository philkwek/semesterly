"use client";

import { AnimatePresence, motion } from "motion/react";
import { SPRING_DEFAULT } from "@/lib/motion";

export interface CollapseProps {
  open: boolean;
  children: React.ReactNode;
  className?: string;
}

/**
 * Smooth iOS-style collapsible container using critically damped spring
 * height + opacity interpolation.
 */
export function Collapse({ open, children, className }: CollapseProps) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={SPRING_DEFAULT}
          className={className ? `overflow-hidden ${className}` : "overflow-hidden"}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default Collapse;
