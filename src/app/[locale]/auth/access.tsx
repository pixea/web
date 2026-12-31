import {
  DevicePhoneMobileIcon,
  LockOpenIcon,
  ShoppingBagIcon,
} from "@heroicons/react/24/outline";
import { Container } from "@radix-ui/themes";
import { useTranslations } from "next-intl";
import { PrintPair } from "@/components/print-pair";

const reasons = [
  ["password", LockOpenIcon],
  ["orders", ShoppingBagIcon],
  ["devices", DevicePhoneMobileIcon],
] as const;

/** Every sign-in step: the form on one side, why it's worth it on the other. */
export default function Access({ children }: { children: React.ReactNode }) {
  const t = useTranslations("Auth.reasons");
  return (
    <Container className="w-full">
      <section className="my-2 grid overflow-hidden rounded-[1.5rem] md:my-6 md:grid-cols-2 md:border md:border-[var(--line)] [@media(max-height:540px)]:my-0">
        <div className="flex min-w-0 items-center justify-center py-4 md:px-10 md:py-16 [@media(max-height:540px)]:py-2">
          <div className="grid w-full max-w-md gap-5 md:max-w-[25rem] [@media(max-height:540px)]:gap-3">
            {children}
          </div>
        </div>
        <div className="mt-6 flex flex-col justify-center gap-8 rounded-[1.5rem] bg-[var(--tint)] p-6 md:mt-0 md:rounded-none md:p-12 [@media(max-height:540px)]:hidden">
          <span className="mx-auto w-full max-w-52 md:max-w-sm">
            <PrintPair />
          </span>
          <div className="mx-auto w-full max-w-md">
            <h2>{t("title")}</h2>
            <ul className="mt-4 grid gap-3">
              {reasons.map(([name, Icon]) => (
                <li key={name} className="flex gap-3">
                  <Icon
                    aria-hidden
                    className="mt-0.5 size-5 shrink-0 text-[var(--link)]"
                  />
                  {t(name)}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </Container>
  );
}
