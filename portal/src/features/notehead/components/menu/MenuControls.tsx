"use client";

import { useId, type ReactNode } from "react";

/** A titled glass sub-panel. */
export function MenuGroup({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="nh-menu-group" aria-label={title}>
      <h3 className="nh-menu-group-title">{title}</h3>
      <div className="nh-menu-group-body">{children}</div>
    </section>
  );
}

/** A toggle. A real checkbox, so keyboard and screen readers work as usual. */
export function MenuCheck({
  label,
  hint,
  checked,
  onChange,
  disabled,
  soon,
  testId,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  /** A placeholder for something planned. Shown dimmed with a tag. */
  soon?: boolean;
  testId?: string;
}) {
  const hintId = useId();
  return (
    <label
      className="nh-menu-check"
      data-disabled={disabled || soon ? "true" : undefined}
    >
      <input
        type="checkbox"
        className="nh-menu-box"
        checked={checked}
        disabled={disabled || soon}
        aria-describedby={hint ? hintId : undefined}
        data-testid={testId}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="nh-menu-check-text">
        <span className="nh-menu-check-label">
          {label}
          {soon ? <span className="nh-menu-tag">Soon</span> : null}
        </span>
        {hint ? (
          <span className="nh-menu-hint" id={hintId}>
            {hint}
          </span>
        ) : null}
      </span>
    </label>
  );
}

/** A 0 to 1 slider with a percent readout. */
export function MenuSlider({
  label,
  value,
  onChange,
  onCommit,
  disabled,
  testId,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  /** Fires when the player lets go, e.g. to play a sample at the new level. */
  onCommit?: () => void;
  disabled?: boolean;
  testId?: string;
}) {
  const id = useId();
  const percent = Math.round(value * 100);
  return (
    <div className="nh-menu-slider" data-disabled={disabled ? "true" : undefined}>
      <label className="nh-menu-slider-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={value}
        disabled={disabled}
        data-testid={testId}
        style={{ ["--nh-fill" as string]: `${percent}%` }}
        aria-valuetext={`${percent} percent`}
        onChange={(event) => onChange(Number(event.target.value))}
        onPointerUp={onCommit}
        onKeyUp={onCommit}
      />
      <output className="nh-menu-slider-value" htmlFor={id}>
        {percent}%
      </output>
    </div>
  );
}

/** One label and value, like a readout on a console. */
export function MenuReadout({
  label,
  value,
}: {
  label: string;
  value: ReactNode;
}) {
  return (
    <div className="nh-menu-readout">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

export function MenuButton({
  children,
  onClick,
  tone = "default",
  disabled,
  soon,
  testId,
}: {
  children: ReactNode;
  onClick?: () => void;
  tone?: "default" | "primary" | "danger";
  disabled?: boolean;
  soon?: boolean;
  testId?: string;
}) {
  return (
    <button
      type="button"
      className="nh-menu-btn"
      data-tone={tone}
      disabled={disabled || soon}
      data-testid={testId}
      onClick={onClick}
    >
      {children}
      {soon ? <span className="nh-menu-tag">Soon</span> : null}
    </button>
  );
}
