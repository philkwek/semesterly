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
        "surface-card",
        !bare && "p-4 sm:p-5",
        interactive &&
          "transition-[transform,box-shadow,background-color] duration-200 ease-[var(--ease-out)] hover:-translate-y-[1px] hover:shadow-float focus-within:shadow-float active:scale-[0.985]",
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
      className={clsx("font-display text-[15px] text-text", className)}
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
      className={clsx("mt-4 flex items-center justify-end gap-2 border-t-[0.5px] border-hairline pt-3", className)}
      {...rest}
    />
  );
}

export default Card;
