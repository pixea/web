import { PrintPair } from "@/components/print-pair";

export default function Access({ children }: { children: React.ReactNode }) {
  return (
    <section className="w-full max-w-5xl mx-auto grid items-center gap-8 sm:grid-cols-2 sm:gap-14 py-6 sm:py-14 [@media(max-height:540px)]:py-0">
      <div className="w-full max-w-sm mx-auto grid gap-5 [@media(max-height:540px)]:gap-3">{children}</div>
      <div className="w-full max-w-xs sm:max-w-none mx-auto [@media(max-height:540px)]:hidden">
        <PrintPair />
      </div>
    </section>
  );
}
