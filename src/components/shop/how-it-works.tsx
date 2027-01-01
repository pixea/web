import { CheckIcon } from "@heroicons/react/24/solid";
import { useTranslations } from "next-intl";
import { brandColors } from "./color-strip";
import { Photo } from "./photo";

const pictures = {
  files: (
    <span className="how-sizes">
      {[0, 1, 2].map((n) => (
        <span key={n}>
          <Photo src="/family.jpg" alt="" sizes="200px" className="size-full" />
        </span>
      ))}
    </span>
  ),
  delivery: (
    <span className="how-lockers">
      {Array.from({ length: 12 }, (_, n) => (
        <span key={n} />
      ))}
    </span>
  ),
  check: (
    <span className="how-receipt">
      <span />
      <span />
      <span />
      <CheckIcon />
    </span>
  ),
};

/** What the customer does, told in three pictures. */
const stepIds = ["files", "delivery", "check"] as const;

export function HowItWorks() {
  const t = useTranslations("Home");
  const print = useTranslations("Print");
  return (
    <ol className="grid gap-5 md:grid-cols-3">
      {stepIds.map((step, index) => (
        <li key={step} className="panel flex flex-col overflow-hidden !p-0">
          <span
            aria-hidden
            className="how-picture"
            style={{ "--accent": brandColors[index] } as React.CSSProperties}
          >
            {pictures[step]}
          </span>
          <span
            aria-hidden
            className="how-line"
            style={{ background: brandColors[index] }}
          />
          <div className="p-5 md:p-6">
            <h3 className="text-lg font-bold leading-snug">
              {index + 1}.{" "}
              {step === "files" ? t("filesAndPrint") : print(`steps.${step}`)}
            </h3>
            <p className="mt-1 text-pretty text-[var(--muted)]">
              {t(`stepText.${step}`)}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}
