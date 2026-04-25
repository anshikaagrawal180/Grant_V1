import * as pdfjsLib from "pdfjs-dist";
import mammoth from "mammoth";

// Configure the PDF.js worker — use import.meta.url so Vite resolves it
// relative to the deployed base path automatically.
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.mjs",
  import.meta.url
).href;

export interface ParsedApplicationData {
  orgName?: string;
  orgType?: string;
  mission?: string;
  projectTitle?: string;
  projectSummary?: string;
  targetPopulation?: string;
  geographicFocus?: string;
  fundingNeeded?: string;
  priorGrantExperience?: string;
  hasIRS501c3?: boolean;
  hasBoardOfDirectors?: boolean;
  hasFinancials?: boolean;
  hasEvalPlan?: boolean;
  teamCapacity?: string;
}

// ── Text extraction ───────────────────────────────────────────────────────────

async function extractFromPdf(buffer: ArrayBuffer): Promise<string> {
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;
  const parts: string[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items
      .map((item: any) => ("str" in item ? item.str : ""))
      .join(" ");
    parts.push(pageText);
  }
  return parts.join("\n");
}

async function extractFromDocx(buffer: ArrayBuffer): Promise<string> {
  const result = await mammoth.extractRawText({ arrayBuffer: buffer });
  return result.value;
}

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.readAsText(file);
  });
}

function readFileAsArrayBuffer(file: File): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.readAsArrayBuffer(file);
  });
}

async function extractText(file: File): Promise<string> {
  const ext = file.name.split(".").pop()?.toLowerCase();

  if (ext === "pdf") {
    const buf = await readFileAsArrayBuffer(file);
    return extractFromPdf(buf);
  }

  if (ext === "docx") {
    const buf = await readFileAsArrayBuffer(file);
    return extractFromDocx(buf);
  }

  // TXT or any other extension — read as plain text
  return readFileAsText(file);
}

// ── Field parsing ─────────────────────────────────────────────────────────────

function extractAfterLabel(text: string, patterns: string[]): string | undefined {
  for (const pat of patterns) {
    const re = new RegExp(pat + "[:\\-\\s]*([^\\n]{3,200})", "i");
    const m = text.match(re);
    if (m) {
      const value = m[1].trim().replace(/\s+/g, " ");
      if (value.length >= 3) return value;
    }
  }
  return undefined;
}

function extractParagraphAfterLabel(text: string, patterns: string[]): string | undefined {
  for (const pat of patterns) {
    const re = new RegExp(
      pat + "[:\\-\\s]*([\\s\\S]{10,1000}?)(?=\\n\\s*\\n|\\n[A-Z][a-z]|$)",
      "i"
    );
    const m = text.match(re);
    if (m) {
      const value = m[1].trim().replace(/\s+/g, " ");
      if (value.length >= 10) return value.slice(0, 600);
    }
  }
  return undefined;
}

function detectOrgType(text: string): string | undefined {
  const lower = text.toLowerCase();
  if (/nonprofit|non-profit|501[\s(]c[\s)]3/.test(lower)) return "nonprofit";
  if (/university|college|higher ed|academic institution/.test(lower)) return "university";
  if (/tribal government|tribe|native american government/.test(lower)) return "tribal";
  if (/state government|local government|city of|county of/.test(lower)) return "government";
  if (/for-profit|for profit|corporation|llc|inc\./.test(lower)) return "for-profit";
  if (/individual applicant|individual researcher/.test(lower)) return "individual";
  return undefined;
}

function detectBoolean(text: string, patterns: string[]): boolean | undefined {
  for (const pat of patterns) {
    if (new RegExp(pat, "i").test(text)) return true;
  }
  return undefined;
}

