import { Photo } from "@/components/shop/photo";
import styles from "./print-pair.module.css";

/** Two loose prints. Decoration only. */
export function PrintPair({ small = false }: { small?: boolean }) {
  return (
    <div aria-hidden className={small ? styles.small : styles.pair}>
      <Photo src="/products/custom.jpg" alt="" sizes="160px" loading="eager" />
      <Photo src="/family.jpg" alt="" sizes="210px" loading="eager" />
    </div>
  );
}
