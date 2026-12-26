import { Button, Link, Text } from "@react-email/components";
import type { Locales } from "@/i18n/locales";
import { copy } from "../src/shop/copy";
import { Email, paragraph } from "./_layout";

export function OrderEmail({
  locale,
  title,
  reference,
  href,
  details,
  payment,
}: {
  locale: Locales;
  title: string;
  reference: string;
  href: string;
  details: string[];
  payment?: string;
}) {
  const t = copy[locale];
  const order = t.order + " " + reference;
  return (
    <Email
      locale={locale}
      preview={title + " " + reference}
      title={title === t.order ? order : title}
      footer={
        <>
          {t.help}{" "}
          <Link
            className="support"
            style={{ color: "#2859df", textDecoration: "underline" }}
            href="mailto:info@pixea.sk"
          >
            info@pixea.sk
          </Link>
        </>
      }
    >
      {title !== t.order && (
        <Text
          className="muted"
          style={{ color: "#60646c", margin: "8px 0 20px" }}
        >
          {order}
        </Text>
      )}
      {details.map((line, i) => (
        <Text
          key={i}
          style={{
            ...paragraph,
            whiteSpace: "pre-line",
            overflowWrap: "anywhere",
          }}
        >
          {line}
        </Text>
      ))}
      {payment && (
        <Text style={{ ...paragraph, marginTop: 22, fontWeight: 700 }}>
          {payment}
        </Text>
      )}
      <Button
        href={href}
        style={{
          padding: "13px 22px",
          marginTop: 10,
          borderRadius: 9,
          background: "#2859df",
          color: "#fff",
          fontSize: 16,
          fontWeight: 600,
        }}
      >
        {t.view}
      </Button>
    </Email>
  );
}
