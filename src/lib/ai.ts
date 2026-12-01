import OpenAI from "openai";

export type AIReply = { text: string; provider: string; model: string; inputTokens: number; outputTokens: number };
export type Embeddings = { vectors: number[][]; provider: string; model: string; inputTokens: number };

const DEFAULT_SYSTEM_PROMPT = "You are Nexus, a concise AI operations copilot. Give practical, safe answers and clearly state uncertainty.";
const EMBEDDING_BATCH_SIZE = 64;

let cachedClient: OpenAI | undefined;

function openai(): OpenAI {
  cachedClient ??= new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  return cachedClient;
}

export function aiConfigured(): boolean {
  return Boolean(process.env.OPENAI_API_KEY);
}

export function defaultModel(): string {
  return process.env.OPENAI_MODEL || "gpt-4o-mini";
}

export function embeddingModel(): string {
  return process.env.OPENAI_EMBEDDING_MODEL || "text-embedding-3-small";
}

/** Returns a reply with provider "not-configured" (and no token usage) when no API key is set. */
export async function generateAIReply(message: string, model = defaultModel(), system = DEFAULT_SYSTEM_PROMPT): Promise<AIReply> {
  if (!aiConfigured()) {
    return {
      text: "AI provider credentials are not configured. Add OPENAI_API_KEY to enable live responses.",
      provider: "not-configured",
      model,
      inputTokens: 0,
      outputTokens: 0,
    };
  }
  const completion = await openai().chat.completions.create({
    model,
    messages: [
      { role: "system", content: system },
      { role: "user", content: message },
    ],
    temperature: 0.2,
  });
  return {
    text: completion.choices[0]?.message?.content ?? "I could not produce a response.",
    provider: "openai",
    model,
    inputTokens: completion.usage?.prompt_tokens ?? 0,
    outputTokens: completion.usage?.completion_tokens ?? 0,
  };
}

/** Embeds texts in order. Callers must check `aiConfigured()` first. */
export async function embedTexts(texts: string[]): Promise<Embeddings> {
  const model = embeddingModel();
  const vectors: number[][] = [];
  let inputTokens = 0;
  for (let start = 0; start < texts.length; start += EMBEDDING_BATCH_SIZE) {
    const batch = texts.slice(start, start + EMBEDDING_BATCH_SIZE);
    const response = await openai().embeddings.create({ model, input: batch });
    const ordered = [...response.data].sort((a, b) => a.index - b.index);
    for (const item of ordered) vectors.push(item.embedding);
    inputTokens += response.usage?.prompt_tokens ?? 0;
  }
  return { vectors, provider: "openai", model, inputTokens };
}
