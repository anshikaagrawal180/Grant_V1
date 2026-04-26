/**
 * Grants.gov live proxy + AI assessment routes
 *
 * Proxies:
 *   POST /api/grants-gov/search        → Grants.gov search API
 *   GET  /api/grants-gov/opportunity/:oppId → Grants.gov detail API
 *
 * AI tools (powered by OpenAI via Replit AI Integrations):
 *   POST /api/grants-gov/assess        → Fit assessment report
 *   POST /api/grants-gov/draft         → Draft a grant section
 */

import { Router } from "express";
import {
  SearchGrantsGovBody,
  AssessGrantFitBody,
  DraftGrantSectionBody,
} from "@workspace/api-zod";
import { openai } from "../lib/openai-client";
import { listLocalGrants, getLocalGrant, isLocalGrantId } from "../lib/local-grants";

const router: Router = Router();

const GRANTS_GOV_SEARCH = "https://apply07.grants.gov/grantsws/rest/opportunities/search/";
const GRANTS_GOV_DETAIL = "https://apply07.grants.gov/grantsws/rest/opportunity/details";

// ─── Local (hardcoded) grants ──────────────────────────────────────────────

router.get("/local", (_req, res) => {
  res.json(listLocalGrants());
});

// ─── Search ────────────────────────────────────────────────────────────────

router.post("/search", async (req, res) => {
  const parsed = SearchGrantsGovBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid search params" });
    return;
  }

  const params = parsed.data;
  // Build the payload Grants.gov expects
  const payload = {
    rows: params.rows ?? 20,
    oppStatuses: params.oppStatuses ?? "posted",
    startRecordNum: params.startRecordNum ?? 0,
    keyword: params.keyword ?? "",
    keywordEncoded: true,
    eligibilities: params.eligibilities ?? "",
    fundingCategories: params.fundingCategories ?? "",
    fundingInstruments: params.fundingInstruments ?? "",
    agencies: params.agencies ?? "",
    sortBy: params.sortBy ?? "",
    searchOnly: false,
    oppNum: "",
    cfda: "",
  };

  try {
    const upstream = await fetch(GRANTS_GOV_SEARCH, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });

    if (!upstream.ok) {
      req.log.error({ status: upstream.status }, "Grants.gov search upstream error");
      res.status(500).json({ error: "Grants.gov search returned an error" });
      return;
    }

    const data = await upstream.json() as Record<string, unknown>;

    // Normalize the oppHits so ids are strings (Grants.gov returns numbers)
    const hits = (data["oppHits"] as Record<string, unknown>[] | undefined) ?? [];
    const normalized = hits.map((h) => ({
      ...h,
      id: String(h["id"]),
    }));

    res.json({
      hitCount: data["hitCount"] ?? 0,
      startRecord: data["startRecord"] ?? 0,
      oppHits: normalized,
      oppStatusOptions: data["oppStatusOptions"] ?? [],
    });
  } catch (err) {
    req.log.error({ err }, "Grants.gov search failed");
    res.status(500).json({ error: "Failed to reach Grants.gov" });
  }
});

// ─── Detail ─────────────────────────────────────────────────────────────────

