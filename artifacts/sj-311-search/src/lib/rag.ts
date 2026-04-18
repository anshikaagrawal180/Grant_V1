const OPENAI_API_KEY = import.meta.env.VITE_OPENAI_API_KEY as string;

const EMBED_COST_PER_TOKEN = 0.00000002;
const COMPLETION_COST_PER_INPUT_TOKEN = 0.00000015;
const COMPLETION_COST_PER_OUTPUT_TOKEN = 0.0000006;

interface EmbeddingData {
  embedding: number[];
}

interface EmbeddingResponse {
  data: EmbeddingData[];
  error?: { message: string };
}

interface ChatChoice {
  message: { content: string };
}

interface ChatUsage {
  prompt_tokens: number;
  completion_tokens: number;
}

interface ChatResponse {
  choices: ChatChoice[];
  usage: ChatUsage;
  error?: { message: string };
}

export function getApiKey(): string {
  return OPENAI_API_KEY;
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  const res = await fetch("https://api.openai.com/v1/embeddings", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${OPENAI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ model: "text-embedding-3-small", input: texts }),
  });
  const json = await res.json() as EmbeddingResponse;
  if (!json.data) {
    throw new Error(json.error?.message ?? "Failed to embed texts");
  }
  return json.data.map((d) => d.embedding);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const dot = a.reduce((sum, ai, i) => sum + ai * b[i], 0);
  const magA = Math.sqrt(a.reduce((sum, ai) => sum + ai * ai, 0));
  const magB = Math.sqrt(b.reduce((sum, bi) => sum + bi * bi, 0));
  return dot / (magA * magB);
}

export async function chatCompletion(
  systemPrompt: string,
  userMessage: string,
): Promise<{ text: string; inputTokens: number; outputTokens: number }> {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${OPENAI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userMessage },
      ],
    }),
  });
  const json = await res.json() as ChatResponse;
  if (!json.choices) {
    throw new Error(json.error?.message ?? "Failed to complete chat");
  }
  return {
    text: json.choices[0].message.content,
    inputTokens: json.usage.prompt_tokens,
    outputTokens: json.usage.completion_tokens,
  };
}

export function estimateCosts(
  embedTokens: number,
  inputTokens: number,
  outputTokens: number,
): { embeddingCost: number; answerCost: number; total: number } {
  const embeddingCost = embedTokens * EMBED_COST_PER_TOKEN;
  const answerCost =
    inputTokens * COMPLETION_COST_PER_INPUT_TOKEN +
    outputTokens * COMPLETION_COST_PER_OUTPUT_TOKEN;
  return { embeddingCost, answerCost, total: embeddingCost + answerCost };
}
