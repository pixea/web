import type { Timing } from "./metrics";

type Stage = Timing["stage"];

function emit(sample: Timing) {
  void fetch("/api/order-timing", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(sample),
    keepalive: true,
    referrerPolicy: "no-referrer",
  }).catch(() => {});
}

export function orderTiming(locale: Timing["locale"]) {
  let selected: number | undefined;
  let uploaded: number | undefined;
  let submitted: number | undefined;
  let examples = false;
  let accepted = false;
  let attempted = false;
  let count = 0;

  function send(stage: Stage, since?: number) {
    if (!count) return;
    const ms =
      since === undefined ? undefined : Math.round(performance.now() - since);
    if (ms === undefined || ms <= 3600000) emit({ locale, count, stage, ms });
  }
  return {
    select(size: number) {
      selected = performance.now();
      uploaded = undefined;
      examples = false;
      count = size;
    },
    ready(size: number, pending: boolean, guided: boolean) {
      if (!size) return;
      count = size;
      if (guided && !examples && selected !== undefined) {
        examples = true;
        send("examples", selected);
      }
      if (!pending && uploaded === undefined && selected !== undefined) {
        uploaded = performance.now();
        send("upload", selected);
      }
    },
    submit() {
      submitted = performance.now();
      attempted = true;
    },
    endpoint() {
      if (submitted !== undefined) send("endpoint", submitted);
    },
    visible(stage: Stage) {
      if (submitted === undefined) return;
      send(stage, submitted);
      if (
        (stage === "offer" || stage === "idea") &&
        uploaded !== undefined &&
        uploaded >= submitted
      )
        send("after_upload", uploaded);
      submitted = undefined;
    },
    quote(start: number) {
      if (submitted !== undefined) send("quote", start);
    },
    edit() {
      send("edited");
    },
    manual() {
      send(attempted ? "abandoned" : "skipped");
      submitted = undefined;
      accepted = false;
    },
    apply() {
      send("applied");
      accepted = true;
    },
    finish(fallback: boolean, assisted = accepted) {
      send(
        fallback
          ? "fallback_complete"
          : assisted
            ? "assisted_complete"
            : "manual_complete",
      );
    },
  };
}

export function afterPaint(callback: () => void) {
  let id = requestAnimationFrame(() => {
    id = requestAnimationFrame(callback);
  });
  return () => cancelAnimationFrame(id);
}
