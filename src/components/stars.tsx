const PATH =
  "M12 2l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 18.1 5.6 21.6 7 14.5l-5.3-5 7.2-.9z";

function Row({ className }: { className: string }) {
  return (
    <svg aria-hidden viewBox="0 0 120 24" className={`block h-full w-full ${className}`}>
      {[0, 1, 2, 3, 4].map((n) => (
        <path key={n} d={PATH} transform={`translate(${n * 24} 0)`} fill="currentColor" />
      ))}
    </svg>
  );
}

/** Five stars, filled to the nearest half. Give it a 5:1 size. Decorative unless labelled. */
export function Stars({ value, className, label }: { value: number; className: string; label?: string }) {
  return (
    <span
      className={`relative block shrink-0 ${className}`}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <Row className="text-off" />
      <span
        className="absolute inset-0"
        style={{ clipPath: `inset(0 ${100 - value * 20}% 0 0)` }}
      >
        <Row className="text-accent" />
      </span>
    </span>
  );
}
