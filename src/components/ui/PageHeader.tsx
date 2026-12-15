import clsx from "clsx";

export interface PageHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Right-aligned actions (buttons, menus, filters). */
  actions?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}

/**
 * Page heading. Sticky with a blurred backdrop on mobile for good thumb ergonomics;
 * a plain heading block on desktop.
 */
export function PageHeader({ title, subtitle, actions, className, children }: PageHeaderProps) {
  return (
    <header
      className={clsx(
        "sticky top-0 z-30 -mx-4 mb-5 border-b border-border/70 bg-bg/85 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-md",
        "sm:static sm:mx-0 sm:mb-8 sm:border-0 sm:bg-transparent sm:px-0 sm:pb-0 sm:pt-0 sm:backdrop-blur-none",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3 sm:items-center">
        <div className="min-w-0">
          <h1 className="truncate text-[22px] font-semibold leading-tight tracking-tight text-text sm:text-2xl">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-0.5 truncate text-[13px] text-text-muted sm:text-sm">{subtitle}</p>
          )}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
      {children}
    </header>
  );
}

export default PageHeader;
