import { PhotoIcon } from "@heroicons/react/24/outline";
import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { photoUrl } from "@/shop/corrections/photo-url";
import { previewFile } from "@/shop/corrections/records";
import type { Job, PrintOrder } from "@/shop/print-queue";
import { plural } from "@/utils/plural";

/* What production and dispatch show about an item. */

export function amount({ line }: Job, sk: boolean) {
  const n = line.quantity;
  return line.perPhoto
    ? sk
      ? plural(n, "výtlačok", "výtlačky", "výtlačkov")
      : plural(n, "print", "prints")
    : sk
      ? plural(n, "kus", "kusy", "kusov")
      : plural(n, "piece", "pieces");
}

export const size = ({ line }: Job) =>
  line.item.size.dimensions.map((mm) => mm / 10).join(" × ") + " cm";

function thumbnail(order: PrintOrder, job: Job, only?: string | null) {
  const photo = job.line.item.files.items.findIndex(
    ({ id, hasThumbnail }) => hasThumbnail && (!only || id === only),
  );
  if (photo < 0 || order.photosGone) return;
  return order.corrected
    ? photoUrl(order.id, previewFile(job.line.item.files.items[photo]))
    : `/api/staff/orders/${order.id}?line=${job.index}&photo=${photo}&preview=1`;
}
export function Thumbnail({
  order,
  job,
  photo,
}: {
  order: PrintOrder;
  job?: Job;
  /** One photo instead of the first. */
  photo?: string | null;
}) {
  const src = job && thumbnail(order, job, photo);
  return (
    <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-[var(--surface)]">
      {src ? (
        <Image
          unoptimized
          src={src}
          alt=""
          width={48}
          height={48}
          className="size-full object-cover"
        />
      ) : (
        <PhotoIcon aria-hidden className="size-5 text-[var(--muted)]" />
      )}
    </span>
  );
}
export function OrderLink({ order }: { order: PrintOrder }) {
  return (
    <Link
      prefetch={false}
      href={{ pathname: "/orders/[id]", params: { id: order.id } }}
      className="text-link font-semibold"
    >
      #{order.reference}
    </Link>
  );
}
