import { currentCart } from "@/db/cart";
import { getLocale } from "next-intl/server";
import { notFound, redirect } from "next/navigation";
import Image from "next/image";
import { Button } from "@radix-ui/themes";
import { eq } from "drizzle-orm";
import db from "@/db";
import { galleries } from "@/db/schema";
import { auth } from "@/auth";
import { addLine, catalog, customer } from "@/shop/bag";
import { labels } from "@/shop/labels";
import { Upload } from "@/shop/upload";
import type { Locales } from "@/i18n/locales";

export const metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
const lookup = (token: string) =>
  db().query.galleries.findFirst({ where: eq(galleries.token, token) });
export default async function Gallery({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const [gallery, offers, session] = await Promise.all([
    lookup(token),
    catalog(),
    auth(),
  ]);
  if (!gallery) notFound();
  const locale = (await getLocale()) as Locales,
    t = labels[locale];
  const author =
    session?.user.id === gallery.author &&
    (session.user.photographer || session.user.role === "admin");
  if (author) await currentCart();
  async function print(data: FormData) {
    "use server";
    const current = await lookup(token);
    const { owner } = await customer(true);
    if (!current || !owner) notFound();
    const ids = new Set(data.getAll("photo"));
    const photos = current.photos.filter((p) => ids.has(p.id));
    if (!photos.length) return;
    await addLine(String(data.get("product")), photos);
    redirect(locale === "sk" ? "/sk/objednavka" : "/en/order");
  }
  return (
    <div className="shop max-w-5xl">
      <h1>{gallery.title}</h1>
      {author && (
        <div className="shop-panel">
          <label>
            {locale === "sk"
              ? "Odkaz pre klienta · ktokoľvek s odkazom má prístup"
              : "Client link · anyone with this link can access the photos"}
            <input
              readOnly
              value={
                (process.env.AUTH_URL ?? "") +
                "/" +
                locale +
                "/gallery/" +
                token
              }
            />
          </label>
          <Upload locale={locale} gallery={gallery.id} />
        </div>
      )}
      <form action={print} className="space-y-5">
        {offers.length > 0 && gallery.photos.length > 0 && (
          <div className="shop-panel shop-fields items-end">
            <label>
              {t.product}
              <select name="product">
                {offers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name[locale]}
                  </option>
                ))}
              </select>
            </label>
            <Button>{t.offer}</Button>
          </div>
        )}
        <div className="grid gap-5 sm:grid-cols-2 md:grid-cols-3">
          {gallery.photos.map((photo) => {
            const url = "/api/photos/" + photo.id + "?gallery=" + token;
            return (
              <div className="space-y-2 min-w-0" key={photo.id}>
                <a href={url + "&full"} target="_blank" rel="noreferrer">
                  <Image
                    unoptimized
                    width={520}
                    height={390}
                    className="rounded-xl object-contain w-full h-64 bg-gray-3"
                    src={url}
                    alt={photo.name}
                  />
                </a>
                <label className="shop-radio">
                  <input
                    type="checkbox"
                    name="photo"
                    defaultChecked
                    value={photo.id}
                  />
                  {photo.name}
                </label>
                <a href={url + "&full&download"} download>
                  {t.download}
                </a>
              </div>
            );
          })}
        </div>
      </form>
    </div>
  );
}
