"use client";

import type { Locales } from "@/i18n/locales";
import type { Preferences } from "@/shop/settings/preferences";

/** Adds a ready answer to what is already written. */
export default function ReadyAnswers({
  answers,
  language,
  text,
  onText,
  sk,
}: {
  answers: Preferences["replies"];
  /** What the customer reads. */
  language: Locales;
  text: string;
  onText: (text: string) => void;
  sk: boolean;
}) {
  if (!answers.length) return null;
  return (
    <select
      className="input sm:!w-auto sm:max-w-full"
      aria-label={sk ? "Vložiť pripravenú odpoveď" : "Insert a ready answer"}
      value=""
      onChange={({ target }) => {
        const answer = answers[Number(target.value)];
        if (!answer) return;
        const added = answer[language] || answer.sk;
        onText(
          (text.trim() ? text.trimEnd() + "\n\n" + added : added).slice(
            0,
            2000,
          ),
        );
      }}
    >
      <option value="">
        {sk ? "Vložiť pripravenú odpoveď" : "Insert a ready answer"}
      </option>
      {answers.map(({ name }, i) => (
        <option key={i} value={i}>
          {name}
        </option>
      ))}
    </select>
  );
}
