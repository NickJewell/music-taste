/** The 8 scores every song has, with plain names for each end of the scale. */
export const AXES = [
  { key: "production_warmth", name: "Warm sound", low: "Clean", high: "Warm" },
  { key: "harmonic_complexity", name: "Rich chords", low: "Simple chords", high: "Rich chords" },
  { key: "rhythmic_drive", name: "Drive", low: "Gentle", high: "Driving" },
  { key: "arrangement_density", name: "Fullness", low: "Sparse", high: "Full" },
  { key: "emotional_valence", name: "Mood", low: "Bleak", high: "Joyful" },
  { key: "vocal_intimacy", name: "Close voice", low: "Distant voice", high: "Close voice" },
  { key: "lyrical_irony", name: "Wryness", low: "Earnest", high: "Wry" },
  { key: "dynamic_contrast", name: "Loud and quiet", low: "Even volume", high: "Quiet to loud" },
] as const;
export type AxisKey = (typeof AXES)[number]["key"];
export type Scores = Record<AxisKey, number>;

export const axis = (key: AxisKey) => AXES.find((a) => a.key === key)!;

/** A low score here often means there's no voice or no words, so it isn't worth calling a trait. */
const QUIET_LOWS: AxisKey[] = ["vocal_intimacy", "lyrical_irony"];

/** The few words that best set a song apart: its most extreme scores, strongest first. */
export const traits = (scores: Partial<Scores> | null | undefined, most = 3) =>
  AXES.flatMap((a) => {
    const score = scores?.[a.key];
    if (score == null || (score > 3 && score < 8) || (score <= 3 && QUIET_LOWS.includes(a.key))) return [];
    return { word: score > 5 ? a.high : a.low, pull: Math.abs(score - 5.5) };
  })
    .sort((a, b) => b.pull - a.pull)
    .slice(0, most)
    .map((t) => t.word);
