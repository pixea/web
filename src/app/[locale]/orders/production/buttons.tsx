"use client";

import { Action } from "@/components/workspace-ui";
import { Dialog, Select, TextField } from "@radix-ui/themes";
import { useState, useTransition, type ReactNode } from "react";
import { countsChanged } from "@/components/counts-changed";
import { FieldLabel } from "@/components/field-label";
import { useToast } from "@/components/toast/toast";
import { useRouter } from "@/i18n/navigation";
import {
  finishPrint,
  finishReprintAction,
  movePrintedOrder,
  reopenPrint,
  reportPrint,
  startPrints,
} from "@/shop/print-actions";
import type { JobKey } from "@/shop/print-queue";

type Kind = "main" | "plain";

function useStep(sk: boolean) {
  const router = useRouter();
  const { show } = useToast();
  const [pending, start] = useTransition();
  const fail = (message?: string) => {
    show({
      type: "error",
      message:
        message ??
        (sk
          ? "Medzitým sa to zmenilo. Skontrolujte aktuálny stav."
          : "This has changed since. Check the current state."),
    });
    router.refresh();
  };
  return { router, pending, start, fail };
}

/** Downloads the photos and marks the jobs as being printed. */
export function Start({
  jobs,
  sk,
  kind = "main",
  className,
  children,
}: {
  jobs: JobKey[];
  sk: boolean;
  kind?: Kind;
  className?: string;
  children: ReactNode;
}) {
  const { router, pending, start, fail } = useStep(sk);
  return (
    <Action
      type="button"
      kind={kind}
      className={className}
      loading={pending}
      onClick={() =>
        start(async () => {
          const result = await startPrints(jobs, sk ? "sk" : "en").catch(
            () => undefined,
          );
          const names = (references: string[]) =>
            references.map((reference) => "#" + reference).join(", ");
          if (result && "url" in result) {
            // An attachment, so the page stays where it is.
            window.location.assign(result.url);
            if (result.skipped.length)
              fail(
                sk
                  ? `Ostatné sa začali. Chýba originál fotky: ${names(result.skipped)}.`
                  : `The others have started. Missing an original photo: ${names(result.skipped)}.`,
              );
            else router.refresh();
            return;
          }
          const problem = result?.error;
          fail(
            problem === "missing"
              ? sk
                ? `Tlač sa nezačala. Chýba originál fotky: ${names(result!.references)}.`
                : `Nothing was started. Missing an original photo: ${names(result!.references)}.`
              : problem === "large"
                ? sk
                  ? "Na jeden ZIP je fotiek priveľa. Začnite po menších častiach."
                  : "That’s too many photos for one ZIP. Start fewer at a time."
                : undefined,
          );
        })
      }
    >
      {children}
    </Action>
  );
}

/** One step that either works or has been done by somebody else. */
function Step({
  run,
  done,
  sk,
  kind = "plain",
  className,
  children,
}: {
  run: () => Promise<"moved" | "done" | boolean>;
  /** Shown in a notice at the top, with a way back. */
  done?: string;
  sk: boolean;
  kind?: Kind;
  className?: string;
  children: ReactNode;
}) {
  const { router, pending, start, fail } = useStep(sk);
  return (
    <Action
      type="button"
      kind={kind}
      className={className}
      loading={pending}
      onClick={() =>
        start(async () => {
          if (!(await run().catch(() => false))) return fail();
          window.dispatchEvent(new Event(countsChanged));
          if (done)
            router.replace({
              pathname: "/orders/production",
              query: {
                ...Object.fromEntries(
                  new URLSearchParams(window.location.search),
                ),
                done,
              },
            });
          router.refresh();
        })
      }
    >
      {children}
    </Action>
  );
}

type StepProps = {
  sk: boolean;
  kind?: Kind;
  className?: string;
  children: ReactNode;
};

export function Finish({ job, ...props }: StepProps & { job: JobKey }) {
  return (
    <Step
      {...props}
      run={() => finishPrint(job)}
      done={job.orderId + ":" + job.itemId}
    />
  );
}

export function Move({ orderId, ...props }: StepProps & { orderId: string }) {
  return <Step {...props} run={() => movePrintedOrder(orderId)} />;
}

export function Reopen({ job, ...props }: StepProps & { job: JobKey }) {
  return <Step {...props} run={() => reopenPrint(job)} />;
}

export function Reprinted({ id, ...props }: StepProps & { id: string }) {
  return <Step {...props} run={() => finishReprintAction(id)} />;
}

export function PrintList({ children }: { children: ReactNode }) {
  return (
    <Action type="button" onClick={() => window.print()}>
      {children}
    </Action>
  );
}

const everything = "all";

/** Reports a spoiled print, which then waits to be made again. */
export function Spoiled({
  job,
  title,
  photos,
  quantity,
  sk,
}: {
  job: JobKey;
  title: string;
  photos: { id: string; name: string }[];
  quantity: number;
  sk: boolean;
}) {
  const { router, pending, start, fail } = useStep(sk);
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger>
        <Action type="button">
          {sk ? "Nahlásiť chybný" : "Report spoiled"}
        </Action>
      </Dialog.Trigger>
      <Dialog.Content maxWidth="480px">
        <Dialog.Title>{sk ? "Chybný výtlačok" : "Spoiled print"}</Dialog.Title>
        <Dialog.Description>{title}</Dialog.Description>
        <form
          className="mt-4 grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const photo = String(form.get("photo") ?? "");
            start(async () => {
              const saved = await reportPrint({
                ...job,
                photo: !photo || photo === everything ? null : photo,
                copies: Number(form.get("copies")),
                reason: String(form.get("reason") ?? ""),
              }).catch(() => false);
              setOpen(false);
              if (!saved) return fail();
              router.refresh();
            });
          }}
        >
          {photos.length > 1 && (
            <label className="grid gap-1.5 font-medium">
              {sk ? "Fotka" : "Photo"}
              <Select.Root name="photo" size="3" defaultValue={photos[0].id}>
                <Select.Trigger className="min-w-0" />
                <Select.Content>
                  {photos.map(({ id, name }, index) => (
                    <Select.Item key={id} value={id}>
                      {index + 1}. {name}
                    </Select.Item>
                  ))}
                  <Select.Item value={everything}>
                    {sk ? "Celá položka" : "The whole item"}
                  </Select.Item>
                </Select.Content>
              </Select.Root>
            </label>
          )}
          <label className="grid gap-1.5 font-medium">
            <FieldLabel required>
              {sk ? "Koľko kusov vytlačiť znova" : "How many to print again"}
            </FieldLabel>
            <TextField.Root
              required
              size="3"
              type="number"
              name="copies"
              min={1}
              max={quantity}
              defaultValue={1}
            />
          </label>
          <label className="grid gap-1.5 font-medium">
            <FieldLabel required>
              {sk ? "Čo je zlé" : "What’s wrong with it"}
            </FieldLabel>
            <TextField.Root
              required
              size="3"
              name="reason"
              maxLength={200}
              placeholder={sk ? "Škrabanec, farby…" : "Scratch, colours…"}
            />
          </label>
          <div className="flex flex-wrap justify-end gap-3">
            <Dialog.Close>
              <Action type="button">{sk ? "Zrušiť" : "Cancel"}</Action>
            </Dialog.Close>
            <Action kind="main" type="submit" loading={pending}>
              {sk ? "Nahlásiť" : "Report"}
            </Action>
          </div>
        </form>
      </Dialog.Content>
    </Dialog.Root>
  );
}
