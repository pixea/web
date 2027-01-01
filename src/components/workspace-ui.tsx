import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import { Button, IconButton } from "@radix-ui/themes";
import type { ComponentProps, ReactNode } from "react";
import { Link } from "@/i18n/navigation";

/* The shared look of the admin and the studio. docs/workspace-look.md says
   when to use what, and tests/design.test.mjs keeps pages on it. */

type Look = "variant" | "color" | "highContrast" | "size";

const looks = {
  main: { variant: "solid" },
  plain: { variant: "outline", color: "gray", highContrast: true },
  danger: { variant: "outline", color: "gray", highContrast: true },
} as const;

/** A button. One `main` per card, `danger` only for what can't be undone. */
export function Action({
  kind = "plain",
  className = "",
  ...props
}: Omit<ComponentProps<typeof Button>, Look> & { kind?: keyof typeof looks }) {
  return (
    <Button
      size="3"
      {...looks[kind]}
      {...props}
      data-action={kind}
      className={className}
    />
  );
}

/** A square button for rows with no room for words. */
export function IconAction({
  label,
  danger,
  ...props
}: Omit<ComponentProps<typeof IconButton>, Look | "aria-label" | "title"> & {
  label: string;
  danger?: boolean;
}) {
  return (
    <IconButton
      size="3"
      {...looks.plain}
      {...props}
      aria-label={label}
      title={label}
      data-action={danger ? "danger" : "plain"}
    />
  );
}

/** The state of a thing. It gets a filled colour only when somebody has to
 *  act, or `busy` while work is under way. Everything else is quiet text. */
export function Status({
  tone = "quiet",
  children,
}: {
  tone?: "quiet" | "ok" | "info" | "busy" | "warn" | "danger";
  children: ReactNode;
}) {
  return (
    <span className="status" data-tone={tone}>
      {children}
    </span>
  );
}

/** The top of every page: where it belongs, its name and state on the left,
 *  buttons on the right with the main one last. */
export function PageHeading({
  back,
  title,
  status,
  lead,
  children,
}: {
  back?: {
    href:
      | "/products"
      | "/users"
      | "/orders"
      | "/orders/attention"
      | "/orders/payments"
      | "/gallery/manage";
    label: string;
  };
  title: string;
  status?: ReactNode;
  lead?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header>
      {back && (
        <Link
          href={back.href}
          prefetch={false}
          className="mb-1 inline-flex min-h-11 items-center gap-2 font-medium text-[var(--link)] hover:underline"
        >
          <ArrowLeftIcon aria-hidden className="size-4" />
          {back.label}
        </Link>
      )}
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="min-w-0 [overflow-wrap:anywhere]">{title}</h1>
          {status}
        </div>
        {children && (
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            {children}
          </div>
        )}
      </div>
      {lead && <div className="mt-1 text-[var(--muted)]">{lead}</div>}
    </header>
  );
}

/** A card. The tone says what it is for, so a page is never all white:
 *  plain content, a task to do, waste, a note, a problem, or background. */
export function Card({
  tone,
  title,
  action,
  className = "",
  children,
  ...props
}: Omit<ComponentProps<"section">, "title"> & {
  tone?: "task" | "waste" | "note" | "danger" | "quiet";
  title?: ReactNode;
  /** Sits on the right of the title. */
  action?: ReactNode;
}) {
  return (
    <section {...props} className={"card " + className} data-tone={tone}>
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h2 className="min-w-0 [overflow-wrap:anywhere]">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export type Stat = {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "task" | "waste" | "danger";
};

/** Up to four numbers that answer the page's main questions. */
export function Stats({ items }: { items: Stat[] }) {
  return (
    <dl className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map(({ label, value, hint, tone }) => (
        <div
          key={label}
          className="card content-start !gap-1 !p-4"
          data-tone={tone ?? "quiet"}
        >
          <dt className="text-sm text-[var(--muted)]">{label}</dt>
          <dd className="text-xl font-bold tabular-nums sm:text-2xl">
            {value}
          </dd>
          {hint && (
            <dd className="text-sm text-[var(--muted)] [overflow-wrap:anywhere]">
              {hint}
            </dd>
          )}
        </div>
      ))}
    </dl>
  );
}
