import { currentShipping } from "@/shop/current-shipping";
import { getLocale, getTranslations } from "next-intl/server";
import { auth } from "@/auth";
import { Link } from "@/i18n/navigation";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { activeProducts, printOptions } from "@/shop/cart/editor";
import type { AcceptedOrder } from "@/shop/orders";

import { enabled, requests, previewSnapshot } from "@/shop/corrections/records";
import Review from "./review";
import Request from "./request";
import Editor from "./editor";

export default async function CorrectionPanel({
  order,
  staff = false,
  records,
}: {
  order: AcceptedOrder;
  staff?: boolean;
  records?: Awaited<ReturnType<typeof requests>>;
}) {
  if (!enabled()) return null;
  const history = records ?? (await requests(order.id));
  const closed = order.status === "delivered";
  if (!history.length && (!staff || closed)) return null;
  const locale = (await getLocale()) as Locales;
  const t = await getTranslations("Correction");
  if (!staff && !(await auth())?.user.verified) {
    const redirect = getPathname({
      locale,
      href: { pathname: "/receipt/[id]", params: { id: order.id } },
    });
    return (
      <Link
        href={{ pathname: "/auth", query: { redirect } }}
        className="text-blue-11 underline"
      >
        {t("signIn")}
      </Link>
    );
  }

  const original = previewSnapshot(order.snapshot);
  const paid = order.paid ? (order.settledCents ?? order.total) : 0;
  const active = history[0];
  const pending = active && !active.response;
  const config = await currentShipping();
  return (
    <section id="corrections" className="my-5 grid scroll-mt-24 gap-5">
      {pending &&
        (!staff && !closed && config ? (
          <Editor
            orderId={order.id}
            requestId={active.id}
            original={original}
            flags={active.flags}
            config={config}
            catalog={(await activeProducts(order.snapshot.locale)).map(
              printOptions,
            )}
            paid={paid}
          />
        ) : (
          <div className="grid gap-3">
            <h2 className="text-lg font-semibold">
              {closed ? t("closed") : t("waiting")}
            </h2>
            <Review
              orderId={order.id}
              original={original}
              flags={active.flags}
              paid={paid}
            />
          </div>
        ))}
      {history.map(
        (record, index) =>
          record.response && (
            <details key={record.id} open={index === 0}>
              <summary className="cursor-pointer font-semibold mb-3">
                {t("submitted")} · {t("version", { version: record.version })}
              </summary>
              <Review
                orderId={order.id}
                original={original}
                flags={record.flags}
                answers={record.response.answers}
                revised={previewSnapshot(record.response.snapshot)}
                paid={paid}
              />
            </details>
          ),
      )}
      {staff && !pending && !closed && (
        <Request
          orderId={order.id}
          original={original}
          version={active?.version ?? 0}
        />
      )}
    </section>
  );
}
