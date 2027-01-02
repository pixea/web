"use client";

import { useLocale } from "next-intl";
import { useState, useEffect, useRef } from "react";
import {
  ShieldCheckIcon,
  KeyIcon,
  DevicePhoneMobileIcon,
} from "@heroicons/react/24/outline";
import { Field } from "@/components/shop/field";
import type { Proof, Status } from "@/mfa/policy";
import { logoutAction } from "./actions";

type Screen = {
  method: Proof;
  add: boolean;
  secret?: string;
  uri?: string;
};
type Result = Status &
  Screen & {
    backup?: string[];
    error?: string;
    options: import("webauthn-browser").PublicKeyCredentialCreationOptionsJSON &
      import("webauthn-browser").PublicKeyCredentialRequestOptionsJSON;
  };

async function send(action: string, data = {}) {
  const res = await fetch("/api/mfa", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...data }),
    cache: "no-store",
  });
  const result: Result = await res.json();
  if (result.error || !res.ok) throw Error(result.error ?? "unavailable");
  return result;
}

function QR({ uri }: { uri: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    void import("qrcode")
      .then((qr) => {
        if (ref.current) return qr.toCanvas(ref.current, uri, { width: 192 });
      })
      .catch(() => {});
  }, [uri]);
  return <canvas aria-hidden className="mx-auto max-w-full" ref={ref} />;
}

