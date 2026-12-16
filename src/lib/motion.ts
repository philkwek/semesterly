import type { Transition } from "motion/react";

/**
 * Apple-tuned spring presets (WWDC *Designing Fluid Interfaces*).
 *
 * Critically damped (`bounce: 0`) is the default for UI transitions;
 * subtle overshoot is reserved for tactile/momentum-driven interactions.
 */

/** Critically damped default for tabs, nav pills, desktop dialogs, accordions, layout reflows. */
export const SPRING_DEFAULT: Transition = {
  type: "spring",
  visualDuration: 0.34,
  bounce: 0,
};

/** Crisp critically damped spring for menus, popovers, chevrons, clear buttons, view crossfades. */
export const SPRING_SNAPPY: Transition = {
  type: "spring",
  visualDuration: 0.22,
  bounce: 0,
};

/** Subtle physical bounce for switches, checkmarks, accent swatches, FAB & tab icon pops. */
export const SPRING_TACTILE: Transition = {
  type: "spring",
  visualDuration: 0.28,
  bounce: 0.22,
};

/** iOS bottom sheet enter and snap-back spring. */
export const SPRING_SHEET: Transition = {
  type: "spring",
  visualDuration: 0.36,
  bounce: 0.06,
};

/** Momentum-driven spring for toasts and flick releases. */
export const SPRING_MOMENTUM: Transition = {
  type: "spring",
  visualDuration: 0.34,
  bounce: 0.16,
};

/** Fast iOS curve for scrims and pure opacity fades. */
export const FADE_FAST: Transition = {
  duration: 0.18,
  ease: [0.32, 0.72, 0, 1],
};

/**
 * Apple's exact momentum projection function (WWDC 2018 *Designing Fluid Interfaces*).
 * Projects where an object released with `initialVelocity` (px/s) will come to rest.
 *
 * @param initialVelocity Release velocity in px/s.
 * @param decelerationRate Exponential deceleration rate (0.998 normal scroll, 0.99 snappier).
 */
export function project(initialVelocity: number, decelerationRate = 0.998): number {
  return ((initialVelocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

/**
 * Apple's progressive rubber-banding resistance curve for soft boundaries.
 *
 * @param overshoot Signed distance past the boundary.
 * @param dimension Reference dimension (e.g., container height/width).
 * @param constant Resistance factor (Apple default 0.55).
 */
export function rubberband(overshoot: number, dimension: number, constant = 0.55): number {
  if (dimension <= 0) return 0;
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}
