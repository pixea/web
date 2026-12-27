import { Button, Link, Text } from "@react-email/components";
import type { Locales } from "@/i18n/locales";
import { supportLinks } from "../src/lib/support";
import { copy } from "../src/shop/copy";
import { Email, paragraph } from "./_layout";

export function OrderEmail({
  locale,
  title,
  reference,
  summary,
  note,
  intro,
  shipment,
  href,
  action,
  replyByEmail,
  details,
  amount,
}: {
  locale: Locales;
  title: string;
  reference?: string;
  summary: string;
  note: string | null;
  intro: string;
  shipment: string[];
  href?: string;
  action: string;
  replyByEmail: boolean;
  details: string[];
  amount?: string;
}) {
  const t = copy[locale];
  return (
    <Email
      locale={locale}
      preview={summary || title}
      title={title}
      footer={
        <>
          {reference && t.help + " "}
          {supportLinks(locale, reference).map(({ href, label }) => (
            <Link
              key={href}
              className="support"
              style={{
                color: "#173ba8",
                textDecoration: "underline",
                whiteSpace: "nowrap",
                marginRight: 10,
              }}
              href={href}
            >
              {label}
            </Link>
          ))}
        </>
      }
    >
      {summary && (
        <Text
          className="muted"
          style={{ color: "#454a55", margin: "8px 0 20px" }}
        >
          {summary}
        </Text>
      )}
      {note && (
        <Text
          style={{
            ...paragraph,
            borderLeft: "3px solid #3269ff",
            paddingLeft: 14,
            whiteSpace: "pre-line",
            overflowWrap: "anywhere",
          }}
        >
          {note}
        </Text>
      )}
      {intro && <Text style={paragraph}>{intro}</Text>}
      {shipment.map((line, i) => (
        <Text
          key={i}
          style={{ ...paragraph, margin: "4px 0", overflowWrap: "anywhere" }}
        >
          {line}
        </Text>
      ))}
      {amount && (
        <Text style={{ ...paragraph, marginTop: 18, fontWeight: 700 }}>
          {amount}
        </Text>
      )}
      {href &&
        (replyByEmail ? (
          <Link
            href={href}
            className="support"
            style={{ color: "#173ba8", textDecoration: "underline" }}
          >
            {action}
          </Link>
        ) : (
          <Button
            href={href}
            style={{
              padding: "14px 22px",
              marginTop: 10,
              borderRadius: 12,
              background: "#1c47c7",
              color: "#fff",
              fontSize: 16,
              fontWeight: 600,
            }}
          >
            {action}
          </Button>
        ))}
      {details.map((line, i) => (
        <Text
          key={i}
          className="muted"
          style={{
            color: "#454a55",
            lineHeight: "21px",
            margin: i ? "8px 0" : "26px 0 8px",
            overflowWrap: "anywhere",
          }}
        >
          {line}
        </Text>
      ))}
    </Email>
  );
}
