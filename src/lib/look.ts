export const LOOKS = {
  liner: { name: "Liner Notes", blurb: "White paper, serif type and red buttons.", ground: "#ffffff" },
  late: { name: "Late Listening", blurb: "Plum, coral and big artwork.", ground: "#1b1224" },
  sleeve: { name: "Sleeve", blurb: "Loud blocks of colour and heavy type.", ground: "#101010" },
} as const;
export type Look = keyof typeof LOOKS;

export const DEFAULT_LOOK: Look = "late";
export const LOOK_KEY = "look";
export const isLook = (value: unknown): value is Look =>
  typeof value === "string" && Object.hasOwn(LOOKS, value);

/** Runs before the first paint, so a saved look never flashes up as the default one. */
export const LOOK_SCRIPT = `try{var l=localStorage.getItem("${LOOK_KEY}");if(${JSON.stringify(Object.keys(LOOKS))}.includes(l))document.documentElement.dataset.look=l}catch(e){}`;
