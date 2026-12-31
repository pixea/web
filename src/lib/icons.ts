import type { Metadata } from "next";

/** Browser tab and home screen icons. scripts/brand.mjs copies the files. */
export const siteIcons: Metadata = {
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "48x48" },
      { url: "/favicon.svg", type: "image/svg+xml", sizes: "any" },
    ],
    apple: "/apple-touch-icon.png",
  },
  manifest: "/site.webmanifest",
};
