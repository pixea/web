"use client";

import { Button, Flex, Heading, Progress, Text } from "@radix-ui/themes";
import {
  CheckCircleIcon,
  PlusIcon,
  PhotoIcon,
} from "@heroicons/react/24/outline";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { MAX_UNAUTHENTICATED_FILE_SIZE } from "@/utils/file";
import { retry } from "@/utils/retry";

type Status = "connecting" | "ready" | "offline" | "ended";
type Photo = {
  id: string;
  file: File;
  state: "queued" | "sending" | "sent" | "failed" | "invalid" | "limit";
  progress: number;
};

function transfer(
  headers: Record<string, string>,
  id: string,
  file: File,
  progress: (value: number) => void,
) {
  return new Promise<number>((resolve, reject) => {
    const upload = new XMLHttpRequest();
    upload.open("PUT", "/api/phone");
    for (const [name, value] of Object.entries(headers))
      upload.setRequestHeader(name, value);
    upload.setRequestHeader("x-upload-id", id);
    upload.setRequestHeader("x-photo-name", encodeURIComponent(file.name));
    upload.upload.onprogress = (event) =>
      progress(Math.round((event.loaded * 100) / file.size));
    upload.timeout = 120000;
    upload.onerror =
      upload.ontimeout =
      upload.onabort =
        () => reject(new Error("Upload interrupted"));
    upload.onload = () => {
      if (
        upload.status >= 500 ||
        upload.status === 429 ||
        upload.status === 408
      )
        reject(new Error("Upload interrupted"));
      else resolve(upload.status);
    };
    upload.send(file);
  });
}

function Thumbnail({ file }: { file: File }) {
  const wrapper = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = wrapper.current;
    if (
      !el ||
      !file.type.startsWith("image/") ||
      file.size > MAX_UNAUTHENTICATED_FILE_SIZE
    )
      return;
    const url = URL.createObjectURL(file);
    const observer = new IntersectionObserver(
      ([entry]) => {
        el.style.backgroundImage = entry.isIntersecting ? `url("${url}")` : "";
      },
      { rootMargin: "300px" },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      URL.revokeObjectURL(url);
    };
  }, [file]);
  return (
    <span
      aria-hidden
      className="grid relative shrink-0 size-12 place-items-center rounded-2 bg-gray-3 text-gray-10"
    >
      <PhotoIcon className="size-5" />
      <span
        ref={wrapper}
        className="absolute inset-0 bg-center bg-cover rounded-2"
      />
    </span>
  );
}

