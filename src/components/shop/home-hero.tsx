import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Photo } from "./photo";
import { Print3D } from "./print-3d";
import { Tilt } from "./tilt";

const family = "/family.jpg";
const butterfly = "/design/butterfly.jpg";

/** Real prints land on the wall and turn with the pointer. */
export function HomeHero({ children }: { children: ReactNode }) {
  const t = useTranslations("Home");
  return (
    <section className="hero">
      <Photo
        aria-hidden
        src={butterfly}
        alt=""
        sizes="64px"
        skeleton={false}
        className="hero-glow"
      />
      <div className="hero-text">{children}</div>
      <Tilt className="hero-scene">
        <div className="hero-stage">
          <div className="hero-fly hero-canvas">
            <Print3D
              src={butterfly}
              alt={t("photo")}
              material="canvas"
              sizes="(min-width: 1024px) 640px, 90vw"
              priority
            />
          </div>
          <div className="hero-fly hero-panel">
            <Print3D
              src={family}
              material="panel"
              sizes="(min-width: 1024px) 480px, 70vw"
              priority
            />
          </div>
          <div className="hero-fly hero-paper">
            <Print3D src="/design/dog.jpg" material="paper" sizes="240px" />
          </div>
          <div className="hero-fly hero-paper hero-paper-2">
            <Print3D
              src="/design/sunset.jpg"
              material="paper"
              sizes="240px"
            />
          </div>
        </div>
      </Tilt>
    </section>
  );
}
