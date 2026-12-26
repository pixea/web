import { Container } from "@radix-ui/themes";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import DesignBar from "./bar";
import { DesignProvider } from "./state";

export default function DesignLayout({ children }: { children: ReactNode }) {
  // Work in progress stays off the live shop.
  if (process.env.PIXEA_ENVIRONMENT === "production") notFound();
  return (
    <DesignProvider>
      <Container className="w-full text-lg">
        <DesignBar />
        {children}
      </Container>
    </DesignProvider>
  );
}
