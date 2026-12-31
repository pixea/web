"use client";

import { FieldLabel } from "@/components/field-label";
import { FlagIcon } from "@heroicons/react/24/outline";
import { useEffect, useMemo, useState } from "react";
import { Button, TextArea } from "@radix-ui/themes";
import { useLocale, useTranslations } from "next-intl";
import type { OrderItemFilePayload, OrderItemPayload } from "@/db/validation";
import type { PrintOptions } from "@/hooks/useCart/editor";
import type { Locales } from "@/i18n/locales";
import type { Shipping, Snapshot } from "@/shop/model";
import { changes, draft, type RequestItem } from "@/shop/corrections/compare";
import { reviewCorrection } from "@/shop/corrections/actions";
import { MAX_UNAUTHENTICATED_FILE_SIZE } from "@/utils/file";
import { retry } from "@/utils/retry";
import Options from "@/app/[locale]/order/item/[id]/options";
import { Copies } from "@/components/shop/copies";
import { toSize } from "@/components/shop/print";
import { SizePicker } from "@/components/shop/size-picker";
import Preview from "./preview";
import Contact from "./details";
import Review, { source } from "./review";

type Props = {
  orderId: string;
  requestId: string;
  flags: RequestItem[];
  original: Snapshot;
  catalog: PrintOptions[];
  config: Shipping;
  paid: number;
};
type Quote = Awaited<ReturnType<typeof reviewCorrection>>;

