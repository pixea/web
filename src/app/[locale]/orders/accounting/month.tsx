"use client";
import { useRouter } from "@/i18n/navigation";
export default function Month({
  period,
  latest,
  sk,
}: {
  period: string;
  latest: string;
  sk: boolean;
}) {
  const router = useRouter();
  return (
    <input
      type="month"
      min="2000-01"
      max={latest}
      required
      defaultValue={period}
      onChange={(event) => {
        const el = event.currentTarget;
        if (
          el.validity.valid &&
          /^20\d\d-(0[1-9]|1[0-2])$/.test(el.value) &&
          el.value !== period
        )
          router.push({
            pathname: "/orders/accounting",
            query: { period: el.value },
          });
      }}
      aria-label={sk ? "Mesiac" : "Month"}
      className="h-11 min-w-0 flex-1 rounded-3 border border-gray-7 px-3 text-center font-semibold"
    />
  );
}
