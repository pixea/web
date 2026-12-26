import { useState } from "react";
import Image from "next/image";
import { PlusIcon } from "@heroicons/react/24/outline";
import { Text } from "@radix-ui/themes";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { SUPPORTED_FILE_TYPES } from "@/utils/file";

function Prints() {
  const [unavailable, setUnavailable] = useState(false);
  if (unavailable) return null;
  return (
    <div aria-hidden className="relative my-5 w-56 xs:w-72 aspect-[2/1]">
      {["/products/custom.jpg", "/products/photo.jpg", "/family.jpg"].map(
        (src, i) => (
          <Image
            key={src}
            src={src}
            sizes="(min-width: 520px) 196px, 152px"
            alt=""
            width={192}
            height={128}
            draggable={false}
            onError={() => setUnavailable(true)}
            className={cn(
              "absolute h-full w-[68%] border-[5px] border-white shadow-md object-cover",
              ["left-0 -rotate-12", "right-0 rotate-12", "left-[16%] -top-1.5"][
                i
              ],
            )}
          />
        ),
      )}
    </div>
  );
}

export default function Uploader({
  addFiles,
  compact,
  maxSize,
  children,
}: {
  addFiles: (files: File[]) => Promise<void>;
  compact: boolean;
  maxSize: string;
  children: React.ReactNode;
}) {
  const t = useTranslations("OrderItem");
  const [dragging, setDragging] = useState(false);
  return (
    <div
      className={cn(
        "rounded-3 flex items-center justify-center flex-wrap border border-dashed",
        compact
          ? "gap-2 px-2 py-2 xs:p-3 md:justify-between md:px-4"
          : "flex-col py-9 px-4 sm:py-12 gap-4",
        dragging
          ? "border-blue-9 bg-blue-3"
          : "border-gray-8 hover:border-blue-8 hover:bg-blue-2",
      )}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        void addFiles(Array.from(event.dataTransfer.files));
      }}
    >
      <label
        className={cn(
          "group flex items-center cursor-pointer gap-3",
          compact
            ? "flex-wrap justify-center md:justify-start md:flex-1"
            : "flex-col w-full",
        )}
      >
        {!compact && <Prints />}
        <span
          className={cn(
            "inline-flex gap-2 items-center rounded-3 font-medium group-focus-within:outline group-focus-within:outline-2 group-focus-within:outline-offset-4 group-focus-within:outline-blue-9",
            compact
              ? "text-blue-11 py-1 group-hover:underline"
              : "bg-blue-9 text-white py-3 px-6 mt-3 group-hover:bg-blue-10",
          )}
        >
          <PlusIcon aria-hidden className="size-5 stroke-2" />
          {t(compact ? "addMore" : "choose")}
        </span>
        <Text
          color="gray"
          size="2"
          align="center"
          className={compact ? "sr-only lg:not-sr-only" : undefined}
        >
          {!compact && <span className="hidden md:inline">{t("drop")} · </span>}
          {t("maxFileSize")} {maxSize}
        </Text>
        <input
          type="file"
          multiple
          accept={SUPPORTED_FILE_TYPES.join(",")}
          className="sr-only"
          aria-label={t(compact ? "addMore" : "upload")}
          onChange={(event) => {
            void addFiles(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
      </label>
      {children}
    </div>
  );
}
