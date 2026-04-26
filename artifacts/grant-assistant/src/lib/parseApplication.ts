// ── Types ─────────────────────────────────────────────────────────────────────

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

export type ParseStatus = "idle" | "reading" | "success" | "partial" | "error";

// Keep UploadStatus as an alias so existing callers don't need to change.
export type UploadStatus = ParseStatus;

export interface ParseResult {
  data: ParsedApplicationData;
  fieldsFound: number;
  status: ParseStatus;
  message: string;
}

// ── Text extraction ───────────────────────────────────────────────────────────

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.readAsText(file);
  });
}

/**
 * Extract plain text from a file.
 *
 * Currently supports: .txt and any other plain-text format.
 *
 * To add PDF support: import pdfjs-dist here and handle ext === "pdf".
 * To add DOCX support: import mammoth here and handle ext === "docx".
 */
async function extractTextFromFile(file: File): Promise<string> {
  const ext = file.name.split(".").pop()?.toLowerCase();

  // PDF — not yet implemented; fail gracefully so the form stays usable.
  if (ext === "pdf") {
    throw new Error(
      "PDF upload is not yet supported. Save your document as a .txt file or paste the text below."
    );
  }

  // DOCX — not yet implemented; fail gracefully so the form stays usable.
  if (ext === "docx") {
    throw new Error(
      "Word (.docx) upload is not yet supported. Save your document as a .txt file or paste the text below."
    );
  }

  // TXT and any other readable text format.
  return readFileAsText(file);
}

// ── Field mapping ─────────────────────────────────────────────────────────────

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

/**
 * Map raw text to application fields using regex heuristics.
 * This is the core parsing function — source of truth for field extraction.
 */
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

// ── Result builder ────────────────────────────────────────────────────────────

const TOTAL_FIELDS = 14;

function buildParseResult(data: ParsedApplicationData): ParseResult {
  const fieldsFound = Object.keys(data).length;

  if (fieldsFound === 0) {
    return {
      data,
      fieldsFound,
      status: "error",
      message: "No recognizable fields were found in the text.",
    };
  }

  const coreFields = ["orgName", "projectTitle", "projectSummary"] as const;
  const coreFound = coreFields.filter((f) => !!data[f]).length;

  if (coreFound === coreFields.length) {
    return {
      data,
      fieldsFound,
      status: "success",
      message: "Fields auto-filled from your application",
    };
  }

  return {
    data,
    fieldsFound,
    status: "partial",
    message: `Partially filled (${fieldsFound} of ${TOTAL_FIELDS} fields detected).`,
  };
}

// ── Public API ────────────────────────────────────────────────────────────────

/** Parse a TXT file uploaded by the user. */
export async function parseApplicationFile(file: File): Promise<ParseResult> {
  const text = await extractTextFromFile(file);

  if (!text || text.trim().length < 20) {
    return {
      data: {},
      fieldsFound: 0,
      status: "error",
      message: "The file appears to be empty or contains no readable text.",
    };
  }

  return buildParseResult(parseApplicationText(text));
}

/** Parse text pasted directly by the user. */
export function parseApplicationPastedText(text: string): ParseResult {
  if (!text || text.trim().length < 20) {
    return {
      data: {},
      fieldsFound: 0,
      status: "error",
      message: "Please paste at least a few lines of your application text.",
    };
  }

  return buildParseResult(parseApplicationText(text));
}
