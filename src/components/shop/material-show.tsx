"use client";

import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/solid";
import { useTranslations } from "next-intl";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type RefObject,
} from "react";
import { Photo } from "./photo";
import { Print3D, type Material } from "./print-3d";
import { Tilt } from "./tilt";

const butterfly = "/design/butterfly.jpg";
const wide = "(min-width: 1168px) 1000px, 92vw";

/** Runs once, when most of the element has scrolled into view. Never runs for
 *  people who prefer less motion. */
function useFirstSight(
  ref: RefObject<HTMLElement | null>,
  show: () => (() => void) | void,
) {
  const latest = useRef(show);
  useEffect(() => {
    const element = ref.current;
    if (!element || matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;
    let stop: (() => void) | void;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        stop = latest.current();
      },
      { threshold: 0.7 },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
      stop?.();
    };
  }, [ref]);
}

/** One photo, half glossy and half matte. A native slider moves the line, so
 *  it works with a mouse, a finger, the keyboard and a screen reader. */
function FinishShow({ material }: { material: "paper" | "magnet" }) {
  const t = useTranslations("Product.show.paper");
  const stage = useRef<HTMLDivElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const frame = useRef(0);

  const set = (value: number) => {
    if (!slider.current) return;
    slider.current.value = String(value);
    slider.current.ariaValueText = t("value", { share: Math.round(value) });
    stage.current?.style.setProperty("--w", String(value / 100));
  };
  const stop = () => cancelAnimationFrame(frame.current);
  const glide = (stops: number[], each: number) => {
    stop();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches)
      return set(stops.at(-1)!);
    const path = [Number(slider.current?.value), ...stops];
    const began = performance.now();
    const draw = (now: number) => {
      const at = Math.max(0, (now - began) / each);
      const leg = Math.min(Math.floor(at), stops.length - 1);
      const part = Math.min(1, at - leg);
      const eased = part * part * (3 - 2 * part);
      set(path[leg] + (path[leg + 1] - path[leg]) * eased);
      if (at < stops.length) frame.current = requestAnimationFrame(draw);
    };
    frame.current = requestAnimationFrame(draw);
  };
  // A short sway shows that the line can be moved.
  useFirstSight(stage, () => {
    glide([74, 30, 50], 650);
    return stop;
  });
  const key = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5 }[
      event.key
    ];
    if (!step) return;
    event.preventDefault();
    stop();
    const next = Number(slider.current!.value) + step;
    set(Math.max(0, Math.min(100, next)));
  };
  const print = (finish: "glossy" | "matte") => (
    <Print3D
      src={material === "magnet" ? "/design/forest.jpg" : butterfly}
      material={material}
      finish={finish}
      sizes={wide}
      className="size-full"
    />
  );
  return (
    <>
      <Tilt className="show-stage finish">
        <div
          ref={stage}
          className="finish-print"
          style={{ "--w": 0.5 } as CSSProperties}
        >
          {print("glossy")}
          <div className="finish-wipe">
            <div>{print("matte")}</div>
          </div>
          <span aria-hidden className="finish-line">
            <span className="finish-knob">
              <ChevronLeftIcon />
              <ChevronRightIcon />
            </span>
          </span>
          <input
            ref={slider}
            type="range"
            min={0}
            max={100}
            step="any"
            defaultValue={50}
            aria-label={t("slider")}
            aria-valuetext={t("value", { share: 50 })}
            onPointerDown={stop}
            onKeyDown={key}
            onChange={(event) => set(Number(event.target.value))}
          />
        </div>
      </Tilt>
      <div className="finish-ends">
        {(["glossy", "matte"] as const).map((finish) => (
          <div key={finish}>
            <button
              type="button"
              className="btn btn-quiet"
              onClick={() => glide([finish === "glossy" ? 100 : 0], 600)}
            >
              {t(finish)}
            </button>
            <p>{t(`${finish}Text`)}</p>
          </div>
        ))}
      </div>
    </>
  );
}

/** Where the camera goes in the close-up: a point in the photo from 0 to 1,
 *  and how close. */
