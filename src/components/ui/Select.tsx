"use client";

import { useEffect, useId, useRef, useState } from "react";
import clsx from "clsx";
import { Check, ChevronDown, Search } from "lucide-react";
import { FIELD_BASE } from "./Input";
import { Popover } from "./Popover";

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  description?: string;
  icon?: React.ReactNode;
  disabled?: boolean;
}

export interface SelectProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: SelectOption<T>[];
  id?: string;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  ariaLabel?: string;
  /** Trigger class. */
  className?: string;
  variant?: "field" | "ghost";
  searchable?: boolean;
  renderValue?: (option: SelectOption<T> | undefined) => React.ReactNode;
}

function filterOptions<T extends string>(
  options: SelectOption<T>[],
  query: string,
): SelectOption<T>[] {
  const q = query.trim().toLowerCase();
  if (!q) return options;
  return options.filter(
    (option) =>
      option.label.toLowerCase().includes(q) ||
      (option.description?.toLowerCase().includes(q) ?? false),
  );
}

function firstEnabledIndex<T extends string>(options: SelectOption<T>[]): number {
  return options.findIndex((option) => !option.disabled);
}

function lastEnabledIndex<T extends string>(options: SelectOption<T>[]): number {
  for (let i = options.length - 1; i >= 0; i--) {
    if (!options[i].disabled) return i;
  }
  return -1;
}

/**
 * Themed combobox select (replaces native <select>). Supports searchable mode,
 * type-ahead, full keyboard navigation and a portalled listbox popup.
 */
