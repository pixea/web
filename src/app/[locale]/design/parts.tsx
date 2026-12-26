"use client";

import { Button } from "@radix-ui/themes";
import { OrderSteps } from "@/components/shop/order-steps";
import { useRouter } from "@/i18n/routing";
import { useCopy, useDesign } from "./state";

export const h1 = "text-4xl font-bold leading-tight tracking-tight md:text-5xl";
export const h2 = "text-2xl font-bold leading-snug";
export const panel = "rounded-5 bg-gray-3 p-5 xs:p-7";
/** Main actions are taller than Radix's largest size. */
export const mainButton = "h-14 text-xl font-semibold";
export const textLink =
  "inline-flex min-h-11 items-center text-blue-11 underline underline-offset-4";

export function Steps({ current }: { current: number }) {
  const { t } = useCopy();
  return (
    <div className="mb-8">
      <OrderSteps label={t.progress} steps={t.steps} current={current} />
    </div>
  );
}

export function EmptyOrder() {
  const { t } = useCopy();
  const { fillSample } = useDesign();
  const router = useRouter();
  return (
    <div className={panel + " flex flex-col items-start gap-5"}>
      <p>{t.order.empty}</p>
      <div className="flex flex-wrap gap-3">
        <Button
          size="4"
          className={mainButton}
          onClick={() => router.push("/design/photos")}
        >
          {t.order.choose}
        </Button>
        <Button
          size="4"
          variant="outline"
          className="h-14"
          onClick={fillSample}
        >
          {t.order.sample}
        </Button>
      </div>
    </div>
  );
}
