import type { ComponentChildren } from 'preact';
import { useEffect, useId, useState } from 'preact/hooks';
import { parseNumber } from '../io/peakTable';

interface NumberFieldProps {
  label: string;
  unit?: string;
  value: number | null;
  onChange: (value: number) => void;
  /** Called when the field is emptied. Without it, an empty field counts as invalid. */
  onEmpty?: () => void;
  placeholder?: string;
  hint?: ComponentChildren;
  hideLabel?: boolean;
}

const show = (v: number | null): string =>
  v === null || Number.isNaN(v) ? '' : String(Number(v.toPrecision(6)));

/** A text field for numbers that accepts "0,5" as well as "0.5" and keeps what was typed. */
export function NumberField({
  label,
  unit,
  value,
  onChange,
  onEmpty,
  placeholder,
  hint,
  hideLabel,
}: NumberFieldProps) {
  const id = useId();
  const [text, setText] = useState(show(value));
  useEffect(() => {
    const typed = parseNumber(text);
    if (!(typed === value || (Number.isNaN(typed) && (value === null || Number.isNaN(value)))))
      setText(show(value));
  }, [value]);
  const invalid = text.trim() === '' ? !onEmpty : Number.isNaN(parseNumber(text));
  return (
    <div class="field">
      <label for={id} class={hideLabel ? 'visually-hidden' : undefined}>
        {label}
        {unit && <span class="unit"> ({unit})</span>}
      </label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autocomplete="off"
        value={text}
        placeholder={placeholder}
        aria-invalid={invalid}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onInput={(e) => {
          const next = e.currentTarget.value;
          setText(next);
          if (next.trim() === '' && onEmpty) onEmpty();
          else onChange(parseNumber(next));
        }}
      />
      {hint && (
        <small id={`${id}-hint`} class="hint">
          {hint}
        </small>
      )}
    </div>
  );
}

export function SelectField<T extends string>(props: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
  hideLabel?: boolean;
}) {
  const id = useId();
  return (
    <div class="field">
      <label for={id} class={props.hideLabel ? 'visually-hidden' : undefined}>
        {props.label}
      </label>
      <select
        id={id}
        value={props.value}
        onChange={(e) => props.onChange(e.currentTarget.value as T)}
      >
        {props.options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}

export function FileButton(props: {
  label: string;
  accept: string;
  onText: (text: string, name: string) => void;
}) {
  const id = useId();
  return (
    <span class="file-button">
      <input
        id={id}
        type="file"
        class="visually-hidden"
        accept={props.accept}
        onChange={(e) => {
          const input = e.currentTarget;
          const file = input.files?.[0];
          input.value = '';
          if (file) void file.text().then((t) => props.onText(t, file.name));
        }}
      />
      <label for={id} class="button">
        {props.label}
      </label>
    </span>
  );
}