const spots = {
  whole: [0.5, 0.5, 1],
  weave: [0.605, 0.52, 4.4],
  corner: [0.485, 0.445, 3.4],
  side: [0.54, 0.66, 2.5],
} as const;
type Spot = keyof typeof spots;

/** Flies from the whole close-up right down to the threads. */
function CanvasShow({ image }: { image: string }) {
  const t = useTranslations("Product.show.canvas");
  const stage = useRef<HTMLDivElement>(null);
  const chosen = useRef(false);
  const [spot, setSpot] = useState<Spot>("whole");
  const [ready, setReady] = useState(false);
  const [seen, setSeen] = useState(false);
  useFirstSight(stage, () => setSeen(true));
  // The first flight waits for the photo and never overrules a choice.
  useEffect(() => {
    if (!seen || !ready) return;
    const timer = setTimeout(() => {
      if (!chosen.current) setSpot("weave");
    }, 500);
    return () => clearTimeout(timer);
  }, [seen, ready]);
  const [x, y, zoom] = spots[spot];
  return (
    <>
      <div ref={stage} className="show-stage zoom" data-spot={spot}>
        <div
          className="zoom-in"
          style={
            {
              "--x": `${x * -100}%`,
              "--y": `${y * -100}%`,
              "--zoom": zoom,
            } as CSSProperties
          }
        >
          <Photo
            src={image}
            alt={t("alt")}
            // Sharp enough to look at from this close.
            sizes="(min-width: 768px) 3800px, 1300px"
            onReady={() => setReady(true)}
            className="size-full"
          />
        </div>
      </div>
      <div role="group" aria-label={t("look")} className="zoom-spots">
        {(Object.keys(spots) as Spot[]).map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === spot}
            onClick={() => {
              chosen.current = true;
              setSpot(id);
            }}
            className="choice min-h-12 font-semibold"
          >
            {t(id)}
          </button>
        ))}
      </div>
      <p aria-live="polite" className="show-note">
        {t(`${spot}Text`)}
      </p>
    </>
  );
}

/** While the page scrolls, the photo lands on its board and the panel turns
 *  until its edge shows, next to the real thing. */
function PanelShow({ image }: { image: string }) {
  const t = useTranslations("Product.show.panel");
  return (
    <div className="show-stage board">
      <Photo
        src={image}
        alt={t("alt")}
        sizes="(min-width: 1168px) 1136px, 100vw"
        className="board-photo"
      />
      <div aria-hidden className="board-stage">
        <div className="board-turn">
          <span className="board-face" />
          <Print3D
            src={butterfly}
            material="panel"
            sizes="(min-width: 768px) 420px, 60vw"
            className="size-full"
          />
        </div>
      </div>
    </div>
  );
}

/** For anything else: blank sheets fan out and the photos appear. It says
 *  nothing about what the product is made of. */
function PhotoShow() {
  return (
    <div aria-hidden className="show-stage appear">
      {["/family.jpg", butterfly].map((src) => (
        <span key={src} className="appear-sheet">
          <Photo
            src={src}
            alt=""
            sizes="(min-width: 768px) 580px, 62vw"
            className="size-full"
          />
          <span className="appear-blank" />
        </span>
      ))}
    </div>
  );
}

/** The one moment on a product's page that shows what is special about it. */
export function MaterialShow({
  material,
  image,
}: {
  /** Leave it out when the picture doesn't say what the product is made of. */
  material?: Material;
  image: string | null;
}) {
  const t = useTranslations("Product.show");
  const kind = material === "magnet" ? "paper" : (image && material) || "other";
  return (
    <section className="reveal show" data-show={kind}>
      <header className="home-head">
        <h2>{t(`${kind}.title`)}</h2>
        <p>{t(`${kind}.text`)}</p>
      </header>
      {kind === "paper" && (
        <FinishShow material={material === "magnet" ? "magnet" : "paper"} />
      )}
      {kind === "canvas" && <CanvasShow image={image!} />}
      {kind === "panel" && <PanelShow image={image!} />}
      {kind === "other" && <PhotoShow />}
    </section>
  );
}
