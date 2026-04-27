/**
 * PDF loader: extracts text from the grant PDF files in attached_assets/
 * and seeds them into the RAG store at server startup.
 *
 * The PDFs live at the workspace root two levels above the package directory
 * (workspace/attached_assets/). process.cwd() resolves to artifacts/api-server/
 * when the server is started by pnpm, so ../../attached_assets is correct.
 */

import path from "path";
import fs from "fs";
// Import the internal module directly to avoid the pdf-parse v1 bug where
// the package entrypoint unconditionally reads a test file at require() time.
import pdfParse from "pdf-parse/lib/pdf-parse.js";
import { ragStore } from "./rag/store";

// The bundle lands at dist/index.mjs inside artifacts/api-server/.
// process.cwd() is set to the package directory (artifacts/api-server/)
// by pnpm when running scripts, so two levels up reaches the workspace root.
const ASSETS_DIR = path.resolve(process.cwd(), "..", "..", "attached_assets");

interface PdfSeedEntry {
  filename: string;
  docId: string;
  title: string;
}

const PDF_ENTRIES: PdfSeedEntry[] = [
  {
    filename:
      "General_Operating_Support_-_California_Grants_Portal_1777158218408.pdf",
    docId: "pdf_general_operating_support",
    title: "General Operating Support — CA Arts Council (California Grants Portal)",
  },
  {
    filename:
      "Wildfire_Prevention_Grant_Program_-_California_Grants_Portal_1777158218408.pdf",
    docId: "pdf_wildfire_prevention",
    title:
      "Wildfire Prevention Grant Program — San Gabriel & Lower LA Rivers Conservancy (RMC)",
  },
  {
    filename: "festival-cover2018_1777158218408.pdf",
    docId: "pdf_sj_operating_grant",
    title:
      "San José Office of Cultural Affairs — Operating Grant (OpG) Guidelines 2026-2027",
  },
];

export async function loadPdfDocuments(): Promise<void> {
  for (const entry of PDF_ENTRIES) {
    const filePath = path.join(ASSETS_DIR, entry.filename);

    if (!fs.existsSync(filePath)) {
      console.warn(`[pdf-loader] PDF not found, skipping: ${filePath}`);
      continue;
    }

    try {
      const buffer = fs.readFileSync(filePath);
      const data = await pdfParse(buffer);
      const text = data.text.replace(/\r\n/g, "\n").replace(/[ \t]{2,}/g, " ").trim();

      if (text.length < 50) {
        console.warn(
          `[pdf-loader] Extracted text too short for ${entry.filename}, skipping`,
        );
        continue;
      }

      ragStore.addDocument(entry.title, text, { id: entry.docId });
      console.log(
        `[pdf-loader] Loaded "${entry.title}" — ${data.numpages} pages, ${text.length} chars`,
      );
    } catch (err) {
      console.error(`[pdf-loader] Failed to parse ${entry.filename}:`, err);
    }
  }
}
