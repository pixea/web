import { getLocale } from "next-intl/server";
import {
  Badge,
  Button,
  Card,
  Container,
  Flex,
  Heading,
  Text,
  TextField,
} from "@radix-ui/themes";
import { ChevronRightIcon, PlusIcon } from "@heroicons/react/24/outline";
import { eq, desc, sql } from "drizzle-orm";
import db from "@/db";
import { galleries } from "@/db/schema";
import { labels } from "@/shop/labels";
import type { Locales } from "@/i18n/locales";
import { photographer, publicBrand, studioForOwner } from "@/studios/server";
import { studioCopy } from "@/studios/copy";
import { createGallery } from "./actions";
import BrandForm from "./brand-form";

export default async function GalleryList() {
  const author = await photographer(),
    locale = (await getLocale()) as Locales,
    t = studioCopy[locale];
  const [studio, list] = await Promise.all([
    studioForOwner(author),
    db()
      .select({
        id: galleries.id,
        title: galleries.title,
        shared: galleries.shared,
        created: galleries.created,
        count: sql<number>`json_array_length(${galleries.photos})`,
      })
      .from(galleries)
      .where(eq(galleries.author, author))
      .orderBy(desc(galleries.created)),
  ]);
  return (
    <Container size="3" width="100%" my="6">
      <Flex direction="column" gap="5">
        <Heading size="8">{labels[locale].gallery}</Heading>
        <BrandForm
          locale={locale}
          brand={studio ? publicBrand(studio) : null}
          domain={process.env.PIXEA_STUDIO_DOMAIN || "pixea.sk"}
        />
        <form action={createGallery} className="flex gap-3 flex-wrap items-end">
          <label className="flex-1 min-w-48 grid gap-2">
            <Text size="2" weight="medium">
              {t.title}
            </Text>
            <TextField.Root
              name="title"
              size="3"
              required
              maxLength={120}
              pattern=".*\S.*"
              placeholder={t.placeholder}
            />
          </label>
          <Button size="3">
            <PlusIcon className="size-5" />
            {t.create}
          </Button>
        </form>
        {!list.length && <Text color="gray">{t.empty}</Text>}
        {list.map((g) => (
          <Card size="2" key={g.id} asChild>
            <a href={"/" + locale + "/gallery/manage/" + g.id}>
              <Flex gap="3" justify="between" align="center">
                <Flex direction="column" gap="1" className="min-w-0 flex-1">
                  <Text weight="bold" truncate>
                    {g.title}
                  </Text>
                  <Text size="2" color="gray">
                    {new Date(g.created).toLocaleDateString(locale)} ·{" "}
                    {t.photos} {g.count}
                  </Text>
                </Flex>
                <Badge color={g.shared ? "green" : "gray"}>
                  {g.shared ? t.live : t.draft}
                </Badge>
                <ChevronRightIcon className="size-5" />
              </Flex>
            </a>
          </Card>
        ))}
      </Flex>
    </Container>
  );
}
