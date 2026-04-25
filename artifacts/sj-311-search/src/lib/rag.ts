const COMPLETION_COST_PER_INPUT_TOKEN = 0.00000015;
const COMPLETION_COST_PER_OUTPUT_TOKEN = 0.0000006;

const STOP_WORDS = new Set([
  "a", "an", "the", "and", "or", "but", "if", "while", "of", "at", "by",
  "for", "with", "to", "in", "on", "is", "are", "was", "were", "be", "been",
  "being", "this", "that", "these", "those", "it", "its", "as", "from",
  "do", "does", "did", "have", "has", "had", "i", "you", "they", "we",
  "he", "she", "them", "his", "her", "their", "our", "your", "my",
  "what", "which", "who", "whom", "how", "when", "where", "why", "can",
  "could", "should", "would", "will", "may", "might", "must", "shall",
  "than", "then", "so", "such", "into", "about", "after", "before",
  "any", "all", "some", "no", "not", "only", "very", "more", "most",
  "also", "just", "out", "up", "down", "over", "under", "again",
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

// Module-level vocabulary built from the document corpus
let _vocab: string[] = [];
let _idf: number[] = [];

function buildCorpus(texts: string[]): void {
  const allTokenSets = texts.map((t) => new Set(tokenize(t)));
  const vocabSet = new Set<string>();
  allTokenSets.forEach((s) => s.forEach((tok) => vocabSet.add(tok)));
  _vocab = Array.from(vocabSet).sort();

  const N = texts.length;
  _idf = _vocab.map((term) => {
    const df = allTokenSets.filter((s) => s.has(term)).length;
    return Math.log((N + 1) / (df + 1)) + 1;
  });
}

function textToVector(text: string): number[] {
  const tokens = tokenize(text);
  const freq = new Map<string, number>();
  tokens.forEach((t) => freq.set(t, (freq.get(t) ?? 0) + 1));
  const len = tokens.length || 1;
  return _vocab.map((term, i) => {
    const tf = (freq.get(term) ?? 0) / len;
    return tf * (_idf[i] ?? 1);
  });
}

/**
 * Replaces the OpenAI embeddings API call with local TF-IDF vectors.
 * When called with multiple texts (document corpus), it rebuilds the vocab.
 * When called with a single text (query), it reuses the existing vocab.
 */
export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length > 1 || _vocab.length === 0) {
    buildCorpus(texts);
  }
  return texts.map(textToVector);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0, magA = 0, magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom === 0 ? 0 : dot / denom;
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

export async function chatCompletion(
  systemPrompt: string,
  userMessage: string,
): Promise<{ text: string; inputTokens: number; outputTokens: number }> {
  const res = await fetch("/api/openai/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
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
  _embedTokens: number,
  inputTokens: number,
  outputTokens: number,
): { embeddingCost: number; answerCost: number; total: number } {
  const embeddingCost = 0; // local TF-IDF, no API cost
  const answerCost =
    inputTokens * COMPLETION_COST_PER_INPUT_TOKEN +
    outputTokens * COMPLETION_COST_PER_OUTPUT_TOKEN;
  return { embeddingCost, answerCost, total: embeddingCost + answerCost };
}
