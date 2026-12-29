import "@pixea/brand/fonts.css";
import { ThemeProvider } from "next-themes";
import { Theme } from "@radix-ui/themes";
import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import { notFound } from "next/navigation";
import { locales, type Locales } from "@/i18n/locales";
import theme from "@/app/_themes/config";
import { siteIcons } from "@/lib/icons";
import { ToastProvider } from "@/components/toast/toast";
import "@/app/globals.css";

export const metadata = {
  title: "Pixea",
  ...siteIcons,
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function Layout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!locales.includes(locale as Locales)) notFound();
  const { Phone, Common } = await getMessages({ locale });
  return (
    <html lang={locale} suppressHydrationWarning>
      <body>
        <ThemeProvider attribute="class">
          <Theme {...theme} className="shop">
            <NextIntlClientProvider locale={locale} messages={{ Phone, Common }}>
              <ToastProvider>
                <main className="mx-auto w-full max-w-md px-5 py-8">
                  {children}
                </main>
              </ToastProvider>
            </NextIntlClientProvider>
          </Theme>
        </ThemeProvider>
      </body>
    </html>
  );
}
