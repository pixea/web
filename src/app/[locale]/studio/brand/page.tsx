import { Container } from "@radix-ui/themes";
import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { PageHeading } from "@/components/workspace-ui";
import { photographer, site } from "@/studios/server";
import Studio from "../../gallery/manage/studio";

export default async function BrandPage() {
  const owner = await photographer();
  if (!owner) notFound();
  const sk = (await getLocale()) === "sk";
  const { domain, preview } = await site();
  return (
    <Container className="w-full" mt="5">
      <PageHeading
        title={sk ? "Moja značka" : "My brand"}
        lead={
          sk
            ? "Takto vás uvidia klienti v galériách a vo vašom obchode."
            : "This is how clients see you in galleries and in your shop."
        }
      />
      <div className="my-6">
        <Studio
          sk={sk}
          root={domain}
          preview={preview}
          slug={owner.slug}
          name={owner.name}
          accent={owner.accent}
          background={owner.background}
          tagline={owner.tagline}
          website={owner.website}
          typography={owner.typography}
          logo={!!owner.logo}
          phone={owner.phone}
          signature={owner.signature}
        />
      </div>
    </Container>
  );
}
