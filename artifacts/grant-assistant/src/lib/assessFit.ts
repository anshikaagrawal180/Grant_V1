/**
 * Local grant-fit scoring engine.
 *
 * No network calls — runs entirely in the browser.
 * Called by the "Analyze My Fit" button in assess.tsx.
 */

// ─── Types ────────────────────────────────────────────────────────────────────

export interface AssessmentDimension {
  label: string;
  score: number;
  explanation: string;
}

export interface AssessmentWarning {
  severity: "critical" | "warning" | "info";
  message: string;
}

export interface AssessmentResult {
  overallScore: number;
  fitLabel: string;
  summary: string;
  status: string;
  dimensions: AssessmentDimension[];
  strengths: string[];
  weaknesses: string[];
  warnings: AssessmentWarning[];
  recommendations: string[];
  checklist: string[];
}

export interface ProfileInput {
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

export interface GrantContext {
  title?: string;
  agency?: string;
  description?: string;
}

// ─── Internal helpers ─────────────────────────────────────────────────────────

/** Points assigned to a single text field based on its specificity. */
function clarityPoints(text: string | undefined): number {
  if (!text || text.trim().length === 0) return 0;
  if (text.trim().length < 15) return 10;   // very short / vague
  return 25;                                  // reasonably specific
}

function isFilled(val: string | undefined): boolean {
  return !!val && val.trim().length > 0;
}

// ─── Score A: Completion (0–100) ──────────────────────────────────────────────

function scoreCompletion(p: ProfileInput): number {
  const coreFields = [
    p.orgName, p.orgType, p.mission,
    p.projectTitle, p.projectSummary,
    p.targetPopulation, p.geographicFocus,
  ];
  const filledCore = coreFields.filter(isFilled).length;
  const coreScore = (filledCore / coreFields.length) * 60;

  const readinessItems = [
    p.hasIRS501c3, p.hasBoardOfDirectors, p.hasFinancials, p.hasEvalPlan,
  ];
  const checkedCount = readinessItems.filter(Boolean).length;
  const readinessScore = (checkedCount / readinessItems.length) * 40;

  return Math.round(coreScore + readinessScore);
}

// ─── Score B: Clarity (0–100) ─────────────────────────────────────────────────

function scoreClarity(p: ProfileInput): number {
  const raw =
    clarityPoints(p.mission) +
    clarityPoints(p.projectSummary) +
    clarityPoints(p.targetPopulation) +
    clarityPoints(p.geographicFocus);
  return Math.min(100, raw);
}

// ─── Score C: Eligibility Fit (0–100) ────────────────────────────────────────

const RECOGNIZED_ORG_TYPES = ["nonprofit", "university", "tribal", "government"];

function scoreEligibility(p: ProfileInput): number {
  let score = 0;

  // Recognized org type → 30 pts
  if (p.orgType && RECOGNIZED_ORG_TYPES.includes(p.orgType)) score += 30;

  // Geographic focus provided → 25 pts
  if (isFilled(p.geographicFocus)) score += 25;

  // Mission or summary present → 25 pts
  if (isFilled(p.mission) || isFilled(p.projectSummary)) score += 25;

  // Any readiness indicator checked → 20 pts
  if (p.hasIRS501c3 || p.hasBoardOfDirectors || p.hasEvalPlan) score += 20;

  return Math.min(100, score);
}

// ─── Score D: Purpose Match (0–100) ──────────────────────────────────────────

const KEYWORD_SETS: Record<string, string[]> = {
  arts:      ["arts", "culture", "workshop", "exhibition", "artist", "creative", "community"],
  wildfire:  ["wildfire", "fire prevention", "forest", "resilience", "vegetation", "fire safe"],
  education: ["education", "school", "student", "learning", "curriculum", "classroom", "literacy"],
  health:    ["health", "medical", "clinic", "patient", "wellness", "mental health", "substance"],
  housing:   ["housing", "shelter", "homeless", "affordable housing", "rental"],
};

function detectGrantDomain(grantText: string): string | null {
  for (const [domain, kws] of Object.entries(KEYWORD_SETS)) {
    if (kws.some(kw => grantText.includes(kw))) return domain;
  }
  return null;
}

function scorePurposeMatch(p: ProfileInput, grant?: GrantContext): number {
  const applicantText = `${p.mission ?? ""} ${p.projectSummary ?? ""}`.toLowerCase();
  const grantText = `${grant?.title ?? ""} ${grant?.description ?? ""} ${grant?.agency ?? ""}`.toLowerCase();

  const hasContent = applicantText.trim().length > 20;
  if (!hasContent) return 10;

  const domain = detectGrantDomain(grantText);

  if (domain) {
    // Specific grant domain detected — measure keyword overlap
    const kws = KEYWORD_SETS[domain];
    const hits = kws.filter(kw => applicantText.includes(kw)).length;
    const ratio = hits / kws.length;
    if (ratio >= 0.5) return Math.min(100, Math.round(80 + ratio * 20));
    if (ratio >= 0.2) return Math.round(50 + ratio * 100);
    return 35; // content present but no domain keyword matches
  }

  // No specific domain — check generic keyword coverage
  const allKws = Object.values(KEYWORD_SETS).flat();
  const hits = allKws.filter(kw => applicantText.includes(kw)).length;
  if (hits >= 3) return 70;
  if (hits >= 1) return 50;
  return 40; // has content but no specific keywords
}

// ─── Build human-readable outputs ────────────────────────────────────────────

function buildStatus(
  completion: number, clarity: number, eligibility: number, purposeMatch: number,
  p: ProfileInput,
): string {
  const criticalMissing = [p.orgName, p.orgType, p.projectTitle, p.projectSummary]
    .filter(f => !isFilled(f)).length;

  if (criticalMissing >= 2)     return "Missing Required Information";
  if (clarity < 40)             return "Needs Clarification";
  if (eligibility < 50)         return "Possible Eligibility Issue";
  if (completion >= 75 && clarity >= 60 && eligibility >= 60 && purposeMatch >= 60)
                                 return "Nearly Ready to Submit";
  return "More Information Needed";
}

function buildStrengths(p: ProfileInput): string[] {
  const list: string[] = [];
  if (isFilled(p.orgName))        list.push(`Organization identified: ${p.orgName}`);
  if (isFilled(p.orgType))        list.push(`Organization type specified: ${p.orgType}`);
  if (isFilled(p.mission) && p.mission!.trim().length > 15)
                                  list.push("Mission statement provided");
  if (isFilled(p.projectTitle))   list.push(`Project titled: "${p.projectTitle}"`);
  if (isFilled(p.projectSummary) && p.projectSummary!.trim().length > 20)
                                  list.push("Project summary present");
  if (isFilled(p.targetPopulation))
                                  list.push(`Target population defined: ${p.targetPopulation}`);
  if (isFilled(p.geographicFocus))
                                  list.push(`Geographic focus specified: ${p.geographicFocus}`);
  if (p.hasIRS501c3)              list.push("501(c)(3) status confirmed");
  if (p.hasBoardOfDirectors)      list.push("Active board of directors in place");
  if (p.hasFinancials)            list.push("Audited financials available");
  if (p.hasEvalPlan)              list.push("Evaluation plan exists");

  return list.length > 0
    ? list
    : ["Profile submitted — complete more fields to identify specific strengths."];
}

function buildWeaknesses(p: ProfileInput): string[] {
  const list: string[] = [];
  if (!isFilled(p.orgName))       list.push("Organization name is missing");
  if (!isFilled(p.orgType))       list.push("Organization type not selected");
  if (!p.mission || p.mission.trim().length < 10)
                                  list.push("Mission statement is missing or too brief");
  if (!isFilled(p.projectTitle))  list.push("Project title is missing");
  if (!p.projectSummary || p.projectSummary.trim().length < 20)
                                  list.push("Project summary is missing or too vague");
  if (!isFilled(p.targetPopulation))
                                  list.push("Target population not identified");
  if (!isFilled(p.geographicFocus))
                                  list.push("Geographic focus not specified");
  if (!p.hasIRS501c3 && !p.hasBoardOfDirectors)
                                  list.push("No readiness indicators checked — review eligibility requirements");

  return list.length > 0 ? list : ["No major gaps identified at this time."];
}

function buildWarnings(p: ProfileInput): AssessmentWarning[] {
  const list: AssessmentWarning[] = [];

  if (p.orgType === "individual") {
    list.push({
      severity: "warning",
      message: "Many grants require a nonprofit or institutional applicant. Verify eligibility for individual applicants.",
    });
  }
  if (p.orgType === "nonprofit" && !p.hasIRS501c3) {
    list.push({
      severity: "info",
      message: "Nonprofit type selected but 501(c)(3) not confirmed. Most institutional grants require this status.",
    });
  }
  const fundingNum = parseInt((p.fundingNeeded ?? "").replace(/\D/g, ""), 10);
  if (!isNaN(fundingNum) && fundingNum > 500_000) {
    list.push({
      severity: "info",
      message: "Funding amount appears high. Verify the grant's maximum award limit before applying.",
    });
  }

  return list;
}

function buildRecommendations(
  completion: number, clarity: number, eligibility: number, purposeMatch: number,
  p: ProfileInput,
): string[] {
  const recs: string[] = [];

  if (completion < 60)
    recs.push("Fill in all core fields — especially mission, project summary, target population, and geographic focus.");
  if (clarity < 50)
    recs.push("Expand your project summary with specific details about what you will do, for whom, and what outcomes you expect.");
  if (eligibility < 50)
    recs.push("Review the eligibility requirements for this grant and confirm your organization type qualifies.");
  if (purposeMatch < 50)
    recs.push("Align your mission and project description more closely with the grant's stated focus areas.");
  if (!p.hasEvalPlan)
    recs.push("Develop an evaluation plan — funders want to know how you will measure success.");
  if (!p.hasFinancials)
    recs.push("Prepare or obtain audited financial statements; many grants require them.");
  if (recs.length === 0)
    recs.push("Your profile looks strong. Begin your full application to add detailed section narratives.");

  return recs;
}

function buildChecklist(p: ProfileInput): string[] {
  const list: string[] = [];
  if (!p.hasIRS501c3)        list.push("Confirm 501(c)(3) tax-exempt status and have determination letter ready");
  if (!p.hasBoardOfDirectors)list.push("Prepare a board of directors roster");
  if (!p.hasFinancials)      list.push("Obtain most recent audited financial statements");
  if (!p.hasEvalPlan)        list.push("Draft a brief evaluation / measurement plan for the project");
  list.push("Review the full grant requirements on Grants.gov");
  list.push("Identify any letters of support or partnership agreements needed");
  return list;
}

function buildSummary(status: string): string {
  switch (status) {
    case "Nearly Ready to Submit":
      return "Your profile is strong across most areas. Address the remaining gaps before starting your full application.";
    case "Missing Required Information":
      return "Several key fields are incomplete. Fill in the missing information to receive a more accurate assessment.";
    case "Needs Clarification":
      return "Your profile has some information, but key sections need more detail to give reviewers a clear picture of your project.";
    case "Possible Eligibility Issue":
      return "There may be eligibility concerns based on your profile. Review the grant requirements carefully before investing time in a full application.";
    default:
      return "Your profile is partially complete. Strengthening the weaker areas will improve your chances significantly.";
  }
}

// ─── Main export: runLocalAssessment ────────────────────────────────────────
/**
 * Run the local fit assessment.
 * Called by the "Analyze My Fit" button click handler in assess.tsx.
 *
 * @param profile - Values from the Applicant Profile form
 * @param grant   - Optional grant context used for purpose-match scoring
 */
export function runLocalAssessment(
  profile: ProfileInput,
  grant?: GrantContext,
): AssessmentResult {
  try {
    // ── Calculate the four internal scores ──────────────────────────────
    const completionScore   = scoreCompletion(profile);
    const clarityScore      = scoreClarity(profile);
    const eligibilityScore  = scoreEligibility(profile);
    const purposeMatchScore = scorePurposeMatch(profile, grant);

    const overallScore = Math.round(
      (completionScore + clarityScore + eligibilityScore + purposeMatchScore) / 4,
    );

    // ── Convert to applicant-facing outputs ─────────────────────────────
    const status = buildStatus(completionScore, clarityScore, eligibilityScore, purposeMatchScore, profile);

    const fitLabel =
      overallScore >= 80 ? "Strong Fit" :
      overallScore >= 65 ? "Good Fit"   :
      overallScore >= 50 ? "Partial Fit":
                           "Needs Work";

    const filledCoreCount = [
      profile.orgName, profile.orgType, profile.mission,
      profile.projectTitle, profile.projectSummary,
      profile.targetPopulation, profile.geographicFocus,
    ].filter(isFilled).length;

    const checkedReadinessCount = [
      profile.hasIRS501c3, profile.hasBoardOfDirectors,
      profile.hasFinancials, profile.hasEvalPlan,
    ].filter(Boolean).length;

    const dimensions: AssessmentDimension[] = [
      {
        label: "Application Completeness",
        score: completionScore,
        explanation: `${filledCoreCount} of 7 core fields filled; ${checkedReadinessCount} of 4 readiness items checked.`,
      },
      {
        label: "Description Clarity",
        score: clarityScore,
        explanation:
          "Based on how specific and detailed your mission, project summary, target population, and geographic focus are.",
      },
      {
        label: "Eligibility Fit",
        score: eligibilityScore,
        explanation:
          "Based on organization type, geographic coverage, mission alignment, and readiness indicators.",
      },
      {
        label: "Purpose Match",
        score: purposeMatchScore,
        explanation:
          "How well your mission and project description align with the grant's stated focus areas.",
      },
    ];

    return {
      overallScore,
      fitLabel,
      summary:         buildSummary(status),
      status,
      dimensions,
      strengths:       buildStrengths(profile),
      weaknesses:      buildWeaknesses(profile),
      warnings:        buildWarnings(profile),
      recommendations: buildRecommendations(completionScore, clarityScore, eligibilityScore, purposeMatchScore, profile),
      checklist:       buildChecklist(profile),
    };
  } catch {
    // Graceful fallback — button should never crash the page
    return {
      overallScore: 0,
      fitLabel:    "Assessment Error",
      summary:     "An unexpected error occurred while analyzing your profile. Please review your entries and try again.",
      status:      "Error",
      dimensions:  [],
      strengths:   [],
      weaknesses:  [],
      warnings:    [{ severity: "critical", message: "Could not complete the assessment. Please try again." }],
      recommendations: ["Review all form fields and click Analyze My Fit again."],
      checklist:   [],
    };
  }
}
