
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

// ── Text extraction ──────────────────────────────────────────────────────────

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

/**
 * Extract readable ASCII text from a PDF binary buffer.
 * PDFs embed text in content streams using BT/ET markers.
 */
function extractTextFromPdf(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let raw = "";
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b >= 32 && b < 127) raw += String.fromCharCode(b);
    else if (b === 10 || b === 13) raw += " ";
  }

  // Pull out strings inside parentheses from BT...ET content streams
  const lines: string[] = [];
  const btBlocks = raw.matchAll(/BT\s+([\s\S]*?)ET/g);
  for (const block of btBlocks) {
    const strings = block[1].matchAll(/\(([^)]{1,300})\)/g);
    for (const s of strings) {
      const cleaned = s[1].replace(/\\[nrt\\()]/g, " ").trim();
      if (cleaned.length > 2) lines.push(cleaned);
    }
  }

  if (lines.length > 0) return lines.join("\n");

  // Fallback: grab all parenthesised strings from the raw bytes
  const fallback: string[] = [];
  const all = raw.matchAll(/\(([^)]{2,200})\)/g);
  for (const m of all) {
    const cleaned = m[1].replace(/\\[nrt\\()]/g, " ").trim();
    if (cleaned.length > 2) fallback.push(cleaned);
  }
  return fallback.join("\n");
}

/**
 * Extract readable text from a DOCX (ZIP-based) ArrayBuffer.
 * Looks for the word/document.xml entry and strips XML tags.
 */
function extractTextFromDocx(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let raw = "";
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b >= 32 && b < 127) raw += String.fromCharCode(b);
    else if (b === 10 || b === 13) raw += " ";
  }

  // Isolate word/document.xml content
  const xmlMatch = raw.match(/word\/document\.xml([\s\S]{0,500000})/);
  const xmlContent = xmlMatch ? xmlMatch[1] : raw;

  // Extract text inside <w:t> elements
  const words: string[] = [];
  const wt = xmlContent.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g);
  for (const m of wt) {
    const text = m[1].trim();
    if (text) words.push(text);
  }

  if (words.length > 0) return words.join(" ");

  // Fallback: strip all XML tags
  return xmlContent.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

async function extractText(file: File): Promise<string> {
  const ext = file.name.split(".").pop()?.toLowerCase();

  if (ext === "txt") {
    return readFileAsText(file);
  }

  if (ext === "pdf") {
    const buffer = await readFileAsArrayBuffer(file);
    return extractTextFromPdf(buffer);
  }

  if (ext === "docx") {
    const buffer = await readFileAsArrayBuffer(file);
    return extractTextFromDocx(buffer);
  }

  // Unknown extension — try plain text as last resort
  return readFileAsText(file);
}

// ── Field parsing ─────────────────────────────────────────────────────────────

function extractAfterLabel(text: string, patterns: string[]): string | undefined {
  for (const pat of patterns) {
    const re = new RegExp(
      pat + "[:\\-\\s]*([^\\n]{3,200})",
      "i"
    );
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
    const re = new RegExp(pat, "i");
    if (re.test(text)) return true;
  }
  return undefined;
}

export function parseApplicationText(text: string): ParsedApplicationData {
  const result: ParsedApplicationData = {};

  // Organization Name
  result.orgName = extractAfterLabel(text, [
    "organization name",
    "org(?:anization)?(?:\\s+legal)? name",
    "applicant organization",
    "legal name of organization",
    "name of organization",
  ]);

  // Organization Type
  result.orgType = detectOrgType(text);

  // Mission
  result.mission = extractParagraphAfterLabel(text, [
    "mission statement",
    "organizational mission",
    "our mission",
    "mission",
  ]);

  // Project Title
  result.projectTitle = extractAfterLabel(text, [
    "project title",
    "project name",
    "program title",
    "name of project",
    "proposal title",
    "title of project",
    "title",
  ]);

  // Project Summary / Abstract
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

  // Target Population
  result.targetPopulation = extractAfterLabel(text, [
    "target population",
    "population served",
    "target audience",
    "beneficiaries",
    "who will be served",
    "people served",
  ]);

  // Geographic Focus
  result.geographicFocus = extractAfterLabel(text, [
    "geographic focus",
    "geographic area",
    "service area",
    "location",
    "geographic scope",
    "area served",
    "region",
  ]);

  // Funding Needed / Amount Requested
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
  // Fallback: pull a dollar figure if no label matched
  if (!result.fundingNeeded) {
    const dollarMatch = text.match(/\$[\d,]+(?:\.\d{2})?/);
    if (dollarMatch) result.fundingNeeded = dollarMatch[0];
  }

  // Prior Grant Experience
  result.priorGrantExperience = extractParagraphAfterLabel(text, [
    "prior grant experience",
    "previous grants",
    "grant history",
    "past grants",
    "prior funding",
  ]);

  // Boolean checklist items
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

  // Team Capacity
  result.teamCapacity = extractParagraphAfterLabel(text, [
    "team capacity",
    "organizational capacity",
    "staff capacity",
    "capacity",
    "key personnel",
    "project team",
  ]);

  // Remove undefined fields so callers can use Object.keys reliably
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

const TOTAL_TEXT_FIELDS = 9; // orgName, mission, projectTitle, projectSummary, targetPopulation, geographicFocus, fundingNeeded, priorGrantExperience, teamCapacity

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
    return {
      data,
      fieldsFound,
      status: "success",
      message: "Fields auto-filled from document",
    };
  }

  return {
    data,
    fieldsFound,
    status: "partial",
    message: `Some fields could not be detected (${fieldsFound} of ${TOTAL_TEXT_FIELDS + 5} filled).`,
  };
}
