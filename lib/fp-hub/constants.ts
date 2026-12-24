/**
 * FP Financing Hub — fixed reference lists. Seeded into the database by
 * prisma/seed-fp-hub.ts; reference data (criteria, mechanisms, indicators) is
 * editable afterwards in the admin area, so nothing here needs a code change
 * to extend.
 */

/** The signed-in portal. */
export const FP_BASE_PATH = "/fp_financing_hub/portal";
/** The public library (no sign-in). */
export const FP_PUBLIC_PATH = "/fp_financing_hub";

/** The 15 country-workspace sections, in report order. */
export const WORKSPACE_SECTIONS = [
  { key: "overview", title: "Country overview", framework: null },
  { key: "fp_context", title: "Family planning context", framework: "RESULTS_ACCOUNTABILITY" },
  { key: "landscape", title: "Financing landscape", framework: "RESOURCE_MOBILISATION" },
  { key: "drm", title: "Domestic resource mobilisation", framework: "RESOURCE_MOBILISATION" },
  { key: "external", title: "External financing", framework: "POOLING_ALIGNMENT" },
  { key: "budget", title: "Budget allocation and execution", framework: "EXECUTION_SERVICE_DELIVERY" },
  { key: "commodities", title: "Commodity financing and supply-chain sustainability", framework: "ALLOCATION_PURCHASING" },
  { key: "mechanisms", title: "Financing mechanisms", framework: "ALLOCATION_PURCHASING" },
  { key: "pfm", title: "Public financial management", framework: "EXECUTION_SERVICE_DELIVERY" },
  { key: "fp2030", title: "FP2030 commitments and financing roadmap", framework: "RESULTS_ACCOUNTABILITY" },
  { key: "pea", title: "Political economy and stakeholder analysis", framework: null },
  { key: "gaps", title: "Financing gaps and sustainability", framework: "RESULTS_ACCOUNTABILITY" },
  { key: "recommendations", title: "Recommendations", framework: null },
  { key: "evidence", title: "Evidence and source library", framework: null },
  { key: "report", title: "Country report", framework: null },
] as const;

export type SectionKey = (typeof WORKSPACE_SECTIONS)[number]["key"];

/** Overarching analytical framework, applied identically in every country. */
export const FRAMEWORK = [
  { key: "RESOURCE_MOBILISATION", title: "Resource mobilisation" },
  { key: "POOLING_ALIGNMENT", title: "Pooling and alignment" },
  { key: "ALLOCATION_PURCHASING", title: "Allocation and purchasing" },
  { key: "EXECUTION_SERVICE_DELIVERY", title: "Budget execution and service delivery" },
  { key: "RESULTS_ACCOUNTABILITY", title: "Results, accountability and sustainability" },
] as const;

export const RESULT_LEVELS = ["INPUT", "PROCESS", "OUTPUT", "OUTCOME"] as const;

export const STAGE_LABELS = {
  COMMITMENT: "Commitment",
  APPROVED_ALLOCATION: "Approved allocation",
  REVISED_ALLOCATION: "Revised allocation",
  RELEASE: "Release / disbursement",
  EXPENDITURE: "Actual expenditure",
} as const;

/** FP2030 financing roadmap assessment — the ten dimensions. */
export const ROADMAP_CRITERIA = [
  { code: "D1", title: "Quality of the financing problem diagnosis", guidance: "Does the roadmap diagnose why FP financing is inadequate, unpredictable or unsustainable, using evidence?" },
  { code: "D2", title: "Clarity of financing targets", guidance: "Are targets specific, time-bound and measurable (amounts, shares, years)?" },
  { code: "D3", title: "Costing and financing gap analysis", guidance: "Is there a costed requirement, a mapping of available resources and an explicit gap?" },
  { code: "D4", title: "Domestic resource mobilisation strategy", guidance: "Are there concrete measures to raise and protect domestic FP financing?" },
  { code: "D5", title: "Financing mechanism options", guidance: "Are mechanisms (budget lines, insurance, RBF, pooled procurement…) assessed for feasibility?" },
  { code: "D6", title: "Integration into national planning and budgeting", guidance: "Is the roadmap linked to the MTEF, annual budget, health sector plan and PHC financing?" },
  { code: "D7", title: "Public financial management and budget execution", guidance: "Does it address release, execution and reporting bottlenecks?" },
  { code: "D8", title: "Commodity financing and security", guidance: "Does it secure financing for contraceptive procurement and the supply chain, incl. transition from donor supply?" },
  { code: "D9", title: "Institutional ownership and coordination", guidance: "Are owners, coordination structures and roles of MoH, MoF and partners clear?" },
  { code: "D10", title: "Accountability, monitoring and sustainability", guidance: "Are there indicators, tracking, review moments and sustainability provisions?" },
] as const;

export const MATURITY = [
  { key: "ABSENT", score: 0, label: "0 · Absent" },
  { key: "NASCENT", score: 1, label: "1 · Nascent" },
  { key: "DEVELOPING", score: 2, label: "2 · Developing" },
  { key: "ESTABLISHED", score: 3, label: "3 · Established" },
  { key: "STRONG_ADAPTIVE", score: 4, label: "4 · Strong or adaptive" },
  { key: "NOT_EVIDENCED", score: null, label: "Not evidenced" },
] as const;

