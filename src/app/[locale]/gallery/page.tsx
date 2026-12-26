"use client";
import { useLocale } from "next-intl";
import { useEffect, useState } from "react";

export default function OpenGallery() {
  const sk = useLocale() === "sk";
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
  return (
    <p className="my-auto" role="status">
      {failed
        ? sk
          ? "Odkaz už nefunguje. Požiadajte fotografa o nový."
          : "This link is unavailable. Ask your photographer for a new one."
        : sk
          ? "Otváram galériu…"
          : "Opening gallery…"}
    </p>
  );
}
