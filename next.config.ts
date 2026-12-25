import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

if (process.env.NODE_ENV === "development") {
  void initOpenNextCloudflareForDev({ remoteBindings: false });
}

const withNextIntl = createNextIntlPlugin();
const nextConfig: NextConfig = {
  // Keep the repository's own instructions intact when running Next locally.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default withNextIntl(nextConfig);
