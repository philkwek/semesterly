"use client";

import { useRef, useState } from "react";
import clsx from "clsx";
import {
  Bold,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link,
  List,
  ListOrdered,
  ListTodo,
  SquareCode,
  Strikethrough,
  TextQuote,
  type LucideIcon,
} from "lucide-react";
import type { FormatAction } from "./markdownFormat";

export interface FormatToolbarProps {
  onFormat: (action: FormatAction) => void;
  className?: string;
}

interface ToolbarButton {
  type: "button";
  action: FormatAction;
  label: string;
  icon: LucideIcon;
  shortcut?: string;
}

interface ToolbarDivider {
  type: "divider";
}

type ToolbarItem = ToolbarButton | ToolbarDivider;

const ITEMS: ToolbarItem[] = [
  {
    type: "button",
    action: "bold",
    label: "Bold",
    icon: Bold,
    shortcut: "Meta+B Control+B",
  },
  {
    type: "button",
    action: "italic",
    label: "Italic",
    icon: Italic,
    shortcut: "Meta+I Control+I",
  },
  { type: "button", action: "strikethrough", label: "Strikethrough", icon: Strikethrough },
  { type: "divider" },
  { type: "button", action: "heading1", label: "Heading 1", icon: Heading1 },
  { type: "button", action: "heading2", label: "Heading 2", icon: Heading2 },
  { type: "button", action: "heading3", label: "Heading 3", icon: Heading3 },
  { type: "divider" },
  { type: "button", action: "bulletList", label: "Bullet list", icon: List },
  { type: "button", action: "numberedList", label: "Numbered list", icon: ListOrdered },
  { type: "button", action: "taskList", label: "Task list", icon: ListTodo },
  { type: "button", action: "quote", label: "Quote", icon: TextQuote },
  { type: "divider" },
  { type: "button", action: "code", label: "Inline code", icon: Code },
  { type: "button", action: "codeBlock", label: "Code block", icon: SquareCode },
  {
    type: "button",
    action: "link",
    label: "Link",
    icon: Link,
    shortcut: "Meta+K Control+K",
  },
];

const ENTRIES = (() => {
  let buttonIndex = 0;
  return ITEMS.map((item) => {
    if (item.type === "divider") return { item, buttonIndex: -1 };
    const index = buttonIndex;
    buttonIndex += 1;
    return { item, buttonIndex: index };
  });
})();

const BUTTON_CLASS =
  "pressable inline-flex h-10 w-[38px] shrink-0 items-center justify-center rounded-[8px] text-text-muted hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/50 sm:h-8 sm:w-8";

export function FormatToolbar({ onFormat, className }: FormatToolbarProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const buttonsRef = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const buttons = buttonsRef.current;
    const count = buttons.length;
    if (count === 0) return;

    const target = event.target as Node | null;
    const current = buttons.findIndex(
      (button) => button !== null && target !== null && (button === target || button.contains(target)),
    );
    if (current === -1) return;

    let next = current;
    if (event.key === "ArrowRight") next = (current + 1) % count;
    else if (event.key === "ArrowLeft") next = (current - 1 + count) % count;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = count - 1;
    else return;

    event.preventDefault();
    setActiveIndex(next);
    buttons[next]?.focus();
  };

  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      aria-orientation="horizontal"
      onMouseDown={(event) => event.preventDefault()}
      onKeyDown={handleKeyDown}
      className={clsx(
        "flex items-center gap-0.5 overflow-x-auto [scrollbar-width:none]",
        className,
      )}
    >
      {ENTRIES.map(({ item, buttonIndex }, index) => {
        if (item.type === "divider") {
          return (
            <span
              key={`divider-${index}`}
              aria-hidden="true"
              className="mx-1 h-4 w-px shrink-0 bg-hairline"
            />
          );
        }
        const Icon = item.icon;
        return (
          <button
            key={item.action}
            ref={(node) => {
              buttonsRef.current[buttonIndex] = node;
            }}
            type="button"
            aria-label={item.label}
            title={item.label}
            aria-keyshortcuts={item.shortcut}
            tabIndex={buttonIndex === activeIndex ? 0 : -1}
            onFocus={() => setActiveIndex(buttonIndex)}
            onClick={() => onFormat(item.action)}
            className={BUTTON_CLASS}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}