router.get("/opportunity/:oppId", async (req, res) => {
  const { oppId } = req.params;
  if (!oppId) {
    res.status(400).json({ error: "Invalid oppId" });
    return;
  }

  // Serve hardcoded local grants without hitting Grants.gov
  if (isLocalGrantId(oppId)) {
    res.json(getLocalGrant(oppId));
    return;
  }

  if (!/^\d+$/.test(oppId)) {
    res.status(400).json({ error: "Invalid oppId" });
    return;
  }

  try {
    // The Grants.gov detail endpoint requires form-encoded POST
    const upstream = await fetch(GRANTS_GOV_DETAIL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `oppId=${oppId}`,
      signal: AbortSignal.timeout(15000),
    });

    if (!upstream.ok) {
      const status = upstream.status;
      req.log.error({ status }, "Grants.gov detail upstream error");
      res.status(status === 404 ? 404 : 500).json({ error: "Opportunity not found" });
      return;
    }

    const raw = await upstream.json() as Record<string, unknown>;

    const synopsisRaw = (raw["synopsis"] as Record<string, unknown> | undefined) ?? {};
    const eligibilities = (raw["eligibilities"] as unknown[]) ?? [];
    const cfdas = (raw["cfdas"] as unknown[]) ?? [];
    const fundingInstruments = (raw["fundingInstruments"] as unknown[]) ?? [];
    const fundingCategories = (raw["fundingCategories"] as unknown[]) ?? [];

    // Normalize "none" strings to null for numeric fields
    const toNum = (v: unknown): number | null => {
      if (v == null || v === "none" || v === "") return null;
      const n = Number(v);
      return isNaN(n) ? null : n;
    };

    // Pass synopsis through as-is, only normalize numeric funding fields
    const synopsis = {
      ...synopsisRaw,
      awardCeiling: toNum(synopsisRaw["awardCeiling"]),
      awardFloor: toNum(synopsisRaw["awardFloor"]),
      estimatedFunding: toNum(synopsisRaw["estimatedFunding"]),
    };

    res.json({
      id: String(raw["id"]),
      opportunityNumber: raw["opportunityNumber"],
      opportunityTitle: raw["opportunityTitle"],
      owningAgencyCode: raw["owningAgencyCode"],
      synopsis,
      eligibilities,
      cfdas,
      fundingInstruments,
      fundingCategories,
    });
  } catch (err) {
    req.log.error({ err }, "Grants.gov detail failed");
    res.status(500).json({ error: "Failed to fetch opportunity" });
  }
});

// ─── AI Fit Assessment ───────────────────────────────────────────────────────

