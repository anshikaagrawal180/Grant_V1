/**
 * PDF loader: extracts text from the grant PDF files in attached_assets/
 * and seeds them into the vector store at server startup.
 *
 * The PDFs live at the workspace root two levels above the package directory
 * (workspace/attached_assets/). process.cwd() resolves to artifacts/api-server/
 * when the server is started by pnpm, so ../../attached_assets is correct.
 *
 * Text cleaning and paragraph-aware chunking are handled by the chunker module.
 * Embedding generation (Gemini text-embedding-004) is handled by the embedder.
 */

import path from "path";
import fs from "fs";
import pdfParse from "pdf-parse/lib/pdf-parse.js";
import { vectorStore } from "./rag/vector-store";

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

      if ((data.text ?? "").trim().length < 50) {
        console.warn(
          `[pdf-loader] Extracted text too short for ${entry.filename}, skipping`,
        );
        continue;
      }

      // vector-store handles cleaning + chunking + embedding internally
      await vectorStore.addDocument(entry.title, data.text, { id: entry.docId });
    } catch (err) {
      console.error(`[pdf-loader] Failed to parse ${entry.filename}:`, err);
    }
  }
}
