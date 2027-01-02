"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { unlockGallery } from "./unlock";

/** Asked once in each browser, on top of the private link. */
export default function Password({ id, sk }: { id: string; sk: boolean }) {
  const router = useRouter();
  const [state, setState] = useState<"wrong" | "wait">();
  const [pending, start] = useTransition();
  return (
    <form
      className="m-auto grid w-full max-w-sm gap-4 py-12"
      onSubmit={(event) => {
        event.preventDefault();
        const typed = String(
          new FormData(event.currentTarget).get("password") ?? "",
        );
        start(async () => {
          const result = await unlockGallery(id, typed).catch(
            () => "wrong" as const,
          );
          if (result === "open") router.refresh();
          else setState(result);
        });
      }}
    >
      <h1>{sk ? "Galéria má heslo" : "This gallery has a password"}</h1>
      <label className="grid gap-1.5 font-medium">
        {sk ? "Heslo od fotografa" : "Password from your photographer"}
        <input
          className="input font-normal"
          name="password"
          type="password"
          autoComplete="off"
          required
          maxLength={60}
          aria-invalid={state === "wrong"}
        />
      </label>
      {state && (
        <p role="alert" className="text-red-11">
          {state === "wait"
            ? sk
              ? "Priveľa pokusov. Skúste to o minútu."
              : "Too many tries. Try again in a minute."
            : sk
              ? "Heslo nesedí. Overte si ho u fotografa."
              : "That password doesn’t match. Check it with your photographer."}
        </p>
      )}
      <button type="submit" className="btn btn-main" disabled={pending}>
        {sk ? "Otvoriť galériu" : "Open gallery"}
      </button>
    </form>
  );
}
