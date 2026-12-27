"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownTrayIcon } from "@heroicons/react/24/outline";
import { Button } from "@radix-ui/themes";
import { csvFiles } from "@/shop/accounting/csv";
import { exportMonth } from "./actions";

export default function Download({
  period,
  revision,
  sk,
}: {
  period: string;
  revision: string;
  sk: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");
  function download() {
    start(async () => {
      setError("");
      setProgress("");
      try {
        const edition = await exportMonth(period, revision);
        if (!edition) {
          setError(
            sk
              ? "Údaje sa zmenili. Skontrolujte nový prehľad."
              : "The figures changed. Check the updated summary.",
          );
          router.refresh();
          return;
        }
        const { zipSync } = await import("fflate");
        const files: Record<string, Uint8Array> = csvFiles(edition);
        const docs = edition.report.entries.filter((d) => d.id);
        for (const [index, doc] of docs.entries()) {
          setProgress(index + 1 + " / " + docs.length);
          if (
            !doc.orderId ||
            !doc.id ||
            !/^PX-[ZFD]-\d{4}-\d{6}$/.test(doc.reference)
          )
            throw Error();
          const res = await fetch(
            "/api/invoices/" +
              encodeURIComponent(doc.orderId) +
              "/" +
              encodeURIComponent(doc.id),
            { cache: "no-store", redirect: "error" },
          );
          if (!res.ok || res.headers.get("content-type") !== "application/pdf")
            throw Error();
          const bytes = new Uint8Array(await res.arrayBuffer());
          const decode = new TextDecoder();
          if (
            decode.decode(bytes.subarray(0, 5)) !== "%PDF-" ||
            !decode.decode(bytes.subarray(-32)).trimEnd().endsWith("%%EOF")
          )
            throw Error();
          files["PDF/" + doc.reference + ".pdf"] = bytes;
        }
        const generated = new Date(edition.generated);
        const archive = zipSync(files, {
          level: 0,
          mtime: new Date(
            generated.getUTCFullYear(),
            generated.getUTCMonth(),
            generated.getUTCDate(),
            generated.getUTCHours(),
            generated.getUTCMinutes(),
            generated.getUTCSeconds(),
          ),
        });
        const url = URL.createObjectURL(
          new Blob([new Uint8Array(archive)], { type: "application/zip" }),
        );
        const link = document.createElement("a");
        link.href = url;
        link.download = "Pixea-" + period + "-" + revision.slice(0, 8) + ".zip";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        router.refresh();
      } catch {
        setError(
          sk
            ? "Balík sa nepodarilo pripraviť. Skúste to znova."
            : "Could not prepare the full archive. Please try again.",
        );
      } finally {
        setProgress("");
      }
    });
  }
  return (
    <>
      <Button
        size="3"
        onClick={download}
        disabled={pending}
        aria-busy={pending}
      >
        <ArrowDownTrayIcon className="size-5" aria-hidden />
        {pending
          ? (sk ? "Pripravujem " : "Preparing ") + progress
          : sk
            ? "Stiahnuť ZIP"
            : "Download ZIP"}
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-red-11">
          {error}
        </p>
      )}
    </>
  );
}
