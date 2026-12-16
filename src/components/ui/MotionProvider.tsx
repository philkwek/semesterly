"use client";

import { MotionConfig } from "motion/react";
import { SPRING_DEFAULT } from "@/lib/motion";

export interface MotionProviderProps {
  children: React.ReactNode;
}

/**
 * Global motion configuration: respects OS reduced-motion preference and sets
 * Apple's critically damped spring as the default transition.
 */
export function MotionProvider({ children }: MotionProviderProps) {
  return (
    <MotionConfig reducedMotion="user" transition={SPRING_DEFAULT}>
      {children}
    </MotionConfig>
  );
}

export default MotionProvider;
