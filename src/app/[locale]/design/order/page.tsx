"use client";

import { PrintPile } from "@/components/shop/print-pile";
import { Link, useRouter } from "@/i18n/routing";
import { EmptyOrder, mainButton, panel, Steps, textLink } from "../parts";
import { linePrice, printCount } from "../sample";
import { useCopy, useDesign } from "../state";

export default function OrderScreen() {
  const { t, money, prints, photos, copies } = useCopy();
  const { lines, editLine, removeLine } = useDesign();
  const router = useRouter();
  const total = lines.reduce((sum, line) => sum + linePrice(line), 0);
  const count = lines.reduce((sum, line) => sum + printCount(line), 0);

  return (
    <>
      <Steps current={0} />
      <h1 className="mb-2">{t.order.title}</h1>
      {!lines.length ? (
        <EmptyOrder />
      ) : (
        <div className="grid items-start gap-x-14 gap-y-8 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div>
            <ul>
              {lines.map((line) => (
                <li
                  key={line.id}
                  className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-[var(--line)] py-3"
                >
                  <PrintPile photos={line.photos} />
                  <div className="min-w-44 flex-1">
                    <h2>
                      {t.products[line.product][0]}
                    </h2>
                    <p className="text-[var(--muted)]">
                      {line.size.replace("x", " × ")} cm,{" "}
                      {photos(line.photos.length)}, {copies(line.copies)}{" "}
                      {t.order.perPhoto}
                    </p>
                    <div className="flex gap-5 text-sm">
                      <button
                        type="button"
                        className={textLink}
                        onClick={() => {
                          editLine(line);
                          router.push("/design/photos");
                        }}
                      >
                        {t.order.edit}
                      </button>
                      <button
                        type="button"
                        className={textLink + " !text-[var(--muted)]"}
                        onClick={() => removeLine(line.id)}
                      >
                        {t.order.remove}
                      </button>
                    </div>
                  </div>
                  <strong className="text-lg tabular-nums">
                    {money(linePrice(line))}
                  </strong>
                </li>
              ))}
            </ul>
            <Link href="/design/home" className={textLink + " mt-3 font-semibold"}>
              {t.order.another}
            </Link>
          </div>
          <aside className={panel + " flex flex-col gap-4"}>
            <h2>{t.order.summary}</h2>
            <dl className="flex flex-col gap-2.5">
              <div className="flex justify-between gap-4">
                <dt>{prints(count)}</dt>
                <dd>{money(total)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt>{t.order.delivery}</dt>
                <dd className="text-[var(--muted)]">{t.order.next}</dd>
              </div>
              <div className="flex justify-between gap-4 border-t border-[var(--edge)] pt-3 text-lg tabular-nums font-bold">
                <dt>{t.order.total}</dt>
                <dd>{money(total)}</dd>
              </div>
            </dl>
            <Link href="/design/delivery" className={mainButton}>
              {t.order.toDelivery}
            </Link>
            <p className="text-sm text-[var(--muted)]">{t.order.guest}</p>
          </aside>
        </div>
      )}
    </>
  );
}
