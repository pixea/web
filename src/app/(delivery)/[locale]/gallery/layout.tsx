import type { Metadata } from "next";
import "@pixea/brand/fonts.css";
import "@/studios/font-faces";
import "./gallery.css";
import { ThemeProvider } from "next-themes";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

// An invitation opens a standalone document. Keep store queries, account
// navigation and shop providers off both the redemption and delivery pages.
export default async function GalleryLayout({
  params,
  children,
}: {
  params: Promise<{ locale: string }>;
  children: React.ReactNode;
}) {
  const { locale } = await params;
  if (!routing.locales.some((supported) => supported === locale)) notFound();
  return (
    <html lang={locale} suppressHydrationWarning>
      <body className="bg-[var(--page)] antialiased">
        <ThemeProvider attribute="class">{children}</ThemeProvider>
      </body>
    </html>
  );
}
