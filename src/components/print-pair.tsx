import { Photo } from "@/components/shop/photo";
import styles from "./print-pair.module.css";

/** Two loose prints. Decoration only. */
export function PrintPair() {
  return (
    <span aria-hidden className={styles.pair}>
      <Photo src="/products/custom.jpg" alt="" sizes="160px" loading="eager" />
      <Photo src="/family.jpg" alt="" sizes="210px" loading="eager" />
    </span>
  );
}
