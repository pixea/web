"use client";

import Image from "next/image";
import { useState } from "react";
import styles from "./print-pair.module.css";

export function PrintPair({ small = false }: { small?: boolean }) {
  const [missing, setMissing] = useState(false);
  if (missing) return null;
  return (
    <div aria-hidden className={small ? styles.small : styles.pair}>
      <Image
        src="/products/custom.jpg"
        width={640}
        height={640}
        alt=""
        sizes={small ? "90px" : "(min-width: 860px) 290px, 42vw"}
        loading="eager"
        onLoad={({ currentTarget }) => {
          currentTarget.dataset.ready = "";
        }}
        onError={() => setMissing(true)}
      />
      <Image
        src="/family.jpg"
        width={640}
        height={427}
        alt=""
        sizes={small ? "90px" : "(min-width: 860px) 460px, 66vw"}
        fetchPriority={small ? "auto" : "high"}
        loading="eager"
        onLoad={({ currentTarget }) => {
          currentTarget.dataset.ready = "";
        }}
        onError={() => setMissing(true)}
      />
    </div>
  );
}
