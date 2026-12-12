import { FACTCHECK_SYSTEM, PERSONAL_SYSTEM, factCheckPrompt, personalPrompt } from "./prompts";
import { AiError, type AiProvider, type BloggerFacts, type FactCheckClaim } from "./types";

/**
 * Google Gemini, free tier, via the Interactions API.
 * (The older generateContent endpoint answers 404 for the new "AQ." API keys.)
 */
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions";
const API_REVISION = "2026-05-20";
export const DEFAULT_GEMINI_MODEL = "gemini-flash-lite-latest";

type Fetch = typeof fetch;
type ThinkingLevel = "minimal" | "low" | "medium" | "high";
type InteractionResponse = {
  status?: string;
  steps?: { type?: string; content?: { type?: string; text?: string }[] }[];
  errors?: { code?: string; message?: string }[];
  error?: { code?: string; message?: string };
};

export class GeminiProvider implements AiProvider {
  readonly usesAi = true;
  readonly model: string;

  constructor(
    private readonly apiKey: string,
    model = DEFAULT_GEMINI_MODEL,
    private readonly fetchImpl: Fetch = fetch,
  ) {
    this.model = model;
  }

  async writePersonal(facts: BloggerFacts): Promise<string> {
    const out = await this.json<{ personal?: unknown }>(PERSONAL_SYSTEM, personalPrompt(facts), {
      type: "object",
      properties: { personal: { type: "string" } },
      required: ["personal"],
    }, "minimal");
    if (typeof out.personal !== "string" || !out.personal.trim()) throw new AiError("порожній персональний абзац", "bad_response");
    return out.personal.trim();
  }

  async factCheck(text: string, facts: BloggerFacts): Promise<FactCheckClaim[]> {
    const out = await this.json<{ claims?: unknown }>(FACTCHECK_SYSTEM, factCheckPrompt(text, facts), {
      type: "object",
      properties: {
        claims: {
          type: "array",
          items: {
            type: "object",
            properties: { claim: { type: "string" }, supported: { type: "boolean" }, reason: { type: "string" } },
            required: ["claim", "supported", "reason"],
          },
        },
      },
      required: ["claims"],
    }, "low");
    if (!Array.isArray(out.claims)) throw new AiError("перевірка повернула не список тверджень", "bad_response");
    return out.claims.filter(
      (c): c is FactCheckClaim => !!c && typeof c.claim === "string" && typeof c.supported === "boolean",
    );
  }

  private request(system: string, input: string, schema: object, thinking: ThinkingLevel | null) {
    return JSON.stringify({
      model: this.model,
      store: false, // do not keep prompts server-side
      system_instruction: system,
      input,
      generation_config: { max_output_tokens: 2000, ...(thinking ? { thinking_level: thinking } : {}) },
      response_format: { type: "text", mime_type: "application/json", schema },
    });
  }

  private async post(body: string): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await this.fetchImpl(ENDPOINT, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": this.apiKey, "api-revision": API_REVISION },
          body,
          signal: AbortSignal.timeout(25_000),
        });
        if (res.status >= 500 && attempt === 0) continue;
        return res;
      } catch (e) {
        if (attempt >= 1) throw new AiError(`Gemini недоступний: ${(e as Error).message}`, "unavailable");
      }
    }
  }

  private async json<T>(system: string, input: string, schema: object, thinking: ThinkingLevel): Promise<T> {
    let res = await this.post(this.request(system, input, schema, thinking));
    if (res.status === 400) {
      const text = await res.text();
      // some models reject a given thinking level: retry once with the model default
      if (/thinking level/i.test(text)) res = await this.post(this.request(system, input, schema, null));
      else throw new AiError(`Gemini відхилив запит (400): ${text.slice(0, 200)}`, "config");
    }
    if (res.status === 429) throw new AiError("вичерпано безкоштовний ліміт Gemini", "rate_limited");
    if ([400, 401, 403, 404].includes(res.status)) {
      const detail = await res.text().catch(() => "");
      throw new AiError(`Gemini відхилив запит (${res.status}): ${detail.slice(0, 200)}`, "config");
    }
    if (!res.ok) throw new AiError(`Gemini відповів помилкою ${res.status}`, "unavailable");

    const data = (await res.json()) as InteractionResponse;
    if (data.status === "failed" || data.status === "cancelled") {
      const why = data.errors?.map((e) => e.message ?? e.code).join("; ") || data.status;
      throw new AiError(`генерація не вдалася: ${why}`, "blocked");
    }
    const text = (data.steps ?? [])
      .filter((s) => s.type === "model_output")
      .flatMap((s) => s.content ?? [])
      .filter((c) => c.type === "text")
      .map((c) => c.text ?? "")
      .join("");
    if (!text.trim()) throw new AiError(`Gemini не повернув тексту (статус ${data.status ?? "невідомий"})`, "bad_response");
    try {
      return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, "")) as T;
    } catch {
      throw new AiError(data.status === "incomplete" ? "відповідь Gemini обірвалась" : "Gemini повернув не JSON", "bad_response");
    }
  }
}