export function parseApplicationText(text: string): ParsedApplicationData {
  const result: ParsedApplicationData = {};

  result.orgName = extractAfterLabel(text, [
    "organization name",
    "org(?:anization)?(?:\\s+legal)? name",
    "applicant organization",
    "legal name of organization",
    "name of organization",
  ]);

  result.orgType = detectOrgType(text);

  result.mission = extractParagraphAfterLabel(text, [
    "mission statement",
    "organizational mission",
    "our mission",
    "mission",
  ]);

  result.projectTitle = extractAfterLabel(text, [
    "project title",
    "project name",
    "program title",
    "name of project",
    "proposal title",
    "title of project",
    "title",
  ]);

  result.projectSummary = extractParagraphAfterLabel(text, [
    "project summary",
    "project description",
    "program summary",
    "executive summary",
    "abstract",
    "project abstract",
    "project overview",
    "overview",
    "description of project",
  ]);

  result.targetPopulation = extractAfterLabel(text, [
    "target population",
    "population served",
    "target audience",
    "beneficiaries",
    "who will be served",
    "people served",
  ]);

  result.geographicFocus = extractAfterLabel(text, [
    "geographic focus",
    "geographic area",
    "service area",
    "location",
    "geographic scope",
    "area served",
    "region",
  ]);

  result.fundingNeeded = extractAfterLabel(text, [
    "amount requested",
    "funding requested",
    "total amount requested",
    "funds requested",
    "grant amount",
    "funding needed",
    "total funding",
    "budget request",
    "requested amount",
  ]);
  if (!result.fundingNeeded) {
    const m = text.match(/\$[\d,]+(?:\.\d{2})?/);
    if (m) result.fundingNeeded = m[0];
  }

  result.priorGrantExperience = extractParagraphAfterLabel(text, [
    "prior grant experience",
    "previous grants",
    "grant history",
    "past grants",
    "prior funding",
  ]);

  if (detectBoolean(text, ["501\\(c\\)\\(?3\\)?", "501c3", "irs tax.?exempt"])) {
    result.hasIRS501c3 = true;
  }
  if (detectBoolean(text, ["board of directors", "governing board", "active board"])) {
    result.hasBoardOfDirectors = true;
  }
  if (detectBoolean(text, ["audited financial", "financial statement", "audit report", "annual audit"])) {
    result.hasFinancials = true;
  }
  if (detectBoolean(text, ["evaluation plan", "program evaluation", "monitoring and evaluation", "m&e plan"])) {
    result.hasEvalPlan = true;
  }

  result.teamCapacity = extractParagraphAfterLabel(text, [
    "team capacity",
    "organizational capacity",
    "staff capacity",
    "capacity",
    "key personnel",
    "project team",
  ]);

  return Object.fromEntries(
    Object.entries(result).filter(([, v]) => v !== undefined && v !== "")
  ) as ParsedApplicationData;
}

// ── Public API ────────────────────────────────────────────────────────────────

export type UploadStatus = "idle" | "reading" | "success" | "partial" | "error";

export interface ParseResult {
  data: ParsedApplicationData;
  fieldsFound: number;
  status: UploadStatus;
  message: string;
}

const TOTAL_FIELDS = 14;

export async function parseApplicationFile(file: File): Promise<ParseResult> {
  const text = await extractText(file);

  if (!text || text.trim().length < 20) {
    return {
      data: {},
      fieldsFound: 0,
      status: "error",
      message: "Could not read any text from the uploaded file.",
    };
  }

  const data = parseApplicationText(text);
  const fieldsFound = Object.keys(data).length;

  if (fieldsFound === 0) {
    return {
      data,
      fieldsFound,
      status: "error",
      message: "No recognizable fields were detected in the document.",
    };
  }

  const requiredFields = ["orgName", "projectTitle", "projectSummary"] as const;
  const coreFound = requiredFields.filter((f) => !!data[f]).length;

  if (coreFound === requiredFields.length) {
    return { data, fieldsFound, status: "success", message: "Fields auto-filled from document" };
  }

  return {
    data,
    fieldsFound,
    status: "partial",
    message: `Some fields could not be detected (${fieldsFound} of ${TOTAL_FIELDS} filled).`,
  };
}
