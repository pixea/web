import type { Edition } from "@/shop/accounting/month";
export function exportResult<T extends Pick<Edition, "revision">>(
  origin: string,
  period: string,
  report: T,
) {
  return {
    report,
    download:
      origin +
      "/en/orders/accounting?period=" +
      period +
      "&version=" +
      encodeURIComponent(report.revision),
  };
}
