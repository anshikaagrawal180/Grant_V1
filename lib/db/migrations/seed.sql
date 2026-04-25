-- =============================================================================
-- Seed: seed.sql
-- Description: Representative sample data covering a complete end-to-end
--              scenario: one applicant → one grant → one application →
--              answers, a document, an AI review, a human review, and status
--              history entries.
--
-- Run AFTER 001_grant_admin_schema.sql in the Supabase SQL Editor.
-- =============================================================================

-- Use fixed UUIDs so the seed is idempotent (safe to re-run).
do $$
declare
  v_applicant_id  uuid := 'a1000000-0000-0000-0000-000000000001';
  v_grant_id      uuid := 'b2000000-0000-0000-0000-000000000001';
  v_app_id        uuid := 'c3000000-0000-0000-0000-000000000001';
  v_doc_id        uuid := 'd4000000-0000-0000-0000-000000000001';
  v_ai_review_id  uuid := 'e5000000-0000-0000-0000-000000000001';
  v_hr_id         uuid := 'f6000000-0000-0000-0000-000000000001';
begin

  -- ── applicants ─────────────────────────────────────────────────────────────
  insert into applicants (
    id, email, organization_name, contact_name, phone, address,
    organization_type, tax_id, profile
  ) values (
    v_applicant_id,
    'grants@greenvalleynpo.org',
    'Green Valley Community Services',
    'Maria Santos',
    '(408) 555-0192',
    '1400 Parkmoor Ave, San Jose, CA 95126',
    'nonprofit-501c3',
    '94-1234567',
    '{"duns": "123456789", "samRegistered": true, "yearsInOperation": 12}'
  )
  on conflict (id) do nothing;

  -- ── grants ─────────────────────────────────────────────────────────────────
  -- [RAG MODULE] synopsis and requirements are indexed by the RAG pipeline.
  insert into grants (
    id, external_id, title, agency_name, synopsis, eligibility,
    award_ceiling, award_floor, deadline, categories, requirements, is_active
  ) values (
    v_grant_id,
    'SJC-COMM-2026-001',
    'Community Resilience & Food Security Grant 2026',
    'City of San José — Office of Cultural Affairs',
    'Funds community-based organizations that provide food access, nutrition '
    'education, and emergency food assistance to low-income residents of '
    'San José. Priority is given to organizations serving ZIP codes with '
    'high food-insecurity rates.',
    'Must be a 501(c)(3) nonprofit operating in Santa Clara County for at '
    'least 3 years. Annual budget under $3M. Must serve primarily low-income '
    'households (AMI ≤ 80%).',
    75000,
    5000,
    '2026-09-30 23:59:59-07',
    '["food-security", "community-resilience", "nutrition"]',
    '{"reportingFrequency": "quarterly", "matchRequired": false, "maxGrantTerm": "24 months"}'
  )
  on conflict (id) do nothing;

  -- ── applications ───────────────────────────────────────────────────────────
  -- [AI AGENT] status is updated by the agent on each stage transition.
  -- [HUMAN REVIEW MODULE] status is read to populate the staff review queue.
  insert into applications (
    id, applicant_id, grant_id, status, pre_score, submitted_at, metadata
  ) values (
    v_app_id,
    v_applicant_id,
    v_grant_id,
    'under-review',
    82,
    '2026-08-15 17:30:00-07',
    '{"referenceNumber": "SJC-2026-GV-001", "reviewRound": 1}'
  )
  on conflict (id) do nothing;

  -- ── application_answers ────────────────────────────────────────────────────
  -- [AI AGENT] answers are upserted by the agent on every auto-save.
  -- [RAG MODULE] answer_text is read for contextual advice generation.
  insert into application_answers (application_id, question_key, question_label, answer_text)
  values
    (v_app_id, 'projectSummary', 'Project Summary',
     'Green Valley Community Services will expand our Community Kitchen '
     'program, increasing weekly meal distribution from 800 to 1,400 meals '
     'across four additional distribution sites in East San José.'),
    (v_app_id, 'needStatement', 'Statement of Need',
     'Over 62,000 San José residents experience food insecurity, '
     'concentrated in ZIP codes 95116, 95127, and 95148. Our 2025 intake '
     'data shows a 34% increase in households requesting emergency food '
     'assistance compared to 2023.'),
    (v_app_id, 'goals', 'Goals & Objectives',
     '1. Serve 1,400 unduplicated low-income households monthly by Q4 2026. '
     '2. Reduce reported hunger episodes by 40% among participants. '
     '3. Train 60 community volunteers in food-safe handling.'),
    (v_app_id, 'methods', 'Methods & Activities',
     'We will partner with three local schools as distribution hubs, '
     'establish a mobile pantry route, and hire one bilingual outreach '
     'coordinator to ensure Spanish-speaking households are reached.'),
    (v_app_id, 'targetPopulation', 'Target Population',
     'Primarily households earning ≤ 50% AMI in East San José, including '
     'immigrant families, seniors on fixed incomes, and households with '
     'children under 18.'),
    (v_app_id, 'evaluationPlan', 'Evaluation Plan',
     'We will track monthly service counts via our Apricot case management '
     'system, conduct quarterly participant surveys, and submit outcome '
     'reports to the City within 30 days of each quarter end.'),
    (v_app_id, 'budgetOverview', 'Budget Overview',
     'Requested: $62,500. Breakdown: staffing $38,000, food procurement '
     '$18,500, equipment/supplies $4,000, admin 3% ($2,000). No match '
     'required; we contribute $15,000 in-kind volunteer hours.'),
    (v_app_id, 'orgBackground', 'Organizational Background',
     'Founded in 2014, Green Valley CS holds a 501(c)(3) designation, '
     'a $1.2M annual budget, and a 12-person board. We have administered '
     '$2.8M in federal and local grants with zero audit findings.')
  on conflict (application_id, question_key) do update
    set answer_text = excluded.answer_text,
        updated_at  = now();

  -- ── application_documents ──────────────────────────────────────────────────
  -- [RAG MODULE] extracted_text will be indexed after server-side extraction.
  -- [SUPABASE STORAGE] storage_path is the object key in the `documents` bucket.
  insert into application_documents (
    id, application_id, file_name, storage_path, mime_type, file_size,
    extracted_text, document_type
  ) values (
    v_doc_id,
    v_app_id,
    'GreenValley_IRS_Determination.pdf',
    'applications/c3000000-0000-0000-0000-000000000001/d4000000-0000-0000-0000-000000000001/GreenValley_IRS_Determination.pdf',
    'application/pdf',
    245678,
    'Department of the Treasury Internal Revenue Service — This is to certify '
    'that Green Valley Community Services, EIN 94-1234567, is exempt from '
    'Federal income tax under section 501(c)(3) of the Internal Revenue Code.',
    'irs-determination-letter'
  )
  on conflict (id) do nothing;

  -- ── ai_reviews ─────────────────────────────────────────────────────────────
  -- [AI AGENT] all columns below are written by the AI pre-scoring pipeline.
  -- [HUMAN REVIEW MODULE] reads overall_score and section_scores for context.
  insert into ai_reviews (
    id, application_id, model, overall_score, grade, headline,
    strengths, areas_for_improvement, section_scores, constructive_feedback,
    raw_response
  ) values (
    v_ai_review_id,
    v_app_id,
    'gpt-4o',
    82,
    'B',
    'A well-grounded application with strong community ties and clear need evidence; budget justification needs more detail.',
    '["Compelling, data-backed need statement", "Specific, measurable goals with realistic timelines", "Demonstrated organizational track record with no audit findings"]',
    '["Budget breakdown lacks unit costs for food procurement", "Evaluation plan does not describe how survey instruments will be validated", "Methods section could strengthen the mobile pantry logistics narrative"]',
    '[
      {"key": "projectSummary",  "label": "Project Summary",         "score": 85, "clarity": 90, "feasibility": 82, "alignment": 83, "feedback": "Clear and concise. Quantified expansion target strengthens the opening."},
      {"key": "needStatement",   "label": "Statement of Need",        "score": 91, "clarity": 92, "feasibility": 90, "alignment": 91, "feedback": "Excellent use of local intake data. Cite the source dataset explicitly."},
      {"key": "goals",           "label": "Goals & Objectives",       "score": 84, "clarity": 88, "feasibility": 82, "alignment": 82, "feedback": "SMART objectives are well-formed. Add baseline metrics for hunger episode reduction."},
      {"key": "methods",         "label": "Methods & Activities",     "score": 78, "clarity": 80, "feasibility": 76, "alignment": 78, "feedback": "School partnership strategy is smart. Elaborate on mobile pantry frequency and routing plan."},
      {"key": "targetPopulation","label": "Target Population",        "score": 83, "clarity": 85, "feasibility": 82, "alignment": 82, "feedback": "Good demographic specificity. Consider adding language-access statistics for the Spanish-speaking population."},
      {"key": "evaluationPlan",  "label": "Evaluation Plan",          "score": 76, "clarity": 78, "feasibility": 74, "alignment": 76, "feedback": "Apricot reference is credible. Describe survey instrument and response-rate expectations."},
      {"key": "budgetOverview",  "label": "Budget Overview",          "score": 73, "clarity": 75, "feasibility": 72, "alignment": 72, "feedback": "Add per-unit food cost and number of meals per dollar to substantiate procurement line."},
      {"key": "orgBackground",   "label": "Organizational Background","score": 89, "clarity": 90, "feasibility": 88, "alignment": 89, "feedback": "Strong track record. Including two specific past grant outcomes would further reinforce credibility."}
    ]',
    'The application demonstrates a clear understanding of the target community''s needs and presents a realistic expansion plan. To strengthen the proposal before final submission, the applicant should address three areas. First, the budget narrative for food procurement ($18,500) lacks unit-cost data; adding a cost-per-meal figure (e.g. $1.30/meal × 14,230 meals) would immediately satisfy most reviewer questions about fiscal prudence. Second, the evaluation plan references Apricot case management data but does not describe the participant survey instrument, expected response rate, or how collected data will be analyzed — adding a half-page evaluation methodology would close this gap. Third, the methods section would benefit from a simple table or map showing the four new distribution sites, their service-area ZIP codes, and the mobile pantry weekly schedule to make the logistics concrete.',
    '{"model": "gpt-4o", "promptTokens": 3210, "completionTokens": 1845}'
  )
  on conflict (id) do nothing;

  -- ── human_reviews ─────────────────────────────────────────────────────────
  -- [HUMAN REVIEW MODULE] decision, score, and notes are set by the reviewer.
  insert into human_reviews (
    id, application_id, reviewer_name, reviewer_email, decision, score,
    notes, section_feedback, completed_at
  ) values (
    v_hr_id,
    v_app_id,
    'Carlos Vega',
    'c.vega@sanjoseca.gov',
    'request-revisions',
    78,
    'Strong application overall. Requesting clarification on budget unit costs and evaluation methodology before final approval.',
    '{
      "budgetOverview":  "Please provide per-meal cost and total meals to be served.",
      "evaluationPlan":  "Describe the survey instrument and expected response rate.",
      "methods":         "Include a distribution site map or table."
    }',
    '2026-09-10 14:22:00-07'
  )
  on conflict (id) do nothing;

  -- ── application_status_history ─────────────────────────────────────────────
  -- [AI AGENT] draft → submitted written by agent on form submission.
  -- [HUMAN REVIEW MODULE] subsequent transitions written by reviewer actions.
  insert into application_status_history (
    application_id, from_status, to_status, changed_by, reason, metadata
  ) values
    (v_app_id, null,             'draft',          'ai-agent',          'Application created',                        '{}'),
    (v_app_id, 'draft',          'scored',          'ai-agent',         'AI pre-scoring completed (score: 82)',         '{"score": 82, "model": "gpt-4o"}'),
    (v_app_id, 'scored',         'submitted',       'ai-agent',         'Applicant submitted final application',        '{"submittedAt": "2026-08-15T17:30:00-07:00"}'),
    (v_app_id, 'submitted',      'under-review',    'c.vega@sanjoseca.gov', 'Assigned to reviewer Carlos Vega',        '{"reviewRound": 1}'),
    (v_app_id, 'under-review',   'revision-requested', 'c.vega@sanjoseca.gov', 'Revisions requested before approval', '{"humanReviewId": "f6000000-0000-0000-0000-000000000001"}');

end $$;
