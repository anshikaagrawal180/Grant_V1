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
      model: "gpt-5.4",
      max_completion_tokens: 8192,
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
    req.log.error({ err }, "Grant fit assessment failed");
    res.status(500).json({ error: "Failed to generate fit assessment" });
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
      model: "gpt-5.4",
      max_completion_tokens: 8192,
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
    req.log.error({ err }, "Grant draft failed");
    res.status(500).json({ error: "Failed to generate draft" });
  }
});

export default router;
