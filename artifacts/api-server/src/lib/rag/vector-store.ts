/**
 * VectorStore — document store for the PDF-backed grant documents.
 *
 * Upgrade over the old TF-IDF store:
 *  - Chunks are produced by the paragraph-aware cleaner/chunker (chunker.ts),
 *    not the old 600-char character slicer.
 *  - Each chunk carries a Gemini text-embedding-004 vector when the
 *    integration is available; falls back to BM25 lexical scoring otherwise.
 *  - Embeddings are persisted to disk so they survive server restarts without
 *    re-calling the API.
 *  - Retrieval uses a minimum-score threshold so the model never receives
 *    low-confidence junk context.
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";
import { chunkDocument, type TextChunk } from "./chunker";
import {
  embedText,
  cosine,
  tokenize,
  termFrequency,
  bm25Score,
} from "./embedder";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface VectorChunk {
  documentId: string;
  documentTitle: string;
  chunkIndex: number;
  text: string;
  sectionHint: string;
  embedding: number[] | null; // null = fallback to BM25
  tf: Record<string, number>; // term frequencies for BM25
  tokenCount: number;
}

export interface VectorDocument {
  id: string;
  title: string;
  contentHash: string;
  createdAt: string;
  chunkCount: number;
}

export interface RetrievedChunk {
  documentId: string;
  documentTitle: string;
  chunkIndex: number;
  text: string;
  sectionHint: string;
  score: number;
  scoreType: "embedding" | "bm25";
}

// ── Persistence ───────────────────────────────────────────────────────────────

const CACHE_PATH = path.resolve(process.cwd(), "data", "vector-cache.json");

interface CacheFile {
  version: number;
  documents: Record<string, VectorDocument>;
  chunks: VectorChunk[];
}

const CACHE_VERSION = 8;

// ── BM25 corpus statistics ────────────────────────────────────────────────────

function buildCorpusStats(chunks: VectorChunk[]): {
  avgdl: number;
  df: Map<string, number>;
} {
  const df = new Map<string, number>();
  let totalTokens = 0;
  for (const c of chunks) {
    totalTokens += c.tokenCount;
    for (const term of Object.keys(c.tf)) {
      df.set(term, (df.get(term) ?? 0) + 1);
    }
  }
  const avgdl = chunks.length > 0 ? totalTokens / chunks.length : 1;
  return { avgdl, df };
}

// ── VectorStore class ─────────────────────────────────────────────────────────

class VectorStore {
  private documents = new Map<string, VectorDocument>();
  private chunks: VectorChunk[] = [];

  // Corpus stats (recomputed after each addDocument)
  private avgdl = 1;
  private df = new Map<string, number>();

  constructor() {
    this.loadFromCache();
  }

  // ── Cache I/O ──────────────────────────────────────────────────────────────

  private loadFromCache(): void {
    try {
      if (!fs.existsSync(CACHE_PATH)) return;
      const raw = fs.readFileSync(CACHE_PATH, "utf-8");
      const cache: CacheFile = JSON.parse(raw);
      if (cache.version !== CACHE_VERSION) {
        console.log("[vector-store] Cache version mismatch — starting fresh");
        return;
      }
      for (const [id, doc] of Object.entries(cache.documents)) {
        this.documents.set(id, doc);
      }
      this.chunks = cache.chunks;
      this.recomputeCorpusStats();
      console.log(
        `[vector-store] Loaded ${this.documents.size} documents (${this.chunks.length} chunks) from cache`,
      );
    } catch (_err) {
      console.warn("[vector-store] Could not load cache, starting fresh");
    }
  }

  private saveToCache(): void {
    try {
      const dir = path.dirname(CACHE_PATH);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

      const cache: CacheFile = {
        version: CACHE_VERSION,
        documents: Object.fromEntries(this.documents),
        chunks: this.chunks,
      };
      fs.writeFileSync(CACHE_PATH, JSON.stringify(cache), "utf-8");
      console.log(`[vector-store] Saved ${this.chunks.length} chunks to cache`);
    } catch (err) {
      console.error("[vector-store] Failed to save cache:", err);
    }
  }

  private recomputeCorpusStats(): void {
    const { avgdl, df } = buildCorpusStats(this.chunks);
    this.avgdl = avgdl;
    this.df = df;
  }

  // ── Document ingestion ─────────────────────────────────────────────────────

  /**
   * Add a document to the store.
   * - Cleans + chunks the text using paragraph-aware logic.
   * - Generates Gemini embeddings for each chunk (or skips to BM25 data).
   * - Skips re-ingestion if the document content hasn't changed (hash match).
   */
  async addDocument(
    title: string,
    rawText: string,
    opts?: { id?: string },
  ): Promise<VectorDocument> {
    const id = opts?.id ?? `vdoc_${Date.now()}`;
    const contentHash = crypto
      .createHash("sha256")
      .update(rawText)
      .digest("hex")
      .slice(0, 16);

    // Skip if already indexed with the same content
    const existing = this.documents.get(id);
    if (existing && existing.contentHash === contentHash) {
      console.log(
        `[vector-store] "${title}" unchanged — using cached index (${
          this.chunks.filter((c) => c.documentId === id).length
        } chunks)`,
      );
      return existing;
    }

    // Remove stale chunks for this document
    this.chunks = this.chunks.filter((c) => c.documentId !== id);
    this.documents.delete(id);

    // Chunk the cleaned text
    const textChunks: TextChunk[] = chunkDocument(rawText);
    console.log(
      `[vector-store] Chunked "${title}" into ${textChunks.length} paragraphs`,
    );

    // Embed each chunk
    const vectorChunks: VectorChunk[] = [];
    for (const tc of textChunks) {
      // Include section hint in the text used for BM25 token counts so that
      // the heading label ("eligibility", "funding", "deadline", …) flows
      // into every chunk under that section — even when the body text doesn't
      // repeat those words. This is the key fix for the section-label problem.
      const indexText = tc.sectionHint
        ? `${tc.sectionHint}\n${tc.text}`
        : tc.text;
      const tokens = tokenize(indexText);
      const tf = termFrequency(tokens);
      const tfRecord: Record<string, number> = {};
      for (const [k, v] of tf) tfRecord[k] = v;

      // Embed with hint prefix for same reason
      const embedding = await embedText(indexText);

      vectorChunks.push({
        documentId: id,
        documentTitle: title,
        chunkIndex: tc.index,
        text: tc.text,
        sectionHint: tc.sectionHint,
        embedding,
        tf: tfRecord,
        tokenCount: tokens.length,
      });
    }

    this.chunks.push(...vectorChunks);

    const doc: VectorDocument = {
      id,
      title,
      contentHash,
      createdAt: new Date().toISOString(),
      chunkCount: vectorChunks.length,
    };
    this.documents.set(id, doc);

    this.recomputeCorpusStats();
    this.saveToCache();

    const embeddedCount = vectorChunks.filter((c) => c.embedding).length;
    console.log(
      `[vector-store] Indexed "${title}" — ${vectorChunks.length} chunks, ` +
        `${embeddedCount} with embeddings, ${vectorChunks.length - embeddedCount} BM25-only`,
    );

    return doc;
  }

  // ── Retrieval ──────────────────────────────────────────────────────────────

  /**
   * Retrieve top-K most relevant chunks for a query.
   *
   * @param query      Natural-language question
   * @param topK       Max chunks to return (default 5)
   * @param opts.documentIds  If provided, restrict to these document IDs
   * @param opts.minScore     Minimum score to include a chunk (default 0.05)
   */
  async search(
    query: string,
    topK = 5,
    opts?: { documentIds?: string[]; minScore?: number },
  ): Promise<RetrievedChunk[]> {
    const { documentIds, minScore = 0.05 } = opts ?? {};

    let candidates = this.chunks;
    if (documentIds && documentIds.length > 0) {
      candidates = this.chunks.filter((c) => documentIds.includes(c.documentId));
    }
    if (candidates.length === 0) return [];

    // Try semantic search first
    const queryEmbedding = await embedText(query);

    let scored: Array<{ chunk: VectorChunk; score: number; scoreType: "embedding" | "bm25" }>;

    if (queryEmbedding) {
      // Embedding-based cosine similarity
      scored = candidates
        .filter((c) => c.embedding)
        .map((c) => ({
          chunk: c,
          score: cosine(queryEmbedding, c.embedding!),
          scoreType: "embedding" as const,
        }));
    } else {
      // BM25 lexical fallback.
      // IMPORTANT: N and df must come from the FULL corpus (this.chunks.length),
      // not from the filtered candidate set. Using candidates.length as N when
      // this.df was built from the full corpus produces N - dfVal < 0 for
      // common terms → negative IDF → all scores negative → empty results.
      const queryTokens = tokenize(query);
      if (queryTokens.length === 0) return [];

      const N = this.chunks.length; // full corpus size for IDF
      scored = candidates.map((c) => ({
        chunk: c,
        score: bm25Score(
          queryTokens,
          new Map(Object.entries(c.tf)),
          c.tokenCount,
          this.avgdl, // also full-corpus average
          N,
          this.df,
        ),
        scoreType: "bm25" as const,
      }));
    }

    // Normalize BM25 scores to [0, 1] range for consistent thresholding
    if (scored.length > 0 && scored[0]?.scoreType === "bm25") {
      const maxScore = Math.max(...scored.map((s) => s.score), 1);
      scored = scored.map((s) => ({ ...s, score: s.score / maxScore }));
    }

    scored.sort((a, b) => b.score - a.score);

    return scored
      .filter((s) => s.score >= minScore)
      .slice(0, topK)
      .map(({ chunk, score, scoreType }) => ({
        documentId: chunk.documentId,
        documentTitle: chunk.documentTitle,
        chunkIndex: chunk.chunkIndex,
        text: chunk.text,
        sectionHint: chunk.sectionHint,
        score: Math.round(score * 1000) / 1000,
        scoreType,
      }));
  }

  // ── Inspection / debug ─────────────────────────────────────────────────────

  listDocuments(): VectorDocument[] {
    return Array.from(this.documents.values());
  }

  totalChunks(): number {
    return this.chunks.length;
  }

  documentChunkCount(documentId: string): number {
    return this.chunks.filter((c) => c.documentId === documentId).length;
  }

  /** Returns whether embeddings are in use for a given document */
  embeddingCoverage(documentId: string): { embedded: number; total: number } {
    const docChunks = this.chunks.filter((c) => c.documentId === documentId);
    return {
      embedded: docChunks.filter((c) => c.embedding).length,
      total: docChunks.length,
    };
  }

  /**
   * Returns raw chunk texts for a document (for debugging).
   */
  getChunks(documentId: string): Pick<VectorChunk, "chunkIndex" | "text" | "sectionHint">[] {
    return this.chunks
      .filter((c) => c.documentId === documentId)
      .map(({ chunkIndex, text, sectionHint }) => ({ chunkIndex, text, sectionHint }));
  }
}

export const vectorStore = new VectorStore();
