import { useState } from "react";
import { EXACT_BONUS, QUESTIONS } from "./questions";

const MIN_YEAR = 1950;
const MAX_YEAR = new Date().getFullYear();

function YearPicker({ decade, onSubmit, t }) {
  const step = decade ? 10 : 1;
  const [year, setYear] = useState(decade ? 1990 : 2000);
  const clamp = (y) => Math.min(MAX_YEAR, Math.max(MIN_YEAR, y));

  return (
    <form
      className="year-picker"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(year);
      }}
    >
      <div className="year-row">
        <button type="button" className="round-btn" onClick={() => setYear(clamp(year - step))} aria-label="-">
          −
        </button>
        {decade ? (
          <output className="year-display">{year}s</output>
        ) : (
          <input
            className="year-display"
            type="number"
            inputMode="numeric"
            min={MIN_YEAR}
            max={MAX_YEAR}
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            onBlur={() => setYear(clamp(year))}
          />
        )}
        <button type="button" className="round-btn" onClick={() => setYear(clamp(year + step))} aria-label="+">
          +
        </button>
      </div>
      <input
        className="year-slider"
        type="range"
        min={decade ? 1950 : MIN_YEAR}
        max={decade ? Math.floor(MAX_YEAR / 10) * 10 : MAX_YEAR}
        step={step}
        value={year}
        onChange={(e) => setYear(Number(e.target.value))}
      />
      <button type="submit" className="btn primary big">
        {t("submit")}
      </button>
    </form>
  );
}

// `disabled`: shown ahead of the snippet so players can read it, answers locked until it plays
export default function Question({ type, onAnswer, t, disabled = false }) {
  const question = QUESTIONS[type];
  return (
    <fieldset className="card question" disabled={disabled}>
      <div className="question-head">
        <h2>{t(`q_${type}`)}</h2>
        <span className="pill">
          {t("worth", { n: question.points })}
          {question.input === "year" && <> · {t("exactBonus", { n: EXACT_BONUS })}</>}
        </span>
      </div>
      {question.input === "choice" ? (
        <div className="choice-row">
          <button className="btn choice" onClick={() => onAnswer("before")}>
            ⏪ {t("before")}
          </button>
          <button className="btn choice" onClick={() => onAnswer("after")}>
            {t("after")} ⏩
          </button>
        </div>
      ) : (
        <YearPicker key={type} decade={question.input === "decade"} onSubmit={onAnswer} t={t} />
      )}
    </fieldset>
  );
}
