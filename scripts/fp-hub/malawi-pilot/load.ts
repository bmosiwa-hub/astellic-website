/**
 * Loads the Malawi pilot web sources as WEB_LINK documents with AI-extracted evidence
 * entries, all PENDING_REVIEW. Every quote is checked against the document's text on
 * the stated page before anything is written; one failed check writes nothing.
 *
 * texts/ holds the text of each public PDF as read on 2026-12-18 (page markers
 * as produced by lib/fp-hub/extract.ts). Source URLs are in the list below.
 *
 * Needs FP_HUB_DATABASE_URL (the hub database) and an FP Hub ADMIN member (seed --create-admin first).
 * Safe to re-run: a document whose web link is already in the library is skipped.
 *
 *   npx tsx --tsconfig tsconfig.json scripts/fp-hub/malawi-pilot/load.ts             check only
 *   npx tsx --tsconfig tsconfig.json scripts/fp-hub/malawi-pilot/load.ts --write     check, then load
 */
import { readFileSync } from "node:fs";
import { fpDb as prisma } from "@/lib/fp-hub/db";
import { auditEvent } from "@/lib/audit";
import { deserialize } from "@/lib/fp-hub/extract";
import { applyScale, normaliseAmount, type Scale } from "@/lib/fp-hub/amounts";
import { withRef } from "@/lib/fp-hub/refs";

const WRITE = process.argv.includes("--write");
const dir = `${process.cwd()}/scripts/fp-hub/malawi-pilot/texts`;
const AI_MODEL = "claude-opus-5-5 (Claude Code web research, 2026-12-18)";
const PAGE_NOTE = "Page references are PDF page positions (p. 1 = first page of the file), which can differ from page numbers printed on the pages.";

type Fig = { amount: string | null; scale?: Scale; currency?: string | null; stage?: string | null; scope?: string | null; period?: string | null; source?: string | null; agent?: string | null };
type Ind = { value: string | null; unit: string | null; population: string | null; period: string | null };
interface Entry { page: number; where?: string; kind: string; st?: string; theme: string; quote: string; summary: string; fig?: Fig; ind?: Ind; notes?: string; conf?: "HIGH" | "MEDIUM" | "LOW" }
interface Doc { file: string; title: string; publisher: string | null; year: number | null; period: string | null; docType: string; themes: string[]; url: string; notes: string; entries: Entry[] }

const BUDGET = "Budget allocation and execution";
const COMM = "Commodity financing and supply chain";
const EXT = "External financing";
const DRM = "Domestic resource mobilisation";
const ROAD = "FP2030 commitments and roadmap";
const POL = "Political economy and stakeholders";
const OUT = "Service delivery and outcomes";
const GOV = "Government of Malawi";
const PAI_LIST = "Publisher and fiscal year taken from PAI's listing page https://pai.org/resources/malawi-family-planning-budget-scorecard/ (the PDF text itself does not name PAI). Publication date not stated in the extracted text.";

