import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Photo } from "./photo";
import { Print3D } from "./print-3d";
import { Tilt } from "./tilt";

const family = "/family.jpg";
const butterfly = "/design/butterfly.jpg";

/** Photos leave a phone and turn into real prints. */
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
          <div className="hero-phone" aria-hidden>
            <Photo
              src={family}
              alt=""
              sizes="400px"
              priority
              className="size-full rounded-[inherit]"
              imageClassName="object-[46%_50%]"
            />
          </div>
          <div className="hero-fly hero-canvas">
            <Print3D src={butterfly} material="canvas" sizes="480px" />
          </div>
          <div className="hero-fly hero-paper">
            <Print3D src={family} material="paper" sizes="400px" />
          </div>
          <div className="hero-fly hero-panel">
            <Print3D
              src={family}
              alt={t("photo")}
              material="panel"
              sizes="640px"
              priority
            />
          </div>
        </div>
      </Tilt>
    </section>
  );
}
