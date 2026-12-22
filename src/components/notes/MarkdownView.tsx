"use client";

import clsx from "clsx";
import Markdown, { type Components, type Options } from "react-markdown";
import remarkGfm from "remark-gfm";

export interface MarkdownViewProps {
  source: string;
  className?: string;
  onToggleTask?: (offset: number) => void;
}

interface HastNode {
  type?: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  position?: { start?: { offset?: number } };
  children?: HastNode[];
}

/**
 * Gives every GFM task checkbox the source offset of its enclosing list item,
 * so a toggle can edit the exact source line remark-gfm rendered.
 */
function assignTaskOffsets() {
  return (tree: unknown) => {
    const walk = (
      node: HastNode | null | undefined,
      ancestors: HastNode[],
    ): void => {
      if (!node) return;
      if (
        node.type === "element" &&
        node.tagName === "input" &&
        node.properties?.type === "checkbox"
      ) {
        let listItem: HastNode | undefined;
        for (let index = ancestors.length - 1; index >= 0; index -= 1) {
          if (ancestors[index].tagName === "li") {
            listItem = ancestors[index];
            break;
          }
        }
        const offset = listItem?.position?.start?.offset;
        if (
          typeof offset === "number" &&
          Number.isInteger(offset) &&
          offset >= 0
        ) {
          node.properties = {
            ...(node.properties ?? {}),
            "data-task-offset": String(offset),
          };
        }
      }
      if (Array.isArray(node.children)) {
        const nextAncestors = [...ancestors, node];
        for (const child of node.children) walk(child, nextAncestors);
      }
    };

    walk(tree as HastNode, []);
  };
}

const REMARK_PLUGINS: NonNullable<Options["remarkPlugins"]> = [remarkGfm];
const REHYPE_PLUGINS: NonNullable<Options["rehypePlugins"]> = [
  assignTaskOffsets,
];

const LINK_CLASS =
  "rounded-sm font-medium text-accent underline decoration-accent/50 underline-offset-2 transition-colors hover:decoration-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2 focus-visible:ring-offset-surface";

function hasClass(className: string | undefined, name: string): boolean {
  if (!className) return false;
  return className.split(/\s+/).includes(name);
}

