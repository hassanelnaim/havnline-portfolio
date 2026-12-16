/**
 * The HavnLine mark. Solid colors only: a gradient needs an id, and two marks
 * on one page (sidebar + phone header) would share it, so the hidden one's
 * gradient left the visible one blank.
 */
export function LogoMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} xmlns="http://www.w3.org/2000/svg" role="img" aria-label="HavnLine">
      <rect width="32" height="32" rx="8" fill="#0B1220" />
      <path d="M10 8L14 8L14 14.5L18 14.5L18 8L22 8L22 24L18 24L18 17.5L14 17.5L14 24L10 24Z" fill="#3B82F6" />
    </svg>
  );
}
