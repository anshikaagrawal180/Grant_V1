/**
 * Hardcoded local grants sourced from California Grants Portal PDFs.
 *
 * Each grant is keyed by its ID so it can be looked up by `getLocalGrant(id)`.
 * This is the single source of truth — update here and it flows through the
 * detail route, the list route, and any future consumers automatically.
 *
 * Schema mirrors the shape returned by the Grants.gov detail endpoint so that
 * the frontend grant-detail page works without changes.
 */

export interface LocalGrantSynopsis {
  agencyName: string;
  synopsisDesc: string;
  awardCeiling: number | null;
  awardFloor: number | null;
  estimatedFunding: number | null;
  costSharingOrMatchingReq: string;
  applicantEligibilityDesc: string;
  postingDateStr: string;
  responseDateStr: string;
  agencyContactEmail: string;
  agencyContactPhone?: string;
  fundingMethod?: string;
  fundingMethodNotes?: string;
  categories?: string[];
}

export interface LocalGrant {
  id: string;
  opportunityNumber: string;
  opportunityTitle: string;
  owningAgencyCode: string;
  oppStatus: string;
  synopsis: LocalGrantSynopsis;
  eligibilities: Array<{ eligibilityCode: string; eligibilityDesc: string }>;
  cfdas: Array<{ cfdaNumber: string }>;
  fundingInstruments: unknown[];
  fundingCategories: unknown[];
}