const docs: Doc[] = [
  {
    file: "pai-1718.txt",
    title: "Malawi Family Planning Budget Scorecard (FY 2017/18)",
    publisher: "PAI",
    year: null,
    period: "FY 2017/18",
    docType: "RESEARCH_OR_EVALUATION",
    themes: [BUDGET, COMM, DRM],
    url: "https://res.cloudinary.com/dhu2eru5b/images/v1630074168/websites/pai2020/Malawi-Scorecard-2/Malawi-Scorecard-2.pdf",
    notes: `Civil-society budget scorecard (secondary analysis of Ministry of Health and Ministry of Finance data). ${PAI_LIST} The amount tables in this edition do not state a currency; the per-WRA row is in MWK.`,
    entries: [
      {
        page: 1, where: "Adequacy/sufficiency table", kind: "BUDGET_ALLOCATION", theme: BUDGET,
        quote: "Allocation Total Funding Need Percentage FP Program* 0 3,893,500,000 0% Contraceptives 78,750,000 3,087,973,128 2.55%",
        summary: "Government budget allocation for contraceptives in FY 2017/18: 78,750,000.",
        fig: { amount: "78,750,000", scale: "units", currency: null, stage: null, scope: "FP_COMMODITIES", period: "FY 2017/18", source: GOV },
        notes: "Currency not stated in this table (the per-WRA row is in MWK; later scorecards state all figures are in MWK): reviewer to confirm. Source label is 'Contraceptives'; mapped to FP commodities. Source says 'allocation' without saying approved or revised. Allocation source per p. 2: Reproductive Health Directorate Expenditure Workplan 2017-18.",
      },
      {
        page: 1, where: "Adequacy/sufficiency table", kind: "COSTED_REQUIREMENT", theme: COMM,
        quote: "Allocation Total Funding Need Percentage FP Program* 0 3,893,500,000 0% Contraceptives 78,750,000 3,087,973,128 2.55%",
        summary: "Total funding need for contraceptives in FY 2017/18: 3,087,973,128.",
        fig: { amount: "3,087,973,128", scale: "units", currency: null, scope: "FP_COMMODITIES", period: "FY 2017/18" },
        notes: "Funding need source per p. 2: 2017 Quantification of Health Commodities in Malawi (USAID GHSC-PSM and Ministry of Health). Currency not stated in this table.",
      },
      {
        page: 1, where: "Adequacy/sufficiency table", kind: "COSTED_REQUIREMENT", theme: BUDGET,
        quote: "Allocation Total Funding Need Percentage FP Program* 0 3,893,500,000 0%",
        summary: "Total funding need for FP programmes (non-commodity) in FY 2017/18: 3,893,500,000; government allocation 0.",
        fig: { amount: "3,893,500,000", scale: "units", currency: null, scope: null, period: "FY 2017/18" },
        notes: "INCONSISTENT WITHIN THE SOURCE: the Performance and ownership table on the same page gives the FP Program funding need as 3,899,000,000. Need source per p. 2: Malawi CIP for FP 2016-2020. Scope left empty: 'FP Program' is PAI's category, not one of ours.",
        conf: "MEDIUM",
      },
      {
        page: 1, where: "Budget execution table", kind: "EXPENDITURE", theme: BUDGET,
        quote: "Expenditure Allocation Percentage FP Program* N/A N/A N/A Contraceptives 67,988,640 78,750,000 86%",
        summary: "Government expenditure on contraceptives in FY 2017/18: 67,988,640 (86% of the 78,750,000 allocation).",
        fig: { amount: "67,988,640", scale: "units", currency: null, stage: "EXPENDITURE", scope: "FP_COMMODITIES", period: "FY 2017/18", source: GOV },
        notes: "Expenditure source per p. 2: Reproductive Health Directorate Detailed Expenditure Performance Report as at 30th June 2018. Currency not stated in this table.",
      },
      {
        page: 1, where: "Priority table", kind: "BUDGET_ALLOCATION", theme: BUDGET,
        quote: "Allocation Total Health Budget Percentage FP Program* 0 74,299,045,972 0% Contraceptives 78,750,000 74,299,045,972 0.11%",
        summary: "Total government budget allocation to the Ministry of Health in FY 2017/18: 74,299,045,972; contraceptives were 0.11% of it.",
        fig: { amount: "74,299,045,972", scale: "units", currency: null, stage: "APPROVED_ALLOCATION", scope: "OTHER", period: "FY 2017/18", source: GOV, agent: "Ministry of Health (Vote 310)" },
        notes: "Ministry of Health vote, not total health sector spending. Source per p. 2: Approved 2017-18 Financial Statement, Budget Document No. 3 (Vote 310).",
      },
      {
        page: 1, where: "footnote", kind: "CONTEXT", theme: BUDGET,
        quote: "* No dedicated budget line for Family Planning Programs in Malawi’s budget",
        summary: "In FY 2017/18 Malawi's budget had no dedicated line for FP programmes (only for contraceptives).",
      },
      {
        page: 2, where: "Recommendations", kind: "CONTEXT", theme: BUDGET,
        quote: "In 2017/18, the majority of funds (94 percent) were spent in the last month (June 2018).",
        summary: "94% of FY 2017/18 contraceptive funds were spent in the last month of the fiscal year (June 2018).",
      },
    ],
  },
  {
    file: "pai-a.txt",
    title: "Family Planning (FP) Budget Scorecard (FY 2018/19): Malawi",
    publisher: "PAI",
    year: null,
    period: "FY 2018/19",
    docType: "RESEARCH_OR_EVALUATION",
    themes: [BUDGET, COMM, EXT],
    url: "https://res.cloudinary.com/dhu2eru5b/images/v1630049782/websites/pai2020/Malawi-2020-FP-Budget-Scorecard-English_29829d43f4/Malawi-2020-FP-Budget-Scorecard-English_29829d43f4.pdf",
    notes: `Civil-society budget scorecard. ${PAI_LIST} States: "All currency in Malawian kwacha (MWK)".`,
    entries: [
      {
        page: 1, where: "Adequacy/sufficiency", kind: "BUDGET_ALLOCATION", theme: BUDGET,
        quote: "0 allocated / 3.9 billion needed 82.7 million allocated / 5.9 billion needed",
        summary: "Government budget allocation for FP commodities in FY 2018/19: MWK 82.7 million (1.4% of the MWK 5.9 billion need).",
        fig: { amount: "82.7", scale: "millions", currency: "MWK", scope: "FP_COMMODITIES", period: "FY 2018/19", source: GOV },
        notes: "Rounded as printed. Allocation source per p. 2: Reproductive Health Department Expenditure Work Plan 2018/19. Source says 'allocated' without saying approved or revised. PAI's web page describes a 126% increase from MWK 82.7 million (FY 2018/19) to MWK 187 million (FY 2019/20).",
      },
      {
        page: 1, where: "Adequacy/sufficiency", kind: "COSTED_REQUIREMENT", theme: COMM,
        quote: "0 allocated / 3.9 billion needed 82.7 million allocated / 5.9 billion needed",
        summary: "Total funding need for FP commodities in FY 2018/19: MWK 5.9 billion.",
        fig: { amount: "5.9", scale: "billions", currency: "MWK", scope: "FP_COMMODITIES", period: "FY 2018/19" },
        notes: "Need source per p. 2: 2018 Quantification of Health Commodities in Malawi (USAID GHSC-PSM and MoH). Rounded as printed.",
      },
      {
        page: 1, where: "Adequacy/sufficiency", kind: "COSTED_REQUIREMENT", theme: BUDGET,
        quote: "0 allocated / 3.9 billion needed 82.7 million allocated / 5.9 billion needed",
        summary: "Total funding need for FP programmes (information, counselling, training) in FY 2018/19: MWK 3.9 billion; government allocation 0.",
        fig: { amount: "3.9", scale: "billions", currency: "MWK", scope: null, period: "FY 2018/19" },
        notes: "PAI defines FP programs as education and information services, counselling, and health-worker training (footnote, p. 1). Need source: Malawi CIP for FP 2016-2020. Scope left empty.",
      },
      {
        page: 1, where: "Budget execution", kind: "EXPENDITURE", theme: BUDGET,
        quote: "% of expenditure of government budget allocation N/A 73% 0 spent / 0 allocated 60.3 million spent / 82.7 million allocated",
        summary: "Government expenditure on FP commodities in FY 2018/19: MWK 60.3 million (73% of the allocation).",
        fig: { amount: "60.3", scale: "millions", currency: "MWK", stage: "EXPENDITURE", scope: "FP_COMMODITIES", period: "FY 2018/19", source: GOV },
        notes: "Expenditure source per p. 2: 2018/19 Vote 310 Itemised Expenditure Report, MoH. Rounded as printed.",
      },
      {
        page: 1, where: "Priority", kind: "BUDGET_ALLOCATION", theme: BUDGET,
        quote: "0 allocated / 75.1 billion MoH budget 82.7 million allocated / 75.1 billion MoH budget",
        summary: "Total Ministry of Health budget in FY 2018/19: MWK 75.1 billion; FP commodities were 0.1% of it.",
        fig: { amount: "75.1", scale: "billions", currency: "MWK", stage: "APPROVED_ALLOCATION", scope: "OTHER", period: "FY 2018/19", source: GOV, agent: "Ministry of Health (Vote 310)" },
        notes: "Ministry of Health vote, not total health sector spending. Source per p. 2: Approved 2018/19 Financial Statement, Budget Document No. 3 (Vote 310).",
      },
      {
        page: 1, where: "Trend data", kind: "CONTEXT", theme: EXT,
        quote: "No budget line, allocation, disbursement nor expenditure for FP programs. They are fully donor funded.",
        summary: "In FY 2018/19 FP programmes (non-commodity) had no government budget line or funding and were fully donor funded.",
      },
      {
        page: 1, where: "Trend data", kind: "CONTEXT", theme: BUDGET,
        quote: "While the FP commodities allocation increased nominally in each of the three years, the allocation as a share of the funding need increased from 1.8% in FY 2016/17 to 2.6% in FY 2017/18 and then dropped to 1.4% in FY 2018/19.",
        summary: "FP commodities allocation as a share of the funding need: 1.8% (FY 2016/17), 2.6% (FY 2017/18), 1.4% (FY 2018/19).",
        notes: "The FY 2017/18 scorecard gives 2.55% for FY 2017/18 (rounded here to 2.6%).",
      },
      {
        page: 1, where: "FP Budget Recommendations", kind: "RECOMMENDATION", st: "RECOMMENDATION", theme: BUDGET,
        quote: "Increase FP commodities allocation to 5% of the total funding need.",
        summary: "PAI recommends raising the FP commodities allocation to 5% of the total funding need.",
      },
    ],
  },
  {
    file: "pai-b.txt",
    title: "Family Planning (FP) Budget Scorecard (FY 2019/20): Malawi",
    publisher: "PAI",
    year: null,
    period: "FY 2019/20",
    docType: "RESEARCH_OR_EVALUATION",
    themes: [BUDGET, COMM, EXT],
    url: "https://res.cloudinary.com/dhu2eru5b/images/v1653677371/websites/pai2020/Malawi-FY19-20-Budget-Scorecard-English_30493bf5a4/Malawi-FY19-20-Budget-Scorecard-English_30493bf5a4.pdf",
    notes: `Civil-society budget scorecard. ${PAI_LIST} States: "All currency in Malawian kwacha (MWK)".`,
    entries: [
      {
        page: 1, where: "Adequacy/sufficiency", kind: "BUDGET_ALLOCATION", theme: BUDGET,
        quote: "0 allocated / 3.79 billion needed 187 million allocated / 12.72 billion needed",
        summary: "Government budget allocation for FP commodities in FY 2019/20: MWK 187 million (1.5% of the MWK 12.72 billion need).",
        fig: { amount: "187", scale: "millions", currency: "MWK", scope: "FP_COMMODITIES", period: "FY 2019/20", source: GOV },
        notes: "Allocation source per p. 2: Ministry of Health Budget & Expenditure Report FY 2019/20 (from DHIS). Source says 'allocated' without saying approved or revised.",
      },
      {
        page: 1, where: "Adequacy/sufficiency", kind: "COSTED_REQUIREMENT", theme: COMM,
        quote: "0 allocated / 3.79 billion needed 187 million allocated / 12.72 billion needed",
        summary: "Total funding need for FP commodities in FY 2019/20: MWK 12.72 billion.",
        fig: { amount: "12.72", scale: "billions", currency: "MWK", scope: "FP_COMMODITIES", period: "FY 2019/20" },
        notes: "Need source per p. 2: 2019 Quantification of Health Commodities in Malawi. More than double the FY 2018/19 need (MWK 5.9 billion): check whether the quantification's scope changed before comparing years.",
      },
      {
        page: 1, where: "Adequacy/sufficiency", kind: "COSTED_REQUIREMENT", theme: BUDGET,
        quote: "0 allocated / 3.79 billion needed 187 million allocated / 12.72 billion needed",
        summary: "Total funding need for FP programmes in FY 2019/20: MWK 3.79 billion; government allocation 0.",
        fig: { amount: "3.79", scale: "billions", currency: "MWK", scope: null, period: "FY 2019/20" },
        notes: "Need source: Malawi CIP for FP 2016-2020. Scope left empty (PAI's 'FP programs' category).",
      },
      {
        page: 1, where: "Budget execution", kind: "EXPENDITURE", theme: BUDGET,
        quote: "% of expenditure of government budget allocation N/A 100% 0 spent / 0 allocated 187 million spent / 187 million allocated",
        summary: "Government expenditure on FP commodities in FY 2019/20: MWK 187 million (100% of the allocation).",
        fig: { amount: "187", scale: "millions", currency: "MWK", stage: "EXPENDITURE", scope: "FP_COMMODITIES", period: "FY 2019/20", source: GOV },
        notes: "Expenditure source per p. 2: IFMIS, Planning and Policy Development Department, MoH.",
      },
      {
        page: 1, where: "Timeliness", kind: "CONTEXT", theme: BUDGET,
        quote: "0 disbursed as scheduled / 0 allocated 0 disbursed as scheduled / 187 million allocated (disbursement schedule: full allocation to be disbursed in Q1; full allocation disbursed in Q4)",
        summary: "In FY 2019/20 the FP commodities allocation was scheduled for release in Q1 but was released in Q4.",
      },
      {
        page: 1, where: "Priority", kind: "BUDGET_ALLOCATION", theme: BUDGET,
        quote: "0 allocated / 87.05 billion MoH budget 187 million allocated / 87.05 billion MoH budget",
        summary: "Total Ministry of Health budget in FY 2019/20: MWK 87.05 billion; FP commodities were 0.2% of it.",
        fig: { amount: "87.05", scale: "billions", currency: "MWK", stage: "APPROVED_ALLOCATION", scope: "OTHER", period: "FY 2019/20", source: GOV, agent: "Ministry of Health (Vote 310)" },
        notes: "Ministry of Health vote. Source per p. 2: Approved 2019/20 Financial Statement, Budget Document No. 3 (Vote 310).",
      },
      {
        page: 1, where: "Trend data", kind: "CONTEXT", theme: BUDGET,
        quote: "The government fully spent the FP commodities allocation in FY 2019/20. In the previous three fiscal years, the expenditure rates of the FP commodities allocations were 73%, 86% and 74%, respectively.",
        summary: "FP commodities budget execution: 100% in FY 2019/20; 73%, 86% and 74% in the three previous fiscal years.",
        notes: "Order matches the FY 2018/19 scorecard: 73% (FY 2018/19), 86% (FY 2017/18), 74% (FY 2016/17).",
      },
      {
        page: 1, where: "FP Budget Recommendations", kind: "RECOMMENDATION", st: "RECOMMENDATION", theme: BUDGET,
        quote: "MoF to disburse FP commodities allocation as scheduled to allow expenditure to be done within the same fiscal year.",
        summary: "PAI recommends that the Ministry of Finance release the FP commodities allocation on schedule.",
      },
    ],
  },
  {
    file: "pmnch.txt",
    title: "Investing in life-saving commodities for women, children, and adolescents - lessons from Malawi: PMNCH success stories",
    publisher: "World Health Organization (host of PMNCH)",
    year: 2025,
    period: null,
    docType: "RESEARCH_OR_EVALUATION",
    themes: [DRM, COMM, POL],
    url: "https://pmnch.who.int/docs/librariesprovider9/meeting-reports/malawi---success-story-2025.pdf?sfvrsn=3cd65997_1",
    notes: "Advocacy case study based on 23 documents and four key informant interviews (p. 2). Suggested citation gives DOI https://doi.org/10.2471/B09593. Its budget figures are secondary (cites PAI and AFIDEP). The timeline graphic on p. 4 lists MK 26, 79, 83, 187, 475 and 770 million, but the years cannot be matched to amounts from the text, so those were not entered.",
    entries: [
      {
        page: 1, kind: "BUDGET_ALLOCATION", theme: DRM,
        quote: "Between 2019 and 2025, the Government of Malawi increased their domestic budget for family planning commodities tenfold- from MK 79 million in 2018 to MK 770 million allocated in the 2025/2026 budget.",
        summary: "Government allocation for FP commodities in the 2025/26 budget: MK 770 million (reported as up from MK 79 million in 2018).",
        fig: { amount: "770", scale: "millions", currency: "MWK", scope: "FP_COMMODITIES", period: "2025/2026", source: GOV },
        notes: "Secondary source: cites PAI and AFIDEP (refs 1, 2); confirm against the Approved 2025/26 Financial Statement. Source writes 'MK' (Malawi kwacha, ISO MWK). The sentence's years are inconsistent ('Between 2019 and 2025' vs 'in 2018'); MK 79 million matches PAI's FY 2017/18 allocation of 78,750,000. Footnote: inflation has affected the real value. Nominal figures: do not compute a real-terms change from this.",
        conf: "MEDIUM",
      },
      {
        page: 4, kind: "IMPLEMENTATION_ARRANGEMENT", theme: COMM,
        quote: "Malawi channels their FP budget funds through UNFPA to secure quality- assured products at lower costs through global pooled procurement—reducing stockout risks and aligning with international supply chains (8).",
        summary: "Malawi's government FP commodity budget is spent through UNFPA's global pooled procurement.",
        notes: "Source (8) is key informant interviews, July 2025. 'quality- assured' is hyphenated across a line break in the PDF.",
      },
      {
        page: 3, kind: "POLICY_COMMITMENT", theme: ROAD,
        quote: "For example, at the London Family Planning Summit in 2012, the Government of Malawi committed to elevating the Reproductive Health Unit into a Reproductive Health Directorate, creating a family planning budget line item, and finalising the Population Policy by the end of 2012 [Figure 2] (10).",
        summary: "At the 2012 London Summit Malawi committed to create an FP budget line, a Reproductive Health Directorate and a Population Policy.",
      },
      {
        page: 3, kind: "CONTEXT", theme: BUDGET,
        quote: "The global commitment enabled country stakeholders to advocate parliamentarians and negotiate with the Ministry of Finance for a new budget line, reflected first in the 2013/2014 budget year (14).",
        summary: "The FP budget line first appeared in the 2013/14 budget.",
        notes: "Consistent with PAI FY 2017/18 scorecard (p. 2): FP Commodities budget line created in 2013.",
      },
      {
        page: 2, kind: "STAKEHOLDER_POSITION", theme: POL,
        quote: "Parliamentarians, particularly those in the Standing Committee on Health and the Women’s Caucus,(9) were key champions, working closely with civil society and MOH to use budget analysis and evidence to build a compelling investment case (5).",
        summary: "The parliamentary Health Committee and Women's Caucus championed higher FP budget allocations.",
      },
      {
        page: 5, kind: "CONTEXT", theme: EXT,
        quote: "With the reduction and planned withdrawal of donor support in 2025, there is renewed sense of urgency, catalysing government action to increase domestic resource mobilisation for FP (8).",
        summary: "Donor support for FP is being reduced and withdrawn from 2025, pushing the government toward domestic financing.",
        notes: "Source (8) is key informant interviews, July 2025.",
      },
    ],
  },
  {
    file: "commitment.txt",
    title: "Government of Malawi FP2030 Commitments",
    publisher: "Government of Malawi, Ministry of Health",
    year: null,
    period: null,
    docType: "FP2030_COMMITMENT",
    themes: [ROAD, DRM, OUT],
    url: "https://fp2030.org/wp-content/uploads/2026/10/Government-of-Malawi-declaration-FP2030-Commitments-5-3.pdf",
    notes: "Linked from https://www.fp2030.org/commitment-maker/malawi/ under 2023 'Commitment Documents'. Publication date not stated in the extracted text. Declaration signed by the Minister of Health (p. 2). 24 pages.",
    entries: [
      {
        page: 2, kind: "ROADMAP_TARGET", theme: ROAD,
        quote: "1. Malawi re-commits to increase mCPR among all women to 60% by 2030 from a baseline of 48.9% in 2020.",
        summary: "Target: mCPR among all women of 60% by 2030 (baseline 48.9% in 2020).",
      },
      {
        page: 2, kind: "INDICATOR_VALUE", theme: OUT,
        quote: "1. Malawi re-commits to increase mCPR among all women to 60% by 2030 from a baseline of 48.9% in 2020.",
        summary: "mCPR among all women was 48.9% in 2020 (commitment baseline).",
        ind: { value: "48.9", unit: "%", population: "All women", period: "2020" },
        notes: "Baseline as stated in the commitment; source estimate (e.g. Track20/FPET) not named here.",
      },
      {
        page: 2, kind: "POLICY_COMMITMENT", theme: DRM,
        quote: "4. Likewise, Malawi is committed to increasing the budgetary allocation for family planning (FP) commodities, FP, and youth programming.",
        summary: "Malawi commits to increase budget allocations for FP commodities, FP and youth programming.",
        notes: "No amount, baseline or date given for this commitment.",
      },
      {
        page: 7, kind: "POLICY_COMMITMENT", theme: DRM,
        quote: "With the current dwindling finance climate, Malawi commits to secure resources for implementation of the FP2030 commitments the FP Costed implementation Plan (CIP) and its successor CIP.",
        summary: "Objective 7: secure resources to implement the FP2030 commitments, the FP CIP and its successor.",
      },
      {
        page: 16, kind: "ROADMAP_TARGET", theme: DRM,
        quote: "Improve allocation for SRHR program to reach 30% of the total health budget",
        summary: "Strategy under Commitment 7: raise the SRHR programme allocation to 30% of the total health budget (timeline 2030).",
        notes: "Listed under 'Strategies/ Accountability Mechanisms' with 'Timeline: 2030'. SRHR is broader than FP. A parallel strategy targets 30% of district health budgets.",
      },
      {
        page: 6, kind: "ROADMAP_TARGET", theme: COMM,
        quote: "Malawi therefore commits to reduce FP commodity stock-out levels to a minimum of 5% across all levels (central level and service delivery points).",
        summary: "Target: FP commodity stock-outs at no more than 5% at all levels.",
        notes: "Text says 'minimum'; the indicator on p. 14 says '(maximum of 5%)'. Read as a ceiling.",
      },
      {
        page: 6, kind: "ROADMAP_TARGET", theme: OUT,
        quote: "Malawi and its key stakeholders therefore commit to reduce teen childbearing from 29% to 20% and end child marriages by 2030.",
        summary: "Target: teen childbearing from 29% to 20%, and end child marriage, by 2030.",
      },
      {
        page: 22, where: "Annex 2", kind: "CONTEXT", theme: EXT,
        quote: "Among others, Malawi realizes that its FP budget is financed from by donors up to 95%, and the country wants to explore means of transition to domestic financing.",
        summary: "The commitment states that up to 95% of Malawi's FP budget is donor financed.",
        notes: "No year or definition of 'FP budget' given; don't use as a ratio without a defined numerator and denominator.",
        conf: "MEDIUM",
      },
      {
        page: 19, where: "Annex (consultation record)", kind: "CONTEXT", st: "ANALYTICAL_INTERPRETATION", theme: ROAD,
        quote: "For FP2030, the mCPR will still be set at 60%, even though statistics show that its unlikely to be achieved",
        summary: "The consultation record notes that the 60% mCPR target was kept although data suggested it was unlikely to be met.",
      },
    ],
  },
];

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

