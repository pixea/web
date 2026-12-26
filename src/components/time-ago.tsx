import { DateTime } from "luxon";
import { useLocale } from "next-intl";

export function TimeAgo({ date }: { date: string }) {
  const locale = useLocale();
  return (
    // A few seconds pass between the server and the browser.
    <time dateTime={date} suppressHydrationWarning>
      {DateTime.fromISO(date, { zone: "UTC" }).toRelative({ locale })}
    </time>
  );
}
