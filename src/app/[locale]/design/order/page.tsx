"use client";

import { Button } from "@radix-ui/themes";
import { PrintPile } from "@/components/shop/print-pile";
import { Link, useRouter } from "@/i18n/routing";
import { EmptyOrder, h1, h2, mainButton, panel, Steps, textLink } from "../parts";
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
      <h1 className={h1 + " mb-4"}>{t.order.title}</h1>
      {!lines.length ? (
        <EmptyOrder />
      ) : (
        <div className="grid items-start gap-x-14 gap-y-8 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div>
            <ul>
              {lines.map((line) => (
                <li
                  key={line.id}
                  className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-gray-6 py-4"
                >
                  <PrintPile photos={line.photos} />
                  <div className="min-w-44 flex-1">
                    <h2 className="text-xl font-bold">
                      {t.products[line.product][0]}
                    </h2>
                    <p className="text-gray-11">
                      {line.size.replace("x", " × ")} cm,{" "}
                      {photos(line.photos.length)}, {copies(line.copies)}{" "}
                      {t.order.perPhoto}
                    </p>
                    <div className="flex gap-6 text-base">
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
                        className={textLink + " !text-gray-11"}
                        onClick={() => removeLine(line.id)}
                      >
                        {t.order.remove}
                      </button>
                    </div>
                  </div>
                  <strong className="text-xl tabular-nums">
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
            <h2 className={h2}>{t.order.summary}</h2>
            <dl className="flex flex-col gap-3">
              <div className="flex justify-between gap-4">
                <dt>{prints(count)}</dt>
                <dd>{money(total)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt>{t.order.delivery}</dt>
                <dd className="text-gray-11">{t.order.next}</dd>
              </div>
              <div className="flex justify-between gap-4 border-t border-gray-7 pt-4 text-2xl font-bold">
                <dt>{t.order.total}</dt>
                <dd>{money(total)}</dd>
              </div>
            </dl>
            <Button size="4" className={mainButton} asChild>
              <Link href="/design/delivery">{t.order.toDelivery}</Link>
            </Button>
            <p className="text-base text-gray-11">{t.order.guest}</p>
          </aside>
        </div>
      )}
    </>
  );
}
