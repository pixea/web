import type { Entry } from "@/shop/conversation";
import type { Locales } from "@/i18n/locales";

export function OrderConversation({
  entries,
  locale,
  staff = false,
}: {
  entries: Entry[];
  locale: Locales;
  staff?: boolean;
}) {
  if (!entries.length) return null;
  const sk = locale === "sk";
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Bratislava",
  });
  const muted = staff ? "text-gray-11" : "text-[var(--muted)]";
  function list(rows: Entry[]) {
    return (
      <ol className="space-y-4">
        {rows.map(({ id, customer, created, body }) => (
          <li key={id} className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <strong className="text-sm">
                {customer
                  ? staff
                    ? sk
                      ? "Zákazník"
                      : "Customer"
                    : sk
                      ? "Vy"
                      : "You"
                  : "Pixea"}
              </strong>
              {staff && customer === 1 && (
                <span className={"text-sm " + muted}>
                  {id.startsWith("resend-") ? (sk ? "E-mail" : "Email") : "Web"}
                </span>
              )}
              {created && (
                <time className={"text-xs " + muted} dateTime={created}>
                  {date.format(new Date(created))}
                </time>
              )}
            </div>
            <p className="mt-1 whitespace-pre-line [overflow-wrap:anywhere]">
              {body}
            </p>
          </li>
        ))}
      </ol>
    );
  }
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">
        {sk ? "Správy k objednávke" : "Order messages"}
      </h2>
      {entries.length > 4 && (
        <details>
          <summary className="cursor-pointer text-sm font-medium underline underline-offset-4 open:mb-4">
            {sk ? "Staršie správy" : "Earlier messages"} ({entries.length - 4})
          </summary>
          <div className="mt-4">{list(entries.slice(0, -4))}</div>
        </details>
      )}
      {list(entries.slice(-4))}
    </div>
  );
}
