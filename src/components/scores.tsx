import { AXES, traits, type Scores } from "@/lib/axes";

/** All 8 scores as scales. The number sits where the song falls between the two ends. */
export function ScoreScales({ scores }: { scores: Partial<Scores> | null }) {
  const known = AXES.flatMap((a) => {
    const score = scores?.[a.key];
    // The lowest voice scores cover instrumentals as well as far-off singers.
    const low = a.key === "vocal_intimacy" && score != null && score <= 2 ? "Distant or no voice" : a.low;
    return score == null ? [] : { ...a, low, score };
  });
  if (!known.length) return null;
  return (
    <ul className="scales grid gap-x-8 gap-y-3.5 text-sm sm:grid-cols-2">
      {known.map((a) => (
        <li key={a.key}>
          <p className="sr-only">
            {a.name}: {a.score} out of 10, where 1 is {a.low.toLowerCase()} and 10 is {a.high.toLowerCase()}
          </p>
          <div aria-hidden>
            <p className="flex justify-between gap-4">
              <span className={a.score <= 4 ? "font-bold" : "text-muted"}>{a.low}</span>
              <span className={a.score >= 7 ? "font-bold" : "text-muted"}>{a.high}</span>
            </p>
            <div className="relative mt-1 h-6 px-3">
              <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-off" />
              <div className="relative h-full">
                <span
                  className="absolute grid size-6 -translate-x-1/2 place-items-center rounded-full bg-accent text-xs font-extrabold text-background tabular-nums"
                  style={{ left: `${((a.score - 1) / 9) * 100}%` }}
                >
                  {a.score}
                </span>
              </div>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** What stands out about a song's sound, in a few words. */
export function Traits({ scores, className = "" }: { scores: Partial<Scores> | null | undefined; className?: string }) {
  const words = traits(scores);
  return words.length ? (
    <p className={`traits text-xs font-bold text-muted ${className}`}>
      <span className="sr-only">Sound: </span>
      {words.join(" · ")}
    </p>
  ) : null;
}