export default function Editor({
  orderId,
  requestId,
  flags,
  original,
  catalog,
  config,
  paid,
}: Props) {
  const locale = useLocale() as Locales;
  const t = useTranslations("Correction");
  const order = useTranslations("OrderItem");
  const instructions = useTranslations("Instructions");
  const [current, setCurrent] = useState(original);
  const [answers, setAnswers] = useState(() => flags.map(() => ""));
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<"upload" | "error" | "changed">();
  const [query, setQuery] = useState("");
  const [approvals, setApprovals] = useState<Record<number, string>>({});
  function framing(snapshot: Snapshot, flag: RequestItem) {
    const item = snapshot.lines.find((row) => row.item.id === flag.line)?.item;
    return JSON.stringify([
      source(snapshot, flag)?.s3Key,
      item?.productId,
      item?.size,
    ]);
  }
  const input = useMemo(
    () => ({
      proposal: draft(current),
      answers: answers.map((value, i) =>
        approvals[i] === framing(current, flags[i]) ? t("approved") : value,
      ),
    }),
    [current, answers, flags, approvals, t],
  );
  const [result, setResult] = useState<{ input: typeof input; quote: Quote }>();
  const quote = result?.input === input ? result.quote : undefined;
  const comparison = quote?.preview ?? current;
  const delta = changes(original, comparison, locale);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const quote = await reviewCorrection(
          orderId,
          requestId,
          input.proposal,
          input.answers,
        );
        if (!active) return;
        if (quote.submitted) return window.location.reload();
        setResult({ input, quote });
      } catch {
        if (active) setFailed("error");
      }
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [orderId, requestId, input]);

  function edit(change: (draft: Snapshot) => void) {
    setFailed(undefined);
    setCurrent((previous) => {
      const next = structuredClone(previous);
      change(next);
      return next;
    });
  }
  function line(id: string, change: (item: OrderItemPayload) => void) {
    edit((snapshot) =>
      change(snapshot.lines.find((row) => row.item.id === id)!.item),
    );
  }

  async function submit() {
    if (!quote?.preview || !quote.answered) return;
    setBusy(true);
    try {
      const answer = await reviewCorrection(
        orderId,
        requestId,
        input.proposal,
        input.answers,
        quote.revision,
      );
      if (answer.submitted) return window.location.reload();
      setReview(false);
      setFailed("changed");
    } catch {
      setFailed("error");
    }
    setBusy(false);
  }

  function upload(item: string, replace?: OrderItemFilePayload) {
    const label = t(replace ? "replace" : "add");
    return (
      <label className="text-sm text-blue-11 py-2 cursor-pointer underline underline-offset-2 focus-within:ring-2">
        {label}
        <input
          type="file"
          className="sr-only"
          aria-label={label + (replace ? " " + replace.name : "")}
          accept="image/*"
          multiple={!replace}
          onChange={async (event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = "";
            setBusy(true);
            try {
              for (const file of files) {
                if (file.size > MAX_UNAUTHENTICATED_FILE_SIZE)
                  throw new Error("Too large");
                const id = crypto.randomUUID();
                const payload = await retry(async () => {
                  const result = await fetch("/api/corrections/" + orderId, {
                    method: "PUT",
                    body: file,
                    headers: {
                      "x-correction": requestId,
                      "x-upload-id": id,
                      "x-photo-name": encodeURIComponent(file.name),
                    },
                  });
                  if (!result.ok)
                    throw new Error("Upload failed", { cause: result });
                  return (await result.json()) as OrderItemFilePayload;
                });
                line(item, (entry) => {
                  const photos = entry.files.items;
                  if (replace)
                    photos[
                      photos.findIndex((photo) => photo.id === replace.id)
                    ] = { ...payload, id: replace.id, pieces: replace.pieces };
                  else photos.push(payload);
                });
              }
            } catch {
              setFailed("upload");
            } finally {
              setBusy(false);
            }
          }}
        />
      </label>
    );
  }
  function photo(
    item: OrderItemPayload,
    file: OrderItemFilePayload,
    approve?: () => void,
  ) {
    const edited = delta.some(
      (change) => change.line === item.id && change.photo === file.id,
    );
    const previous = source(original, { line: item.id, photo: file.id });
    const perPhoto =
      catalog.find((product) => product.id === item.productId)?.files
        .piecePerFile !== false;
    return (
      <div key={file.id} className="grid gap-2 min-w-0">
        <Preview
          key={file.s3Key}
          orderId={orderId}
          file={file}
          size={item.size.dimensions}
          approve={approve}
        />
        <div className="flex gap-3 items-center flex-wrap">
          {perPhoto && (
            <Copies
              label={order("copies", { name: file.name })}
              value={file.pieces ?? item.files.pieces ?? 1}
              onChange={(pieces) =>
                line(
                  item.id,
                  (row) =>
                    (row.files.items.find(
                      (photo) => photo.id === file.id,
                    )!.pieces = pieces),
                )
              }
            />
          )}
          {upload(item.id, file)}
          <button
            className="text-sm text-gray-11 hover:text-red-11 py-2"
            onClick={() =>
              line(
                item.id,
                (row) =>
                  (row.files.items = row.files.items.filter(
                    (photo) => photo.id !== file.id,
                  )),
              )
            }
          >
            {t("remove")}
          </button>
        </div>
        {edited && (
          <div className="text-sm text-blue-11 flex gap-3 items-center">
            {t("edited")}{" "}
            {previous && (
              <button
                className="underline underline-offset-2"
                onClick={() =>
                  line(
                    item.id,
                    (row) =>
                      (row.files.items = row.files.items.map((photo) =>
                        photo.id === file.id ? previous : photo,
                      )),
                  )
                }
              >
                {t("undo")}
              </button>
            )}
          </div>
        )}
      </div>
    );
  }
  function itemFor(product: PrintOptions, id: string): OrderItemPayload {
    const size =
      product.size.options.find((size) => size.common) ??
      product.size.options[0];
    return {
      id,
      productId: product.id,
      size: { dimensions: [size.dimensions[0], size.dimensions[1]] },
      configuration: product.configuration.map((option) => ({
        id: option.id,
        value: option.default ?? "",
      })),
      files: { pieces: 1, items: [] },
    };
  }
  function answer(index: number, value: string, approve = false) {
    setAnswers((previous) =>
      previous.map((old, i) => (index === i ? value : old)),
    );
    setApprovals((previous) => ({
      ...previous,
      [index]: approve ? framing(current, flags[index]) : "",
    }));
  }
  function showReview(next: boolean) {
    setReview(next);
    requestAnimationFrame(() => {
      const title = document.getElementById("correction-title");
      title?.focus({ preventScroll: true });
      title?.scrollIntoView();
    });
  }
  return (
    <fieldset
      id="correction"
      disabled={busy}
      className="min-w-0 grid gap-4 scroll-mt-24"
      aria-labelledby="correction-title"
    >
      <h2
        id="correction-title"
        tabIndex={-1}
        className="text-xl font-semibold scroll-mt-24"
      >
        {review ? t("review") : t("attention", { count: flags.length })}
      </h2>
      {!review && (
        <>
          {flags.map((flag, index) => {
            const lineIndex = current.lines.findIndex(
              (row) => row.item.id === flag.line,
            );
            const target = current.lines[lineIndex];
            const item = target?.item;
            const file = source(current, flag);
            return (
              <section
                key={index}
                className="grid min-w-0 gap-3 border-b border-gray-6 pb-4"
              >
                <div className="break-words">
                  <span className="text-sm font-medium text-blue-11 flex items-center gap-1.5 mb-1">
                    <FlagIcon className="size-4" aria-hidden />
                    {t("reason")} {index + 1}
                  </span>
                  <p className="font-medium">{flag.note}</p>
                </div>
                {file && item ? (
                  photo(item, file, () => answer(index, "", true))
                ) : flag.photo || (flag.line && !item) ? (
                  <strong>{t("removed")}</strong>
                ) : (
                  <a
                    className="w-fit py-1 font-medium text-blue-11 underline underline-offset-2"
                    href={
                      target
                        ? "#correction-item-" + lineIndex
                        : "#correction-contact"
                    }
                  >
                    {target
                      ? `${lineIndex + 1}. ${target.name[locale]} · ${t("options")}`
                      : t("details")}
                  </a>
                )}
                <span className="text-sm font-medium">
                  <FieldLabel required={false}>
                    {t("reply")} {index + 1}
                  </FieldLabel>
                </span>
                <TextArea
                  rows={1}
                  className="min-h-11"
                  resize="vertical"
                  aria-label={t("reply") + " " + (index + 1)}
                  placeholder={t("reply")}
                  value={input.answers[index]}
                  maxLength={1000}
                  onChange={(event) => answer(index, event.target.value)}
                />
              </section>
            );
          })}
          <details>
            <summary className="cursor-pointer font-medium py-1 text-blue-11">
              {t("all")}
            </summary>
            <div className="mt-3 grid gap-4">
              <input
                type="search"
                className="input"
                aria-label={t("search")}
                placeholder={t("search")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {current.lines.map(({ item }, index) => {
                const product = catalog.find(
                  (product) => product.id === item.productId,
                );
                const update = (change: (item: OrderItemPayload) => void) =>
                  line(item.id, change);
                return (
                  <section
                    key={item.id}
                    tabIndex={-1}
                    id={"correction-item-" + index}
                    className="grid min-w-0 scroll-mt-24 gap-3 border-y border-gray-6 py-3"
                  >
                    <label>
                      <FieldLabel required>
                        {index + 1}. {t("product")}
                      </FieldLabel>
                      <select
                        className="input"
                        value={item.productId}
                        onChange={(e) => {
                          const product = catalog.find(
                            (option) => option.id === e.target.value,
                          )!;
                          update((row) =>
                            Object.assign(row, {
                              ...itemFor(product, row.id),
                              files: row.files,
                            }),
                          );
                        }}
                      >
                        {catalog.map((product) => (
                          <option key={product.id} value={product.id}>
                            {product.name[locale]}
                          </option>
                        ))}
                      </select>
                    </label>
                    {product && (
                      <SizePicker
                        options={product.size.options.map(({ dimensions }) =>
                          toSize(dimensions),
                        )}
                        value={toSize(item.size.dimensions).id}
                        onChange={(id) => {
                          const [width, height] = id.split("x").map(Number);
                          update(
                            (row) =>
                              (row.size = { dimensions: [width, height] }),
                          );
                        }}
                      />
                    )}
                    {product && (
                      <Options
                        key={product.id}
                        options={product.configuration}
                        values={item.configuration}
                        onChange={(value) =>
                          update(
                            (row) =>
                              (row.configuration = row.configuration.map(
                                (option) =>
                                  option.id === value.id ? value : option,
                              )),
                          )
                        }
                      />
                    )}
                    {product?.files.piecePerFile === false && (
                      <Copies
                        label={t("sets")}
                        value={item.files.pieces ?? 1}
                        onChange={(pieces) =>
                          update((row) => (row.files.pieces = pieces))
                        }
                      />
                    )}
                    <label className="grid gap-1.5">
                      <span>
                        <FieldLabel required={false}>
                          {instructions("note")}
                        </FieldLabel>
                        {delta.some(
                          (change) =>
                            change.field === "comment" &&
                            change.line === item.id,
                        ) && (
                          <span className="text-sm text-blue-11">
                            {" "}
                            · {t("edited")}
                          </span>
                        )}
                      </span>
                      <TextArea
                        size="3"
                        rows={2}
                        maxLength={3000}
                        value={item.comment ?? ""}
                        onChange={(event) =>
                          update((row) => (row.comment = event.target.value))
                        }
                      />
                      <span className="text-sm text-gray-11">
                        {instructions("explain")}
                      </span>
                    </label>
                    <div className="grid gap-4 sm:grid-cols-2">
                      {item.files.items
                        .filter((file) =>
                          file.name.toLowerCase().includes(query.toLowerCase()),
                        )
                        .map((file) => photo(item, file))}
                    </div>
                    <div className="flex gap-4">
                      {upload(item.id)}
                      {current.lines.length > 1 && (
                        <button
                          onClick={() =>
                            edit((next) => next.lines.splice(index, 1))
                          }
                        >
                          {t("remove")}
                        </button>
                      )}
                    </div>
                  </section>
                );
              })}
              {!!catalog.length && (
                <Button
                  variant="soft"
                  onClick={() => {
                    const product = catalog[0];
                    const item = itemFor(product, crypto.randomUUID());
                    edit((next) =>
                      next.lines.push({
                        item,
                        name: product.name,
                        options: { en: [], sk: [] },
                        quantity: 0,
                        perPhoto: product.files.piecePerFile,
                        cents: 0,
                      }),
                    );
                  }}
                >
                  {t("newItem")}
                </Button>
              )}
            </div>
          </details>
          <Contact
            original={original.checkout}
            details={current.checkout}
            config={config}
            paid={paid > 0}
            update={(details) => edit((next) => (next.checkout = details))}
          />
        </>
      )}
      {quote?.error && (
        <p role="alert">
          {t(quote.error === "details" ? "detailsError" : quote.error)}
        </p>
      )}
      {failed && <p role="alert">{t(failed)}</p>}
      {quote?.preview && (
        <Review
          orderId={orderId}
          original={original}
          flags={review ? flags : []}
          answers={input.answers}
          revised={quote.preview}
          paid={paid}
        />
      )}
      {review ? (
        <div className="flex flex-wrap gap-3">
          <Button size="3" variant="soft" onClick={() => showReview(false)}>
            {t("edit")}
          </Button>
          <Button size="3" loading={busy} onClick={submit}>
            {t("submit")}
          </Button>
        </div>
      ) : (
        <>
          {quote?.preview && !quote.answered && (
            <p className="text-sm">{t("unanswered")}</p>
          )}
          <div className="flex gap-3 flex-wrap">
            <Button
              size="3"
              disabled={!quote?.answered || busy}
              onClick={() => showReview(true)}
            >
              {t("review")}
            </Button>
            {(delta.length > 0 || input.answers.some(Boolean)) && (
              <Button
                size="3"
                variant="soft"
                color="gray"
                onClick={() => {
                  setCurrent(original);
                  setAnswers(flags.map(() => ""));
                  setApprovals({});
                  setQuery("");
                  setFailed(undefined);
                }}
              >
                {t("undoAll")}
              </Button>
            )}
          </div>
        </>
      )}
    </fieldset>
  );
}
