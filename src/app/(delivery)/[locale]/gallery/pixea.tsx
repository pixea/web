import Image from "next/image";

/** Who prints and delivers. Small, so the photographer's brand leads. */
export function PixeaLogo({ width }: { width: number }) {
  return (
    <>
      {(["light", "dark"] as const).map((mode) => (
        <Image
          key={mode}
          unoptimized
          src={`/brand/logo-${mode}.svg`}
          alt="Pixea"
          width={width}
          height={Math.round((width * 301) / 780)}
          className={mode === "light" ? "dark:hidden" : "hidden dark:block"}
        />
      ))}
    </>
  );
}
