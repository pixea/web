"use client";

import { useEffect, useState } from "react";

type App = { id: string; app: string; created: number };
type Target =
  | { kind: "checkout"; cartId: string }
  | { kind: "favourites"; galleryId: string; revision: number };

// Explicit opt-in. The page never publishes keystrokes to a connected app.
export default function DraftTransfer<T>({
  sk,
  target,
  value,
  load,
}: {
  sk: boolean;
  target: Target;
  value: T;
  load: (data: T) => void;
}) {
  const [apps, setApps] = useState<App[]>([]);
  const [chosen, setChosen] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!["dev.pixea.sk", "localhost", "127.0.0.1"].includes(location.hostname))
      return;
    const controller = new AbortController();
    void fetch("/api/connections?draft=apps", {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        if (response.ok) setApps(await response.json());
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  if (!apps.length) return null;
  const app = chosen || apps[0].id;
  async function exchange(mode: "send" | "load" | "clear") {
    setBusy(true);
    setMessage("");
    try {
      const body = new URLSearchParams({
        decision: "approve",
        target: JSON.stringify(target),
      });
      if (mode !== "load")
        body.set("value", JSON.stringify(mode === "send" ? value : null));
      const r = await fetch(
        "/api/connections?draft=" + encodeURIComponent(app),
        { method: "POST", body },
      );
      if (!r.ok) throw Error();
      const result = (await r.json()) as { draft?: T | null };
      if (mode === "load") {
        if (result.draft == null) {
          setMessage(sk ? "Nič nie je uložené." : "No saved draft.");
          return;
        }
        load(result.draft);
      }
      setMessage(
        mode === "load"
          ? sk
            ? "Načítané. Skontrolujte údaje."
            : "Loaded. Check the details."
          : mode === "clear"
            ? sk
              ? "Odstránené z aplikácie."
              : "Cleared from the app."
            : sk
              ? "Odoslané."
              : "Sent to the app.",
      );
    } catch {
      setMessage(
        sk
          ? "Skontrolujte pripojenie a aktuálne údaje."
          : "Check the connection and current details.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="my-3 text-sm [overflow-wrap:anywhere]">
      <summary className="cursor-pointer font-semibold">
        {target.kind === "checkout"
          ? sk
            ? "Údaje objednávky v prepojenej aplikácii"
            : "Checkout draft in a connected app"
          : sk
            ? "Obľúbené v prepojenej aplikácii"
            : "Favourites in a connected app"}
      </summary>
      <p className="my-2">
        {sk
          ? "Odoslaním sprístupníte tieto údaje vybranej aplikácii na 24 hodín. Načítanie nahradí aktuálne údaje."
          : "Send shares these details with the selected app for up to 24 hours. Load replaces your current entries."}
      </p>
      <select
        className="max-w-full"
        value={app}
        aria-label={sk ? "Aplikácia" : "App"}
        disabled={busy}
        onChange={(e) => {
          setChosen(e.target.value);
          setMessage("");
        }}
      >
        {apps.map((a) => (
          <option key={a.id} value={a.id}>
            {a.app} · {new Date(a.created).toLocaleString(sk ? "sk" : "en")}
          </option>
        ))}
      </select>
      <div className="flex flex-wrap gap-4">
        {(["send", "load", "clear"] as const).map((mode, i) => (
          <button
            type="button"
            className="text-link min-h-11"
            key={mode}
            disabled={busy}
            onClick={() => void exchange(mode)}
          >
            {
              (sk
                ? ["Odoslať", "Načítať", "Vymazať v aplikácii"]
                : ["Send", "Load", "Clear from app"])[i]
            }
          </button>
        ))}
      </div>
      <span role="status">{message}</span>
    </details>
  );
}
