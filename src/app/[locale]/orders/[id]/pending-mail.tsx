import { FieldLabel } from "@/components/field-label";
import { Button } from "@radix-ui/themes";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import getDb from "@/db";
import { flush } from "@/shop/mail";
import { pendingMail, reconcile, type Pending } from "@/shop/outbox";
import { recoverMail } from "@/shop/accepted-mail";
import CheckDelivery from "./check-delivery";

async function verify(id: string) {
  "use server";
  if ((await auth())?.user.role !== "admin") return;
  const db = getDb().$client;
  const pending = await pendingMail(db, id);
  for (const item of pending) {
    if (item.busy || !item.tried) continue;
    if (await recoverMail(db, id, item.staff)) {
      await flush(id);
      revalidatePath("/[locale]/orders", "layout");
      return;
    }
  }
}

async function retry(id: string) {
  "use server";
  if ((await auth())?.user.role !== "admin") return;
  await flush(id);
  revalidatePath("/[locale]/orders", "layout");
}

async function resolve(id: string, message: Pending, form: FormData) {
  "use server";
  if ((await auth())?.user.role !== "admin") return;
  const result = form.get("provider");
  if (result !== "accepted" && result !== "rejected") return;
  const db = getDb().$client;
  if (
    (await recoverMail(db, id, message.staff)) ||
    (await reconcile(db, id, message, result === "accepted"))
  )
    await flush(id);
  revalidatePath("/[locale]/orders", "layout");
}

export default function PendingMail({
  id,
  pending,
  sk,
}: {
  id: string;
  pending: Pending[];
  sk: boolean;
}) {
  const date = new Intl.DateTimeFormat(sk ? "sk" : "en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Bratislava",
  });
  return (
    <div
      id={id.startsWith("direct-") ? id : "messages"}
      className="scroll-mt-24 space-y-3"
    >
      {process.env.PIXEA_ENVIRONMENT === "production" &&
        process.env.PIXEA_INBOUND_RESEND_KEY &&
        pending.some((m) => !m.busy && m.tried) && (
          <CheckDelivery verify={verify.bind(null, id)} />
        )}
      <form
        action={retry.bind(null, id)}
        className="flex items-center flex-wrap gap-3"
      >
        <p role="status">
          {sk ? "Čakajúce e-maily" : "Pending emails"} ·{" "}
          {pending.reduce((n, m) => n + m.count, 0)}
        </p>
        {pending.some((m) => m.retryable && !m.busy) && (
          <Button type="submit" variant="soft">
            {sk ? "Skúsiť znova" : "Retry delivery"}
          </Button>
        )}
      </form>
      {pending.map((message) => {
        const recipient = message.staff
          ? sk
            ? "Predajňa"
            : "Shop"
          : sk
            ? "Zákazník"
            : "Customer";
        if (message.busy || message.retryable)
          return (
            <p key={message.id} className="text-sm text-gray-11">
              {recipient} ·{" "}
              {message.busy
                ? sk
                  ? "Odosielame"
                  : "Sending"
                : sk
                  ? "Čaká na odoslanie"
                  : "Awaiting delivery"}
            </p>
          );
        const first = Number.isSafeInteger(message.firstAttemptAt);
        const attempted = new Date(
          (first ? message.firstAttemptAt : message.tried) ?? "",
        );
        const timing = first
          ? sk
            ? "Prvý pokus"
            : "First attempt"
          : sk
            ? "Posledný pokus"
            : "Last attempt";
        return (
          <form
            key={message.id}
            action={resolve.bind(null, id, message)}
            className="grid max-w-lg gap-3 rounded-4 border border-gray-6 p-4 text-sm"
          >
            <p className="font-semibold">
              {recipient} · {sk ? "Overte odoslanie" : "Check delivery"}
            </p>
            <p>
              {sk
                ? "E-mail pošlite znova len vtedy, ak služba Resend odmietla všetky pokusy. V prípade neistoty ho nechajte pozastavený."
                : "Retry only if Resend rejected every attempt. If you’re unsure, leave this email paused."}
            </p>
            <div className="text-gray-11">
              {Number.isFinite(attempted.getTime()) && (
                <p>
                  {timing} · {date.format(attempted)}
                </p>
              )}
              <p>
                {sk ? "ID správy" : "Message ID"} ·{" "}
                <code className="select-all break-all text-xs">
                  {message.id}
                </code>
              </p>
            </div>
            <label className="grid gap-2 font-medium">
              <FieldLabel required>
                {sk ? "Výsledok overenia" : "Provider result"}
              </FieldLabel>
              <select
                className="w-full min-w-0 rounded-3 border border-gray-7 px-2 py-2 text-base font-normal bg-panel-solid"
                name="provider"
                required
                defaultValue=""
              >
                <option value="">
                  {sk ? "Vyberte výsledok" : "Select a result"}
                </option>
                <option value="accepted">
                  {sk ? "Prijaté · neposielať znova" : "Accepted · skip resend"}
                </option>
                <option value="rejected">
                  {sk
                    ? "Odmietnuté · poslať znova"
                    : "Rejected · retry delivery"}
                </option>
              </select>
            </label>
            <Button className="justify-self-start" variant="soft" type="submit">
              {sk ? "Potvrdiť a pokračovať" : "Confirm and resume"}
            </Button>
          </form>
        );
      })}
    </div>
  );
}
