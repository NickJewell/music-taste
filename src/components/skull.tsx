/** Means "I hate this": the one rating below half a star. Decorative unless labelled. */
export function Skull({ className, label }: { className: string; label?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`block shrink-0 ${className}`} {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}>
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M12 2C6.8 2 3 5.7 3 10.4c0 2.9 1.4 5.2 3.6 6.5v2.6c0 .9.7 1.6 1.6 1.6h1.1v-2.3h1.5v2.3h2.4v-2.3h1.5v2.3h1.1c.9 0 1.6-.7 1.6-1.6v-2.6c2.2-1.3 3.6-3.6 3.6-6.5C21 5.7 17.2 2 12 2ZM8.4 9a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6Zm7.2 0a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6ZM12 13.6l1.4 2.6h-2.8l1.4-2.6Z"
      />
    </svg>
  );
}
