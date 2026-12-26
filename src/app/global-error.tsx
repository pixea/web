"use client";

export default function GlobalError() {
  const sk =
    typeof window !== "undefined" &&
    /^\/sk(\/|$)/.test(window.location.pathname);
  return (
    <html lang={sk ? "sk" : "en"}>
      <body style={{ fontFamily: "system-ui", padding: "8vh 6vw" }}>
        <h1>
          {sk ? "Stránku sa nepodarilo načítať" : "This page couldn’t load"}
        </h1>
        <button onClick={() => window.location.reload()}>
          {sk ? "Skúsiť znova" : "Try again"}
        </button>
      </body>
    </html>
  );
}
