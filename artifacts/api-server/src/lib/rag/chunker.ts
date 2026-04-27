/**
 * Text cleaning and paragraph-aware chunking for grant documents.
 *
 * Problems it solves vs. the old 600-char character slicer:
 *  - Removes the Table of Contents (which poisoned retrieval because it listed
 *    every topic word in the doc, causing TF-IDF to rank TOC chunks #1 for
 *    almost every query).
 *  - Strips California Grants Portal navigation chrome (RETURN TO SEARCH,
 *    page-number artifacts like "2026-27 3", sidebar "Similar to This Grant").
 *  - Produces paragraph-aligned chunks of ~1,400 chars so each chunk
 *    contains a coherent, self-contained section of the document.
 *  - Tracks the nearest section heading before each chunk for citation metadata.
 */

export interface TextChunk {
  text: string;
  index: number;
  sectionHint: string;
}

// ── Strip patterns ────────────────────────────────────────────────────────────

const STRIP_LEADING = [
  // Portal header: everything up to and including "RETURN TO SEARCH"
  /^[\s\S]*?RETURN TO SEARCH\s*/,
];

const STRIP_TRAILING = [
  // Sidebar: "Similar to This Grant" onwards
  /Similar to This Grant[\s\S]*$/i,
  // Portal footer
  /Privacy Policy[\s\S]*$/i,
  /Subscribe to (grant )?[Uu]pdates?[\s\S]*$/i,
  /Copyright ©[\s\S]*?State of California[\s\S]*$/i,
  /Accessibility Certifi?cate[\s\S]*$/i,
];

const STRIP_INLINE = [
  // Table of Contents block: from "TABLE OF CONTENTS" header to the next
  // blank-line-separated paragraph (which is the actual first section).
  /TABLE OF CONTENTS[\s\S]*?(?=\n\s*\n\s*\S)/gi,
  // TOC entries: lines that are purely "N. Title text  NN" (section + page#)
  /^(\d+\.[\d.]*\s+[^\n]{3,60})\s+\d+\s*$/gm,
  // Repeated page headers from pdf-parse: full lines like
  // "2026-27 3 Office of Cultural Affairs: Operating Grants"
  /^\d{4}-\d{2}\s+\d+\s+.+$/gm,
  // Standalone running headers: lines with only the document/section title
  // repeated on every page (no sentence-ending punctuation, short lines,
  // no commas or digits — avoids stripping dates like "Application Deadline:
  // Friday, February 13, 2026").
  // e.g. "Office of Cultural Affairs: Operating Grants"
  /^[A-Z][^.!?,\d\n]{5,70}:\s+[A-Z][^.!?,\d\n]{3,60}\s*$/gm,
  // URL lines: strip the whole URL plus any leftover path segment on the next line
  /https?:\/\/\S+(\s*\n\s*\S+)?\s*/g,
  // Lone hash/base64-like tokens left after URL stripping (≥8 non-space chars, no spaces)
  /^\s*[A-Za-z0-9+/=_-]{8,}\s*$/gm,
  // Register / subscribe CTA lines
  /^Register for .+\n/gm,
  /^See Section \d+ for .+\n/gm,
];

// ── Section header detection ──────────────────────────────────────────────────

// Matches section headings that appear on their own line within paragraph text.
// Examples:
//   "2. PURPOSE & ELIGIBILITY"
//   "2.2 Eligibility"
//   "3. FUNDING"
//   "4. APPLICATION WORKSHOP AND ASSISTANCE"
const SECTION_HEADER_LINE_RE =
  /(?:^|\n)((\d+\.[\d.]*\s+[A-Z][A-Za-z &:,'-]{2,80})|([A-Z]{2}[A-Z &:,'-]{3,70}))(?:\n|$)/gm;

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Removes portal navigation, TOC, and other noise from raw PDF text.
 */
export function cleanText(raw: string): string {
  let text = raw.replace(/\r\n/g, "\n");

  for (const re of STRIP_LEADING) {
    text = text.replace(re, "");
  }
  for (const re of STRIP_TRAILING) {
    text = text.replace(re, "");
  }
  for (const re of STRIP_INLINE) {
    text = text.replace(re, "");
  }

  return text
    .replace(/[ \t]+/g, " ")   // collapse horizontal whitespace
    .replace(/\n{3,}/g, "\n\n") // max 2 consecutive newlines
    .trim();
}

