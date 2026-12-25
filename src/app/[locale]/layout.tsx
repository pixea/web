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
  description: "Lorem ipsum dolor sit amet, consectetur adipiscing elit.",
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
  const messages = await getMessages();

  return (
    <html lang={locale} suppressHydrationWarning>
      <Head>
        <meta name="apple-mobile-web-app-title" content="Pixea" />
      </Head>

      <body className="antialiased bg-panel-solid">
        <ThemeProvider attribute="class">
          <Theme {...themeConfig} className="flex flex-col">
            <NextIntlClientProvider messages={messages}>
              <Header />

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

              <Footer />
            </NextIntlClientProvider>
          </Theme>
        </ThemeProvider>
      </body>
    </html>
  );
}