export function Select<T extends string>({
  value,
  onChange,
  options,
  id,
  placeholder = "Select…",
  disabled = false,
  invalid = false,
  ariaLabel,
  className,
  variant = "field",
  searchable = options.length > 8,
  renderValue,
}: SelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listboxRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const typeBufferRef = useRef("");
  const typeTimerRef = useRef<number | null>(null);
  const listboxId = useId();

  const selectedOption = options.find((option) => option.value === value);
  const visibleOptions = searchable ? filterOptions(options, query) : options;
  const activeOption =
    activeIndex >= 0 && activeIndex < visibleOptions.length
      ? visibleOptions[activeIndex]
      : undefined;
  const activeOptionId =
    open && activeOption && !activeOption.disabled
      ? `${listboxId}-opt-${activeIndex}`
      : undefined;

  function closeMenu(restoreFocus = false) {
    setOpen(false);
    setQuery("");
    if (restoreFocus) triggerRef.current?.focus();
  }

  function openMenu() {
    if (disabled) return;
    setQuery("");
    const selectedIndex = options.findIndex(
      (option) => option.value === value && !option.disabled,
    );
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : firstEnabledIndex(options));
    setOpen(true);
  }

  function selectOption(option: SelectOption<T>) {
    if (option.disabled) return;
    onChange(option.value);
    closeMenu(true);
  }

  function moveActive(direction: 1 | -1) {
    const len = visibleOptions.length;
    if (len === 0) return;
    let index = activeIndex < 0 ? (direction === 1 ? -1 : len) : activeIndex;
    for (let step = 0; step < len; step++) {
      index = (index + direction + len) % len;
      if (!visibleOptions[index].disabled) {
        setActiveIndex(index);
        return;
      }
    }
  }

  function handleTypeAhead(char: string) {
    if (typeTimerRef.current !== null) window.clearTimeout(typeTimerRef.current);
    typeBufferRef.current += char.toLowerCase();
    typeTimerRef.current = window.setTimeout(() => {
      typeBufferRef.current = "";
      typeTimerRef.current = null;
    }, 600);
    const len = visibleOptions.length;
    if (len === 0) return;
    const buffer = typeBufferRef.current;
    const start = activeIndex >= 0 ? activeIndex : 0;
    for (let step = 0; step < len; step++) {
      const index = (start + step) % len;
      const option = visibleOptions[index];
      if (!option.disabled && option.label.toLowerCase().startsWith(buffer)) {
        setActiveIndex(index);
        return;
      }
    }
  }

  function handleKeyDown(event: React.KeyboardEvent) {
    if (disabled) return;

    if (!open) {
      if (
        event.key === "Enter" ||
        event.key === " " ||
        event.key === "ArrowDown" ||
        event.key === "ArrowUp"
      ) {
        event.preventDefault();
        openMenu();
      }
      return;
    }

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        moveActive(1);
        return;
      case "ArrowUp":
        event.preventDefault();
        moveActive(-1);
        return;
      case "Home":
        event.preventDefault();
        setActiveIndex(firstEnabledIndex(visibleOptions));
        return;
      case "End":
        event.preventDefault();
        setActiveIndex(lastEnabledIndex(visibleOptions));
        return;
      case "Enter": {
        event.preventDefault();
        if (activeOption && !activeOption.disabled) selectOption(activeOption);
        return;
      }
      case " ": {
        if (searchable) return;
        event.preventDefault();
        if (activeOption && !activeOption.disabled) selectOption(activeOption);
        return;
      }
      case "Tab":
        // Back to the trigger first, so Tab carries on from there.
        closeMenu(true);
        return;
      case "Escape":
        // Popover's document listener closes and restores focus to the trigger.
        return;
      default:
        if (!searchable && event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
          event.preventDefault();
          handleTypeAhead(event.key);
        }
    }
  }

  useEffect(() => {
    if (open && searchable) searchRef.current?.focus();
  }, [open, searchable]);

  // Keep the active option visible.
  useEffect(() => {
    if (!open || activeIndex < 0) return;
    const el = listboxRef.current?.querySelector<HTMLElement>(
      `[data-opt-index="${activeIndex}"]`,
    );
    el?.scrollIntoView?.({ block: "nearest" });
  }, [open, activeIndex, query]);

  useEffect(
    () => () => {
      if (typeTimerRef.current !== null) window.clearTimeout(typeTimerRef.current);
    },
    [],
  );

  const triggerFieldClass = clsx(
    FIELD_BASE,
    "flex h-11 items-center gap-2 px-3.5 text-left",
    className,
  );
  const triggerGhostClass = clsx(
    "inline-flex h-9 max-w-full items-center gap-1.5 rounded-lg px-2.5 text-sm text-text transition-colors",
    "hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
    "disabled:cursor-not-allowed disabled:opacity-50",
    invalid && "text-danger",
    className,
  );

  const defaultContent = (
    <>
      {selectedOption?.icon && (
        <span className="flex shrink-0 items-center justify-center text-text-muted">
          {selectedOption.icon}
        </span>
      )}
      <span className={clsx("truncate", !selectedOption && "text-text-faint")}>
        {selectedOption ? selectedOption.label : placeholder}
      </span>
    </>
  );

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={activeOptionId}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          if (open) closeMenu();
          else openMenu();
        }}
        onKeyDown={handleKeyDown}
        className={variant === "field" ? triggerFieldClass : triggerGhostClass}
      >
        {variant === "field" ? (
          <>
            <span className="flex min-w-0 flex-1 items-center gap-2">
              {renderValue ? (
                <span className="min-w-0 flex-1 truncate text-left">
                  {renderValue(selectedOption)}
                </span>
              ) : (
                defaultContent
              )}
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
          </>
        ) : (
          <span className="flex min-w-0 items-center gap-1.5">
            {renderValue ? renderValue(selectedOption) : defaultContent}
          </span>
        )}
      </button>

      <Popover
        open={open}
        onClose={() => closeMenu()}
        anchorRef={triggerRef}
        align="start"
        matchWidth={variant === "field"}
        className={clsx("overflow-hidden p-1", variant === "ghost" && "min-w-[12rem]")}
      >
        <div onKeyDown={handleKeyDown}>
          {searchable && (
            <div className="p-1 pb-1.5">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-faint"
                  aria-hidden="true"
                />
                <input
                  ref={searchRef}
                  type="text"
                  value={query}
                  onChange={(event) => {
                    const next = event.target.value;
                    setQuery(next);
                    const filtered = filterOptions(options, next);
                    setActiveIndex(firstEnabledIndex(filtered));
                  }}
                  placeholder="Search…"
                  aria-label="Search options"
                  aria-controls={listboxId}
                  aria-activedescendant={activeOptionId}
                  aria-autocomplete="list"
                  autoComplete="off"
                  spellCheck={false}
                  className="h-9 w-full rounded-[8px] border border-border bg-surface-2 pl-8 pr-2.5 text-base text-text placeholder:text-text-faint transition-[border-color,box-shadow] focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/50 sm:text-sm"
                />
              </div>
            </div>
          )}

          <div
            ref={listboxRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel ?? "Options"}
            className="max-h-72 overflow-y-auto overscroll-contain"
          >
            {visibleOptions.length === 0 ? (
              <div className="px-2.5 py-3 text-center text-sm text-text-muted">No results</div>
            ) : (
              visibleOptions.map((option, index) => {
                const selected = option.value === value;
                const active = index === activeIndex;
                return (
                  <button
                    key={option.value}
                    id={`${listboxId}-opt-${index}`}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    aria-disabled={option.disabled || undefined}
                    disabled={option.disabled}
                    tabIndex={-1}
                    data-opt-index={index}
                    onPointerEnter={() => {
                      if (!option.disabled) setActiveIndex(index);
                    }}
                    onClick={() => selectOption(option)}
                    className={clsx(
                      "flex w-full min-h-11 items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-left text-sm transition-colors sm:min-h-9",
                      "focus:outline-none",
                      active ? "bg-surface-2 text-text" : "text-text hover:bg-surface-2",
                      option.disabled && "pointer-events-none opacity-40",
                    )}
                  >
                    {option.icon && (
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center text-text-muted">
                        {option.icon}
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{option.label}</span>
                      {option.description && (
                        <span className="block truncate text-xs text-text-muted">
                          {option.description}
                        </span>
                      )}
                    </span>
                    {selected && (
                      <Check className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      </Popover>
    </>
  );
}

export default Select;