(async () => {
  const country = await prisma.fpCountry.findFirst({ where: { isoCode: "MWI" } });
  const member = await prisma.fpMember.findFirst({ where: { role: "ADMIN" }, include: { user: true } });
  if (!country || !member) throw new Error("Malawi workspace or admin member not found");

  // 1. Check every quote against its page before writing anything.
  let bad = 0;
  const texts = new Map<string, string>();
  for (const d of docs) {
    const raw = readFileSync(`${dir}/${d.file}`, "utf8");
    texts.set(d.file, raw);
    const pages = deserialize(raw);
    for (const e of d.entries) {
      const pageText = pages.find((p) => p.locator === `p. ${e.page}`)?.text;
      if (!pageText || !norm(pageText).includes(norm(e.quote))) {
        bad++;
        console.log(`QUOTE NOT FOUND  ${d.file} p.${e.page}: ${e.quote.slice(0, 80)}`);
      }
      if (e.fig?.amount && normaliseAmount(e.fig.amount) === null) { bad++; console.log("BAD AMOUNT", e.fig.amount); }
    }
  }
  const total = docs.reduce((n, d) => n + d.entries.length, 0);
  console.log(`${docs.length} documents, ${total} entries, ${bad} problems`);
  if (bad || !WRITE) { await prisma.$disconnect(); process.exit(bad ? 1 : 0); }

  const ctx = { userId: member.userId, userEmail: member.user.email ?? "", userName: member.user.name ?? "", userRole: `FP_${member.role}`, ipAddress: "local-script", userAgent: "Claude Code: Malawi pilot web-source load" };

  // 2. Write documents and entries.
  for (const d of docs) {
    const raw = texts.get(d.file)!;
    const existing = await prisma.fpSourceDocument.findFirst({ where: { sourceUrl: d.url, deletedAt: null } });
    if (existing) { console.log(`skip (already loaded) ${existing.ref} ${d.title}`); continue; }
    const doc = await withRef(
      "DOC",
      async () => (await prisma.fpSourceDocument.findFirst({ where: { ref: { startsWith: "DOC-" } }, orderBy: { ref: "desc" }, select: { ref: true } }))?.ref ?? null,
      (ref) => prisma.fpSourceDocument.create({
        data: {
          ref, countryId: country.id, title: d.title, publisher: d.publisher, publicationYear: d.year, reportingPeriod: d.period,
          docType: d.docType as never, themes: d.themes, fileKind: "WEB_LINK", sourceUrl: d.url,
          extractedText: raw, textStatus: "OK", textWarnings: [PAGE_NOTE], segmentCount: deserialize(raw).length,
          notes: `${d.notes}\n\nFound, read and entered by Claude (AI) from the public web link on 2026-12-18; every entry awaits human review.`,
          confidential: false, uploadedById: member.id,
        },
      }),
    );
    await auditEvent(ctx, { action: "CREATE", entityType: "FpSourceDocument", entityId: doc.id, newValue: { ref: doc.ref, title: doc.title, countryId: doc.countryId, sourceUrl: doc.sourceUrl } }, prisma);
    console.log(`${doc.ref}  ${d.title}`);

    for (const e of d.entries) {
      const value: Record<string, string | null> = {};
      if (e.fig) {
        const asReported = e.fig.amount ? normaliseAmount(e.fig.amount) : null;
        const scale = e.fig.scale ?? "units";
        Object.assign(value, {
          amount: asReported ? applyScale(asReported, scale) : null, amountAsReported: asReported, scale: asReported ? scale : null,
          currency: e.fig.currency ?? null, stage: e.fig.stage ?? null, scope: e.fig.scope ?? null,
          period: e.fig.period ?? null, source: e.fig.source ?? null, agent: e.fig.agent ?? null,
        });
      } else if (e.ind) Object.assign(value, e.ind);
      value.text = e.summary;
      const locator = `p. ${e.page}${e.where ? `, ${e.where}` : ""}`;
      const ex = await withRef(
        "EV",
        async () => (await prisma.fpEvidenceExtract.findFirst({ where: { ref: { startsWith: "EV-" } }, orderBy: { ref: "desc" }, select: { ref: true } }))?.ref ?? null,
        (ref) => prisma.fpEvidenceExtract.create({
          data: {
            ref, countryId: country.id, documentId: doc.id, locatorType: "PAGE", locator, quote: e.quote, kind: e.kind as never,
            statementType: (e.st ?? "REPORTED_FACT") as never, thematicCategory: e.theme, summary: e.summary, originalValue: value,
            origin: "AI_EXTRACTED", aiModel: AI_MODEL, confidence: e.conf ?? "HIGH", notes: e.notes ?? null, createdById: member.id,
          },
        }),
      );
      await prisma.fpValidationEvent.create({ data: { entityType: "FpEvidenceExtract", entityId: ex.id, action: "CREATE", toStatus: "PENDING_REVIEW", after: value, actorId: member.id } });
      await auditEvent(ctx, { action: "CREATE", entityType: "FpEvidenceExtract", entityId: ex.id, newValue: { ref: ex.ref, documentId: doc.id, locator, kind: e.kind, value } }, prisma);
      console.log(`   ${ex.ref}  ${e.kind}  ${locator}`);
    }
  }
  await prisma.$disconnect();
})().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