export const RECOMMENDATION_AREAS = {
  DOMESTIC_RESOURCE_MOBILISATION: "Domestic resource mobilisation",
  FINANCING_MECHANISMS: "Financing mechanisms",
  PUBLIC_FINANCIAL_MANAGEMENT: "Public financial management",
  COMMODITY_FINANCING: "Commodity financing and supply-chain sustainability",
  INSTITUTIONAL_COORDINATION: "Institutional coordination and alignment",
  EQUITY_ACCOUNTABILITY_SUSTAINABILITY: "Equity, accountability and sustainability",
} as const;

/** Number of workspaces created at setup. Countries are added/renamed in the admin area. */
export const INITIAL_WORKSPACES = 6;

// ── Insights ──────────────────────────────────────────────────────────────────

/** Marks review-list entries that came from a loaded file rather than the hub's own search. */
export const LOADED_TOPIC = "Loaded list";

/** Topics insights are organised by, in display order. */
export const INSIGHT_THEMES: Record<string, string> = {
  BUDGET: "Government budgets",
  SPENDING: "Releases and spending",
  DONORS: "Donor funding",
  COMMODITIES: "Contraceptive commodities",
  POLICY: "Commitments and plans",
  MECHANISMS: "Financing mechanisms",
  SUSTAINABILITY: "Sustainability and transition",
  ACCOUNTABILITY: "Accountability and equity",
};

// ── Evidence ──────────────────────────────────────────────────────────────────

export const THEMES = [
  "Domestic resource mobilisation",
  "External financing",
  "Budget allocation and execution",
  "Public financial management",
  "Commodity financing and supply chain",
  "Financing mechanisms",
  "FP2030 commitments and roadmap",
  "Political economy and stakeholders",
  "Service delivery and outcomes",
  "Equity and rights",
  "Health financing (general)",
] as const;

export const DOC_TYPE_LABELS: Record<string, string> = {
  BUDGET_DOCUMENT: "Budget document",
  EXPENDITURE_REPORT: "Expenditure report",
  NATIONAL_HEALTH_ACCOUNTS: "National Health Accounts",
  RESOURCE_MAPPING: "Resource mapping",
  COSTED_IMPLEMENTATION_PLAN: "Costed implementation plan",
  FP2030_COMMITMENT: "FP2030 commitment",
  FINANCING_ROADMAP: "Financing roadmap",
  POLICY_OR_STRATEGY: "Policy or strategy",
  PROCUREMENT_OR_SUPPLY_PLAN: "Procurement or supply plan",
  DONOR_REPORT: "Donor report",
  SURVEY_REPORT: "Survey report",
  RESEARCH_OR_EVALUATION: "Research or evaluation",
  MEETING_OR_CONSULTATION_NOTE: "Meeting or consultation note",
  DATASET: "Dataset",
  PRESENTATION: "Presentation",
  WEB_PAGE: "Web page",
  OTHER: "Other",
};

export const EXTRACT_KIND_LABELS: Record<string, string> = {
  FINANCING_FIGURE: "Financing figure",
  BUDGET_ALLOCATION: "Budget allocation",
  BUDGET_RELEASE: "Budget release",
  EXPENDITURE: "Expenditure",
  COMMITMENT: "Commitment",
  FUNDING_GAP: "Funding gap",
  COSTED_REQUIREMENT: "Costed requirement",
  POLICY_COMMITMENT: "Policy commitment",
  ROADMAP_TARGET: "Roadmap target",
  INDICATOR_VALUE: "Indicator value",
  RECOMMENDATION: "Recommendation (in source)",
  IMPLEMENTATION_ARRANGEMENT: "Implementation arrangement",
  STAKEHOLDER_POSITION: "Stakeholder position",
  CONTEXT: "Context",
  OTHER: "Other",
};

/** Kinds whose value is a money figure (structured amount fields are shown). */
export const FIGURE_KINDS = ["FINANCING_FIGURE", "BUDGET_ALLOCATION", "BUDGET_RELEASE", "EXPENDITURE", "COMMITMENT", "FUNDING_GAP", "COSTED_REQUIREMENT"];

export const STATEMENT_LABELS: Record<string, string> = {
  REPORTED_FACT: "Reported fact",
  ANALYTICAL_INTERPRETATION: "Analytical interpretation",
  RECOMMENDATION: "Recommendation",
};

export const LOCATOR_LABELS: Record<string, string> = {
  PAGE: "Page",
  TABLE: "Table",
  SHEET_CELL: "Sheet / cell",
  ROW: "Row",
  SECTION: "Section",
  SLIDE: "Slide",
  URL: "Web page",
};

export const VALIDATION_LABELS: Record<string, string> = {
  PENDING_REVIEW: "Pending review",
  APPROVED: "Approved",
  AMENDED: "Approved with correction",
  REJECTED: "Rejected",
  REQUIRES_VALIDATION: "Requires validation",
  SUPERSEDED: "Superseded",
};

export const SCOPE_LABELS: Record<string, string> = {
  FP_TOTAL: "FP total",
  FP_COMMODITIES: "FP commodities",
  FP_SERVICE_DELIVERY: "FP service delivery",
  FP_PROGRAMME_MANAGEMENT: "FP programme management",
  FP_DEMAND_GENERATION: "FP demand generation",
  FP_SUPPLY_CHAIN: "FP supply chain",
  RH_INCLUDING_FP: "Reproductive health incl. FP",
  HEALTH_SECTOR_TOTAL: "Health sector total",
  OTHER: "Other",
};
