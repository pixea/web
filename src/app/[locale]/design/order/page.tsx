"use client";

import { useTranslations } from "next-intl";
import { OrderLine } from "@/components/shop/order-line";
import { OrderSummary } from "@/components/shop/order-summary";
import { Steps } from "@/components/shop/steps";
import { Link, useRouter } from "@/i18n/routing";
import { EmptyOrder } from "../parts";
import { getSize, linePrice, printCount } from "../sample";
import { useCopy, useDesign } from "../state";

export default function OrderScreen() {
  const { t } = useCopy();
  const print = useTranslations("Print");
  const order = useTranslations("Order");
  const { lines, editLine, removeLine } = useDesign();
  const router = useRouter();

  return (
    <>
      <Steps current={0} />
      <h1 className="mb-2">{order("title")}</h1>
      {!lines.length ? (
        <EmptyOrder />
      ) : (
        <div className="grid items-start gap-x-14 gap-y-8 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div>
            <ul>
              {lines.map((line) => (
                <OrderLine
                  key={line.id}
                  name={t.products[line.product][0]}
                  size={getSize(line.size)}
                  photos={line.photos}
                  copies={line.copies}
                  price={linePrice(line)}
                  actions={
                    <>
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => {
                          editLine(line);
                          router.push("/design/photos");
                        }}
                      >
                        {print("edit")}
                      </button>
                      <button
                        type="button"
                        className="text-link !text-[var(--muted)]"
                        onClick={() => removeLine(line.id)}
                      >
                        {print("remove")}
                      </button>
                    </>
                  }
                />
              ))}
            </ul>
            <Link href="/design/home" className="text-link mt-3 font-semibold">
              {print("another")}
            </Link>
          </div>
          <OrderSummary
            delivery
            prints={lines.reduce((sum, line) => sum + printCount(line), 0)}
            total={lines.reduce((sum, line) => sum + linePrice(line), 0)}
          >
            <Link href="/design/delivery" className="btn btn-main">
              {t.order.toDelivery}
            </Link>
            <p className="text-sm text-[var(--muted)]">{t.order.guest}</p>
          </OrderSummary>
        </div>
      )}
    </>
  );
}
