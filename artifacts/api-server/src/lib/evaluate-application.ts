/**
 * evaluate-application.ts
 *
 * Rule-based grant application evaluation engine.
 * This is the single source of truth for all scoring and applicant-facing output.
 *
 * Call evaluateApplication(formData, grantId, grantTitle) from the score route.
 * It never calls OpenAI — it runs entirely on the submitted form data and the
 * hardcoded grant rules in local-grants.ts.
 *
 * WHERE THIS IS CALLED:
 *   artifacts/api-server/src/routes/applications.ts — POST /:id/score
 *
 * WHAT IT RETURNS:
 *   EvaluationResult — applicant-facing outputs plus internal scores (not shown to user)
 */

// ─── Types ────────────────────────────────────────────────────────────────────

export type EvaluationStatus =
  | "Nearly Ready to Submit"
  | "More Information Needed"
  | "Missing Required Documents"
  | "Needs Clarification"
  | "Possible Eligibility Issue";

export interface EvaluationResult {
  /** Applicant-facing status label */
  status: EvaluationStatus;
  /** Items that are clearly complete */
  looksComplete: string[];
  /** Required items that are absent */
  stillMissing: string[];
  /** Sections that need more detail or clarity */
  needsClarification: string[];
  /** Plain-language eligibility observations */
  eligibilityNotes: string[];
  /** Actionable next steps based on the weakest areas */
  recommendedNextSteps: string[];
  /** Internal scores — used only for logic, never shown to the applicant */
  _internal: {
    completionScore: number;
    eligibilityScore: number;
    clarityScore: number;
    purposeMatchScore: number;
  };
}

// ─── Grant-specific rule configurations ──────────────────────────────────────

interface GrantRules {
  /** Keywords relevant to this grant's purpose */
  keywords: string[];
  /** Which org types are clearly allowed */
  allowedOrgTypes: string[];
  /** Which org types are clearly NOT allowed */
  disallowedOrgTypes: string[];
  /** Plain phrases describing geographic requirement (lowercase for matching) */
  geoTerms: string[];
  /** Human-readable description of geography requirement */
  geoRequirement: string;
  /** Whether 501c3 is strictly required (vs. government/tribal being ok too) */
  requires501c3: boolean;
  /** Whether organization must be based in a specific city */
  requiresCityMatch?: string;
  /** Minimum years in operation (0 = no requirement) */
  minYears: number;
  /** Does this grant support ongoing operations (vs. project-based)? */
  isOperatingGrant: boolean;
  /** Grant purpose description for rule-based fit check */
  purposeDescription: string;
}

const GRANT_RULES: Record<string, GrantRules> = {
  "local-79607": {
    keywords: [
      "wildfire", "fire prevention", "fire resilience", "fire safety",
      "fuel", "fuel break", "fuel load", "fuel modification",
      "forest", "forest health", "wildland", "wildland-urban",
      "invasive species", "defensible space", "habitat restoration",
      "native habitat", "revegetation", "tribal cultural", "conservation",
      "angeles national forest", "san gabriel", "foothill", "foothills",
      "urban wildland", "hills", "drought", "stewardship",
    ],
    allowedOrgTypes: ["nonprofit", "government", "tribal", "university"],
    disallowedOrgTypes: ["individual", "forprofit"],
    geoTerms: [
      "los angeles", "eastern los angeles", "orange county",
      "san gabriel", "angeles national forest", "foothill", "foothills",
      "montebello", "puente", "chino", "coyote", "san jose hills",
      "san rafael", "urban wildland", "wildland",
    ],
    geoRequirement: "eastern Los Angeles County or western Orange County",
    requires501c3: false,
    minYears: 0,
    isOperatingGrant: false,
    purposeDescription:
      "wildfire prevention, fuel reduction, forest health, invasive species management, fire resilience",
  },

  "local-163071": {
    keywords: [
      "arts", "cultural", "arts organization", "arts programming",
      "creative", "cultural programming", "cultural vitality",
      "arts education", "performing arts", "visual arts",
      "music", "dance", "theater", "theatre", "gallery",
      "operations", "operating support", "general operations",
      "community arts", "arts services", "artists",
    ],
    allowedOrgTypes: ["nonprofit", "government", "tribal"],
    disallowedOrgTypes: ["individual", "forprofit"],
    geoTerms: ["california", "ca", "bay area", "los angeles", "san francisco", "san diego"],
    geoRequirement: "California (principal place of business in California)",
    requires501c3: false,
    minYears: 2,
    isOperatingGrant: true,
    purposeDescription:
      "general operations of an arts or cultural organization in California",
  },

  "local-sj-opg-2026": {
    keywords: [
      "arts", "cultural", "san josé", "san jose", "sj",
      "performing arts", "arts education", "arts organization",
      "arts programming", "cultural organization", "dance", "music",
      "theater", "theatre", "gallery", "arts outreach", "community arts",
      "arts literacy", "arts access", "city of san jose",
    ],
    allowedOrgTypes: ["nonprofit"],
    disallowedOrgTypes: ["individual", "forprofit", "government", "university", "tribal"],
    geoTerms: ["san josé", "san jose", "sj", "downtown san jose"],
    geoRequirement: "San José (legal, administrative and program HQ in San José)",
    requiresCityMatch: "san jos",
    requires501c3: true,
    minYears: 3,
    isOperatingGrant: true,
    purposeDescription:
      "operating support for San José arts and culture organizations with a mission focused on the arts",
  },
};

