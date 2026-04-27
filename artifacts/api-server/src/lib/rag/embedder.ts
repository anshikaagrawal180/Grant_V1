/**
 * Text embedding via the Gemini text-embedding-004 model.
 *
 * Falls back to BM25 term scoring when the Gemini integration is not
 * configured or when the embedding call fails.
 *
 * The module remembers whether the first embedding attempt succeeded so
 * subsequent calls skip the network round-trip and go directly to BM25.
 */

import { GoogleGenAI } from "@google/genai";

// ── Gemini embedding ──────────────────────────────────────────────────────────

const EMBEDDING_MODEL = "text-embedding-004";

let _client: GoogleGenAI | null = null;
let _embeddingAvailable: boolean | null = null; // null = not yet tested

function getGeminiClient(): GoogleGenAI | null {
  const baseURL = process.env["AI_INTEGRATIONS_GEMINI_BASE_URL"];
  const apiKey = process.env["AI_INTEGRATIONS_GEMINI_API_KEY"];
  if (!baseURL || !apiKey) return null;
  if (!_client) {
    _client = new GoogleGenAI({ apiKey, httpOptions: { baseUrl: baseURL } });
  }
  return _client;
}

/**
 * Returns a dense embedding vector for `text` or `null` if unavailable.
 */
export async function embedText(text: string): Promise<number[] | null> {
  if (_embeddingAvailable === false) return null;

  const client = getGeminiClient();
  if (!client) {
    _embeddingAvailable = false;
    return null;
  }

  try {
    const response = await client.models.embedContent({
      model: EMBEDDING_MODEL,
      contents: text,
    });
    const values = response.embeddings?.[0]?.values;
    if (!values || values.length === 0) {
      _embeddingAvailable = false;
      return null;
    }
    if (_embeddingAvailable === null) {
      console.log(`[embedder] Gemini ${EMBEDDING_MODEL} available — using semantic embeddings`);
    }
    _embeddingAvailable = true;
    return Array.from(values);
  } catch (err) {
    if (_embeddingAvailable === null) {
      console.warn("[embedder] Gemini embedding unavailable, falling back to BM25:", (err as Error).message);
      _embeddingAvailable = false;
    }
    return null;
  }
}

export function isEmbeddingAvailable(): boolean {
  return _embeddingAvailable === true;
}

// ── Cosine similarity ─────────────────────────────────────────────────────────

export function cosine(a: number[], b: number[]): number {
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    normA += a[i]! * a[i]!;
    normB += b[i]! * b[i]!;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

// ── BM25 utilities ────────────────────────────────────────────────────────────

const K1 = 1.5; // term-frequency saturation
const B = 0.75; // document-length normalization factor

const STOP_WORDS = new Set([
  "a", "an", "the", "and", "or", "but", "if", "while", "of", "at", "by",
  "for", "with", "to", "in", "on", "is", "are", "was", "were", "be", "been",
  "this", "that", "it", "as", "from", "do", "does", "did", "have", "has",
  "i", "you", "they", "we", "he", "she", "them", "our", "my", "what", "how",
  "when", "where", "why", "can", "could", "should", "would", "will", "may",
  "than", "so", "such", "into", "about", "after", "before", "any", "all",
  "also", "just", "up", "out", "over", "under", "again",
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

export function termFrequency(tokens: string[]): Map<string, number> {
  const tf = new Map<string, number>();
  for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
  return tf;
}

/**
 * BM25 score for a single chunk.
 * @param queryTokens  Tokenized query
 * @param chunkTf      Term-frequency map for the chunk
 * @param chunkLen     Token count for the chunk
 * @param avgdl        Average chunk length across the corpus (tokens)
 * @param N            Total number of chunks in the corpus
 * @param df           Doc-frequency map: term → how many chunks contain it
 */
export function bm25Score(
  queryTokens: string[],
  chunkTf: Map<string, number>,
  chunkLen: number,
  avgdl: number,
  N: number,
  df: Map<string, number>,
): number {
  let score = 0;
  for (const term of queryTokens) {
    const freq = chunkTf.get(term) ?? 0;
    if (freq === 0) continue;

    const dfVal = df.get(term) ?? 0;
    const idf = Math.log((N - dfVal + 0.5) / (dfVal + 0.5) + 1);
    const tf = (freq * (K1 + 1)) / (freq + K1 * (1 - B + B * (chunkLen / avgdl)));
    score += idf * tf;
  }
  return score;
}
