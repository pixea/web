"use client";

import { useRouter } from "@/i18n/navigation";
import { useCopy, useDesign } from "./state";

export function EmptyOrder() {
  const { t } = useCopy();
  const { fillSample } = useDesign();
  const router = useRouter();
  return (
    <div className="panel flex flex-col items-start gap-4">
      <p>{t.order.empty}</p>
      <div className="flex flex-wrap gap-2.5">
        <button
          type="button"
          className="btn btn-main"
          onClick={() => router.push("/design/photos")}
        >
          {t.order.choose}
        </button>
        <button type="button" className="btn btn-quiet" onClick={fillSample}>
          {t.order.sample}
        </button>
      </div>
    </div>
  );
}
