"use client";
import { useEffect, useState } from "react";

export default function OpenGallery({ sk }: { sk: boolean }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    async function open() {
      const match = /^#([a-f0-9-]{36})\.([\w-]{43})$/.exec(location.hash);
      history.replaceState(null, "", location.pathname);
      if (!match) return false;
      const [, id, key] = match;
      const response = await fetch("/api/gallery/" + id, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(key),
      });
      if (!response.ok) return false;
      location.replace(location.pathname + "/" + id);
      return true;
    }
    function redeem() {
      void open()
        .catch(() => false)
        .then((ok) => {
          if (!ok) setFailed(true);
        });
    }
    redeem();
    window.addEventListener("hashchange", redeem);
    return () => window.removeEventListener("hashchange", redeem);
  }, []);
  if (failed) return <Unavailable sk={sk} />;
  return (
    <p className="my-auto text-center" role="status">
      {sk ? "Otváram galériu…" : "Opening gallery…"}
    </p>
  );
}

export function Unavailable({ sk }: { sk: boolean }) {
  return (
    <section className="m-auto max-w-md py-12 text-center" role="status">
      <h1>{sk ? "Odkaz už nefunguje." : "This link is unavailable."}</h1>
      <p className="mt-3 text-gray-11">
        {sk
          ? "Požiadajte fotografa o nový."
          : "Ask your photographer for a new one."}
      </p>
    </section>
  );
}