router.post("/assess", async (req, res) => {
  const parsed = AssessGrantFitBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const { grantDetail, applicantProfile } = parsed.data;

  // Summarize the grant for the prompt (avoid huge JSON blobs)
  const grantSummary = `
Grant: ${grantDetail.opportunityTitle}
Agency: ${grantDetail.synopsis?.agencyName ?? grantDetail.owningAgencyCode}
Synopsis: ${(grantDetail.synopsis?.synopsisDesc ?? "").slice(0, 2000)}
Award ceiling: ${grantDetail.synopsis?.awardCeiling ? `$${grantDetail.synopsis.awardCeiling.toLocaleString()}` : "not specified"}
Award floor: ${grantDetail.synopsis?.awardFloor ? `$${grantDetail.synopsis.awardFloor.toLocaleString()}` : "not specified"}
Eligibility: ${grantDetail.synopsis?.applicantEligibilityDesc ?? "See full solicitation"}
Cost sharing required: ${grantDetail.synopsis?.costSharingOrMatchingReq ?? "Not specified"}
`.trim();

  const profileSummary = `
Organization: ${applicantProfile.orgName} (${applicantProfile.orgType})
Mission: ${applicantProfile.mission ?? "Not provided"}
Project: ${applicantProfile.projectTitle ?? "Not titled"} — ${applicantProfile.projectSummary}
Target population: ${applicantProfile.targetPopulation ?? "Not specified"}
Geography: ${applicantProfile.geographicFocus ?? "Not specified"}
Funding needed: ${applicantProfile.fundingNeeded ?? "Not specified"}
Prior grant experience: ${applicantProfile.priorGrantExperience ?? "None mentioned"}
IRS 501c3: ${applicantProfile.hasIRS501c3 ? "Yes" : "No"}
Active board: ${applicantProfile.hasBoardOfDirectors ? "Yes" : "No"}
Audited financials: ${applicantProfile.hasFinancials ? "Yes" : "No"}
Evaluation plan: ${applicantProfile.hasEvalPlan ? "Yes" : "No"}
Team capacity: ${applicantProfile.teamCapacity ?? "Not described"}
`.trim();

  const systemPrompt = `You are a senior grant consultant who evaluates applicant-grant fit with rigorous, honest analysis.
Respond ONLY with a valid JSON object matching this exact schema. No markdown, no explanation, just the JSON.

Schema:
{
  "overallScore": <integer 0-100>,
  "fitLabel": <"Strong Match" | "Good Fit" | "Moderate Fit" | "Weak Match">,
  "summary": <string, 3-5 sentences overall assessment>,
  "dimensions": [
    {"label": "Mission Alignment", "score": <0-100>, "explanation": <1-2 sentences>},
    {"label": "Eligibility", "score": <0-100>, "explanation": <1-2 sentences>},
    {"label": "Project-Grant Fit", "score": <0-100>, "explanation": <1-2 sentences>},
    {"label": "Organizational Readiness", "score": <0-100>, "explanation": <1-2 sentences>}
  ],
  "strengths": [<string>, ...],
  "weaknesses": [<string>, ...],
  "warnings": [{"severity": <"critical"|"warning"|"info">, "message": <string>}, ...],
  "recommendations": [<string>, ...],
  "checklist": [<string — action items to prepare>, ...]
}

Score guide: 80-100 = Strong Match, 60-79 = Good Fit, 40-59 = Moderate Fit, 0-39 = Weak Match.
Be specific and honest. Flag missing information as warnings. Provide actionable recommendations.`;

  const userPrompt = `Evaluate this applicant-grant pair:\n\n## GRANT\n${grantSummary}\n\n## APPLICANT\n${profileSummary}`;

  try {
    const completion = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      max_tokens: 2048,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    });

    const raw = completion.choices[0]?.message?.content?.trim() ?? "{}";

    // Strip potential markdown fences
    const clean = raw.replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "");
    const assessment = JSON.parse(clean);

    res.json(assessment);
  } catch (err) {
    req.log.info({ err }, "Assess: AI unavailable, returning rule-based fallback");
    // Rule-based fallback assessment
    const { applicantProfile: p } = parsed.data;
    const readinessScore =
      ([p.hasIRS501c3, p.hasBoardOfDirectors, p.hasFinancials, p.hasEvalPlan].filter(Boolean).length / 4) * 100;
    const hasProfile = p.projectSummary && p.projectSummary.length > 20;
    const baseScore = Math.round((readinessScore * 0.4) + (hasProfile ? 50 : 30));
    res.json({
      overallScore: baseScore,
      fitLabel: baseScore >= 80 ? "Strong Match" : baseScore >= 60 ? "Good Fit" : baseScore >= 40 ? "Moderate Fit" : "Weak Match",
      summary: "AI assessment is temporarily unavailable. This preliminary score is based on your readiness checklist and profile completeness. Complete AI assessment will be available when the service is restored.",
      dimensions: [
        { label: "Mission Alignment", score: hasProfile ? 60 : 40, explanation: "Based on project summary completeness." },
        { label: "Eligibility", score: p.hasIRS501c3 ? 75 : 50, explanation: p.hasIRS501c3 ? "501(c)(3) status confirmed." : "501(c)(3) status not confirmed — verify eligibility." },
        { label: "Project-Grant Fit", score: hasProfile ? 65 : 35, explanation: "Based on project description detail provided." },
        { label: "Organizational Readiness", score: Math.round(readinessScore), explanation: `${[p.hasIRS501c3, p.hasBoardOfDirectors, p.hasFinancials, p.hasEvalPlan].filter(Boolean).length} of 4 readiness criteria met.` },
      ],
      strengths: [
        ...(p.hasIRS501c3 ? ["IRS 501(c)(3) status confirmed"] : []),
        ...(p.hasBoardOfDirectors ? ["Active board of directors in place"] : []),
        ...(p.hasFinancials ? ["Audited financials available"] : []),
        ...(p.hasEvalPlan ? ["Evaluation plan ready"] : []),
        ...(hasProfile ? ["Project summary provided"] : []),
      ].filter(Boolean).slice(0, 4),
      weaknesses: [
        ...(!p.hasIRS501c3 ? ["501(c)(3) status not confirmed"] : []),
        ...(!p.hasBoardOfDirectors ? ["No active board documented"] : []),
        ...(!p.hasFinancials ? ["Audited financials not available"] : []),
        ...(!p.hasEvalPlan ? ["Evaluation plan missing"] : []),
      ].filter(Boolean).slice(0, 4),
      warnings: [{ severity: "info", message: "Full AI assessment temporarily unavailable. Results are based on profile completeness." }],
      recommendations: ["Complete all readiness checklist items before applying.", "Ensure your project summary clearly aligns with the grant's stated goals.", "Review the eligibility requirements in the grant solicitation carefully."],
      checklist: ["Confirm 501(c)(3) or other eligible entity status", "Gather audited financial statements", "Draft a clear project summary aligned to grant goals", "Identify a designated grants manager"],
    });
  }
});

