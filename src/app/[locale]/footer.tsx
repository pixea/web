import { Link } from "@/i18n/routing";
import {
  Flex,
  Text,
  Link as RadixLink,
  Container,
  Separator,
  Grid,
} from "@radix-ui/themes";
import { getTranslations, getLocale } from "next-intl/server";
import type { Locales } from "@/i18n/locales";
import { catalog } from "@/shop/bag";
import Image from "next/image";

const START_YEAR = 2025;

const Footer = async () => {
  const t = await getTranslations("Footer");
  const locale = (await getLocale()) as Locales;
  const products = await catalog();
  const currentYear = new Date().getFullYear();
  const copyrightYears =
    currentYear > START_YEAR
      ? `${START_YEAR}–${currentYear}`
      : String(START_YEAR);

  return (
    <Flex
      direction="column"
      justify="center"
      align="center"
      gap="1"
      mx="2"
      mt="8"
      className="pt-20 pb-10 border-t border-gray-6"
      asChild
    >
      <footer>
        <Container className="w-full px-2.5">
          <Flex
            direction={{ initial: "column", md: "row" }}
            justify="between"
            align={{ initial: "center", xs: "start" }}
            className="text-center xs:text-left gap-8"
          >
            <Flex direction="column" gap="2" mb="4">
              <Link prefetch={false} href="/" title={t("home")}>
                <Image
                  src="/brand/icon-light.svg"
                  alt=""
                  width={64}
                  height={78}
                  className="block dark:hidden w-12 sm:w-14 md:w-16"
                />
                <Image
                  src="/brand/icon-dark.svg"
                  alt=""
                  width={64}
                  height={78}
                  className="hidden dark:block w-12 sm:w-14 md:w-16"
                />
              </Link>

              {/* <Text color="gray" size="4" weight="medium">
                {t("motto")}
              </Text> */}
            </Flex>

            <Flex
              direction="column"
              align={{ initial: "center", xs: "start" }}
              className="gap-12"
            >
              <Grid
                columns={{ initial: "1", xs: "2", sm: "3" }}
                align={{ initial: "center", xs: "start" }}
                className="gap-12"
              >
                <Flex
                  direction="column"
                  align={{ initial: "center", xs: "start" }}
                  gap="1"
                >
                  <Text weight="medium" size="3" mb="1">
                    {t("products")}
                  </Text>
                  {products.map((p) => (
                    <RadixLink key={p.id} asChild color="gray">
                      <Link
                        prefetch={false}
                        href={{
                          pathname: "/product/[slug]",
                          params: { slug: p.slug[locale] },
                        }}
                      >
                        {p.name[locale]}
                      </Link>
                    </RadixLink>
                  ))}
                </Flex>

                <Flex
                  direction="column"
                  align={{ initial: "center", xs: "start" }}
                  gap="1"
                >
                  <Text weight="medium" size="3" mb="1">
                    {t("shopping.title")}
                  </Text>
                  <RadixLink color="gray" size="3" asChild>
                    <Link prefetch={false} href="/delivery">
                      {t("shopping.delivery")}
                    </Link>
                  </RadixLink>
                  <RadixLink color="gray" size="3" asChild>
                    <Link prefetch={false} href="/terms">
                      {t("terms")}
                    </Link>
                  </RadixLink>

                  <RadixLink color="gray" size="3" asChild>
                    <Link prefetch={false} href="/contact">
                      {t("shopping.help")}
                    </Link>
                  </RadixLink>
                  <RadixLink color="gray" size="3" asChild>
                    <Link prefetch={false} href="/auth">
                      {t("shopping.account")}
                    </Link>
                  </RadixLink>
                </Flex>

                <Flex
                  direction="column"
                  align={{ initial: "center", xs: "start" }}
                  gap="1"
                >
                  <Text weight="medium" size="3" mb="1">
                    {t("contact.title")}
                  </Text>

                  <RadixLink href="mailto:info@pixea.sk" color="gray" size="3">
                    info@pixea.sk
                  </RadixLink>
                </Flex>
              </Grid>

              <Flex direction="column" gap="2">
                <Text weight="medium" size="3" mb="1">
                  {t("partners")}
                </Text>

                <Flex
                  direction={{ initial: "column", xs: "row" }}
                  align="center"
                  gap={{ initial: "6", sm: "7" }}
                >
                  {/* Packeta */}
                  <RadixLink
                    href="https://www.packeta.sk/"
                    target="_blank"
                    className="hover:opacity-75 transition-all"
                  >
                    <Image
                      src="/other/delivery/packeta.svg"
                      width="102"
                      height="40"
                      alt="Packeta logo"
                    />
                  </RadixLink>

                  <Separator
                    orientation={{ initial: "horizontal", xs: "vertical" }}
                    size={{ initial: "3", xs: "2" }}
                  />

                  {/* DPD */}
                  <Flex direction="row" align="center" gap="5">
                    <RadixLink
                      href="https://www.dpd.com/"
                      target="_blank"
                      className="hover:opacity-75 transition-all"
                    >
                      <Image
                        src="/other/delivery/dpd_light.svg"
                        width="80"
                        height="40"
                        alt="DPD logo"
                        className="dark:hidden"
                      />

                      <Image
                        src="/other/delivery/dpd_dark.svg"
                        width="80"
                        height="40"
                        alt="DPD logo"
                        className="hidden dark:block"
                      />
                    </RadixLink>

                    <RadixLink
                      href="https://www.dpd.com/sk/sk/pickup/"
                      target="_blank"
                      className="hover:opacity-75 transition-all"
                    >
                      <Image
                        src="/other/delivery/dpd-pickup.svg"
                        width="40"
                        height="40"
                        alt="DPD Pickup logo"
                      />
                    </RadixLink>
                  </Flex>

                  <Separator
                    orientation={{ initial: "horizontal", xs: "vertical" }}
                    size={{ initial: "3", xs: "2" }}
                  />

                  {/* SPS */}
                  <Flex direction="row" align="center" gap="5">
                    <RadixLink
                      href="https://www.sps-sro.sk/"
                      target="_blank"
                      className="hover:opacity-75 transition-all"
                    >
                      <Image
                        src="/other/delivery/sps_light.svg"
                        width="86"
                        height="40"
                        alt="SPS logo"
                        className="dark:hidden"
                      />

                      <Image
                        src="/other/delivery/sps_dark.svg"
                        width="86"
                        height="40"
                        alt="SPS logo"
                        className="hidden dark:block"
                      />
                    </RadixLink>

                    <RadixLink
                      href="https://www.sps-sro.sk/co-je-balikovo/"
                      target="_blank"
                      className="hover:opacity-75 transition-all"
                    >
                      <Image
                        src="/other/delivery/balikovo.svg"
                        width="40"
                        height="40"
                        alt="SPS balikovo logo"
                      />
                    </RadixLink>
                  </Flex>
                </Flex>
              </Flex>

              <Flex
                direction={{ initial: "column", sm: "row" }}
                align="center"
                justify="between"
                gap={{ initial: "6", sm: "8" }}
                className="w-full mt-8 md:mt-24 lg:mt-36"
              >
                <Text color="gray" size="1">
                  &copy; {copyrightYears}{" "}
                  <RadixLink
                    href="https://dmedia.sk/"
                    target="_blank"
                    color="gray"
                  >
                    D.MEDIA, s.r.o.
                  </RadixLink>{" "}
                  {t("rights")}
                </Text>

                <Flex
                  direction={{ initial: "column", xs: "row" }}
                  align="center"
                  gap="4"
                >
                  <RadixLink
                    href={
                      "/" +
                      locale +
                      (locale === "sk" ? "/sukromie" : "/privacy")
                    }
                    color="gray"
                    size="1"
                  >
                    {t("privacy")}
                  </RadixLink>
                  <RadixLink
                    href={
                      "/" + locale + (locale === "sk" ? "/podmienky" : "/terms")
                    }
                    color="gray"
                    size="1"
                  >
                    {t("terms")}
                  </RadixLink>
                </Flex>
              </Flex>
            </Flex>
          </Flex>
        </Container>
      </footer>
    </Flex>
  );
};

export default Footer;