/**
 * Split a raw paragraph at embedded section headings so each heading starts
 * its own logical block. This is important because pdf-parse often runs a
 * numbered heading and the following body text into a single paragraph without
 * a blank-line separator.
 *
 * e.g. "contact info text\n2. PURPOSE & ELIGIBILITY\n2.1 Purpose\nBody text"
 * becomes two blocks:
 *   "contact info text"
 *   "2. PURPOSE & ELIGIBILITY\n2.1 Purpose\nBody text"
 */
function splitAtSectionHeaders(para: string): string[] {
  const parts: string[] = [];
  let last = 0;
  const re = new RegExp(SECTION_HEADER_LINE_RE.source, "gm");
  let m: RegExpExecArray | null;
  while ((m = re.exec(para)) !== null) {
    const matchStart = m.index + (m[0].startsWith("\n") ? 1 : 0);
    if (matchStart > last + 20) {
      // There is content before the header — split here
      parts.push(para.slice(last, matchStart).trim());
      last = matchStart;
    }
  }
  parts.push(para.slice(last).trim());
  return parts.filter((p) => p.length >= 20);
}

/**
 * Splits cleaned text into paragraph-aware chunks.
 *
 * Strategy:
 *   1. Split on double-newline boundaries, then additionally split each
 *      paragraph AT embedded section headings (pdf-parse often runs headings
 *      and body into the same paragraph block with only a single newline).
 *   2. Accumulate blocks until the chunk reaches `targetSize` chars.
 *   3. When flushing a chunk, carry the last `overlap` characters forward so
 *      the next chunk starts with context (avoids cutting mid-thought).
 *   4. Record the most-recent section heading as `sectionHint` metadata so
 *      it can be prepended to BM25 index text.
 *
 * Default target is 1400 chars — small enough for LLM context but large
 * enough that a full subsection (eligibility, budget rules, etc.) stays
 * together in one chunk.
 */
export function chunkDocument(
  text: string,
  targetSize = 1400,
  overlap = 0,
): TextChunk[] {
  const cleaned = cleanText(text);

  // Step 1: coarse split on double-newlines, then fine-split at section headers
  const blocks: string[] = [];
  for (const para of cleaned.split(/\n\n+/)) {
    const trimmed = para.trim();
    if (trimmed.length < 30) continue;
    for (const sub of splitAtSectionHeaders(trimmed)) {
      if (sub.length >= 30) blocks.push(sub);
    }
  }

  const chunks: TextChunk[] = [];
  let current = "";
  let sectionHint = "";
  let index = 0;

  // Check if a block IS a section heading (standalone, short)
  const isSectionHeader = (s: string) =>
    SECTION_HEADER_LINE_RE.test(s) && s.length < 120;

  const flush = (force = false) => {
    const trimmed = current.trim();
    if (trimmed.length < 80) return; // skip tiny fragments (header-only chunks)

    // A chunk that is ONLY the section header adds no retrievable information
    // beyond the sectionHint field — skip it to avoid BM25 over-scoring on
    // the exact header phrase.
    if (!force && isSectionHeader(trimmed) && trimmed.length < 120) return;

    chunks.push({ text: trimmed, index: index++, sectionHint });

    // Carry-forward overlap: last N chars of the current chunk.
    // When overlap=0 we must explicitly clear — `"str".slice(-0)` === "str"
    // in JavaScript (because -0 === 0), which would leave current unchanged.
    if (overlap > 0 && current.length > overlap) {
      current = current.slice(-overlap);
    } else {
      current = "";
    }
  };

  for (const block of blocks) {
    // Detect section heading — update hint and start a new chunk so that
    // the heading anchors the beginning of the next chunk rather than the end.
    if (isSectionHeader(block)) {
      // Flush previous content (not as a header-only chunk)
      if (current.trim().length > 80 && !isSectionHeader(current.trim())) {
        flush();
      } else {
        // discard tiny/header-only accumulated content
        current = "";
      }
      sectionHint = block.slice(0, 100).trim();
      current = block; // heading anchors the new chunk
      continue;
    }

    // Also scan for an embedded heading at the START of the block (a common
    // pattern after splitAtSectionHeaders splits mid-paragraph).
    const firstLine = block.split("\n")[0] ?? "";
    if (isSectionHeader(firstLine)) {
      flush();
      sectionHint = firstLine.slice(0, 100).trim();
    }

    if (current.length + block.length + 2 > targetSize && current.length > 0) {
      flush();
    }

    current = current ? current + "\n\n" + block : block;
  }

  flush(); // final chunk
  return chunks;
}
