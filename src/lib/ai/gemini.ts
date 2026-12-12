import { FACTCHECK_SYSTEM, PERSONAL_SYSTEM, factCheckPrompt, personalPrompt } from "./prompts";
import { AiError, type AiProvider, type BloggerFacts, type FactCheckClaim } from "./types";

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

type Fetch = typeof fetch;
type GeminiResponse = {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
};

/** Google Gemini API (free tier). Structured JSON output, one retry on 5xx/timeout. */
export class GeminiProvider implements AiProvider {
  readonly usesAi = true;
  readonly model: string;

  constructor(
    private readonly apiKey: string,
    model = "gemini-flash-latest",
    private readonly fetchImpl: Fetch = fetch,
  ) {
    this.model = model;
  }

  async writePersonal(facts: BloggerFacts): Promise<string> {
    const out = await this.json<{ personal?: unknown }>(PERSONAL_SYSTEM, personalPrompt(facts), {
      type: "OBJECT",
      properties: { personal: { type: "STRING" } },
      required: ["personal"],
    }, 0.7);
    if (typeof out.personal !== "string" || !out.personal.trim()) throw new AiError("порожній персональний абзац", "bad_response");
    return out.personal.trim();
  }

  async factCheck(text: string, facts: BloggerFacts): Promise<FactCheckClaim[]> {
    const out = await this.json<{ claims?: unknown }>(FACTCHECK_SYSTEM, factCheckPrompt(text, facts), {
      type: "OBJECT",
      properties: {
        claims: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: { claim: { type: "STRING" }, supported: { type: "BOOLEAN" }, reason: { type: "STRING" } },
            required: ["claim", "supported", "reason"],
          },
        },
      },
      required: ["claims"],
    }, 0);
    if (!Array.isArray(out.claims)) throw new AiError("перевірка повернула не список тверджень", "bad_response");
    return out.claims.filter(
      (c): c is FactCheckClaim => !!c && typeof c.claim === "string" && typeof c.supported === "boolean",
    );
  }

  private async json<T>(system: string, user: string, schema: object, temperature: number): Promise<T> {
    const body = JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: { temperature, responseMimeType: "application/json", responseSchema: schema },
    });

    let res: Response | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        res = await this.fetchImpl(`${ENDPOINT}/${encodeURIComponent(this.model)}:generateContent`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": this.apiKey },
          body,
          signal: AbortSignal.timeout(20_000),
        });
      } catch (e) {
        if (attempt === 1) throw new AiError(`Gemini недоступний: ${(e as Error).message}`, "unavailable");
        continue;
      }
      if (res.status >= 500 && attempt === 0) continue;
      break;
    }
    if (!res) throw new AiError("Gemini недоступний", "unavailable");
    if (res.status === 429) throw new AiError("вичерпано безкоштовний ліміт Gemini", "rate_limited");
    if (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 404) {
      const detail = await res.text().catch(() => "");
      throw new AiError(`Gemini відхилив запит (${res.status}): ${detail.slice(0, 200)}`, "config");
    }
    if (!res.ok) throw new AiError(`Gemini відповів помилкою ${res.status}`, "unavailable");

    const data = (await res.json()) as GeminiResponse;
    if (data.promptFeedback?.blockReason) throw new AiError(`запит заблоковано: ${data.promptFeedback.blockReason}`, "blocked");
    const cand = data.candidates?.[0];
    if (cand?.finishReason && !["STOP", "MAX_TOKENS"].includes(cand.finishReason)) {
      throw new AiError(`генерацію зупинено: ${cand.finishReason}`, "blocked");
    }
    const text = cand?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    try {
      return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, "")) as T;
    } catch {
      throw new AiError("Gemini повернув не JSON", "bad_response");
    }
  }
}
