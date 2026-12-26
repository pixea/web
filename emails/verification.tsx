import { Text } from "@react-email/components";
import type { Locales } from "@/i18n/locales";
import messages from "../messages";
import { Email, paragraph } from "./_layout";

export const VerificationEmail = ({
  code,
  locale,
}: {
  code: string;
  locale: Locales;
}) => {
  const t = messages[locale].VerificationEmail;
  return (
    <Email
      locale={locale}
      preview={t.preview}
      title={t.title}
      footer={t.warning}
    >
      <Text style={paragraph}>{t.description}</Text>
      <Text
        className="code"
        style={{
          margin: "24px 0 0",
          padding: "22px 4px",
          background: "#ebf2ff",
          color: "#162d66",
          borderRadius: 10,
          textAlign: "center",
          fontFamily: '"Courier New", monospace',
          fontSize: 28,
          lineHeight: "34px",
          fontWeight: 700,
          letterSpacing: "3px",
          whiteSpace: "nowrap",
          userSelect: "all",
        }}
      >
        {code.slice(0, 4) + "-" + code.slice(4)}
      </Text>
    </Email>
  );
};

VerificationEmail.PreviewProps = { code: "3FDXT2A8", locale: "sk" };

export default VerificationEmail;
