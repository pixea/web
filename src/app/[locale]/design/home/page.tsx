"use client";

import { Button } from "@radix-ui/themes";
import { ColorStrip } from "@/components/shop/color-strip";
import { ProductTile } from "@/components/shop/product-tile";
import { PrintPair } from "@/components/print-pair";
import { Link } from "@/i18n/routing";
import { mainButton, panel } from "../parts";
import { products } from "../sample";
import { useCopy, useDesign } from "../state";

const marks = ["bg-blue-9", "bg-pink-9", "bg-yellow-9"];
const heading = "mb-6 text-3xl font-bold leading-tight tracking-tight md:text-4xl";

export default function HomeScreen() {
  const { t, money } = useCopy();
  const { startProduct } = useDesign();
  return (
    <div className="flex flex-col gap-16">
      <section className="overflow-hidden rounded-6 bg-blue-3">
        <div className="grid items-center gap-8 px-5 py-10 xs:px-10 sm:grid-cols-2 md:py-14">
          <div className="flex flex-col items-start gap-5">
            <h1 className="text-[clamp(2.75rem,6vw,4.75rem)] font-bold leading-[1.04] tracking-[-.03em]">
              {t.home.title}
            </h1>
            <p className="max-w-md text-pretty text-xl">{t.home.lead}</p>
            <Button size="4" className={mainButton} asChild>
              <Link href="/design/photos" onClick={() => startProduct("prints")}>
                {t.home.start}
              </Link>
            </Button>
          </div>
          <PrintPair />
        </div>
        <ColorStrip className="h-2" />
      </section>

      <section>
        <h2 className={heading}>{t.home.products}</h2>
        <ul className="grid gap-8 sm:grid-cols-3">
          {products.map(({ id, image, prices }) => (
            <li key={id}>
              <Link href="/design/photos" onClick={() => startProduct(id)}>
                <ProductTile
                  image={image}
                  name={t.products[id][0]}
                  description={t.products[id][1]}
                  price={`${t.home.from} ${money(prices[0])}`}
                />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className={heading}>{t.home.how}</h2>
        <ol className="grid gap-8 sm:grid-cols-3">
          {t.steps.map((step, index) => (
            <li key={step} className="flex flex-col gap-2">
              <span
                aria-hidden
                className={"h-1.5 w-14 rounded-full " + marks[index]}
              />
              <h3 className="text-xl font-bold">
                {index + 1}. {step}
              </h3>
              <p className="text-gray-11">{t.home.stepText[index]}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className={panel + " grid gap-6 sm:grid-cols-3"}>
        {t.home.trust.map(([title, text]) => (
          <div key={title}>
            <h3 className="font-bold">{title}</h3>
            <p className="text-gray-11">{text}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
