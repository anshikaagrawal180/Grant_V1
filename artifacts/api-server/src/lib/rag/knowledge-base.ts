/**
 * Seed knowledge base: grant application reference documents loaded into
 * the in-memory RAG store at server startup.
 */

import { ragStore } from "./store";

interface SeedDoc {
  id: string;
  title: string;
  topic: string;
  text: string;
}

export const SEED_TOPICS = [
  "Eligibility",
  "Required Documents",
  "Application Process",
  "Deadlines & Timelines",
  "Budget & Funding",
  "Reporting & Compliance",
  "Form Field Guidance",
  "Project Description",
  "Fiscal Sponsorship",
  "Glossary",
] as const;

const SEED_DOCS: SeedDoc[] = [
  {
    id: "doc_eligibility",
    title: "Grant Eligibility Criteria",
    topic: "Eligibility",
    text: `Most federal and foundation grants require applicants to be a registered 501(c)(3) nonprofit, an accredited educational institution, a tribal government, or a unit of state or local government. Some programs accept fiscally sponsored projects when the sponsor is itself a 501(c)(3) and signs a fiscal sponsorship agreement.

Individual applicants are eligible only for specific fellowships, artist grants, and research awards. For-profit small businesses may apply to programs such as SBIR (Small Business Innovation Research) and STTR (Small Business Technology Transfer) but must be majority US-owned with fewer than 500 employees.

Geographic eligibility varies. Many community foundations restrict awards to organizations serving a specific county or metropolitan area. Federal grants may be limited to designated Opportunity Zones, rural areas, or persistent-poverty counties. Always read the "Eligible Applicants" section of the funding opportunity announcement (FOA) carefully.

Neighborhood associations and unincorporated community groups are generally not eligible as direct applicants for most federal grants. They must either incorporate and obtain 501(c)(3) status or partner with an eligible fiscal sponsor. Some local government grant programs, however, do allow registered neighborhood associations to apply — check the specific program's eligibility rules.

Common eligibility disqualifiers include: organizations on the federal System for Award Management (SAM.gov) exclusion list, organizations with overdue federal financial reports, and applicants whose prior grants are still in audit. Check your status in SAM.gov before applying — registration takes 7 to 10 business days and must be active at the time of submission.`,
  },
  {
    id: "doc_required_documents",
    title: "Required Application Documents",
    topic: "Required Documents",
    text: `A complete grant application package typically includes the following components.

Organizational documents: IRS determination letter (501(c)(3)), most recent IRS Form 990, current operating budget, audited financial statements for the last two fiscal years, board of directors list with affiliations, and articles of incorporation.

Project documents: a project narrative (usually 5 to 15 pages) covering need, goals, methods, evaluation, and sustainability; a logic model or theory of change diagram; a detailed line-item project budget; and a budget justification narrative explaining each cost.

Supporting materials: letters of support or commitment from partners, key personnel resumes or CVs (typically 2 pages each), an organizational chart, and any required indirect cost rate agreement (NICRA) for federal awards.

Compliance documents for federal grants: SAM.gov registration confirmation with active UEI (Unique Entity Identifier), SF-424 standard cover sheet, SF-424A budget information form, certifications regarding lobbying and debarment, and a Conflict of Interest policy statement.

Proof of address: A utility bill, lease agreement, or government-issued correspondence showing the organization's physical address. Some programs accept an IRS EIN confirmation letter as proof of address.

Submit as PDFs unless the funder specifies otherwise. Use the file-naming convention requested by the portal — Grants.gov rejects packages with special characters or spaces in filenames.`,
  },
  {
    id: "doc_application_process",
    title: "Step-by-Step Application Process",
    topic: "Application Process",
    text: `Step 1 — Research and shortlist. Use Candid (formerly Foundation Directory Online), Grants.gov, Instrumentl, or your state nonprofit association's funding database. Match each opportunity against your project's purpose, geography, dollar range, and eligibility.

Step 2 — Read the full RFP or FOA. Highlight deadlines, page limits, formatting requirements, evaluation criteria, and required attachments. Note any pre-application steps such as a Letter of Inquiry (LOI) or pre-proposal conference.

Step 3 — Submit a Letter of Inquiry if required. An LOI is usually 2 to 3 pages summarizing your organization, project, requested amount, and alignment with the funder's priorities. Funders use LOIs to invite a smaller subset of organizations to submit a full proposal.

Step 4 — Build the project team and timeline. Assign roles for narrative writing, budget development, partner outreach, and final assembly. Work backwards from the deadline; reserve at least 5 business days for internal review and 2 days for portal submission buffer.

Step 5 — Draft the proposal. Open with a clear problem statement, follow with measurable goals and SMART objectives, then describe the methods, the evaluation plan, and the sustainability plan. Cite data sources for all statistics.

Step 6 — Build the budget. Match every line item to an activity in the narrative. Include personnel (salary plus fringe benefits), contractual services, supplies, travel, equipment over $5,000, and indirect costs at your approved NICRA rate or the federal de minimis 10%.

Step 7 — Internal review. Have at least one person who did not write the proposal read it for clarity, and one finance staff member verify the budget arithmetic.

Step 8 — Submit. Most federal applications go through Grants.gov or an agency-specific portal (NIH ASSIST, NSF Research.gov). Submit at least 48 hours before the deadline to avoid system congestion. Save the confirmation and tracking number.`,
  },
  {
    id: "doc_deadlines",
    title: "Deadlines and Typical Timelines",
    topic: "Deadlines & Timelines",
    text: `Federal grant deadlines are typically published 60 to 90 days in advance in the funding opportunity announcement (FOA). Recurring deadlines (NIH standard receipt dates) follow a fixed annual cycle: February 5, June 5, and October 5 for R-series research grants; January 25, May 25, and September 25 for AIDS-related applications.

Foundation deadlines fall into three patterns: rolling (review whenever submitted, usually decided within 60 to 120 days), quarterly (March 1, June 1, September 1, December 1 are common), or annual. Smaller community foundations often use a single annual cycle aligned to their fiscal year.

Plan for the following internal milestones, working backwards from the funder's deadline:
- 12 weeks out: confirm eligibility and intent to apply, secure leadership approval.
- 8 weeks out: complete needs assessment and outline narrative.
- 6 weeks out: first draft of narrative and budget complete.
- 4 weeks out: request letters of support from partners (give them 2 to 3 weeks).
- 2 weeks out: internal review and revisions.
- 1 week out: final budget reconciliation and signatures.
- 48 hours out: submit through the portal.

After submission, expect a review period of 90 to 180 days for federal grants and 60 to 120 days for foundation grants. NIH applications follow a roughly 9-month cycle from submission to award. Plan project start dates accordingly — most awards do not allow pre-award costs without explicit authorization.`,
  },
  {
    id: "doc_budget",
    title: "Budget Development and Allowable Costs",
    topic: "Budget & Funding",
    text: `A grant budget has two parts: the line-item budget (a spreadsheet of cost categories and amounts) and the budget justification (a narrative explaining each line).

Standard cost categories for federal grants follow Uniform Guidance (2 CFR Part 200):
- Personnel: base salary multiplied by percent effort, plus fringe benefits at the organization's federally-negotiated rate (typically 25 to 35 percent of salary).
- Travel: must comply with the General Services Administration (GSA) per-diem rates for lodging and meals.
- Equipment: items over $5,000 with a useful life of more than one year. Must be itemized; under $5,000 is "supplies."
- Supplies: consumables and items under $5,000.
- Contractual: subawards and consultants. Consultants typically cap at $650 per day under federal rules (escalates annually).
- Other: participant support costs, publication fees, IRB fees.
- Indirect (F&A): use your NICRA rate, or the 10% de minimis if your organization has never had a negotiated rate.

Common unallowable costs on federal grants: alcoholic beverages, lobbying, fundraising, entertainment, fines and penalties, bad debts, and goods or services for personal use. Some agencies add their own restrictions — for example, NSF does not allow voluntary committed cost share in most programs.

Match and cost share: read the FOA carefully. If a 1:1 match is required, you must document at least one dollar of non-federal funding for every federal dollar requested. Match can be cash or third-party in-kind contributions, but each must be auditable.

Budget for this section: Provide a realistic estimate of total project costs. You do not need to submit the full line-item spreadsheet at this stage — a paragraph summarizing the major cost categories and requested amount is usually sufficient for the initial application.`,
  },
  {
    id: "doc_reporting",
    title: "Post-Award Reporting and Compliance",
    topic: "Reporting & Compliance",
    text: `Once a grant is awarded, the work is just beginning. The Notice of Award (NOA) becomes the binding contract and lists reporting deadlines, allowable costs, and any special conditions.

Federal reporting requirements (for most awards):
- Federal Financial Report (SF-425): submitted quarterly or semi-annually depending on the agency, plus a final report within 90 to 120 days after the project end date.
- Performance / Progress Report (Research Performance Progress Report, RPPR, for research grants): annual narrative covering accomplishments, products, participants, impact, and changes.
- Federal Funding Accountability and Transparency Act (FFATA) sub-award reporting: required for subawards of $30,000 or more, due by the end of the month following the obligation.
- Single Audit (formerly A-133): required if your organization expends $750,000 or more in total federal funds in a fiscal year.

Foundation reporting is usually lighter: a narrative report and a financial report at the midpoint and end of the grant period. Some foundations require a brief 6-month check-in.

Keep documentation for at least 3 years after the final report submission (longer if there is open litigation or audit). Maintain time-and-effort records for any personnel paid from the grant — federal auditors will request them.

Budget modifications: most federal grants allow you to move funds between non-personnel categories without prior approval if the change is under 10 percent of the total award. Larger reallocations, changes in scope, key-personnel changes, and no-cost extensions all require written prior approval from the agency program officer.

If you cannot meet reporting requirements due to unforeseen circumstances, contact your program officer as soon as possible — proactive communication typically leads to a no-cost extension or waiver, while missed reports without notice can jeopardize future funding.`,
  },
  {
    id: "doc_form_field_guidance",
    title: "Application Form Field Guidance",
    topic: "Form Field Guidance",
    text: `ABOUT YOUR ORGANIZATION: Provide a brief (2–4 paragraph) description of your organization's history, mission, and capacity to carry out the proposed project. Include your legal name, year founded, primary service area, number of staff and volunteers, and any relevant accreditations or certifications. If you are a nonprofit, state your 501(c)(3) status and EIN.

PROJECT OVERVIEW: In 1–2 paragraphs, summarize what you will do, who will benefit, and what the expected outcome is. Write this section last — it should distill the entire application into a short, compelling summary. Avoid jargon. Reviewers often read the overview first to decide how much attention to give the rest of the application.

STATEMENT OF NEED: Explain the problem or gap your project addresses. Use local data, statistics, and community voice (quotes from residents, surveys) to make the case. Cite your sources. Describe who is affected, how severely, and why existing services are insufficient. Keep the focus on the community's need, not your organization's needs.

GOALS AND OBJECTIVES: A goal is a broad outcome (e.g., "Reduce youth unemployment in the downtown corridor"). An objective is a specific, measurable step toward that goal (e.g., "Train 50 young adults aged 18–24 in software skills by December 31, 2025"). Each objective should follow the SMART framework: Specific, Measurable, Achievable, Relevant, Time-bound. List 2–4 objectives per goal.

METHODS AND ACTIVITIES: Describe the specific activities you will carry out to achieve each objective. Include a timeline (month-by-month or quarter-by-quarter), responsible staff roles, partner roles, and any evidence base for your approach (e.g., "This curriculum is modeled after the YouthBuild program, which has demonstrated a 70% employment rate in peer cities"). Explain what makes your approach appropriate for the target population.

EVALUATION PLAN: Explain how you will know if the project succeeded. Identify both process measures (number of people served, sessions held) and outcome measures (employment rate, reading level improvement, survey scores). Describe your data collection methods (attendance records, pre/post tests, surveys, interviews). State who will conduct the evaluation — internal staff, an external evaluator, or both.

BUDGET OVERVIEW: Provide an estimated total budget and a short narrative covering the major cost categories (personnel, supplies, contracts, other). You do not need the full line-item spreadsheet here. Explain how the requested grant funds will be used and what other funding sources will support the project (match).`,
  },
  {
    id: "doc_project_description_guide",
    title: "Writing a Strong Project Description",
    topic: "Project Description",
    text: `A strong project description answers six questions: Who? What? Where? When? Why? How?

WHO: Be specific about your target population. Use demographic data. Describe what makes this population particularly affected by the problem. Use people-first language.

WHAT: Name the specific services, activities, or products you will deliver. Avoid vague terms like "provide support" — instead say "deliver 12-session cognitive behavioral therapy groups."

WHERE: Name the specific neighborhoods, census tracts, zip codes, or service sites. If the project is virtual, explain how you will reach the target population.

WHEN: Provide a clear start and end date. Include key milestones. Most funders prefer projects that fit within a 12–24 month award period.

WHY: Connect your methods to evidence. Reference peer-reviewed studies, program models with documented outcomes, or community-requested approaches. Explain why this approach fits your specific community context.

HOW: Describe the operational details — who on your team will do what, what partnerships are in place, and what systems (data, financial, clinical) you have to manage the project.

Avoid common weaknesses: vague outcomes ("increased awareness"), overly ambitious scope relative to budget, and failing to mention your track record with similar work. Reviewers want to see that your organization can deliver.

Length: Most programs expect 3–5 pages double-spaced for the project description. Follow the FOA's page limit strictly — pages beyond the limit may be removed before review.`,
  },
  {
    id: "doc_fiscal_sponsorship",
    title: "Fiscal Sponsorship — Applying Without 501(c)(3) Status",
    topic: "Fiscal Sponsorship",
    text: `A fiscal sponsor is an existing 501(c)(3) nonprofit that agrees to receive and manage grant funds on behalf of a project or group that lacks its own tax-exempt status. This allows neighborhood associations, informal coalitions, unincorporated groups, and projects-in-formation to apply for grants that require a nonprofit applicant.

How fiscal sponsorship works: The 501(c)(3) sponsor is the legal applicant and grant recipient. The project operates under the sponsor's nonprofit umbrella. The sponsor takes legal and financial responsibility for the grant, typically charging an administrative fee of 5 to 15 percent of grant funds. The project retains creative and programmatic control.

What you need to apply with a fiscal sponsor:
1. A signed fiscal sponsorship agreement between the sponsor and your project (most funders require this at the time of application).
2. The sponsor's IRS determination letter and EIN.
3. The sponsor's SAM.gov registration (for federal grants).
4. The sponsor's most recent Form 990.

Not all funders accept fiscal sponsors. Some require the applicant to have been incorporated for at least 1–3 years. Read the eligibility section carefully.

If a funder does not accept fiscal sponsors, options include: partnering with an eligible organization as a sub-grantee, applying jointly with an eligible lead applicant, or incorporating and obtaining 501(c)(3) status (typically 6–18 months for IRS determination).

Neighborhood associations: Most neighborhood associations are not 501(c)(3) organizations and cannot apply directly for most grants. A recognized neighborhood association may apply directly to some city and county grant programs that explicitly allow it. Check the program's eligibility rules.`,
  },
  {
    id: "doc_glossary",
    title: "Grant Terminology Glossary",
    topic: "Glossary",
    text: `501(c)(3): IRS tax-exempt status for charitable, educational, religious, or scientific nonprofit organizations. Donations to 501(c)(3)s are tax-deductible.

Budget justification (budget narrative): A written explanation of each line item in your budget, explaining why each cost is necessary and how the amount was calculated.

CFDA / ALN: Catalog of Federal Domestic Assistance number (now called Assistance Listing Number). A unique identifier for each federal assistance program.

De minimis indirect cost rate: The 10% indirect cost rate that any organization may use if it has never had a negotiated indirect cost rate agreement. Applies to the Modified Total Direct Costs base.

EIN (Employer Identification Number): The federal tax ID number for your organization, assigned by the IRS. Required on all federal applications.

Fiscal sponsor: A 501(c)(3) organization that receives and manages grant funds on behalf of a project that lacks its own nonprofit status.

FOA (Funding Opportunity Announcement): The official document describing a federal grant program, its purpose, eligibility, evaluation criteria, and application requirements. Also called RFP (Request for Proposals) or NOFA (Notice of Funding Availability).

Logic model: A diagram or table that shows the relationship between your program's inputs, activities, outputs, and outcomes.

NICRA (Negotiated Indirect Cost Rate Agreement): A federally negotiated rate for an organization's indirect costs, expressed as a percentage of a base amount. Negotiated with the organization's cognizant federal agency.

SAM.gov: System for Award Management. Federal database where organizations must register to receive federal grants or contracts. Registration is free and must be renewed annually.

SMART objectives: Specific, Measurable, Achievable, Relevant, Time-bound. The standard framework for writing grant objectives.

Subaward: A grant from a prime recipient to a sub-recipient to carry out part of the project. Both organizations are accountable for compliance.

UEI (Unique Entity Identifier): A 12-character alphanumeric ID assigned through SAM.gov that replaced the DUNS number for all federal awards after April 2022.`,
  },
  {
    id: "doc_common_mistakes",
    title: "Common Application Mistakes to Avoid",
    topic: "Application Process",
    text: `1. Misreading the eligibility requirements. Many applicants spend weeks writing a proposal only to realize they are not eligible. Read the "Eligible Applicants" section on page 1 before writing a word.

2. Ignoring formatting rules. Page limits, font size, margin requirements, and file naming conventions are strictly enforced. Applications that exceed page limits or use wrong formats may be rejected without review.

3. Vague problem statement. Saying "there is a great need in our community" without local data weakens the application. Use statistics from the U.S. Census, local health department, or peer-reviewed sources.

4. Misaligned budget. Every cost in the budget must connect to an activity in the narrative. Reviewers cross-check them. If personnel are in the budget, their roles must be described in the methods section.

5. Missing required attachments. Build a checklist from the FOA and check it twice before submitting. A single missing attachment can disqualify an otherwise strong application.

6. Submitting at the last minute. Federal portals (Grants.gov, SAM.gov) experience high traffic near deadlines. Submit at least 48 hours early. Late submissions due to technical issues are rarely accepted.

7. Failing to address evaluation. Reviewers want to see how you will know if the project worked. Name specific measures, data sources, and who will collect the data.

8. Treating the budget as an afterthought. Budget weaknesses (arithmetic errors, unallowable costs, unrealistic personnel costs) signal poor management capacity. Have finance staff review before submission.

9. Using template language. Reviewers read hundreds of applications. Boilerplate text signals a copy-paste job. Customize every application to the specific funder's priorities and language.

10. Not asking for help. Most program officers will answer questions about their program before the deadline. A 10-minute phone call often reveals what reviewers really want to see.`,
  },
];

export function loadSeedKnowledgeBase(): void {
  ragStore.reset();
  for (const doc of SEED_DOCS) {
    ragStore.addDocument(doc.title, doc.text, { id: doc.id });
  }
}

export function getSeedTopics(): string[] {
  return [...SEED_TOPICS];
}

export const SUGGESTED_QUESTIONS = [
  "Who is eligible to apply for federal grants?",
  "What documents do I need for a complete grant application?",
  "How far in advance should I start working on a federal grant?",
  "What is the difference between a Letter of Inquiry and a full proposal?",
  "What costs are unallowable on a federal grant budget?",
  "What reports do I have to submit after the grant is awarded?",
  "Can I apply as a neighborhood association?",
  "What is a fiscal sponsor and how do I use one?",
  "What should I include in the project description?",
  "What does SMART objectives mean?",
  "What is proof of address for a grant application?",
  "Do I need to submit a budget now?",
];
