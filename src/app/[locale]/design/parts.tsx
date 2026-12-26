"use client";

import { OrderSteps } from "@/components/shop/order-steps";
import { useRouter } from "@/i18n/routing";
import { sizes } from "./sample";
import { useCopy, useDesign } from "./state";

export const panel = "panel";
export const mainButton = "btn btn-main";
export const quietButton = "btn btn-quiet";
export const textLink = "text-link";

export const sizeLabel = (id: string) => id.replace("x", " × ") + " cm";
export const sizeOptions = sizes.map((size) => ({
  ...size,
  label: sizeLabel(size.id),
}));

export function Steps({ current }: { current: number }) {
  const { t } = useCopy();
  return (
    <div className="mb-6">
      <OrderSteps label={t.progress} steps={t.steps} current={current} />
    </div>
  );
}

export function EmptyOrder() {
  const { t } = useCopy();
  const { fillSample } = useDesign();
  const router = useRouter();
  return (
    <div className={panel + " flex flex-col items-start gap-4"}>
      <p>{t.order.empty}</p>
      <div className="flex flex-wrap gap-2.5">
        <button
          type="button"
          className={mainButton}
          onClick={() => router.push("/design/photos")}
        >
          {t.order.choose}
        </button>
        <button type="button" className={quietButton} onClick={fillSample}>
          {t.order.sample}
        </button>
      </div>
    </div>
  );
}
