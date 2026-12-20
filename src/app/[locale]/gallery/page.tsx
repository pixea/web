import { redirect, notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { Button } from "@radix-ui/themes";
import { eq, desc } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { auth } from "@/auth";
import db from "@/db";
import { galleries } from "@/db/schema";
import { labels } from "@/shop/labels";
import type { Locales } from "@/i18n/locales";

async function photographer() {
  const user = (await auth())?.user;
  if (!user?.id || (!user.photographer && user.role !== "admin")) notFound();
  return user.id;
}
export default async function GalleryList() {
  const author = await photographer(),
    locale = (await getLocale()) as Locales;
  const list = await db()
    .select()
    .from(galleries)
    .where(eq(galleries.author, author))
    .orderBy(desc(galleries.created));
  const path = "/" + locale + "/gallery/";
  async function create(data: FormData) {
    "use server";
    const author = await photographer();
    const title = z.string().trim().min(1).max(120).parse(data.get("title"));
    const token = randomBytes(32).toString("hex");
    await db().insert(galleries).values({ author, title, token });
    redirect(path + token);
  }
  return (
    <div className="shop max-w-3xl">
      <h1>{labels[locale].gallery}</h1>
      <form className="shop-panel" action={create}>
        <label>
          {locale === "sk" ? "Názov galérie" : "Gallery title"}
          <input name="title" required maxLength={120} />
        </label>
        <Button>
          {locale === "sk" ? "Vytvoriť galériu" : "Create gallery"}
        </Button>
      </form>
      {list.map((g) => (
        <a href={path + g.token} className="shop-row" key={g.id}>
          {g.title}{" "}
          <span>
            {g.photos.length} · {g.created}
          </span>
        </a>
      ))}
    </div>
  );
}