// Fallback rules for Grants.gov grants
const DEFAULT_RULES: GrantRules = {
  keywords: [],
  allowedOrgTypes: ["nonprofit", "government", "tribal", "university"],
  disallowedOrgTypes: ["individual"],
  geoTerms: [],
  geoRequirement: "",
  requires501c3: false,
  minYears: 0,
  isOperatingGrant: false,
  purposeDescription: "",
};

// ─── Text quality helpers ─────────────────────────────────────────────────────

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function hasNumbers(text: string): boolean {
  return /\d/.test(text);
}

function hasMeasurableLanguage(text: string): boolean {
  return /\b(will|percent|%|\d+|increase|decrease|reduce|achieve|target|goal|measure|track|report)\b/i.test(text);
}

function hasSpecificWhoWhatWhere(text: string): boolean {
  return /\b(who|whom|serve|organization|community|residents|children|youth|seniors|families|located|based in|provide|deliver)\b/i.test(text);
}

function hasBudgetDetail(text: string): boolean {
  return /\b(salary|salaries|personnel|supplies|equipment|indirect|overhead|rent|utilities|cost|expenses?|%|percent|budget|category|categories)\b/i.test(text);
}

/**
 * Scores a single text field for clarity.
 * Returns 0 (missing/vague), 10 (basic), or 20 (specific and clear).
 */
function clarityScore(text: string, type: "mission" | "summary" | "need" | "goals" | "budget"): number {
  if (!text || text.trim().length < 20 || wordCount(text) < 5) return 0;
  if (wordCount(text) < 15) return 5;

  let score = 10;

  switch (type) {
    case "mission":
      if (wordCount(text) >= 20 && hasSpecificWhoWhatWhere(text)) score = 20;
      break;
    case "summary":
      if (wordCount(text) >= 30 && hasSpecificWhoWhatWhere(text)) score = 15;
      if (wordCount(text) >= 50 && hasSpecificWhoWhatWhere(text) && hasNumbers(text)) score = 20;
      break;
    case "need":
      if (hasNumbers(text) && wordCount(text) >= 40) score = 15;
      if (hasNumbers(text) && wordCount(text) >= 80 && hasSpecificWhoWhatWhere(text)) score = 20;
      break;
    case "goals":
      if (hasMeasurableLanguage(text) && wordCount(text) >= 30) score = 15;
      if (hasMeasurableLanguage(text) && hasNumbers(text) && wordCount(text) >= 50) score = 20;
      break;
    case "budget":
      if (hasBudgetDetail(text) && wordCount(text) >= 20) score = 15;
      if (hasBudgetDetail(text) && hasNumbers(text) && wordCount(text) >= 40) score = 20;
      break;
  }

  return score;
}

