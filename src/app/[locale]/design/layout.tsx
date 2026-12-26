import { Container } from "@radix-ui/themes";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import "./preview.css";
import { ThemeSwitch } from "@/components/theme-switch";
import { DesignHeader, Screen } from "./frame";
import { DesignProvider } from "./state";

export default function DesignLayout({ children }: { children: ReactNode }) {
  // Work in progress stays off the live shop.
  if (process.env.PIXEA_ENVIRONMENT === "production") notFound();
  return (
    <DesignProvider>
      <div className="design-preview">
        <DesignHeader />
        <Screen>{children}</Screen>
        <Container px="4" pb="7">
          <div className="flex justify-end">
            <ThemeSwitch />
          </div>
        </Container>
      </div>
    </DesignProvider>
  );
}
