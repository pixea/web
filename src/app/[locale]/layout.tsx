import { can } from "@/lib/acl";
import type { Metadata } from "next";
import Head from "next/head";
import "@pixea/brand/fonts.css";
import "@/studios/font-faces";
import "../globals.css";
import { Flex, Theme } from "@radix-ui/themes";
import { ThemeProvider } from "next-themes";

import { NextIntlClientProvider } from "next-intl";
import { routing } from "@/i18n/routing";
import { siteIcons } from "@/lib/icons";
import { notFound } from "next/navigation";
import { getMessages } from "next-intl/server";
import { LoadingBar } from "@/components/loading-bar";
import { PullGradient } from "@/components/pull-gradient";
import { ToastProvider } from "@/components/toast/toast";
import Header from "./header";
import { photographer, publicStudio } from "@/studios/server";
import { theme } from "@/studios/identity";
import Studio from "./studio";
import { auth } from "@/auth";
import { version } from "@/changelog";
import { Workspace } from "@/components/workspace";
import { rewardTestsEnabled } from "@/shop/rewards";
import Footer from "./footer";
import themeConfig from "../_themes/config";
import { Locales } from "@/i18n/locales";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Pixea",
  ...siteIcons,
  robots: { index: false, follow: false },
  description: "Pixea",
};

export default async function RootLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = (await params) as { locale: Locales };

  if (!routing.locales.includes(locale)) {
    notFound();
  }

  const [messages, session, studio, owner] = await Promise.all([
    getMessages(),
    auth(),
    publicStudio(),
    // Undefined on a studio's own address, where the shop menu stays.
    photographer(),
  ]);

  return (
    <html lang={locale} suppressHydrationWarning>
      <Head>
        <meta name="apple-mobile-web-app-title" content="Pixea" />
      </Head>

      <body className="bg-[var(--page)] antialiased">
        <ThemeProvider attribute="class">
          <Theme
            {...themeConfig}
            style={studio?.name ? theme(studio) : undefined}
            className={
              "shop flex flex-col" + (studio?.name ? " studio-theme" : "")
            }
          >
            <NextIntlClientProvider messages={messages}>
              <ToastProvider>
                <a
                  href="#main"
                  className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:rounded-2 focus:bg-gray-1 focus:px-4 focus:py-3 focus:text-blue-11"
                >
                  {messages.Header.skip}
                </a>
                {/* Pulling past the top moves this wrapper, not <body>, so
                    fixed toasts and dialogs stay on the viewport. */}
                <Workspace
                  access={{
                    admin: can(session?.user, "backOffice"),
                    studio: !!owner,
                    rewards: rewardTestsEnabled(),
                  }}
                  version={
                    can(session?.user, "backOffice") || owner
                      ? version
                      : undefined
                  }
                  header={
                    <>
                      <Header />
                      <Studio locale={locale} studio={studio} />
                    </>
                  }
                  footer={<Footer />}
                >
                  <PullGradient />
                  <LoadingBar />
                  <Flex
                    direction="column"
                    align="center"
                    gap="4"
                    m="4"
                    className="flex-1"
                    asChild
                  >
                    <main
                      id="main"
                      tabIndex={-1}
                      className="min-w-0 focus:outline-none"
                    >
                      {children}
                    </main>
                  </Flex>
                </Workspace>
              </ToastProvider>
            </NextIntlClientProvider>
          </Theme>
        </ThemeProvider>
      </body>
    </html>
  );
}
