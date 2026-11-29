/**
 * "Pull" hints: a thumbprint and the word "pull" saying the player can drag
 * from anywhere, not only on the frame (the whole page is the touch surface).
 *
 * - `gutter`: beside the frame in the black gutter, every screen but a phone.
 * - `center`: one icon centered just off the lower edge, phones only.
 * Visibility lives in CSS; both sit in `.notehead-scene-wrap`.
 */
function Thumbprint() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="100%"
      height="100%"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <g transform="rotate(-18 12 12)">
        <ellipse cx="12" cy="12" rx="7.6" ry="10" />
        <ellipse cx="12" cy="12.6" rx="4.8" ry="7" />
        <ellipse cx="12" cy="13.2" rx="2" ry="3.4" />
      </g>
    </svg>
  );
}

export function PullHint({
  variant,
  side,
}: {
  variant: "gutter" | "center";
  side?: "left" | "right";
}) {
  const testId = variant === "center" ? "pull-hint-center" : `pull-hint-${side}`;
  return (
    <div
      className={[
        "notehead-pull-hint",
        `notehead-pull-hint--${variant}`,
        side ? `notehead-pull-hint--${side}` : "",
      ]
        .filter(Boolean)
        .join(" ")}
      data-testid={testId}
      aria-hidden="true"
    >
      <span className="notehead-pull-icon">
        <Thumbprint />
      </span>
      <span>pull</span>
    </div>
  );
}