export default function PhoneUpload() {
  const t = useTranslations("Phone");
  const [status, setStatus] = useState<Status>("connecting");
  const [attempt, setAttempt] = useState(0);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const headers = useRef<Record<string, string>>({});
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function connect() {
      let token = location.hash.slice(1);
      let device = crypto.randomUUID() as string;
      try {
        token ||= sessionStorage.getItem("phoneLink") ?? "";
        device = sessionStorage.getItem("phoneDevice") || device;
        sessionStorage.setItem("phoneDevice", device);
        sessionStorage.setItem("phoneLink", token);
      } catch {
        token ||= headers.current.authorization?.slice(7) ?? "";
        device = headers.current["x-device"] || device;
      }
      if (!token) return setStatus("ended");
      history.replaceState(null, "", location.pathname);
      headers.current = {
        authorization: "Bearer " + token,
        "x-device": device,
      };
      try {
        const response = await retry(async () => {
          const result = await fetch("/api/phone", {
            method: "POST",
            headers: headers.current,
            credentials: "omit",
          });
          if (result.status >= 500) throw new Error("Offline");
          return result;
        });
        if (!active) return;
        if (!response.ok) return setStatus("ended");
        const { expires } = (await response.json()) as { expires: number };
        if (!active) return;
        setStatus("ready");
        timer = setTimeout(
          () => setStatus("ended"),
          Math.max(0, expires - Date.now()),
        );
      } catch {
        if (active) setStatus("offline");
      }
    }
    void connect();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [attempt]);

  const { id, file } =
    photos.find(
      (photo) => photo.state === "queued" || photo.state === "sending",
    ) ?? {};
  useEffect(() => {
    if (status !== "ready" || !id || !file) return;
    let active = true;
    function update(state: Photo["state"], progress = 0) {
      if (active)
        setPhotos((list) =>
          list.map((entry) =>
            entry.id === id ? { ...entry, state, progress } : entry,
          ),
        );
    }
    const photo = file;
    const uploadId = id;
    async function send() {
      try {
        const result = await retry(() =>
          transfer(headers.current, uploadId, photo, (percent) =>
            update("sending", percent),
          ),
        );
        if (result === 410) return setStatus("ended");
        if (result === 204) update("sent", 100);
        else
          update(
            result === 409 ? "limit" : result === 400 ? "invalid" : "failed",
          );
      } catch {
        update("failed");
      }
    }
    void send();
    return () => {
      active = false;
    };
  }, [id, file, status]);

  const count = photos.filter((photo) => photo.state === "sent").length;
  return (
    <Flex direction="column" gap="4">
      <Image
        unoptimized
        src="/brand/logo-light.svg"
        alt="Pixea"
        width={96}
        height={34}
        className="mb-3 [.dark_&]:hidden"
      />
      <Image
        unoptimized
        src="/brand/logo-dark.svg"
        alt="Pixea"
        width={96}
        height={34}
        className="mb-3 hidden [.dark_&]:block"
      />
      <Heading as="h1" size="7">
        {t("title")}
      </Heading>
      {status === "ready" ? (
        <>
          <Button size="4" onClick={() => input.current?.click()}>
            <PlusIcon aria-hidden className="size-5" />
            {t("choose")}
          </Button>
          <input
            type="file"
            accept="image/*"
            multiple
            hidden
            ref={input}
            onChange={(event) => {
              const added = Array.from(event.target.files ?? []).map(
                (file): Photo => ({
                  file,
                  id: crypto.randomUUID(),
                  progress: 0,
                  state:
                    file.size &&
                    file.size <= MAX_UNAUTHENTICATED_FILE_SIZE &&
                    file.type.startsWith("image/")
                      ? "queued"
                      : "invalid",
                }),
              );
              setPhotos((previous) => [...previous, ...added]);
              event.target.value = "";
            }}
          />
          <Text size="2" color="gray">
            {t("max", { size: MAX_UNAUTHENTICATED_FILE_SIZE / 1024 ** 2 })}
          </Text>
        </>
      ) : (
        <Text role="status">{t(status)}</Text>
      )}
      {status === "offline" && (
        <Button
          onClick={() => {
            setStatus("connecting");
            setAttempt((n) => n + 1);
          }}
        >
          {t("retry")}
        </Button>
      )}
      {!!photos.length && (
        <>
          <Flex direction="column" gap="2" mt="2">
            <Text weight="medium" role="status">
              {t("count", { count, total: photos.length })}
            </Text>
            <Progress
              value={count}
              max={photos.length}
              color={count === photos.length ? "green" : "blue"}
              aria-label={t("count", { count, total: photos.length })}
            />
          </Flex>
          <ul className="divide-y divide-gray-5">
            {photos.map(({ id, file, state, progress }) => (
              <li key={id} className="py-2">
                <Flex gap="3" align="center">
                  <Thumbnail file={file} />
                  <Text size="2" className="truncate flex-1">
                    {file.name}
                  </Text>
                  {state === "failed" && status === "ready" ? (
                    <Button
                      variant="soft"
                      onClick={() =>
                        setPhotos((list) =>
                          list.map((photo) =>
                            photo.id === id
                              ? { ...photo, state: "queued" }
                              : photo,
                          ),
                        )
                      }
                    >
                      {t("retry")}
                    </Button>
                  ) : (
                    <Text
                      size="2"
                      className="flex items-center gap-1 shrink-0 max-w-[42%]"
                      color={state === "sent" ? "green" : "gray"}
                    >
                      {state === "sent" && (
                        <CheckCircleIcon
                          aria-hidden
                          className="size-4 shrink-0"
                        />
                      )}
                      {status === "ended" && state !== "sent"
                        ? t("unsent")
                        : state === "sending"
                          ? progress + "%"
                          : t(state)}
                    </Text>
                  )}
                </Flex>
                {status === "ready" && state === "sending" && (
                  <Progress mt="2" value={progress} aria-label={file.name} />
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </Flex>
  );
}
