import { studioForSite } from "@/studios/server";
import { Wordmark } from "@/studios/branding";
import { StoreNavigation } from "@/studios/navigation";
import { Link } from "@/i18n/routing";
import { ShoppingBagIcon } from "@heroicons/react/24/outline";
import type { CSSProperties } from "react";
import type { Metadata } from "next";
import Head from "next/head";
import "@fontsource-variable/raleway";
import "../globals.css";
import { Flex, Theme } from "@radix-ui/themes";
import { ThemeProvider } from "next-themes";

import { NextIntlClientProvider } from "next-intl";
import { routing } from "@/i18n/routing";
import { notFound } from "next/navigation";
import { getMessages } from "next-intl/server";
import Header from "./header";
import Footer from "./footer";
import themeConfig from "../_themes/config";
import { Locales } from "@/i18n/locales";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Pixea",
  description: "Pixea · Photo prints and custom gifts",
};

export default async function RootLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = (await params) as { locale: Locales };

  // Ensure that the incoming `locale` is valid
  if (!routing.locales.includes(locale)) {
    notFound();
  }

  // Providing all messages to the client
  // side is the easiest way to get started
  const [messages, studio] = await Promise.all([
    getMessages(),
    studioForSite(),
  ]);

  const palette = studio
    ? ({
        "--blue-2":
          "color-mix(in srgb, " +
          studio.accent +
          " 6%, var(--color-panel-solid))",
        "--blue-5":
          "color-mix(in srgb, " +
          studio.accent +
          " 28%, var(--color-panel-solid))",
        "--blue-9": studio.accent,
        "--blue-indicator": studio.accent,
        "--accent-indicator": studio.accent,
        "--blue-10": "color-mix(in srgb, " + studio.accent + " 85%, black)",
        "--blue-11":
          "color-mix(in srgb, " + studio.accent + " 55%, var(--gray-12))",
      } as CSSProperties)
    : undefined;
  return (
    <html lang={locale} suppressHydrationWarning>
      <Head>
        <meta name="apple-mobile-web-app-title" content="Pixea" />
      </Head>

      <body className="antialiased bg-panel-solid">
        <ThemeProvider attribute="class">
          <Theme {...themeConfig} style={palette} className="flex flex-col">
            <NextIntlClientProvider messages={messages}>
              <StoreNavigation>
                {studio ? (
                  <header className="w-full max-w-[1168px] mx-auto px-4 py-5 flex items-center justify-between gap-4">
                    <Wordmark studio={studio} />
                    <Link
                      href="/order"
                      className="flex items-center gap-2 text-sm font-medium"
                    >
                      <ShoppingBagIcon className="size-5" />
                      {locale === "sk" ? "Objednávka" : "Order"}
                    </Link>
                  </header>
                ) : (
                  <Header />
                )}
              </StoreNavigation>

              <Flex
                direction="column"
                align="center"
                gap="4"
                m="4"
                className="flex-1"
                asChild
              >
                <main>{children}</main>
              </Flex>

              <StoreNavigation>
                {studio ? (
                  <footer className="mx-auto p-6 text-sm text-gray-11">
                    {locale === "sk"
                      ? "Tlač zabezpečuje Pixea"
                      : "Printed by Pixea"}
                  </footer>
                ) : (
                  <Footer />
                )}
              </StoreNavigation>
            </NextIntlClientProvider>
          </Theme>
        </ThemeProvider>
      </body>
    </html>
  );
}
