--
-- PostgreSQL database dump
--

\restrict DR5C9Zl583Y19lC6MgYoo4UDq7R9JdyhG7I6Sv94V67yt72R6mhzNdV6FZWjmJB

-- Dumped from database version 16.10
-- Dumped by pg_dump version 16.10

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Data for Name: applicants; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.applicants (id, email, organization_name, contact_name, phone, address, organization_type, tax_id, profile, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: grants; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.grants (id, external_id, title, agency_name, synopsis, eligibility, award_ceiling, award_floor, deadline, categories, requirements, is_active, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: applications; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.applications (id, applicant_id, grant_id, status, pre_score, submitted_at, metadata, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: ai_reviews; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.ai_reviews (id, application_id, model, overall_score, grade, headline, strengths, areas_for_improvement, section_scores, constructive_feedback, raw_response, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: application_answers; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.application_answers (id, application_id, question_key, question_label, answer_text, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: application_documents; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.application_documents (id, application_id, file_name, storage_path, mime_type, file_size, extracted_text, document_type, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: application_status_history; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.application_status_history (id, application_id, from_status, to_status, changed_by, reason, metadata, created_at) FROM stdin;
\.


--
-- Data for Name: grant_applications; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.grant_applications (id, session_id, grant_id, grant_title, agency_name, form_data, application_status, ai_feedback, pre_score, created_at, updated_at) FROM stdin;
664fe0fc-f84e-4542-aece-0753252bebb1	122c818a-4859-42d5-bb83-fbba487ad653	141593	Vegetation Interns	National Park Service	{"goals": "", "methods": "", "mission": "", "orgName": "", "orgType": "", "hasEvalPlan": false, "hasIRS501c3": false, "projectTitle": "", "fundingNeeded": "", "hasFinancials": false, "needStatement": "", "orgBackground": "", "budgetOverview": "", "evaluationPlan": "", "projectSummary": "", "geographicFocus": "", "targetPopulation": "", "hasBoardOfDirectors": false}	draft	\N	\N	2026-04-25 23:43:41.37577+00	2026-04-25 23:43:43.804+00
61a87a98-1dc7-4ff5-a838-99a339425a80	122c818a-4859-42d5-bb83-fbba487ad653	local-79607	Wildfire Prevention Grant Program	San Gabriel and Lower Los Angeles Rivers and Mountains Conservancy	{"goals": "", "methods": "", "mission": "", "orgName": "", "orgType": "", "hasEvalPlan": false, "hasIRS501c3": false, "projectTitle": "", "fundingNeeded": "", "hasFinancials": false, "needStatement": "", "orgBackground": "", "budgetOverview": "", "evaluationPlan": "", "projectSummary": "", "geographicFocus": "", "targetPopulation": "", "hasBoardOfDirectors": false}	draft	\N	\N	2026-04-25 23:44:35.948295+00	2026-04-25 23:44:38.159+00
5464f593-7820-42fd-a7cb-21255191381c	3fd73541-c146-4cd3-af01-c69c7a550270	local-79607	Wildfire Prevention Grant Program	San Gabriel and Lower Los Angeles Rivers and Mountains Conservancy	{"goals": "", "methods": "", "mission": "", "orgName": "", "orgType": "", "hasEvalPlan": false, "hasIRS501c3": false, "projectTitle": "", "fundingNeeded": "", "hasFinancials": false, "needStatement": "", "orgBackground": "", "budgetOverview": "", "evaluationPlan": "", "projectSummary": "", "geographicFocus": "", "targetPopulation": "", "hasBoardOfDirectors": false}	draft	\N	\N	2026-04-26 00:01:34.766525+00	2026-04-26 00:01:37.039+00
997be004-ca07-40d3-bcdb-f1bba0e0977e	545d5b2b-ae8e-47f7-849e-5c73874ec2f5	local-79607	Wildfire Prevention Grant Program	San Gabriel and Lower Los Angeles Rivers and Mountains Conservancy	{"goals": "1. Fire resistant building\\n2. Easy recovery", "methods": "Reconstruct with fire resistant materials", "mission": "", "orgName": "SJSU", "orgType": "", "hasEvalPlan": false, "hasIRS501c3": false, "projectTitle": "Make the building fire proof", "fundingNeeded": "100000.00", "hasFinancials": true, "needStatement": "Important to protect the students and faculty from fire.", "orgBackground": "State University", "budgetOverview": "", "evaluationPlan": "Cost should be within budget allocated\\nWithstands any fire", "projectSummary": "Redesign the building\\nIncorporate modern technology", "geographicFocus": "University members", "targetPopulation": "students and faculty", "hasBoardOfDirectors": false}	scored	{"status": "Missing Required Documents", "sections": [{"key": "Project Summary", "feedback": "Provide a clearer and more detailed description of the project, including specific technologies to be incorporated and how the building redesign will cater to wildfire prevention."}, {"key": "Statement of Need", "feedback": "Expand on the rationale for protecting students and faculty by including statistics or case studies on wildfire impacts in the region, highlighting the urgency of addressing this issue."}, {"key": "Goals & Objectives", "feedback": "Make goals more specific and measurable by including quantifiable targets, such as the percentage of fire resistance achieved or a timeline for recovery."}, {"key": "Methods & Activities", "feedback": "Include a comprehensive list of fire-resistant materials to be used, along with details on construction techniques and timelines to provide clarity on the approach."}, {"key": "Target Population", "feedback": "Elaborate on how the project will directly benefit students and faculty, possibly referencing their demographics, and how their feedback may shape the project."}, {"key": "Evaluation Plan", "feedback": "Develop a more extensive evaluation framework that includes specific metrics for success beyond budget adherence, such as community safety improvements or feedback from stakeholders."}, {"key": "Organizational Background", "feedback": "Add information about the university's experience with similar projects, including past successes, to build credibility and demonstrate capacity for this grant."}], "_internal": {"clarityScore": 15, "completionScore": 53, "eligibilityScore": 50, "purposeMatchScore": 40}, "evaluatedAt": "2026-04-28T03:43:57.900Z", "stillMissing": ["Mission statement", "Budget narrative", "IRS 501(c)(3) confirmation", "Geographic focus matching the required region (eastern Los Angeles County or western Orange County)"], "looksComplete": ["Organization name provided", "Project summary present", "Statement of need written", "Goals and objectives section filled in", "Methods and activities described", "Funding amount requested entered", "Audited financial statements confirmed", "Geographic focus specified"], "eligibilityNotes": ["Organization type: may need confirmation — please verify your type is listed as eligible in the grant guidelines.", "Nonprofit status: may need confirmation — fiscal sponsorship may be an option if your organization is not yet a 501(c)(3).", "Geographic focus: may not meet the requirement — this grant requires projects in eastern Los Angeles County or western Orange County. Please confirm your project location."], "needsClarification": ["Project summary — describe what you will do, for whom, and where in more detail", "Statement of need — add data or evidence to support the need you describe", "Goals & objectives — include measurable targets (numbers, timelines, percentages)"], "recommendedNextSteps": ["Complete the missing required items: Mission statement, Budget narrative, IRS 501(c)(3) confirmation, and others.", "Strengthen the following sections before applying: Project summary, Statement of need.", "If you do not have 501(c)(3) status, explore fiscal sponsorship options to remain eligible.", "Verify that your project or organization is located in the required region: eastern Los Angeles County or western Orange County."]}	53	2026-04-27 23:18:10.01388+00	2026-04-28 03:44:00.253+00
bee46001-50bc-4f8f-93d6-1fc06ffadd73	2141bb68-c600-4d3c-a82f-49675774ef7e	local-sj-opg-2026	Operating Grant (OpG) 2026-2027	San José Office of Cultural Affairs	{"goals": "", "methods": "", "mission": "To provide accessible arts programming that empowers underrepresented communities in San José through creative expression and cultural storytelling.", "orgName": "Eastside Creative Collective", "orgType": "nonprofit", "hasEvalPlan": true, "hasIRS501c3": true, "projectTitle": "General Operating Support for Community Arts Programming", "fundingNeeded": "$30,000", "hasFinancials": true, "needStatement": "", "orgBackground": "", "budgetOverview": "", "evaluationPlan": "", "projectSummary": "Funding will support ongoing arts programming including youth workshops, public exhibitions, and artist stipends. Funds will be used for staffing, rent, and materials.", "geographicFocus": "San José, CA", "targetPopulation": "Low-income youth and families in East San José", "hasBoardOfDirectors": false}	approved_with_conditions	{"status": "Missing Required Documents", "sections": [{"key": "Project Summary", "feedback": "Expand the summary to include specific goals and expected outcomes of the arts programming, which will help reviewers understand the project's objectives."}, {"key": "Target Population", "feedback": "Include demographic details about the low-income youth and families, such as age ranges and cultural backgrounds, to strengthen the case for why this population is a focus."}], "_internal": {"clarityScore": 20, "completionScore": 55, "eligibilityScore": 75, "purposeMatchScore": 52}, "evaluatedAt": "2026-04-26T01:03:28.549Z", "stillMissing": ["Statement of need", "Goals & objectives", "Methods & activities", "Budget narrative"], "looksComplete": ["Organization name provided", "Organization type identified as nonprofit", "Mission statement included", "Project summary present", "Funding amount requested entered", "IRS 501(c)(3) status confirmed", "Audited financial statements confirmed", "Formal evaluation plan confirmed", "Geographic focus specified"], "eligibilityNotes": ["Organization type (nonprofit) appears to meet the applicant eligibility requirements.", "Nonprofit status: appears to meet the 501(c)(3) requirement.", "Geographic focus: appears to match the required region (San José (legal, administrative and program HQ in San José)).", "Operating history: may not meet the minimum 3-year requirement — please provide more detail about your organization's history."], "needsClarification": [], "recommendedNextSteps": ["Complete the missing required items: Statement of need, Goals & objectives, Methods & activities, and others.", "In the Organizational Background section, clearly state how many years your organization has been operating and conducting arts/cultural programming."]}	55	2026-04-26 01:03:16.387601+00	2026-04-28 03:49:27.572+00
4bb2bf5b-de1c-4fb1-9285-be8b635d2306	3895dae5-c103-4a4e-b440-fc9a71c74c77	local-79607	Wildfire Prevention Grant Program	San Gabriel and Lower Los Angeles Rivers and Mountains Conservancy	{"goals": "", "methods": "", "mission": "To provide accessible arts programming that empowers underrepresented communities in San José through creative expression and cultural storytelling.", "orgName": "Eastside Creative Collective", "orgType": "nonprofit", "hasEvalPlan": true, "hasIRS501c3": true, "projectTitle": "General Operating Support for Community Arts Programming", "fundingNeeded": "$30,000", "hasFinancials": true, "needStatement": "", "orgBackground": "", "budgetOverview": "", "evaluationPlan": "", "projectSummary": "Funding will support ongoing arts programming including youth workshops, public exhibitions, and artist stipends. Funds will be used for staffing, rent, and materials.", "geographicFocus": "San José, CA", "targetPopulation": "Low-income youth and families in East San José", "hasBoardOfDirectors": false}	submitted	{"status": "Missing Required Documents", "_internal": {"clarityScore": 20, "completionScore": 55, "eligibilityScore": 75, "purposeMatchScore": 0}, "evaluatedAt": "2026-04-26T00:35:56.311Z", "stillMissing": ["Statement of need", "Goals & objectives", "Methods & activities", "Budget narrative", "Geographic focus matching the required region (eastern Los Angeles County or western Orange County)"], "looksComplete": ["Organization name provided", "Organization type identified as nonprofit", "Mission statement included", "Project summary present", "Funding amount requested entered", "IRS 501(c)(3) status confirmed", "Audited financial statements confirmed", "Formal evaluation plan confirmed", "Geographic focus specified"], "eligibilityNotes": ["Organization type (nonprofit) appears to meet the applicant eligibility requirements.", "Nonprofit status: appears to meet the 501(c)(3) requirement.", "Geographic focus: may not meet the requirement — this grant requires projects in eastern Los Angeles County or western Orange County. Please confirm your project location."], "needsClarification": [], "recommendedNextSteps": ["Complete the missing required items: Statement of need, Goals & objectives, Methods & activities, and others.", "Verify that your project or organization is located in the required region: eastern Los Angeles County or western Orange County."]}	55	2026-04-26 00:35:46.006288+00	2026-04-26 00:36:10.985+00
7082b422-7462-41b6-aeea-b5058c4050ff	2141bb68-c600-4d3c-a82f-49675774ef7e	local-79607	Wildfire Prevention Grant Program	San Gabriel and Lower Los Angeles Rivers and Mountains Conservancy	{"goals": "", "methods": "", "mission": "Protect nature", "orgName": "Green Hills Group", "orgType": "nonprofit", "hasEvalPlan": true, "hasIRS501c3": true, "projectTitle": "Fire Prevention Project", "fundingNeeded": "$200,000", "hasFinancials": false, "needStatement": "", "orgBackground": "", "budgetOverview": "", "evaluationPlan": "", "projectSummary": "We will clean up brush", "geographicFocus": "San José, CA", "targetPopulation": "Local residents", "hasBoardOfDirectors": false}	scored	{"status": "Missing Required Documents", "sections": [{"key": "Project Summary", "feedback": "Expand the summary to include specific goals, methodologies, and expected outcomes of the brush cleanup, thereby providing a clearer understanding of the project's scope and impact."}, {"key": "Target Population", "feedback": "Identify specific demographics or communities among local residents that will benefit from the project, and include details on how you plan to engage or involve them in the cleanup efforts."}], "_internal": {"clarityScore": 5, "completionScore": 55, "eligibilityScore": 75, "purposeMatchScore": 2}, "evaluatedAt": "2026-04-28T04:39:24.212Z", "stillMissing": ["Statement of need", "Goals & objectives", "Methods & activities", "Budget narrative", "Geographic focus matching the required region (eastern Los Angeles County or western Orange County)"], "looksComplete": ["Organization name provided", "Organization type identified as nonprofit", "Mission statement included", "Project summary present", "Funding amount requested entered", "IRS 501(c)(3) status confirmed", "Formal evaluation plan confirmed", "Geographic focus specified"], "eligibilityNotes": ["Organization type (nonprofit) appears to meet the applicant eligibility requirements.", "Nonprofit status: appears to meet the 501(c)(3) requirement.", "Geographic focus: may not meet the requirement — this grant requires projects in eastern Los Angeles County or western Orange County. Please confirm your project location."], "needsClarification": ["Mission statement — add more specific language about who you serve and what you do", "Project summary — describe what you will do, for whom, and where in more detail"], "recommendedNextSteps": ["Complete the missing required items: Statement of need, Goals & objectives, Methods & activities, and others.", "Strengthen the following sections before applying: Mission statement, Project summary.", "Verify that your project or organization is located in the required region: eastern Los Angeles County or western Orange County."]}	55	2026-04-26 00:12:21.925906+00	2026-04-28 04:39:25.616+00
\.


--
-- Data for Name: grant_application_documents; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.grant_application_documents (id, application_id, file_name, storage_path, mime_type, file_size, document_type, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: human_reviews; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.human_reviews (id, application_id, reviewer_name, reviewer_email, decision, score, notes, section_feedback, completed_at, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: notifications; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.notifications (id, target_session_id, application_id, message, type, is_read, metadata, created_at) FROM stdin;
542c5dd6-d714-41e0-909d-03d8b18bf236	2141bb68-c600-4d3c-a82f-49675774ef7e	bee46001-50bc-4f8f-93d6-1fc06ffadd73	Your application for "Operating Grant (OpG) 2026-2027" has been approved with conditions. Please check the details and submit any required documents.	decision	t	{"action": "approve_conditions", "reason": "Should submit proof in 2 days"}	2026-04-28 03:49:27.603352+00
\.


--
-- PostgreSQL database dump complete
--

\unrestrict DR5C9Zl583Y19lC6MgYoo4UDq7R9JdyhG7I6Sv94V67yt72R6mhzNdV6FZWjmJB

