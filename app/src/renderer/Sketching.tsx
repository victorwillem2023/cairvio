/** A page that draws itself, line by line, where a drawing is on its way. */
export function Sketching() {
  return (
    <svg className="sketching" viewBox="0 0 160 100" aria-hidden="true">
      <rect x="3" y="3" width="154" height="94" rx="7" pathLength="1" />
      <path d="M16 20h52M16 30h30" pathLength="1" />
      <rect x="112" y="15" width="32" height="13" rx="4" pathLength="1" />
      <path d="M16 74c14-26 26-26 40-6s26 14 36-2 28-22 52-4" pathLength="1" />
      <circle cx="118" cy="48" r="7" pathLength="1" />
      <path d="M16 86h128" pathLength="1" />
    </svg>
  );
}
