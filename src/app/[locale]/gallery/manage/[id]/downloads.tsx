import { Action } from "@/components/workspace-ui";
import { splitDelivery, type Photo } from "@/studios/delivery";

/** Originals of the chosen photos, in as many files as they need. */
export default function Downloads({
  id,
  revision,
  photos,
  indexes,
  sk,
}: {
  id: string;
  revision: number;
  photos: Photo[];
  indexes: number[];
  sk: boolean;
}) {
  if (!indexes.length) return null;
  const parts = splitDelivery(indexes.map((i) => photos[i]));
  const base = `/api/gallery/${id}?owner=1&v=${revision}&locale=${sk ? "sk" : "en"}`;
  return parts.map((_, i) => (
    <Action asChild key={i}>
      <a
        download
        href={
          indexes.length === 1
            ? base + "&photo=" + photos[indexes[0]].id
            : `${base}&part=${i + 1}&only=${indexes.join(",")}`
        }
      >
        {(sk ? "Stiahnuť" : "Download") +
          (parts.length > 1 ? ` ${i + 1}/${parts.length}` : "")}
      </a>
    </Action>
  ));
}
