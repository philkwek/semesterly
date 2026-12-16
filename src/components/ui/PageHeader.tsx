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
        "material sticky top-0 z-30 -mx-4 mb-5 border-b-[0.5px] border-hairline px-4 pb-3 pt-[max(0.875rem,env(safe-area-inset-top))]",
        "sm:static sm:mx-0 sm:mb-10 sm:border-0 sm:bg-transparent sm:px-0 sm:pb-0 sm:pt-2 sm:backdrop-blur-none",
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 sm:items-center">
        <div className="min-w-0 flex-1 basis-auto">
          <h1 className="font-display text-[26px] text-text sm:text-[32px]">
            {title}
          </h1>
          {subtitle && (
            <p className="num mt-1 text-xs text-text-muted sm:mt-1.5 sm:text-[13px]">
              {subtitle}
            </p>
          )}
        </div>
        {actions && (
          <div className="ml-auto flex shrink-0 items-center gap-2">{actions}</div>
        )}
      </div>
      {children}
    </header>
  );
}

export default PageHeader;
