"use client";

import { useId, useState, type ReactNode } from "react";

/** One question whose answer slides open and shut. The answer always stays in
 *  the page, so search engines and the animation know its full height. */
export function Question({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className="question" data-open={open}>
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          {title}
        </button>
      </h3>
      <div id={id} className="question-answer" inert={!open}>
        <div>{children}</div>
      </div>
    </div>
  );
}
