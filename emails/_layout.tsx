import {
  Body,
  Container,
  Head,
  Heading,
  Html,
  Preview,
  Text,
} from "@react-email/components";
import type { ReactNode } from "react";
import type { Locales } from "@/i18n/locales";

export function Email({
  locale,
  preview,
  title,
  children,
  footer,
}: {
  locale: Locales;
  preview: string;
  title: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <Html lang={locale}>
      <Head>
        <title>{title}</title>
        <meta name="color-scheme" content="light dark" />
        <style>{`
          @media (prefers-color-scheme: dark) {
            body, td { background: #141518 !important; color: #f0f0f3 !important; }
            .brand, .support { color: #9dbaff !important; }
            .muted { color: #bebfc5 !important; border-color: #36373b !important; }
            .code { color: #d1e2ff !important; background: #152d6b !important; }
          }
        `}</style>
      </Head>
      <Preview>{preview}</Preview>
      <Body
        style={{
          margin: 0,
          background: "#fff",
          color: "#191a20",
          fontFamily: "Arial, sans-serif",
        }}
      >
        <Container
          style={{ maxWidth: 536, padding: "36px 22px", margin: "0 auto" }}
        >
          <Text
            className="brand"
            style={{
              fontSize: 24,
              fontWeight: 700,
              letterSpacing: "-1px",
              color: "#2859df",
              margin: "0 0 28px",
            }}
          >
            Pixea
          </Text>
          <Heading
            style={{
              margin: "0 0 16px",
              fontSize: 26,
              lineHeight: "32px",
              letterSpacing: "-0.5px",
              overflowWrap: "anywhere",
            }}
          >
            {title}
          </Heading>
          {children}
          <Text
            className="muted"
            style={{
              borderTop: "1px solid #e1e2e5",
              color: "#60646c",
              lineHeight: "21px",
              margin: "30px 0 0",
              paddingTop: 18,
            }}
          >
            {footer}
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

export const paragraph = { fontSize: 16, lineHeight: "25px", margin: "12px 0" };
