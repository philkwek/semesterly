"use client";

import { forwardRef } from "react";
import clsx from "clsx";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Use a slightly raised surface with hover affordance. */
  interactive?: boolean;
  /** Remove default padding. */
  bare?: boolean;
}

export const Card = forwardRef<HTMLDivElement, CardProps>(function Card(
  { interactive, bare, className, children, ...rest },
  ref,
) {
  return (
    <div
      ref={ref}
      className={clsx(
        "rounded-xl border border-border bg-surface",
        !bare && "p-4 sm:p-5",
        interactive &&
          "transition-colors duration-150 hover:border-border-strong hover:bg-surface-2/40 focus-within:border-border-strong",
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
});

export function CardHeader({ className, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={clsx("mb-3 flex items-start justify-between gap-3", className)} {...rest} />;
}

export function CardTitle({
  className,
  as: Tag = "h3",
  ...rest
}: React.HTMLAttributes<HTMLHeadingElement> & { as?: "h2" | "h3" | "h4" | "p" }) {
  return (
    <Tag
      className={clsx("text-sm font-semibold tracking-tight text-text", className)}
      {...rest}
    />
  );
}

export function CardDescription({ className, ...rest }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={clsx("mt-0.5 text-[13px] leading-relaxed text-text-muted", className)} {...rest} />;
}

export function CardContent({ className, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={clsx("text-sm text-text", className)} {...rest} />;
}

export function CardFooter({ className, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={clsx("mt-4 flex items-center justify-end gap-2 border-t border-border pt-3", className)}
      {...rest}
    />
  );
}

export default Card;
