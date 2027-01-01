import type { Metadata } from "next";
import { headers } from "next/headers";
import "@pixea/brand/fonts.css";
import "@/studios/font-faces";
import "../globals.css";
import { Flex, Theme } from "@radix-ui/themes";
import { ThemeProvider } from "next-themes";

import { NextIntlClientProvider } from "next-intl";
import { getPathname, routing } from "@/i18n/routing";
import { siteIcons } from "@/lib/icons";
import { notFound, redirect } from "next/navigation";
import { getMessages } from "next-intl/server";
import { LoadingBar } from "@/components/loading-bar";
import { PullGradient } from "@/components/pull-gradient";
import { ToastProvider } from "@/components/toast/toast";
import Header from "./header";
import { publicStudio, sharedGallery } from "@/studios/server";
import { theme } from "@/studios/identity";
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

  const [request, studio] = await Promise.all([headers(), publicStudio()]);
  const surface = request.get("x-pixea-surface");
  if (studio?.name && surface === "site") {
    redirect(getPathname({ locale, href: "/gallery" }));
  }
  const embedded = surface === "embedded";
  const gallery = request.get("x-pixea-gallery");
  const identity = embedded
    ? studio ?? (gallery ? (await sharedGallery(gallery))?.owner : undefined)
    : undefined;
  const chrome = !embedded && !studio?.name;
  const messages = await getMessages();

  return (
    <html lang={locale} suppressHydrationWarning>
      <body className="bg-[var(--page)] antialiased">
        <ThemeProvider attribute="class">
          <Theme
            {...themeConfig}
            style={identity?.name ? theme(identity) : undefined}
            className={
              "shop flex flex-col" + (identity?.name ? " studio-theme" : "")
            }
          >
            <NextIntlClientProvider messages={messages}>
              <ToastProvider>
                {/* Pulling past the top moves this wrapper, not <body>, so
                    fixed toasts and dialogs stay on the viewport. */}
                <div className="page-shift">
                  <PullGradient />
                  <LoadingBar />
                  <a
                    href="#main"
                    className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:rounded-2 focus:bg-gray-1 focus:px-4 focus:py-3 focus:text-blue-11"
                  >
                    {messages.Header.skip}
                  </a>
                  {chrome && <Header />}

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

                  {chrome && <Footer />}
                </div>
              </ToastProvider>
            </NextIntlClientProvider>
          </Theme>
        </ThemeProvider>
      </body>
    </html>
  );
}