// ─── Main evaluation function ─────────────────────────────────────────────────

/**
 * Evaluates a grant application and returns applicant-facing outputs.
 *
 * @param formData  - The applicant's form data object from the database
 * @param grantId   - The grant ID (e.g. "local-79607") used to load grant rules
 * @param grantTitle - Human-readable grant name for output messages
 */
export function evaluateApplication(
  formData: Record<string, unknown>,
  grantId: string,
  grantTitle: string,
): EvaluationResult {
  const rules = GRANT_RULES[grantId] ?? DEFAULT_RULES;

  const str = (key: string): string =>
    typeof formData[key] === "string" ? (formData[key] as string).trim() : "";
  const bool = (key: string): boolean => !!formData[key];

  const orgName = str("orgName");
  const orgType = str("orgType");
  const mission = str("mission");
  const projectSummary = str("projectSummary");
  const geographicFocus = str("geographicFocus");
  const needStatement = str("needStatement");
  const goals = str("goals");
  const methods = str("methods");
  const budgetOverview = str("budgetOverview");
  const orgBackground = str("orgBackground");
  const fundingNeeded = str("fundingNeeded");

  const hasIRS501c3 = bool("hasIRS501c3");
  const hasBoardOfDirectors = bool("hasBoardOfDirectors");
  const hasFinancials = bool("hasFinancials");
  const hasEvalPlan = bool("hasEvalPlan");

  // Concatenate all text fields for keyword searching
  const allText = [
    orgName, orgType, mission, projectSummary, geographicFocus,
    needStatement, goals, methods, budgetOverview, orgBackground,
  ].join(" ").toLowerCase();

  // ── A. Completion Score (60 pts: required items) ──────────────────────────

  const REQUIRED_ITEMS: Array<{ label: string; present: boolean }> = [
    { label: "Organization name",         present: orgName.length > 0 },
    { label: "Mission statement",         present: mission.length > 10 },
    { label: "Project summary",           present: projectSummary.length > 20 },
    { label: "Statement of need",         present: needStatement.length > 20 },
    { label: "Goals & objectives",        present: goals.length > 10 },
    { label: "Methods & activities",      present: methods.length > 10 },
    { label: "Budget narrative",          present: budgetOverview.length > 10 },
    { label: "IRS 501(c)(3) confirmation", present: hasIRS501c3 || ["government", "tribal"].includes(orgType) },
  ];

  const requiredCompleted = REQUIRED_ITEMS.filter(i => i.present).length;
  const requiredTotal = REQUIRED_ITEMS.length;
  const requiredScore = (requiredCompleted / requiredTotal) * 60;

  // ── B. Core fields score (25 pts) ─────────────────────────────────────────

  const CORE_FIELDS: Array<{ label: string; filled: boolean }> = [
    { label: "Organization name",   filled: orgName.length > 0 },
    { label: "Organization type",   filled: orgType.length > 0 },
    { label: "Mission statement",   filled: mission.length > 10 },
    { label: "Project summary",     filled: projectSummary.length > 20 },
    { label: "Geographic focus",    filled: geographicFocus.length > 0 },
  ];

  const coreCompleted = CORE_FIELDS.filter(f => f.filled).length;
  const coreScore = (coreCompleted / CORE_FIELDS.length) * 25;

  // ── C. Detail strength score (15 pts) ─────────────────────────────────────

  const DETAIL_FIELDS = [needStatement, goals, methods, budgetOverview];
  const filledDetails = DETAIL_FIELDS.filter(t => t.length > 50);
  const detailedDetails = DETAIL_FIELDS.filter(t => t.length > 150 && wordCount(t) > 20);

  let detailStrength = 0;
  if (filledDetails.length >= 4 && detailedDetails.length >= 3) {
    detailStrength = 15;
  } else if (filledDetails.length >= 2) {
    detailStrength = 7;
  }

  const completionScore = Math.min(100, Math.round(requiredScore + coreScore + detailStrength));

  // ── Eligibility Fit Score (100 pts) ───────────────────────────────────────

  // A. Applicant type fit (30 pts)
  let applicantTypePts = 15; // default: unclear
  if (orgType && rules.allowedOrgTypes.includes(orgType)) {
    applicantTypePts = 30;
  } else if (orgType && rules.disallowedOrgTypes.includes(orgType)) {
    applicantTypePts = 0;
  }

  // B. Geography fit (25 pts)
  const geoText = (geographicFocus + " " + allText).toLowerCase();
  let geoPts = 0;
  if (rules.geoTerms.length === 0) {
    geoPts = 25; // no geographic restriction
  } else {
    const geoMatch = rules.geoTerms.some(term => geoText.includes(term));
    geoPts = geoMatch ? 25 : 0;
  }

  // C. Nonprofit / fiscal sponsor fit (20 pts)
  let nonprofitPts = 10; // default: unclear
  if (hasIRS501c3) {
    nonprofitPts = 20;
  } else if (["government", "tribal"].includes(orgType) && !rules.requires501c3) {
    nonprofitPts = 20;
  } else if (orgType === "individual" || orgType === "forprofit") {
    nonprofitPts = 0;
  }

  // D. Years/history fit (25 pts)
  let yearsPts = 12; // default: unclear
  if (rules.minYears === 0) {
    yearsPts = 25;
  } else {
    const bgLength = orgBackground.length;
    if (bgLength > 100 && /\d{1,2}\s*year/i.test(orgBackground)) {
      const yearMatch = orgBackground.match(/(\d+)\s*year/i);
      const years = yearMatch ? parseInt(yearMatch[1], 10) : 0;
      if (years >= rules.minYears) {
        yearsPts = 25;
      } else if (years > 0 && years < rules.minYears) {
        yearsPts = 0;
      }
    } else if (bgLength > 50) {
      yearsPts = 12;
    } else {
      yearsPts = 0;
    }
  }

  const eligibilityScore = Math.min(100, Math.round(applicantTypePts + geoPts + nonprofitPts + yearsPts));

  // ── Clarity Score (100 pts: 5 sections × 20 pts each) ────────────────────

  const missClarity   = clarityScore(mission,        "mission");
  const summClarity   = clarityScore(projectSummary, "summary");
  const needClarity   = clarityScore(needStatement,  "need");
  const goalsClarity  = clarityScore(goals,          "goals");
  const budgetClarity = clarityScore(budgetOverview, "budget");

  const totalClarityScore = missClarity + summClarity + needClarity + goalsClarity + budgetClarity;

  // ── Purpose Match Score (100 pts) ────────────────────────────────────────

  // A. Keyword match (60 pts, capped)
  let keywordHits = 0;
  const checkedKeywords = rules.keywords.length > 0 ? rules.keywords : [];
  for (const kw of checkedKeywords) {
    if (allText.includes(kw.toLowerCase())) keywordHits++;
  }
  const keywordPts = checkedKeywords.length > 0
    ? Math.min(60, Math.round((keywordHits / checkedKeywords.length) * 60))
    : 40; // neutral for generic grants

  // B. Rule-based purpose fit (40 pts)
  let purposeFitPts = 20; // default: partial fit
  if (grantId === "local-79607") {
    const wildfireTerms = ["wildfire", "fire", "fuel", "forest", "wildland", "habitat"];
    const hasWildfire = wildfireTerms.some(t => allText.includes(t));
    purposeFitPts = hasWildfire ? 40 : (keywordHits > 2 ? 20 : 0);
  } else if (grantId === "local-163071") {
    const artsTerms = ["arts", "cultural", "creative", "music", "theater", "dance"];
    const hasArts = artsTerms.some(t => allText.includes(t));
    const isOps = rules.isOperatingGrant &&
      ["operations", "operating", "programming", "organizational"].some(t => allText.includes(t));
    purposeFitPts = hasArts && isOps ? 40 : hasArts ? 25 : 0;
  } else if (grantId === "local-sj-opg-2026") {
    const hasArts = ["arts", "cultural", "dance", "music", "theater"].some(t => allText.includes(t));
    const hasSJ = ["san jos", "san jose"].some(t => allText.includes(t));
    purposeFitPts = hasArts && hasSJ ? 40 : hasArts ? 15 : 0;
  }

  const purposeMatchScore = Math.min(100, keywordPts + purposeFitPts);

  // ─── Status mapping ───────────────────────────────────────────────────────

  const importantMissing = REQUIRED_ITEMS.filter(i => !i.present);

  let status: EvaluationStatus;

  if (importantMissing.length >= 2) {
    status = "Missing Required Documents";
  } else if (totalClarityScore < 45) {
    status = "Needs Clarification";
  } else if (eligibilityScore < 50) {
    status = "Possible Eligibility Issue";
  } else if (
    completionScore >= 80 &&
    eligibilityScore >= 70 &&
    totalClarityScore >= 65 &&
    purposeMatchScore >= 70
  ) {
    status = "Nearly Ready to Submit";
  } else {
    status = "More Information Needed";
  }

  // ─── Generate applicant-facing outputs ────────────────────────────────────

  // 1. looksComplete — items that clearly passed
  const looksComplete: string[] = [];
  if (orgName.length > 0)            looksComplete.push("Organization name provided");
  if (orgType.length > 0)            looksComplete.push(`Organization type identified as ${orgType}`);
  if (mission.length > 10)           looksComplete.push("Mission statement included");
  if (projectSummary.length > 20)    looksComplete.push("Project summary present");
  if (needStatement.length > 50)     looksComplete.push("Statement of need written");
  if (goals.length > 10)             looksComplete.push("Goals and objectives section filled in");
  if (methods.length > 10)           looksComplete.push("Methods and activities described");
  if (budgetOverview.length > 10)    looksComplete.push("Budget narrative provided");
  if (fundingNeeded.length > 0)      looksComplete.push("Funding amount requested entered");
  if (hasIRS501c3)                   looksComplete.push("IRS 501(c)(3) status confirmed");
  if (hasBoardOfDirectors)           looksComplete.push("Active board of directors confirmed");
  if (hasFinancials)                 looksComplete.push("Audited financial statements confirmed");
  if (hasEvalPlan)                   looksComplete.push("Formal evaluation plan confirmed");
  if (geographicFocus.length > 0)    looksComplete.push("Geographic focus specified");
  if (orgBackground.length > 50)     looksComplete.push("Organizational background provided");

  // 2. stillMissing — required items not provided
  const stillMissing: string[] = importantMissing.map(i => i.label);

  if (rules.requires501c3 && !hasIRS501c3) {
    if (!stillMissing.includes("IRS 501(c)(3) confirmation")) {
      stillMissing.push("IRS 501(c)(3) confirmation (required for this grant)");
    }
  }

  if (rules.geoTerms.length > 0 && geoPts === 0) {
    stillMissing.push(`Geographic focus matching the required region (${rules.geoRequirement})`);
  }

  // 3. needsClarification — weak clarity sections
  const needsClarification: string[] = [];
  if (mission.length > 0 && missClarity < 10)
    needsClarification.push("Mission statement — add more specific language about who you serve and what you do");
  if (projectSummary.length > 0 && summClarity < 10)
    needsClarification.push("Project summary — describe what you will do, for whom, and where in more detail");
  if (needStatement.length > 0 && needClarity < 10)
    needsClarification.push("Statement of need — add data or evidence to support the need you describe");
  if (goals.length > 0 && goalsClarity < 10)
    needsClarification.push("Goals & objectives — include measurable targets (numbers, timelines, percentages)");
  if (budgetOverview.length > 0 && budgetClarity < 10)
    needsClarification.push("Budget narrative — break down costs by category (personnel, supplies, overhead, etc.)");

  // 4. eligibilityNotes — plain-language based on eligibility checks
  const eligibilityNotes: string[] = [];

  // Applicant type
  if (applicantTypePts === 30) {
    eligibilityNotes.push(`Organization type (${orgType}) appears to meet the applicant eligibility requirements.`);
  } else if (applicantTypePts === 0 && orgType) {
    eligibilityNotes.push(`Organization type (${orgType}) may not meet eligibility — this grant is intended for ${rules.allowedOrgTypes.join(", ")} organizations.`);
  } else {
    eligibilityNotes.push("Organization type: may need confirmation — please verify your type is listed as eligible in the grant guidelines.");
  }

  // 501c3 / fiscal sponsor
  if (hasIRS501c3) {
    eligibilityNotes.push("Nonprofit status: appears to meet the 501(c)(3) requirement.");
  } else if (["government", "tribal"].includes(orgType) && !rules.requires501c3) {
    eligibilityNotes.push("Nonprofit status: government and tribal organizations are listed as eligible for this grant.");
  } else if (rules.requires501c3) {
    eligibilityNotes.push("Nonprofit status: this grant strictly requires a 501(c)(3) designation — may need confirmation that your organization qualifies.");
  } else {
    eligibilityNotes.push("Nonprofit status: may need confirmation — fiscal sponsorship may be an option if your organization is not yet a 501(c)(3).");
  }

  // Geography
  if (rules.geoTerms.length > 0) {
    if (geoPts === 25) {
      eligibilityNotes.push(`Geographic focus: appears to match the required region (${rules.geoRequirement}).`);
    } else {
      eligibilityNotes.push(`Geographic focus: may not meet the requirement — this grant requires projects in ${rules.geoRequirement}. Please confirm your project location.`);
    }
  }

  // Years of operation (only for grants with a minimum)
  if (rules.minYears > 0) {
    if (yearsPts === 25) {
      eligibilityNotes.push(`Operating history: appears to meet the minimum ${rules.minYears}-year history requirement.`);
    } else if (yearsPts === 0) {
      eligibilityNotes.push(`Operating history: may not meet the minimum ${rules.minYears}-year requirement — please provide more detail about your organization's history.`);
    } else {
      eligibilityNotes.push(`Operating history: minimum ${rules.minYears} years required — could not confirm from the information provided. Please detail your organization's years of continuous programming.`);
    }
  }

  // 5. recommendedNextSteps
  const recommendedNextSteps: string[] = [];

  if (stillMissing.length > 0) {
    recommendedNextSteps.push(`Complete the missing required items: ${stillMissing.slice(0, 3).join(", ")}${stillMissing.length > 3 ? ", and others" : ""}.`);
  }

  if (needsClarification.length > 0) {
    recommendedNextSteps.push(`Strengthen the following sections before submitting: ${needsClarification.slice(0, 2).map(s => s.split("—")[0].trim()).join(", ")}.`);
  }

  if (nonprofitPts < 20) {
    if (rules.requires501c3 && !hasIRS501c3) {
      recommendedNextSteps.push("Confirm your 501(c)(3) status and check the box in the Certifications section.");
    } else if (!hasIRS501c3) {
      recommendedNextSteps.push("If you do not have 501(c)(3) status, explore fiscal sponsorship options to remain eligible.");
    }
  }

  if (geoPts === 0 && rules.geoTerms.length > 0) {
    recommendedNextSteps.push(`Verify that your project or organization is located in the required region: ${rules.geoRequirement}.`);
  }

  if (rules.minYears > 0 && yearsPts < 25) {
    recommendedNextSteps.push(`In the Organizational Background section, clearly state how many years your organization has been operating and conducting arts/cultural programming.`);
  }

  if (status === "Nearly Ready to Submit") {
    recommendedNextSteps.push("Your application looks strong. Do a final review of all sections, then proceed to final submission.");
  } else if (status === "More Information Needed" && recommendedNextSteps.length === 0) {
    recommendedNextSteps.push("Add more detail to your weaker sections — especially goals, methods, and the budget narrative — before submitting.");
  }

  return {
    status,
    looksComplete,
    stillMissing,
    needsClarification,
    eligibilityNotes,
    recommendedNextSteps,
    _internal: {
      completionScore,
      eligibilityScore,
      clarityScore: totalClarityScore,
      purposeMatchScore,
    },
  };
}
