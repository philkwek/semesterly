"use client";

import { forwardRef, useId } from "react";
import clsx from "clsx";
import { ChevronDown } from "lucide-react";

const FIELD_BASE =
  // 16px on mobile prevents iOS Safari from auto-zooming on focus.
  "w-full rounded-[11px] border border-border bg-surface text-base text-text placeholder:text-text-faint transition-[border-color,box-shadow] duration-150 sm:text-sm " +
  "hover:border-border-strong focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15 " +
  "disabled:cursor-not-allowed disabled:opacity-50 " +
  "aria-[invalid=true]:border-danger aria-[invalid=true]:focus:ring-danger/20";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, invalid, ...rest },
  ref,
) {
  return (
    <input
      ref={ref}
      aria-invalid={invalid || undefined}
      className={clsx(FIELD_BASE, "h-11 px-3.5", className)}
      {...rest}
    />
  );
});

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { className, invalid, rows = 3, ...rest },
  ref,
) {
  return (
    <textarea
      ref={ref}
      rows={rows}
      aria-invalid={invalid || undefined}
      className={clsx(FIELD_BASE, "min-h-[88px] resize-y px-3.5 py-2.5 leading-relaxed", className)}
      {...rest}
    />
  );
});

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
  /** Wrapper class for the relative positioning container. */
  wrapperClassName?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { className, wrapperClassName, invalid, children, ...rest },
  ref,
) {
  return (
    <div className={clsx("relative", wrapperClassName)}>
      <select
        ref={ref}
        aria-invalid={invalid || undefined}
        className={clsx(FIELD_BASE, "h-11 cursor-pointer appearance-none truncate pl-3.5 pr-9", className)}
        {...rest}
      >
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
        aria-hidden="true"
      />
    </div>
  );
});

export interface LabelProps extends React.LabelHTMLAttributes<HTMLLabelElement> {
  required?: boolean;
  optional?: boolean;
}

export function Label({ className, required, optional, children, ...rest }: LabelProps) {
  return (
    <label
      className={clsx(
        "flex items-center gap-1.5 text-[13px] font-medium leading-none text-text",
        className,
      )}
      {...rest}
    >
      <span>{children}</span>
      {required && (
        <span className="text-danger" aria-hidden="true">
          *
        </span>
      )}
      {optional && !required && (
        <span className="font-mono text-[10px] font-normal uppercase tracking-[0.06em] text-text-faint">
          Optional
        </span>
      )}
    </label>
  );
}

export interface FieldProps {
  label?: React.ReactNode;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  htmlFor?: string;
  required?: boolean;
  optional?: boolean;
  className?: string;
  /** Class applied to the label. */
  labelClassName?: string;
  children: React.ReactNode;
}

export function Field({
  label,
  hint,
  error,
  htmlFor,
  required,
  optional,
  className,
  labelClassName,
  children,
}: FieldProps) {
  const descId = useId();

  return (
    <div className={clsx("flex flex-col gap-1.5", className)}>
      {label && (
        <Label htmlFor={htmlFor} required={required} optional={optional} className={labelClassName}>
          {label}
        </Label>
      )}
      {children}
      {error ? (
        <p id={descId} role="alert" className="text-xs leading-snug text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={descId} className="text-xs leading-snug text-text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
