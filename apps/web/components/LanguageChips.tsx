"use client";

import { LANGUAGES } from "@polyclass/shared";
import type { LanguageCode } from "@polyclass/shared";

type Props = {
  value?: LanguageCode | null;
  counts?: Partial<Record<LanguageCode, number>>;
  onChange?: (language: LanguageCode) => void;
};

export function LanguageChips({ value, counts, onChange }: Props) {
  return (
    <div className="chips" role="radiogroup" aria-label="Languages">
      {LANGUAGES.map((language) => {
        const selected = value === language.code;
        const count = counts?.[language.code];
        return (
          <button
            key={language.code}
            type="button"
            className={`chip ${language.code}`}
            role="radio"
            aria-checked={selected}
            aria-pressed={selected}
            onClick={() => onChange?.(language.code)}
          >
            {typeof count === "number" ? <span className="count">{count}</span> : null}
            <b>{language.nativeName}</b>
            <small>{language.name}</small>
          </button>
        );
      })}
    </div>
  );
}
