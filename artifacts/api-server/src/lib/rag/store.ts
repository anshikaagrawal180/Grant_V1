/**
 * In-memory RAG store for the Grant Application Assistant.
 *
 * The pipeline is:
 *   1. Documents are split into overlapping chunks.
 *   2. Each chunk is "embedded" as a TF-IDF term vector.
 *      (This is a deliberately lightweight mock of a vector DB. The
 *       interface is the same as a real embedding-backed store, so
 *       swapping in OpenAI embeddings + a real vector DB later is a
 *       drop-in replacement of the embed/search functions.)
 *   3. At query time the question is embedded the same way and we
 *      return the top-K chunks by cosine similarity.
 */

export interface StoredChunk {
  documentId: string;
  documentTitle: string;
  chunkIndex: number;
  text: string;
  termFreq: Map<string, number>;
}

export interface StoredDocument {
  id: string;
  title: string;
  text: string;
  createdAt: string;
  chunkIndices: number[];
}

export interface RetrievedChunk {
  documentId: string;
  documentTitle: string;
  chunkIndex: number;
  text: string;
  score: number;
}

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

function termFrequency(tokens: string[]): Map<string, number> {
  const tf = new Map<string, number>();
  for (const t of tokens) {
    tf.set(t, (tf.get(t) ?? 0) + 1);
  }
  return tf;
}

export function chunkText(text: string, chunkSize = 600, overlap = 100): string[] {
  const cleaned = text.replace(/\r\n/g, "\n").trim();
  if (cleaned.length <= chunkSize) {
    return [cleaned];
  }

  const chunks: string[] = [];
  let start = 0;

  while (start < cleaned.length) {
    let end = Math.min(start + chunkSize, cleaned.length);

    // Try to break on a sentence or paragraph boundary near the end.
    if (end < cleaned.length) {
      const window = cleaned.slice(start, end);
      const lastBreak = Math.max(
        window.lastIndexOf("\n\n"),
        window.lastIndexOf(". "),
        window.lastIndexOf("! "),
        window.lastIndexOf("? "),
      );
      if (lastBreak > chunkSize * 0.5) {
        end = start + lastBreak + 1;
      }
    }

    chunks.push(cleaned.slice(start, end).trim());
    if (end >= cleaned.length) break;
    start = end - overlap;
  }

  return chunks.filter((c) => c.length > 0);
}

class RagStore {
  private documents = new Map<string, StoredDocument>();
  private chunks: StoredChunk[] = [];
  private docFreq = new Map<string, number>(); // doc-frequency for IDF
  private nextDocId = 1;

  reset(): void {
    this.documents.clear();
    this.chunks = [];
    this.docFreq.clear();
    this.nextDocId = 1;
  }

  addDocument(title: string, text: string, opts?: { id?: string }): StoredDocument {
    const id = opts?.id ?? `doc_${this.nextDocId++}`;
    const createdAt = new Date().toISOString();
    const rawChunks = chunkText(text);

    const chunkIndices: number[] = [];
    for (let i = 0; i < rawChunks.length; i++) {
      const chunkText = rawChunks[i]!;
      const tokens = tokenize(chunkText);
      const tf = termFrequency(tokens);

      // Update document-frequency: each unique term appears in this chunk
      // (we treat each chunk as a "document" for IDF purposes).
      for (const term of tf.keys()) {
        this.docFreq.set(term, (this.docFreq.get(term) ?? 0) + 1);
      }

      const stored: StoredChunk = {
        documentId: id,
        documentTitle: title,
        chunkIndex: i,
        text: chunkText,
        termFreq: tf,
      };
      this.chunks.push(stored);
      chunkIndices.push(this.chunks.length - 1);
    }

    const doc: StoredDocument = { id, title, text, createdAt, chunkIndices };
    this.documents.set(id, doc);
    return doc;
  }

  private idf(term: string): number {
    const df = this.docFreq.get(term) ?? 0;
    if (df === 0) return 0;
    return Math.log(1 + this.chunks.length / df);
  }

  private vectorFor(tf: Map<string, number>): Map<string, number> {
    const v = new Map<string, number>();
    for (const [term, count] of tf) {
      v.set(term, count * this.idf(term));
    }
    return v;
  }

  private cosine(a: Map<string, number>, b: Map<string, number>): number {
    let dot = 0;
    for (const [term, weight] of a) {
      const other = b.get(term);
      if (other) dot += weight * other;
    }
    if (dot === 0) return 0;
    let normA = 0;
    for (const w of a.values()) normA += w * w;
    let normB = 0;
    for (const w of b.values()) normB += w * w;
    return dot / (Math.sqrt(normA) * Math.sqrt(normB));
  }

  /**
   * Search for the top-K most relevant chunks for a given query.
   * @param documentIds Optional allow-list of document IDs. When provided,
   *   only chunks belonging to those documents are searched.
   */
  search(query: string, topK = 4, documentIds?: string[]): RetrievedChunk[] {
    if (this.chunks.length === 0) return [];
    const tokens = tokenize(query);
    if (tokens.length === 0) return [];

    const queryVec = this.vectorFor(termFrequency(tokens));

    const candidates = documentIds && documentIds.length > 0
      ? this.chunks.filter((c) => documentIds.includes(c.documentId))
      : this.chunks;

    if (candidates.length === 0) return [];

    const scored = candidates.map((chunk) => {
      const chunkVec = this.vectorFor(chunk.termFreq);
      return {
        chunk,
        score: this.cosine(queryVec, chunkVec),
      };
    });

    scored.sort((a, b) => b.score - a.score);

    return scored
      .filter((s) => s.score > 0)
      .slice(0, topK)
      .map(({ chunk, score }) => ({
        documentId: chunk.documentId,
        documentTitle: chunk.documentTitle,
        chunkIndex: chunk.chunkIndex,
        text: chunk.text,
        score: Math.round(score * 1000) / 1000,
      }));
  }

  listDocuments(): StoredDocument[] {
    return Array.from(this.documents.values());
  }

  documentChunkCount(documentId: string): number {
    const doc = this.documents.get(documentId);
    return doc ? doc.chunkIndices.length : 0;
  }

  totalChunks(): number {
    return this.chunks.length;
  }
}

export const ragStore: RagStore = new RagStore();