// ─── AI Draft Writing ────────────────────────────────────────────────────────

const SECTION_TITLES: Record<string, string> = {
  project_summary: "Project Summary",
  need_statement: "Statement of Need",
  goals_and_objectives: "Goals and Objectives",
  outcomes: "Outcomes and Evaluation",
  budget_justification: "Budget Justification",
  organizational_capacity: "Organizational Capacity",
};

router.post("/draft", async (req, res) => {
  const parsed = DraftGrantSectionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const { section, grantDetail, applicantProfile } = parsed.data;
  const sectionTitle = SECTION_TITLES[section] ?? section;

  if (!SECTION_TITLES[section]) {
    res.status(400).json({ error: `Unknown section: ${section}` });
    return;
  }

  const grantContext = `
Grant: ${grantDetail.opportunityTitle}
Agency: ${grantDetail.synopsis?.agencyName ?? grantDetail.owningAgencyCode}
Synopsis (excerpt): ${(grantDetail.synopsis?.synopsisDesc ?? "").slice(0, 1500)}
Eligibility note: ${grantDetail.synopsis?.applicantEligibilityDesc ?? "See solicitation"}
Award: ${grantDetail.synopsis?.awardCeiling ? `up to $${Number(grantDetail.synopsis.awardCeiling).toLocaleString()}` : "amount not specified"}
`.trim();

  const applicantContext = `
Org: ${applicantProfile.orgName} (${applicantProfile.orgType})
Mission: ${applicantProfile.mission ?? ""}
Project: ${applicantProfile.projectTitle ?? ""} — ${applicantProfile.projectSummary}
Population: ${applicantProfile.targetPopulation ?? ""}
Geography: ${applicantProfile.geographicFocus ?? ""}
Prior experience: ${applicantProfile.priorGrantExperience ?? ""}
Team: ${applicantProfile.teamCapacity ?? ""}
`.trim();

  const sectionInstructions: Record<string, string> = {
    project_summary: "Write a 200-300 word project summary suitable for the grant application cover page. It should clearly state what the organization will do, for whom, where, and what the expected outcomes are. Be specific and compelling. Align the language with the grant's stated goals.",
    need_statement: "Write a 300-400 word Statement of Need that establishes the problem, uses data or evidence where possible (note where data is missing), and demonstrates why this organization is positioned to address it. Connect the need to the grant's priority areas.",
    goals_and_objectives: "Draft 2-3 measurable SMART goals and 2-3 specific objectives per goal. Format clearly with labels. Align directly with the grant's expected outcomes.",
    outcomes: "Draft an Outcomes and Evaluation section (250-350 words) listing short-term and long-term outcomes, performance metrics, data collection methods, and a brief evaluation approach.",
    budget_justification: "Draft a Budget Justification narrative (300-400 words) for key cost categories: personnel (% effort and role), supplies, travel, indirect costs. Use standard federal cost guidance. Flag where specific dollar amounts are needed from the applicant.",
    organizational_capacity: "Draft an Organizational Capacity section (250-300 words) describing the organization's track record, leadership, infrastructure, and readiness to manage this grant. Flag where specific credentials, staff names, or financials should be inserted.",
  };

  const systemPrompt = `You are an expert grant writer. Respond ONLY with a valid JSON object. No markdown fences, no commentary.

Schema:
{
  "section": "${section}",
  "title": "${sectionTitle}",
  "content": <the drafted section text, properly formatted with paragraphs or bullets as appropriate>,
  "wordCount": <integer>,
  "tips": [<string — specific improvement tips for this section>, ...]
}

Use [PLACEHOLDER] notation wherever the applicant must fill in specific data you don't have.
Keep the tone professional but accessible. Avoid jargon unless required by the grant's language.`;

  const userPrompt = `Draft the "${sectionTitle}" section.\n\n${sectionInstructions[section]}\n\n## GRANT\n${grantContext}\n\n## APPLICANT\n${applicantContext}`;

  try {
    const completion = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      max_tokens: 2048,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    });

    const raw = completion.choices[0]?.message?.content?.trim() ?? "{}";
    const clean = raw.replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "");
    const draft = JSON.parse(clean);

    // Compute word count if the AI didn't
    if (!draft.wordCount) {
      draft.wordCount = (draft.content ?? "").split(/\s+/).filter(Boolean).length;
    }

    res.json(draft);
  } catch (err) {
    req.log.info({ err }, "Draft: AI unavailable, returning template fallback");
    const { section, applicantProfile: p } = parsed.data;

    const templateContent: Record<string, string> = {
      project_summary: `[${p.orgName}] proposes to implement [${p.projectTitle ?? "PROJECT TITLE"}] to serve ${p.targetPopulation ?? "[TARGET POPULATION]"} in ${p.geographicFocus ?? "[GEOGRAPHIC AREA]"}.\n\n${p.projectSummary}\n\nThis project directly aligns with the grant's priority areas by [DESCRIBE ALIGNMENT]. Through this initiative, we expect to [DESCRIBE KEY OUTCOMES].\n\n[Add 1-2 sentences on organizational track record here.]`,
      need_statement: `There is a significant and documented need for [DESCRIBE NEED] in ${p.geographicFocus ?? "[GEOGRAPHIC AREA]"}. ${p.targetPopulation ?? "[TARGET POPULATION]"} face barriers including [LIST KEY BARRIERS].\n\n[Insert local/national data to support the need here.]\n\n${p.orgName} is uniquely positioned to address this need through [DESCRIBE ORGANIZATIONAL STRENGTH].`,
      goals_and_objectives: `**Goal 1:** [STATE MEASURABLE GOAL]\n- Objective 1.1: By [DATE], [SPECIFIC MEASURABLE ACTION].\n- Objective 1.2: By [DATE], [SPECIFIC MEASURABLE ACTION].\n\n**Goal 2:** [STATE MEASURABLE GOAL]\n- Objective 2.1: By [DATE], [SPECIFIC MEASURABLE ACTION].\n- Objective 2.2: By [DATE], [SPECIFIC MEASURABLE ACTION].`,
      outcomes: `**Short-Term Outcomes (Year 1):**\n- [OUTCOME 1] — measured by [METRIC]\n- [OUTCOME 2] — measured by [METRIC]\n\n**Long-Term Outcomes:**\n- [OUTCOME] — measured by [METRIC]\n\n**Evaluation Approach:** ${p.hasEvalPlan ? "An evaluation plan is in place." : "[Describe your data collection and evaluation methodology here.]"} Data will be collected through [DESCRIBE METHODS] and reported [QUARTERLY/ANNUALLY].`,
      budget_justification: `**Personnel:** [ROLE] (X% FTE, $XX,XXX) will [DESCRIBE RESPONSIBILITIES].\n\n**Supplies & Materials:** $[AMOUNT] for [DESCRIBE ITEMS] necessary to implement [ACTIVITY].\n\n**Travel:** $[AMOUNT] for [DESCRIBE TRAVEL PURPOSE].\n\n**Indirect Costs:** [X%] of direct costs ($[AMOUNT]) per our federally negotiated rate.\n\n[Insert actual dollar amounts and adjust categories to match your full budget.]`,
      organizational_capacity: `${p.orgName} is a ${p.orgType} organization ${p.mission ? `with the mission to ${p.mission}` : "dedicated to [MISSION]"}.\n\n${p.hasIRS501c3 ? "We hold IRS 501(c)(3) tax-exempt status." : "[Describe entity type and tax status.]"} ${p.hasBoardOfDirectors ? "An active board of directors provides governance oversight." : ""} ${p.hasFinancials ? "Audited financial statements are available upon request." : ""}\n\nOur team brings expertise in [DESCRIBE RELEVANT EXPERTISE]. ${p.teamCapacity ?? "[Describe staff qualifications and capacity here.]"}\n\n[Add past grant performance, partnerships, or track record here.]`,
    };

    const content = templateContent[section] ?? `[Draft content for "${sectionTitle}" — AI drafting temporarily unavailable. Please write this section based on the grant requirements and your organization's profile.]`;
    const wordCount = content.split(/\s+/).filter(Boolean).length;

    res.json({
      section,
      title: sectionTitle,
      content,
      wordCount,
      tips: [
        "Replace all [PLACEHOLDER] items with your specific data before submitting.",
        "Review the grant solicitation to ensure language aligns with funder priorities.",
        "AI-assisted drafting is temporarily unavailable — this template provides a starting structure.",
      ],
    });
  }
});

export default router;