export default function Security({ pending = false }: { pending?: boolean }) {
  const sk = useLocale() === "sk";
  const t = (en: string, slovak: string) => (sk ? slovak : en);
  const [expanded, expand] = useState(pending);
  const [status, setStatus] = useState<Status>();
  const [screen, setScreen] = useState<Screen>();
  const [backup, setBackup] = useState<string[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, copy] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [checked, check] = useState(false);
  useEffect(() => {
    if (!expanded) return;
    let active = true;
    send("status")
      .then((r) => {
        if (active) {
          setStatus(r);
          setError("");
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [expanded]);
  const names = {
    passkey: t("Passkey", "Prístupový kľúč"),
    totp: t("Authenticator app", "Overovacia aplikácia"),
    recovery: t("Recovery code", "Záložný kód"),
  };
  const problem: Record<string, string> = {
    invalid: t(
      "That didn’t work. Check the code or wait for a new one.",
      "Overenie sa nepodarilo. Skontrolujte kód alebo počkajte na nový.",
    ),
    limited: t(
      "Too many attempts. Wait before trying again, or use another method.",
      "Priveľa pokusov. Chvíľu počkajte alebo zvoľte iný spôsob.",
    ),
    challenge: t(
      "This request expired. Go back and start again.",
      "Platnosť žiadosti uplynula. Vráťte sa a začnite znova.",
    ),
    expired: t(
      "Sign out and sign in again to continue securely.",
      "Pre bezpečné pokračovanie sa odhláste a znova prihláste.",
    ),
    reauth: t(
      "Verify again before changing your methods.",
      "Pred zmenou spôsobov sa znova overte.",
    ),
    passkey: t(
      "Passkey unavailable or cancelled. Try again or choose another method.",
      "Prístupový kľúč nie je dostupný alebo ste overenie zrušili. Skúste to znova alebo zvoľte iný spôsob.",
    ),
    unavailable: t(
      "Verification is unavailable. Try again or use a different method.",
      "Overenie nie je dostupné. Skúste to znova alebo zvoľte iný spôsob.",
    ),
  };
  const addNames = {
    passkey: t("Add Passkey", "Pridať prístupový kľúč"),
    totp: t("Add Authenticator app", "Pridať overovaciu aplikáciu"),
    recovery: names.recovery,
  };
  const reload = () => window.location.reload();
  const editing =
    !!status &&
    (status.fresh || !status.enrolled) &&
    (!pending || !status.enrolled);
  const primary = "btn btn-main w-full";
  const secondary = "btn w-full border border-[var(--line)]";
  const tip = "text-sm text-[var(--muted)]";
  const back = () => {
    setScreen(undefined);
    setConfirm("");
    setError("");
  };
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      const reason = e instanceof Error ? e.message : "unavailable";
      if (reason === "reauth") {
        setStatus(await send("status").catch(() => undefined));
        setScreen(undefined);
      }
      setError(reason);
    } finally {
      setBusy(false);
    }
  };
  const done = async (result: Result) => {
    if (result.backup) {
      setBackup(result.backup);
      return;
    }
    if (!editing && !pending) {
      back();
      setStatus(await send("status"));
      return;
    }
    reload();
  };
  const start = (method: Proof, add: boolean) =>
    run(async () => {
      const args = { method, add };
      if (method === "passkey") {
        const webauthn = await import("webauthn-browser");
        if (!webauthn.browserSupportsWebAuthn()) throw Error("passkey");
        const { options } = await send("begin", args);
        const credential = await (
          add
            ? webauthn.startRegistration({ optionsJSON: options })
            : webauthn.startAuthentication({ optionsJSON: options })
        ).catch(() => {
          throw Error("passkey");
        });
        await done(await send("finish", { ...args, credential }));
      } else if (method === "totp" && add) {
        const { secret, uri } = await send("begin", args);
        setScreen({ ...args, secret, uri });
      } else setScreen(args);
    });
  const title = t("Two-step verification", "Dvojstupňové overenie");
  const signOut = (
    <form action={logoutAction}>
      <button type="submit" className="text-link">
        {t("Sign out", "Odhlásiť sa")}
      </button>
    </form>
  );
  const icons = {
    passkey: KeyIcon,
    totp: DevicePhoneMobileIcon,
    recovery: ShieldCheckIcon,
  };
  const has = (m: Proof) => status?.factors.some((f) => f.kind === m);
  const recover = screen?.method === "recovery";
  return (
    <section
      className={
        pending
          ? "grid min-w-0 gap-4"
          : "my-4 grid max-w-lg gap-4 rounded-2xl border border-[var(--line)] p-4"
      }
    >
      {pending ? (
        <h1>
          {editing
            ? t("Secure your admin account", "Zabezpečte svoj účet správcu")
            : t("Verify your sign-in", "Overte prihlásenie")}
        </h1>
      ) : (
        <button
          type="button"
          className="flex items-center gap-2 text-left font-semibold"
          aria-expanded={expanded}
          disabled={!!backup || busy}
          onClick={() => expand(!expanded)}
        >
          <ShieldCheckIcon className="size-6" />
          {title}
          <span aria-hidden className="ml-auto">
            {expanded ? "−" : "+"}
          </span>
        </button>
      )}
      {expanded && (
        <>
          {backup ? (
            <div className="grid gap-3">
              <h2>{t("Save your recovery codes", "Uložte si záložné kódy")}</h2>
              <p>
                {t(
                  "Keep these in a safe place outside this device. Each code works once. You won’t see them again.",
                  "Uložte si ich na bezpečné miesto mimo tohto zariadenia. Každý kód platí raz. Znova sa nezobrazia.",
                )}
              </p>
              <pre className="select-all rounded-xl bg-[var(--tint)] py-3 text-center text-sm">
                {backup.join("\n")}
              </pre>
              <button
                className={secondary}
                type="button"
                onClick={() =>
                  void navigator.clipboard
                    .writeText(backup.join("\n"))
                    .then(() => copy(true))
                    .catch(() => setError("copy"))
                }
              >
                {copied
                  ? t("Copied", "Skopírované")
                  : t("Copy codes", "Kopírovať kódy")}
              </button>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => check(e.target.checked)}
                />
                {t("I saved these codes", "Kódy mám uložené")}
              </label>
              <button
                type="button"
                className={primary}
                disabled={!checked}
                onClick={reload}
              >
                {t("Continue", "Pokračovať")}
              </button>
            </div>
          ) : status && error !== "expired" ? (
            <fieldset
              className="grid min-w-0 gap-3"
              disabled={busy}
              aria-busy={busy}
            >
              {screen ? (
                <div className="grid gap-3">
                  <h2>{names[screen.method]}</h2>
                  {screen.uri && (
                    <>
                      <p>
                        {t(
                          "Scan this QR code in your authenticator app or enter the setup key manually.",
                          "Naskenujte QR kód v overovacej aplikácii alebo zadajte kľúč ručne.",
                        )}
                      </p>
                      <QR uri={screen.uri} />
                      <code className="select-all break-all text-center text-sm">
                        {screen.secret}
                      </code>
                    </>
                  )}
                  <form
                    className="grid gap-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const value = String(
                        new FormData(e.currentTarget).get("value") ?? "",
                      );
                      void run(async () =>
                        done(
                          await send("finish", {
                            method: screen.method,
                            add: screen.add,
                            code: value,
                          }),
                        ),
                      );
                    }}
                  >
                    <Field
                      name="value"
                      required
                      autoFocus
                      autoComplete="one-time-code"
                      inputMode={recover ? "text" : "numeric"}
                      maxLength={recover ? 24 : 8}
                      spellCheck={false}
                      label={
                        recover
                          ? names.recovery
                          : t("6-digit code", "6-miestny kód")
                      }
                      placeholder={
                        recover ? "XXXX-XXXX-XXXX-XXXX-XXXX" : "000000"
                      }
                    />
                    <button type="submit" className={primary}>
                      {t("Verify", "Overiť")}
                    </button>
                  </form>
                  <button type="button" className="text-link" onClick={back}>
                    {t("Back", "Späť")}
                  </button>
                </div>
              ) : confirm ? (
                <div className="grid gap-3">
                  <p>
                    {confirm === "codes"
                      ? t(
                          "Replace all unused recovery codes?",
                          "Nahradiť všetky nepoužité záložné kódy?",
                        )
                      : status.factors.length === 1
                        ? t(
                            "Turn off two-step verification and delete all recovery codes?",
                            "Vypnúť dvojstupňové overenie a odstrániť všetky záložné kódy?",
                          )
                        : t("Remove this method?", "Odstrániť tento spôsob?")}
                  </p>
                  <button
                    type="button"
                    className={primary}
                    onClick={() =>
                      run(async () =>
                        done(
                          await send(confirm === "codes" ? "codes" : "remove", {
                            id: confirm,
                          }),
                        ),
                      )
                    }
                  >
                    {t("Confirm", "Potvrdiť")}
                  </button>
                  <button type="button" className="text-link" onClick={back}>
                    {t("Cancel", "Zrušiť")}
                  </button>
                </div>
              ) : (
                <>
                  <p>
                    {editing
                      ? status.admin
                        ? t(
                            "Admins need a passkey or an authenticator app. Add both for a backup.",
                            "Správca potrebuje prístupový kľúč alebo overovaciu aplikáciu. Ako zálohu si pridajte oboje.",
                          )
                        : t(
                            "After signing in, use one of these methods to confirm it’s you.",
                            "Po prihlásení potvrďte svoju identitu jedným z týchto spôsobov.",
                          )
                      : pending
                        ? t(
                            "Choose a method to finish signing in.",
                            "Dokončite prihlásenie jedným z týchto spôsobov.",
                          )
                        : t(
                            "Verify your identity before making changes.",
                            "Pred zmenami overte svoju identitu.",
                          )}
                  </p>
                  {editing && status.enrolled && (
                    <ul className="grid gap-2">
                      {status.factors.map((f, i) => (
                        <li
                          className="flex flex-wrap items-center justify-between gap-2"
                          key={f.id}
                        >
                          <span>
                            {names[f.kind]}{" "}
                            {f.kind === "passkey" ? " · " + (i + 1) : ""}
                            <small className="block">
                              {new Date(f.created).toLocaleDateString(
                                sk ? "sk-SK" : "en-GB",
                              )}
                            </small>
                          </span>
                          {!pending &&
                            (!status.admin ||
                              status.factors.some(
                                (other) => other.id !== f.id,
                              )) && (
                              <button
                                type="button"
                                className="text-link"
                                onClick={() => setConfirm(f.id)}
                              >
                                {t("Remove", "Odstrániť")}
                              </button>
                            )}
                        </li>
                      ))}
                    </ul>
                  )}
                  {(["passkey", "totp", "recovery"] as const).map((method) => {
                    if (
                      method === "recovery"
                        ? editing || !status.remaining
                        : editing
                          ? method === "passkey"
                            ? status.factors.filter((f) => f.kind === method)
                                .length >= 8
                            : has(method)
                          : !has(method)
                    )
                      return null;
                    const Icon = icons[method];
                    return (
                      <button
                        key={method}
                        type="button"
                        className={method === "passkey" ? primary : secondary}
                        onClick={() => start(method, editing)}
                      >
                        <Icon aria-hidden className="mr-2 size-5" />
                        {editing ? addNames[method] : names[method]}
                      </button>
                    );
                  })}
                  {editing && (
                    <p className={tip}>
                      {t(
                        "Use a passkey with your fingerprint, face or device PIN. Changes sign out other devices and disconnect linked apps.",
                        "Prístupový kľúč používa odtlačok prsta, tvár alebo PIN zariadenia. Zmeny odhlásia ostatné zariadenia a odpoja prepojené aplikácie.",
                      )}
                    </p>
                  )}
                  {editing && !pending && status.enrolled && (
                    <button
                      type="button"
                      className="text-link"
                      onClick={() => setConfirm("codes")}
                    >
                      {t("Replace recovery codes", "Nahradiť záložné kódy")} (
                      {status.remaining})
                    </button>
                  )}
                </>
              )}
            </fieldset>
          ) : !error ? (
            <p role="status">{t("Loading…", "Načítava sa…")}</p>
          ) : null}
          {error && (
            <p role="alert" className="text-sm text-[var(--danger)]">
              {error === "copy"
                ? t(
                    "Select the codes to copy them manually.",
                    "Označte a skopírujte kódy ručne.",
                  )
                : (problem[error] ?? problem.unavailable)}
            </p>
          )}
          {pending && !backup && signOut}
        </>
      )}
    </section>
  );
}
