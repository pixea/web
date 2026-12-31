import type { Edition } from "@/shop/accounting/month";
export function exportResult(origin: string, period: string, report: Edition) {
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
