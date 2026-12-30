import { type ReactNode, useEffect, useId, useState } from "react";
import { DIAGRAM_TONES, type DiagramTone } from "./format";
import { getToneClass } from "./shapes";

/** The inputs of the panel next to the canvas */

export function TextField({
  label,
  value,
  onChange,
  isLong = false,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  isLong?: boolean;
  hint?: string;
}) {
  const id = useId();
  const props = {
    id,
    className: "dgm-input",
    value,
    onChange: (event: { target: { value: string } }) =>
      onChange(event.target.value),
  };
  return (
    <div className="dgm-field">
      <label htmlFor={id}>{label}</label>
      {isLong ? <textarea rows={4} {...props} /> : <input {...props} />}
      {hint && <p className="dgm-hint">{hint}</p>}
    </div>
  );
}

/** Applies a number when it is complete, so it can be typed freely */
export function NumberField({
  label,
  value,
  min = 0,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  onChange: (value: number) => void;
}) {
  const id = useId();
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);

  const apply = () => {
    const number = Math.round(Number(text));
    if (text.trim() && Number.isFinite(number) && number >= min) {
      if (number !== value) {
        onChange(Math.min(number, 20_000));
      }
    } else {
      setText(String(value));
    }
  };

  return (
    <div className="dgm-field">
      <label htmlFor={id}>{label}</label>
      <input
        className="dgm-input"
        id={id}
        inputMode="numeric"
        onBlur={apply}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => event.key === "Enter" && apply()}
        value={text}
      />
    </div>
  );
}

export function CheckField({
  label,
  isChecked,
  onChange,
}: {
  label: string;
  isChecked: boolean;
  onChange: (isChecked: boolean) => void;
}) {
  return (
    <label className="dgm-check">
      <input
        checked={isChecked}
        onChange={(event) => onChange(event.target.checked)}
        type="checkbox"
      />
      {label}
    </label>
  );
}

const TONE_NAMES: Record<DiagramTone, string> = {
  neutral: "Gray",
  blue: "Blue",
  amber: "Amber",
  green: "Green",
  purple: "Purple",
};

export function ToneField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: DiagramTone;
  onChange: (tone: DiagramTone) => void;
}) {
  const name = useId();
  return (
    <fieldset className="dgm-field">
      <legend>{label}</legend>
      <div className="dgm-tones">
        {DIAGRAM_TONES.map((tone) => (
          <label
            className={`dgm-tone ${getToneClass(tone)}`}
            key={tone}
            title={TONE_NAMES[tone]}
          >
            <input
              aria-label={TONE_NAMES[tone]}
              checked={tone === value}
              name={name}
              onChange={() => onChange(tone)}
              type="radio"
            />
            <span aria-hidden="true" />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function PanelSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="dgm-panel-section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}