const LOCAL_GRANTS: Record<string, LocalGrant> = {
  "local-79607": {
    id: "local-79607",
    opportunityNumber: "RMC-WPGP-79607",
    opportunityTitle: "Wildfire Prevention Grant Program",
    owningAgencyCode: "RMC",
    oppStatus: "posted",
    synopsis: {
      agencyName: "San Gabriel and Lower Los Angeles Rivers and Mountains Conservancy",
      synopsisDesc:
        "Funding for projects will fall under three main categories:\n\n" +
        "1. San Gabriel Mountains and Foothills Fire Prevention Planning and Management: Projects will serve mainly the San Gabriel Mountains and Foothills. Work may include invasive species management and fuel break maintenance in the Angeles National Forest, fuel modification of open spaces in foothill communities, or protection of tribal cultural resources from fire impacts.\n\n" +
        "2. Urban Wildlands and Hills Fire Prevention Planning and Management: Projects will serve mainly the San Jose, San Rafael, Montebello, Puente, Chino, and Coyote Hills, which are urban wildlife corridors surrounded by urban development. Work may include fire prevention planning, fuel load reduction, invasive species management, and maintenance of defensible space.\n\n" +
        "3. Forest Health: Fire Recovery, Response, Restoration, Education and Stewardship: Projects will cover all regions in the Mountains, Hills, and Foothills. Work will improve forest health through native habitat revegetation, infrastructure improvements, and public stewardship building.\n\n" +
        "Applications are submitted in two phases: a Concept Proposal and a Full Application. RMC staff will review Concept Proposals for consistency with RMC goals, program priorities, location, need, project type, readiness, threats, cost, and cost share.",
      awardCeiling: 2000000,
      awardFloor: 50000,
      estimatedFunding: 2892216,
      costSharingOrMatchingReq:
        "Not required. However, preference will be given to projects that have secured matching funding.",
      applicantEligibilityDesc:
        "Eligible applicants include state agencies, federal agencies, tribal entities recognized on the current US Federal Register or the Native American Heritage Commission as a California Native American tribe, local public agencies (city or county, water districts, school districts, certified local conservation corps), non-profit organizations with a 501(c)(3) designation, and Joint Powers Authorities (JPA). Projects must be located within the RMC's approved territory covering eastern Los Angeles County and western Orange County.",
      postingDateStr: "April 9, 2025",
      responseDateStr: "Upon Board Approval",
      agencyContactEmail: "info@rmc.ca.gov",
      agencyContactPhone: "1-626-815-1019",
      fundingMethod: "Reimbursement(s)",
      fundingMethodNotes:
        "Advance Payments may be authorized at the sole discretion of the State and must be reconciled within 30 days.",
      categories: ["Disadvantaged Communities", "Disaster Prevention & Relief", "Environment & Water", "Parks & Recreation"],
    },
    eligibilities: [
      { eligibilityCode: "Nonprofit", eligibilityDesc: "Non-profit organizations with a 501(c)(3) designation" },
      { eligibilityCode: "Public Agency", eligibilityDesc: "State/federal agencies, city/county, water districts, school districts, certified local conservation corps, JPA" },
      { eligibilityCode: "Tribal Government", eligibilityDesc: "Tribal entities recognized on the current US Federal Register or the Native American Heritage Commission as a California Native American tribe" },
    ],
    cfdas: [],
    fundingInstruments: [],
    fundingCategories: [{ name: "Environment" }, { name: "Disaster Prevention" }],
  },

  "local-163071": {
    id: "local-163071",
    opportunityNumber: "CAC-GOS-163071",
    opportunityTitle: "General Operating Support",
    owningAgencyCode: "CAC",
    oppStatus: "posted",
    synopsis: {
      agencyName: "CA Arts Council",
      synopsisDesc:
        "The General Operating Support grant program provides direct funding to arts and cultural organizations in support of ongoing operations.\n\n" +
        "An arts and cultural organization is defined as an entity with a primary purpose of providing arts, creative, or cultural programming/services.\n\n" +
        "This grant supports the well-being of California's cultural vitality by helping sustain a robust and diverse arts workforce and infrastructure. Funds may be used to support any eligible expenses associated with the general operations of an arts or cultural organization, including but not limited to rent, utilities, and staff salaries. Applying for this grant does not restrict an organization from applying for other CAC project-based grants.\n\n" +
        "2026/27 Funding Priorities: Every eligible application will be adjudicated by peer review panels and receive a final rank. All applications that receive final ranks of 6 through panel adjudication will be funded regardless of whether they meet any of the funding priorities. Applications receiving ranks of 4 and above through the adjudication process will then receive added weighting for meeting the priorities.",
      awardCeiling: 30000,
      awardFloor: null,
      estimatedFunding: null,
      costSharingOrMatchingReq:
        "A one-to-one (100%) match is required for organizations with total revenue above $250,000. See the 2026 Grants Manual for clarification on eligible match sources.",
      applicantEligibilityDesc:
        "Eligible organizations include: nonprofit tax-exempt 501(c)(3) California organizations; units of municipal, county or Tribal governments; fiscally sponsored organizations; arts service/network organizations with total revenue of $5 million or below; arts producing or presenting organizations with total revenue of $1.5 million or below. Applicants must have a principal place of business in California, a minimum two-year history of consistent arts programming, proof of nonprofit status, active status with the California Secretary of State, and good standing at the time of application. Organizations who have applied for the 2026 cycle of State-Local Partners are not eligible.",
      postingDateStr: "March 23, 2026",
      responseDateStr: "May 12, 2026",
      agencyContactEmail: "genopsgrant@arts.ca.gov",
      agencyContactPhone: "1-916-322-6555",
      fundingMethod: "Advance(s)",
      fundingMethodNotes:
        "Total funding available will be determined based on passage of the state budget and Council allocation priorities. See the guidelines for detailed funding method.",
      categories: ["Libraries and Arts"],
    },
    eligibilities: [
      { eligibilityCode: "Nonprofit", eligibilityDesc: "Nonprofit, tax-exempt 501(c)(3) California organizations and fiscally sponsored organizations" },
      { eligibilityCode: "Tribal Government", eligibilityDesc: "Units of municipal, county or Tribal governments" },
    ],
    cfdas: [],
    fundingInstruments: [],
    fundingCategories: [{ name: "Arts" }, { name: "Cultural Affairs" }],
  },

  "local-sj-opg-2026": {
    id: "local-sj-opg-2026",
    opportunityNumber: "SJ-OCA-OPG-2026",
    opportunityTitle: "Operating Grant (OpG) 2026-2027",
    owningAgencyCode: "SJ-OCA",
    oppStatus: "posted",
    synopsis: {
      agencyName: "San José Office of Cultural Affairs",
      synopsisDesc:
        "Operating Grants (OpG) provide essentially unrestricted financial support for selected San José arts and culture organizations at various stages of development. OpG levels are designed to result generally in a decreasing proportion of City cultural funding as organizations' budgets grow.\n\n" +
        "Operating Grants are intended to support the following general goals:\n" +
        "• A sustainable community of stable, debt-free arts and culture organizations that are responsibly governed, well managed, and adequately housed\n" +
        "• Enriched arts and cultural literacy among residents of all ages through arts education and outreach\n" +
        "• Broad-based, community-wide participation in the arts resulting from a diversity of programming with accessibility to all people\n\n" +
        "Funds may be used for a broad range of expenditures necessary to run an organization and deliver programming to the public. Grants may NOT be used for: religious purposes, political advocacy, programs outside San José, purchase of capital equipment or real property, events where fund-raising is the primary purpose, or deficit/debt reduction.\n\n" +
        "Grant amount is determined by the organization's average cash operating expenditures over 3 completed years, the amount of funds available, and the number and budget size of all applicants. A Required Pre-Application Workshop was held December 5, 2025.",
      awardCeiling: null,
      awardFloor: null,
      estimatedFunding: null,
      costSharingOrMatchingReq: "No matching funds required.",
      applicantEligibilityDesc:
        "Applicant organizations must: (1) Have a mission focused on the arts; (2) Have conducted a majority of arts programs in San José for at least three years preceding the funding period; (3) Be a 501(c)(3) not-for-profit public benefit corporation in good standing; (4) Have a governing body of at least five persons with a majority who are not employees; (5) Be based in San José with legal, administrative and program headquarters in San José; (6) Have operating revenues and expenditures of at least $50,000 in the three most recently completed fiscal years; (7) Have year-end Financial Reports done by a third-party accounting firm. Organizations with average expenditures below $750,000 require an annual financial review; above $750,000 require an annual financial audit.",
      postingDateStr: "December 2025",
      responseDateStr: "February 13, 2026",
      agencyContactEmail: "ron.muriera@sanjoseca.gov",
      agencyContactPhone: "(408) 793-4334",
      fundingMethod: "Competitive award based on Transient Occupancy Tax (TOT) revenue",
      fundingMethodNotes:
        "Due to contract processing requirements, initial FY 2026-2027 grant awards are not likely to be disbursed by the City before October 2026.",
      categories: ["Libraries and Arts"],
    },
    eligibilities: [
      { eligibilityCode: "Nonprofit", eligibilityDesc: "501(c)(3) not-for-profit public benefit corporations with arts-focused missions based in San José" },
    ],
    cfdas: [],
    fundingInstruments: [],
    fundingCategories: [{ name: "Arts" }, { name: "Cultural Affairs" }],
  },
};

/**
 * Returns all local grants as an array (for list endpoints).
 */
export function listLocalGrants(): LocalGrant[] {
  return Object.values(LOCAL_GRANTS);
}

/**
 * Returns a single local grant by ID, or undefined if not found.
 */
export function getLocalGrant(id: string): LocalGrant | undefined {
  return LOCAL_GRANTS[id];
}

/**
 * Returns true if the given ID belongs to a local (hardcoded) grant.
 */
export function isLocalGrantId(id: string): boolean {
  return id in LOCAL_GRANTS;
}