export function MarkdownView({
  source,
  className,
  onToggleTask,
}: MarkdownViewProps) {
  const components: Components = {
    h1({ node, className: elementClassName, ...props }) {
      void node;
      return (
        <h1
          {...props}
          className={clsx(
            "mb-2 mt-4 font-note-display text-[19px] leading-tight text-text first:mt-0",
            elementClassName,
          )}
        />
      );
    },
    h2({ node, className: elementClassName, ...props }) {
      void node;
      return (
        <h2
          {...props}
          className={clsx(
            "mb-1.5 mt-4 font-note-display text-[17px] leading-tight text-text first:mt-0",
            elementClassName,
          )}
        />
      );
    },
    h3({ node, className: elementClassName, ...props }) {
      void node;
      return (
        <h3
          {...props}
          className={clsx(
            "mb-1 mt-3 font-note-display text-[15px] leading-snug text-text first:mt-0",
            elementClassName,
          )}
        />
      );
    },
    h4({ node, className: elementClassName, ...props }) {
      void node;
      return (
        <h4
          {...props}
          className={clsx(
            "mb-1 mt-3 text-[14px] font-semibold leading-snug text-text first:mt-0",
            elementClassName,
          )}
        />
      );
    },
    p({ node, className: elementClassName, ...props }) {
      void node;
      return (
        <p
          {...props}
          className={clsx(
            "my-2 leading-6 first:mt-0 last:mb-0",
            elementClassName,
          )}
        />
      );
    },
    ul({ node, className: elementClassName, ...props }) {
      void node;
      const isTaskList = hasClass(elementClassName, "contains-task-list");
      return (
        <ul
          {...props}
          className={clsx(
            "my-2 first:mt-0 last:mb-0 [&_ol]:my-1 [&_ul]:my-1",
            isTaskList ? "list-none pl-0" : "list-disc pl-5",
            elementClassName,
          )}
        />
      );
    },
    ol({ node, className: elementClassName, ...props }) {
      void node;
      const isTaskList = hasClass(elementClassName, "contains-task-list");
      return (
        <ol
          {...props}
          className={clsx(
            "my-2 first:mt-0 last:mb-0 [&_ol]:my-1 [&_ul]:my-1",
            isTaskList ? "list-none pl-0" : "list-decimal pl-5",
            elementClassName,
          )}
        />
      );
    },
    li({ node, className: elementClassName, ...props }) {
      void node;
      return (
        <li
          {...props}
          className={clsx("my-0.5 leading-6", elementClassName)}
        />
      );
    },
    blockquote({ node, className: elementClassName, ...props }) {
      void node;
      return (
        <blockquote
          {...props}
          className={clsx(
            "my-3 border-l-2 border-border-strong pl-3 text-text-muted [&_p]:my-1",
            elementClassName,
          )}
        />
      );
    },
    pre({ node, className: elementClassName, ...props }) {
      void node;
      return (
        <pre
          {...props}
          className={clsx(
            "my-3 w-full max-w-full overflow-x-auto rounded-xl border border-hairline bg-surface-2 p-3 text-[13px] leading-5",
            "[&>code]:whitespace-pre [&>code]:break-normal [&>code]:[overflow-wrap:normal]",
            "[&>code]:bg-transparent [&>code]:p-0 [&>code]:font-mono [&>code]:text-[13px] [&>code]:text-text [&>code]:ring-0",
            elementClassName,
          )}
        />
      );
    },
    code({ node, className: elementClassName, ...props }) {
      void node;
      return (
        <code
          {...props}
          className={clsx(
            "rounded bg-surface-2 px-1 py-0.5 font-mono text-[0.85em] text-text ring-1 ring-hairline",
            elementClassName,
          )}
        />
      );
    },
    table({ node, className: elementClassName, ...props }) {
      void node;
      return (
        <div className="my-3 max-w-full overflow-x-auto">
          <table
            {...props}
            className={clsx(
              "w-max min-w-full border-collapse text-left text-sm",
              elementClassName,
            )}
          />
        </div>
      );
    },
    th({ node, className: elementClassName, ...props }) {
      void node;
      return (
        <th
          {...props}
          className={clsx(
            "border-b border-border-strong px-2 py-1.5 align-top font-medium text-text",
            elementClassName,
          )}
        />
      );
    },
    td({ node, className: elementClassName, ...props }) {
      void node;
      return (
        <td
          {...props}
          className={clsx(
            "border-b border-hairline px-2 py-1.5 align-top",
            elementClassName,
          )}
        />
      );
    },
    hr({ node, className: elementClassName, ...props }) {
      void node;
      return (
        <hr
          {...props}
          className={clsx("my-4 h-px w-full border-0 bg-hairline", elementClassName)}
        />
      );
    },
    a({ node, className: elementClassName, ...props }) {
      void node;
      return (
        <a
          {...props}
          target="_blank"
          rel="noopener noreferrer"
          className={clsx(LINK_CLASS, "break-words", elementClassName)}
        />
      );
    },
    img({ node, src, alt }) {
      void node;
      const href = typeof src === "string" && src.length > 0 ? src : null;
      const label =
        typeof alt === "string" && alt.trim().length > 0 ? alt : "Image";
      if (!href) {
        return <span className="text-text-muted">{label}</span>;
      }
      return (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className={clsx(LINK_CLASS, "break-words")}
        >
          {label}
        </a>
      );
    },
    input({ node, checked, className: elementClassName, ...props }) {
      void node;
      const rawOffset = (props as Record<string, unknown>)["data-task-offset"];
      const taskOffset =
        typeof rawOffset === "string"
          ? Number.parseInt(rawOffset, 10)
          : typeof rawOffset === "number"
            ? rawOffset
            : Number.NaN;
      const hasTaskOffset = Number.isInteger(taskOffset) && taskOffset >= 0;
      const isChecked = checked === true;
      const canToggle = hasTaskOffset && typeof onToggleTask === "function";

      return (
        <input
          {...props}
          type="checkbox"
          checked={isChecked}
          disabled={!canToggle}
          aria-label={isChecked ? "Mark as not done" : "Mark as done"}
          onChange={() => {
            if (canToggle) onToggleTask(taskOffset);
          }}
          className={clsx(
            "mr-2 h-4 w-4 shrink-0 translate-y-[1px] cursor-pointer align-baseline disabled:cursor-default disabled:opacity-60",
            elementClassName,
          )}
        />
      );
    },
    strong({ node, className: elementClassName, ...props }) {
      void node;
      return (
        <strong
          {...props}
          className={clsx("font-semibold text-text", elementClassName)}
        />
      );
    },
    em({ node, className: elementClassName, ...props }) {
      void node;
      return <em {...props} className={clsx("italic", elementClassName)} />;
    },
    del({ node, className: elementClassName, ...props }) {
      void node;
      return (
        <del
          {...props}
          className={clsx("text-text-muted line-through", elementClassName)}
        />
      );
    },
  };

  return (
    <div
      className={clsx(
        "min-w-0 max-w-full break-words text-[15px] leading-6 text-text [overflow-wrap:anywhere]",
        "[&>*:first-child]:mt-0 [&>*:last-child]:mb-0",
        className,
      )}
    >
      <Markdown
        remarkPlugins={REMARK_PLUGINS}
        rehypePlugins={REHYPE_PLUGINS}
        components={components}
      >
        {source}
      </Markdown>
    </div>
  );
}
