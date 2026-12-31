import "server-only";

const API = "https://openrouter.ai/api/v1";
const MODEL = process.env.OPENROUTER_MODEL || "anthropic/claude-sonnet-5.6";
export const EMBED_MODEL = "google/gemini-embedding-001";
const EMBED_SIZE = 1536;
const EMBED_PREFIX = "A trait that could link two songs from different genres: ";

async function call<T>(path: string, body: object, timeout: number): Promise<T> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("OPENROUTER_API_KEY is missing");
  const response = await fetch(`${API}/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) throw new Error(`OpenRouter ${path} failed (${response.status}): ${(await response.text()).slice(0, 300)}`);
  return response.json();
}

/** Keeps a running total, so the log says what each dive cost. */
export type Spend = { dollars: number; calls: number };

/** Asks the model for JSON. The system text is the same for most calls, so it's marked for caching. */
export async function askModel(system: string, prompt: string, spend: Spend): Promise<unknown> {
  for (let attempt = 0; ; attempt++) {
    try {
      const reply = await call<{
        choices: { message: { content: string | null } }[];
        usage?: { cost?: number };
      }>(
        "chat/completions",
        {
          model: MODEL,
          max_tokens: 6000,
          usage: { include: true },
          messages: [
            { role: "system", content: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }] },
            { role: "user", content: prompt },
          ],
        },
        90_000,
      );
      spend.calls++;
      spend.dollars += reply.usage?.cost ?? 0;
      const text = reply.choices[0]?.message.content ?? "";
      return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
    } catch (error) {
      // A missing key or an empty balance won't fix itself.
      if (attempt >= 1 || (error instanceof Error && /missing|\((401|402|403)\)/.test(error.message))) throw error;
    }
  }
}

/** Must match the catalogue's other phrases: same model, size and wording around the phrase. */
export async function embed(phrases: string[], spend: Spend): Promise<number[][]> {
  const reply = await call<{ data: { index: number; embedding: number[] }[]; usage?: { cost?: number } }>(
    "embeddings",
    { model: EMBED_MODEL, dimensions: EMBED_SIZE, input: phrases.map((p) => EMBED_PREFIX + p) },
    30_000,
  );
  spend.dollars += reply.usage?.cost ?? 0;
  const vectors = reply.data
    .toSorted((a, b) => a.index - b.index)
    .map(({ embedding }) => {
      const cut = embedding.slice(0, EMBED_SIZE);
      const length = Math.hypot(...cut);
      return cut.map((v) => v / length);
    });
  if (vectors.length !== phrases.length || vectors.some((v) => v.length !== EMBED_SIZE)) {
    throw new Error("The embeddings came back the wrong size");
  }
  return vectors;
}
