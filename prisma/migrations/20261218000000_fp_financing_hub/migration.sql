-- CreateEnum
CREATE TYPE "FpRole" AS ENUM ('ADMIN', 'ANALYST', 'REVIEWER', 'READ_ONLY');

-- CreateEnum
CREATE TYPE "FpCountryStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'UNDER_REVIEW', 'COMPLETE');

-- CreateEnum
CREATE TYPE "FpSectionStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'DRAFT_COMPLETE', 'REVIEWED');

-- CreateEnum
CREATE TYPE "FpDocType" AS ENUM ('BUDGET_DOCUMENT', 'EXPENDITURE_REPORT', 'NATIONAL_HEALTH_ACCOUNTS', 'RESOURCE_MAPPING', 'COSTED_IMPLEMENTATION_PLAN', 'FP2030_COMMITMENT', 'FINANCING_ROADMAP', 'POLICY_OR_STRATEGY', 'PROCUREMENT_OR_SUPPLY_PLAN', 'DONOR_REPORT', 'SURVEY_REPORT', 'RESEARCH_OR_EVALUATION', 'MEETING_OR_CONSULTATION_NOTE', 'DATASET', 'PRESENTATION', 'WEB_PAGE', 'OTHER');

-- CreateEnum
CREATE TYPE "FpFileKind" AS ENUM ('PDF', 'WORD', 'EXCEL', 'CSV', 'POWERPOINT', 'WEB_LINK', 'OTHER');

-- CreateEnum
CREATE TYPE "FpExtractionStatus" AS ENUM ('NOT_REQUESTED', 'QUEUED', 'RUNNING', 'COMPLETED', 'FAILED', 'BLOCKED_NO_AI_CONSENT');

-- CreateEnum
CREATE TYPE "FpLocatorType" AS ENUM ('PAGE', 'TABLE', 'SHEET_CELL', 'ROW', 'SECTION', 'SLIDE', 'URL');

-- CreateEnum
CREATE TYPE "FpExtractKind" AS ENUM ('FINANCING_FIGURE', 'BUDGET_ALLOCATION', 'BUDGET_RELEASE', 'EXPENDITURE', 'COMMITMENT', 'FUNDING_GAP', 'COSTED_REQUIREMENT', 'POLICY_COMMITMENT', 'ROADMAP_TARGET', 'INDICATOR_VALUE', 'RECOMMENDATION', 'IMPLEMENTATION_ARRANGEMENT', 'STAKEHOLDER_POSITION', 'CONTEXT', 'OTHER');

-- CreateEnum
CREATE TYPE "FpStatementType" AS ENUM ('REPORTED_FACT', 'ANALYTICAL_INTERPRETATION', 'RECOMMENDATION');

-- CreateEnum
CREATE TYPE "FpOrigin" AS ENUM ('AI_EXTRACTED', 'MANUAL', 'IMPORTED');

-- CreateEnum
CREATE TYPE "FpValidationStatus" AS ENUM ('PENDING_REVIEW', 'APPROVED', 'AMENDED', 'REJECTED', 'REQUIRES_VALIDATION', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "FpConfidence" AS ENUM ('HIGH', 'MEDIUM', 'LOW');

-- CreateEnum
CREATE TYPE "FpFinancingStage" AS ENUM ('COMMITMENT', 'APPROVED_ALLOCATION', 'REVISED_ALLOCATION', 'RELEASE', 'EXPENDITURE');

-- CreateEnum
CREATE TYPE "FpSourceType" AS ENUM ('GOVERNMENT_DOMESTIC', 'EXTERNAL_BILATERAL', 'EXTERNAL_MULTILATERAL', 'EXTERNAL_PRIVATE_FOUNDATION', 'EXTERNAL_OTHER', 'DOMESTIC_PRIVATE', 'HOUSEHOLD_OUT_OF_POCKET', 'INSURANCE', 'OTHER');

-- CreateEnum
CREATE TYPE "FpScope" AS ENUM ('FP_TOTAL', 'FP_COMMODITIES', 'FP_SERVICE_DELIVERY', 'FP_PROGRAMME_MANAGEMENT', 'FP_DEMAND_GENERATION', 'FP_SUPPLY_CHAIN', 'RH_INCLUDING_FP', 'HEALTH_SECTOR_TOTAL', 'OTHER');

-- CreateEnum
CREATE TYPE "FpMaturity" AS ENUM ('ABSENT', 'NASCENT', 'DEVELOPING', 'ESTABLISHED', 'STRONG_ADAPTIVE', 'NOT_EVIDENCED');

-- CreateEnum
CREATE TYPE "FpStakeholderCategory" AS ENUM ('GOVERNMENT', 'MINISTRY_OF_HEALTH', 'MINISTRY_OF_FINANCE', 'PARLIAMENT', 'DEVELOPMENT_PARTNER', 'UN_AGENCY', 'CIVIL_SOCIETY', 'PRIVATE_SECTOR', 'PROFESSIONAL_ASSOCIATION', 'RESEARCH_INSTITUTION', 'COMMUNITY_ORGANISATION', 'OTHER');

-- CreateEnum
CREATE TYPE "FpPositionBasis" AS ENUM ('DOCUMENTED', 'ANALYTICAL_HYPOTHESIS', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "FpRecommendationArea" AS ENUM ('DOMESTIC_RESOURCE_MOBILISATION', 'FINANCING_MECHANISMS', 'PUBLIC_FINANCIAL_MANAGEMENT', 'COMMODITY_FINANCING', 'INSTITUTIONAL_COORDINATION', 'EQUITY_ACCOUNTABILITY_SUSTAINABILITY');

-- CreateEnum
CREATE TYPE "FpLevel" AS ENUM ('HIGH', 'MEDIUM', 'LOW');

-- CreateEnum
CREATE TYPE "FpRecStatus" AS ENUM ('DRAFT', 'UNDER_REVIEW', 'VALIDATED', 'SHARED_WITH_STAKEHOLDERS', 'ADOPTED', 'DROPPED');

-- CreateEnum
CREATE TYPE "FpReportType" AS ENUM ('COUNTRY_SNAPSHOT', 'ROADMAP_ASSESSMENT', 'CROSS_COUNTRY_SYNTHESIS', 'RECOMMENDATION_MATRIX');

-- CreateEnum
CREATE TYPE "FpReportStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'FINAL');

-- CreateEnum
CREATE TYPE "FpLinkedEntity" AS ENUM ('FINANCING_RECORD', 'REQUIREMENT', 'INDICATOR_OBSERVATION', 'COMMODITY_RECORD', 'ROADMAP_SCORE', 'STAKEHOLDER', 'RECOMMENDATION', 'MECHANISM_ASSESSMENT', 'WORKSPACE_SECTION');

-- CreateTable
CREATE TABLE "FpMember" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "FpRole" NOT NULL DEFAULT 'READ_ONLY',
    "allCountries" BOOLEAN NOT NULL DEFAULT false,
    "aiUseAllowed" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "grantedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FpMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FpCountryAccess" (
    "memberId" TEXT NOT NULL,
    "countryId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FpCountryAccess_pkey" PRIMARY KEY ("memberId","countryId")
);

-- CreateTable
CREATE TABLE "FpCountry" (
    "id" TEXT NOT NULL,
    "slotLabel" TEXT NOT NULL,
    "name" TEXT,
    "isoCode" VARCHAR(3),
    "confirmed" BOOLEAN NOT NULL DEFAULT false,
    "isPilot" BOOLEAN NOT NULL DEFAULT false,
    "localCurrency" VARCHAR(3),
    "fiscalYearStartMonth" INTEGER,
    "status" "FpCountryStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FpCountry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FpFinancialYear" (
    "id" TEXT NOT NULL,
    "countryId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FpFinancialYear_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FpWorkspaceSection" (
    "id" TEXT NOT NULL,
    "countryId" TEXT NOT NULL,
    "sectionKey" TEXT NOT NULL,
    "status" "FpSectionStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "narrative" TEXT,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FpWorkspaceSection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FpSourceDocument" (
    "id" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "countryId" TEXT,
    "title" TEXT NOT NULL,
    "publisher" TEXT,
    "publicationDate" DATE,
    "reportingPeriod" TEXT,
    "docType" "FpDocType" NOT NULL,
    "themes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "fileKind" "FpFileKind" NOT NULL,
    "sourceUrl" TEXT,
    "storagePath" TEXT,
    "fileName" TEXT,
    "mimeType" TEXT,
    "sizeBytes" INTEGER,
    "sha256" TEXT,
    "extractedText" TEXT,
    "aiProcessingAllowed" BOOLEAN NOT NULL DEFAULT false,
    "aiConsentNote" TEXT,
    "extractionStatus" "FpExtractionStatus" NOT NULL DEFAULT 'NOT_REQUESTED',
    "extractionError" TEXT,
    "confidential" BOOLEAN NOT NULL DEFAULT true,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "FpSourceDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FpEvidenceExtract" (
    "id" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "countryId" TEXT,
    "documentId" TEXT NOT NULL,
    "locatorType" "FpLocatorType" NOT NULL,
    "locator" TEXT NOT NULL,
    "quote" TEXT,
    "kind" "FpExtractKind" NOT NULL,
    "statementType" "FpStatementType" NOT NULL DEFAULT 'REPORTED_FACT',
    "thematicCategory" TEXT,
    "summary" TEXT NOT NULL,
    "originalValue" JSONB NOT NULL,
    "currentValue" JSONB,
    "origin" "FpOrigin" NOT NULL,
    "aiModel" TEXT,
    "confidence" "FpConfidence",
    "status" "FpValidationStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "reviewerId" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FpEvidenceExtract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FpEvidenceLink" (
    "id" TEXT NOT NULL,
    "extractId" TEXT NOT NULL,
    "entityType" "FpLinkedEntity" NOT NULL,
    "entityId" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FpEvidenceLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FpValidationEvent" (
    "id" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "fromStatus" "FpValidationStatus",
    "toStatus" "FpValidationStatus",
    "before" JSONB,
    "after" JSONB,
    "reason" TEXT,
    "actorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FpValidationEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FpIndicatorDefinition" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "resultLevel" TEXT NOT NULL,
    "framework" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "definition" TEXT NOT NULL,
    "numerator" TEXT,
    "denominator" TEXT,
    "preferredSources" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FpIndicatorDefinition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FpIndicatorObservation" (
    "id" TEXT NOT NULL,
    "indicatorId" TEXT NOT NULL,
    "countryId" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "value" DECIMAL(20,4) NOT NULL,
    "population" TEXT,
    "disaggregation" TEXT,
    "documentId" TEXT,
    "locator" TEXT,
    "status" "FpValidationStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FpIndicatorObservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FpFinancingSource" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sourceType" "FpSourceType" NOT NULL,
    "isDomestic" BOOLEAN NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FpFinancingSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FpFinancingAgent" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "agentType" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FpFinancingAgent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FpBudgetLine" (
    "id" TEXT NOT NULL,
    "countryId" TEXT NOT NULL,
    "code" TEXT,
    "name" TEXT NOT NULL,
    "vote" TEXT,
    "isFpSpecific" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FpBudgetLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FpFinancingRecord" (
    "id" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "countryId" TEXT NOT NULL,
    "financialYearId" TEXT,
    "reportingPeriod" TEXT,
    "stage" "FpFinancingStage" NOT NULL,
    "scope" "FpScope" NOT NULL,
    "sourceId" TEXT NOT NULL,
    "agentId" TEXT,
    "recipient" TEXT,
    "instrument" TEXT,
    "onBudget" BOOLEAN,
    "expenditureCategory" TEXT,
    "budgetLineId" TEXT,
    "originalAmount" DECIMAL(20,2) NOT NULL,
    "originalCurrency" VARCHAR(3) NOT NULL,
    "convertedAmount" DECIMAL(20,2),
    "convertedCurrency" VARCHAR(3),
    "exchangeRate" DECIMAL(20,8),
    "exchangeRateDate" DATE,
    "exchangeRateSource" TEXT,
    "documentId" TEXT NOT NULL,
    "locator" TEXT NOT NULL,
    "extractId" TEXT,
    "status" "FpValidationStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "version" INTEGER NOT NULL DEFAULT 1,
    "supersedesId" TEXT,
    "createdById" TEXT NOT NULL,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FpFinancingRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FpFinancingRequirement" (
    "id" TEXT NOT NULL,
    "countryId" TEXT NOT NULL,
    "financialYearId" TEXT,
    "reportingPeriod" TEXT,
    "scope" "FpScope" NOT NULL,
    "description" TEXT NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "costingBasis" TEXT,
    "documentId" TEXT NOT NULL,
    "locator" TEXT NOT NULL,
    "status" "FpValidationStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FpFinancingRequirement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FpCommodityCategory" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "method" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "FpCommodityCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FpProcurementPlan" (
    "id" TEXT NOT NULL,
    "countryId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "documentId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FpProcurementPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FpCommodityFinancingRecord" (
    "id" TEXT NOT NULL,
    "countryId" TEXT NOT NULL,
    "financialYearId" TEXT,
    "reportingPeriod" TEXT,
    "categoryId" TEXT,
    "procurementPlanId" TEXT,
    "sourceId" TEXT,
    "measure" TEXT NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "quantity" DECIMAL(20,2),
    "unit" TEXT,
    "documentId" TEXT NOT NULL,
    "locator" TEXT NOT NULL,
    "status" "FpValidationStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FpCommodityFinancingRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FpFinancingMechanism" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "howItWorks" TEXT,
    "fpApplication" TEXT,
    "financingSource" TEXT,
    "institutionalReqs" TEXT,
    "implementationReqs" TEXT,
    "advantages" TEXT,
    "risks" TEXT,
    "equityImplications" TEXT,
    "countryExamples" TEXT,
    "supportingEvidence" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FpFinancingMechanism_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FpCountryMechanism" (
    "id" TEXT NOT NULL,
    "countryId" TEXT NOT NULL,
    "mechanismId" TEXT NOT NULL,
    "currentlyInUse" BOOLEAN,
    "relevance" "FpLevel",
    "institutionalFeasibility" "FpLevel",
    "economicFeasibility" "FpLevel",
    "politicalFeasibility" "FpLevel",
    "assessment" TEXT,
    "status" "FpValidationStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FpCountryMechanism_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FpRoadmapCriterion" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "guidance" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "defaultWeight" DECIMAL(6,3) NOT NULL DEFAULT 1,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "FpRoadmapCriterion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FpRoadmapAssessment" (
    "id" TEXT NOT NULL,
    "countryId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "roadmapDocumentId" TEXT,
    "weightingEnabled" BOOLEAN NOT NULL DEFAULT false,
    "weightingRationale" TEXT,
    "weights" JSONB,
    "status" "FpReportStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FpRoadmapAssessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FpRoadmapScore" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "criterionId" TEXT NOT NULL,
    "rating" "FpMaturity",
    "justification" TEXT,
    "weakness" TEXT,
    "implication" TEXT,
    "improvement" TEXT,
    "assessorId" TEXT,
    "assessedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FpRoadmapScore_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FpStakeholder" (
    "id" TEXT NOT NULL,
    "countryId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "institution" TEXT,
    "category" "FpStakeholderCategory" NOT NULL,
    "mandate" TEXT,
    "decisionAuthority" TEXT,
    "influence" INTEGER,
    "interest" INTEGER,
    "position" TEXT,
    "positionBasis" "FpPositionBasis" NOT NULL DEFAULT 'UNKNOWN',
    "incentives" TEXT,
    "barriers" TEXT,
    "opportunities" TEXT,
    "advocacyRelevance" TEXT,
    "engagementStrategy" TEXT,
    "confidential" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FpStakeholder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FpStakeholderRelation" (
    "id" TEXT NOT NULL,
    "fromId" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "relation" TEXT NOT NULL,
    "notes" TEXT,

    CONSTRAINT "FpStakeholderRelation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FpConsultation" (
    "id" TEXT NOT NULL,
    "countryId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "date" DATE,
    "mode" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PLANNED',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FpConsultation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FpConsultationParticipant" (
    "consultationId" TEXT NOT NULL,
    "stakeholderId" TEXT NOT NULL,

    CONSTRAINT "FpConsultationParticipant_pkey" PRIMARY KEY ("consultationId","stakeholderId")
);

-- CreateTable
CREATE TABLE "FpRecommendation" (
    "id" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "countryId" TEXT NOT NULL,
    "area" "FpRecommendationArea" NOT NULL,
    "problem" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "rationale" TEXT,
    "responsibleInstitution" TEXT,
    "supportingInstitutions" TEXT,
    "financingImplications" TEXT,
    "advocacyEntryPoint" TEXT,
    "politicalFeasibility" "FpLevel",
    "technicalFeasibility" "FpLevel",
    "financialRealism" "FpLevel",
    "equityImplications" TEXT,
    "timeframe" TEXT,
    "risks" TEXT,
    "successIndicator" TEXT,
    "priority" "FpLevel",
    "status" "FpRecStatus" NOT NULL DEFAULT 'DRAFT',
    "ownerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FpRecommendation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FpReport" (
    "id" TEXT NOT NULL,
    "type" "FpReportType" NOT NULL,
    "countryId" TEXT,
    "countryIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "title" TEXT NOT NULL,
    "sections" JSONB NOT NULL,
    "citations" JSONB NOT NULL,
    "status" "FpReportStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FpReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FpMember_userId_key" ON "FpMember"("userId");

-- CreateIndex
CREATE INDEX "FpCountryAccess_countryId_idx" ON "FpCountryAccess"("countryId");

-- CreateIndex
CREATE UNIQUE INDEX "FpCountry_slotLabel_key" ON "FpCountry"("slotLabel");

-- CreateIndex
CREATE UNIQUE INDEX "FpCountry_isoCode_key" ON "FpCountry"("isoCode");

-- CreateIndex
CREATE UNIQUE INDEX "FpFinancialYear_countryId_label_key" ON "FpFinancialYear"("countryId", "label");

-- CreateIndex
CREATE UNIQUE INDEX "FpWorkspaceSection_countryId_sectionKey_key" ON "FpWorkspaceSection"("countryId", "sectionKey");

-- CreateIndex
CREATE UNIQUE INDEX "FpSourceDocument_ref_key" ON "FpSourceDocument"("ref");

-- CreateIndex
CREATE INDEX "FpSourceDocument_countryId_docType_idx" ON "FpSourceDocument"("countryId", "docType");

-- CreateIndex
CREATE INDEX "FpSourceDocument_publicationDate_idx" ON "FpSourceDocument"("publicationDate");

-- CreateIndex
CREATE UNIQUE INDEX "FpEvidenceExtract_ref_key" ON "FpEvidenceExtract"("ref");

-- CreateIndex
CREATE INDEX "FpEvidenceExtract_countryId_status_idx" ON "FpEvidenceExtract"("countryId", "status");

-- CreateIndex
CREATE INDEX "FpEvidenceExtract_documentId_idx" ON "FpEvidenceExtract"("documentId");

-- CreateIndex
CREATE INDEX "FpEvidenceExtract_kind_idx" ON "FpEvidenceExtract"("kind");

-- CreateIndex
CREATE INDEX "FpEvidenceLink_entityType_entityId_idx" ON "FpEvidenceLink"("entityType", "entityId");

-- CreateIndex
CREATE UNIQUE INDEX "FpEvidenceLink_extractId_entityType_entityId_key" ON "FpEvidenceLink"("extractId", "entityType", "entityId");

-- CreateIndex
CREATE INDEX "FpValidationEvent_entityType_entityId_idx" ON "FpValidationEvent"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "FpValidationEvent_createdAt_idx" ON "FpValidationEvent"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "FpIndicatorDefinition_code_key" ON "FpIndicatorDefinition"("code");

-- CreateIndex
CREATE INDEX "FpIndicatorObservation_countryId_indicatorId_idx" ON "FpIndicatorObservation"("countryId", "indicatorId");

-- CreateIndex
CREATE UNIQUE INDEX "FpFinancingSource_name_key" ON "FpFinancingSource"("name");

-- CreateIndex
CREATE UNIQUE INDEX "FpFinancingAgent_name_key" ON "FpFinancingAgent"("name");

-- CreateIndex
CREATE UNIQUE INDEX "FpBudgetLine_countryId_code_name_key" ON "FpBudgetLine"("countryId", "code", "name");

-- CreateIndex
CREATE UNIQUE INDEX "FpFinancingRecord_ref_key" ON "FpFinancingRecord"("ref");

-- CreateIndex
CREATE UNIQUE INDEX "FpFinancingRecord_supersedesId_key" ON "FpFinancingRecord"("supersedesId");

-- CreateIndex
CREATE INDEX "FpFinancingRecord_countryId_financialYearId_stage_idx" ON "FpFinancingRecord"("countryId", "financialYearId", "stage");

-- CreateIndex
CREATE INDEX "FpFinancingRecord_countryId_status_idx" ON "FpFinancingRecord"("countryId", "status");

-- CreateIndex
CREATE INDEX "FpFinancingRecord_sourceId_idx" ON "FpFinancingRecord"("sourceId");

-- CreateIndex
CREATE INDEX "FpFinancingRequirement_countryId_scope_idx" ON "FpFinancingRequirement"("countryId", "scope");

-- CreateIndex
CREATE UNIQUE INDEX "FpCommodityCategory_code_key" ON "FpCommodityCategory"("code");

-- CreateIndex
CREATE INDEX "FpCommodityFinancingRecord_countryId_measure_idx" ON "FpCommodityFinancingRecord"("countryId", "measure");

-- CreateIndex
CREATE UNIQUE INDEX "FpFinancingMechanism_code_key" ON "FpFinancingMechanism"("code");

-- CreateIndex
CREATE UNIQUE INDEX "FpCountryMechanism_countryId_mechanismId_key" ON "FpCountryMechanism"("countryId", "mechanismId");

-- CreateIndex
CREATE UNIQUE INDEX "FpRoadmapCriterion_code_key" ON "FpRoadmapCriterion"("code");

-- CreateIndex
CREATE UNIQUE INDEX "FpRoadmapScore_assessmentId_criterionId_key" ON "FpRoadmapScore"("assessmentId", "criterionId");

-- CreateIndex
CREATE INDEX "FpStakeholder_countryId_category_idx" ON "FpStakeholder"("countryId", "category");

-- CreateIndex
CREATE UNIQUE INDEX "FpStakeholderRelation_fromId_toId_relation_key" ON "FpStakeholderRelation"("fromId", "toId", "relation");

-- CreateIndex
CREATE UNIQUE INDEX "FpRecommendation_ref_key" ON "FpRecommendation"("ref");

-- CreateIndex
CREATE INDEX "FpRecommendation_countryId_area_idx" ON "FpRecommendation"("countryId", "area");

-- CreateIndex
CREATE INDEX "FpReport_countryId_type_idx" ON "FpReport"("countryId", "type");

-- AddForeignKey
ALTER TABLE "FpMember" ADD CONSTRAINT "FpMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpCountryAccess" ADD CONSTRAINT "FpCountryAccess_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "FpMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpCountryAccess" ADD CONSTRAINT "FpCountryAccess_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "FpCountry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpFinancialYear" ADD CONSTRAINT "FpFinancialYear_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "FpCountry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpWorkspaceSection" ADD CONSTRAINT "FpWorkspaceSection_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "FpCountry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpSourceDocument" ADD CONSTRAINT "FpSourceDocument_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "FpCountry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpSourceDocument" ADD CONSTRAINT "FpSourceDocument_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "FpMember"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpEvidenceExtract" ADD CONSTRAINT "FpEvidenceExtract_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "FpCountry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpEvidenceExtract" ADD CONSTRAINT "FpEvidenceExtract_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "FpSourceDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpEvidenceExtract" ADD CONSTRAINT "FpEvidenceExtract_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "FpMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpEvidenceLink" ADD CONSTRAINT "FpEvidenceLink_extractId_fkey" FOREIGN KEY ("extractId") REFERENCES "FpEvidenceExtract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpValidationEvent" ADD CONSTRAINT "FpValidationEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "FpMember"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpIndicatorObservation" ADD CONSTRAINT "FpIndicatorObservation_indicatorId_fkey" FOREIGN KEY ("indicatorId") REFERENCES "FpIndicatorDefinition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpIndicatorObservation" ADD CONSTRAINT "FpIndicatorObservation_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "FpCountry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpIndicatorObservation" ADD CONSTRAINT "FpIndicatorObservation_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "FpSourceDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpBudgetLine" ADD CONSTRAINT "FpBudgetLine_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "FpCountry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpFinancingRecord" ADD CONSTRAINT "FpFinancingRecord_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "FpCountry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpFinancingRecord" ADD CONSTRAINT "FpFinancingRecord_financialYearId_fkey" FOREIGN KEY ("financialYearId") REFERENCES "FpFinancialYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpFinancingRecord" ADD CONSTRAINT "FpFinancingRecord_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "FpFinancingSource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpFinancingRecord" ADD CONSTRAINT "FpFinancingRecord_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "FpFinancingAgent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpFinancingRecord" ADD CONSTRAINT "FpFinancingRecord_budgetLineId_fkey" FOREIGN KEY ("budgetLineId") REFERENCES "FpBudgetLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpFinancingRecord" ADD CONSTRAINT "FpFinancingRecord_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "FpSourceDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpFinancingRecord" ADD CONSTRAINT "FpFinancingRecord_extractId_fkey" FOREIGN KEY ("extractId") REFERENCES "FpEvidenceExtract"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpFinancingRecord" ADD CONSTRAINT "FpFinancingRecord_supersedesId_fkey" FOREIGN KEY ("supersedesId") REFERENCES "FpFinancingRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpFinancingRecord" ADD CONSTRAINT "FpFinancingRecord_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "FpMember"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpFinancingRecord" ADD CONSTRAINT "FpFinancingRecord_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "FpMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpFinancingRequirement" ADD CONSTRAINT "FpFinancingRequirement_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "FpCountry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpFinancingRequirement" ADD CONSTRAINT "FpFinancingRequirement_financialYearId_fkey" FOREIGN KEY ("financialYearId") REFERENCES "FpFinancialYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpFinancingRequirement" ADD CONSTRAINT "FpFinancingRequirement_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "FpSourceDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpProcurementPlan" ADD CONSTRAINT "FpProcurementPlan_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "FpCountry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpCommodityFinancingRecord" ADD CONSTRAINT "FpCommodityFinancingRecord_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "FpCountry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpCommodityFinancingRecord" ADD CONSTRAINT "FpCommodityFinancingRecord_financialYearId_fkey" FOREIGN KEY ("financialYearId") REFERENCES "FpFinancialYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpCommodityFinancingRecord" ADD CONSTRAINT "FpCommodityFinancingRecord_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "FpCommodityCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpCommodityFinancingRecord" ADD CONSTRAINT "FpCommodityFinancingRecord_procurementPlanId_fkey" FOREIGN KEY ("procurementPlanId") REFERENCES "FpProcurementPlan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpCommodityFinancingRecord" ADD CONSTRAINT "FpCommodityFinancingRecord_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "FpFinancingSource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpCommodityFinancingRecord" ADD CONSTRAINT "FpCommodityFinancingRecord_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "FpSourceDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpCountryMechanism" ADD CONSTRAINT "FpCountryMechanism_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "FpCountry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpCountryMechanism" ADD CONSTRAINT "FpCountryMechanism_mechanismId_fkey" FOREIGN KEY ("mechanismId") REFERENCES "FpFinancingMechanism"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpRoadmapAssessment" ADD CONSTRAINT "FpRoadmapAssessment_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "FpCountry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpRoadmapAssessment" ADD CONSTRAINT "FpRoadmapAssessment_roadmapDocumentId_fkey" FOREIGN KEY ("roadmapDocumentId") REFERENCES "FpSourceDocument"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpRoadmapScore" ADD CONSTRAINT "FpRoadmapScore_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "FpRoadmapAssessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpRoadmapScore" ADD CONSTRAINT "FpRoadmapScore_criterionId_fkey" FOREIGN KEY ("criterionId") REFERENCES "FpRoadmapCriterion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpRoadmapScore" ADD CONSTRAINT "FpRoadmapScore_assessorId_fkey" FOREIGN KEY ("assessorId") REFERENCES "FpMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpStakeholder" ADD CONSTRAINT "FpStakeholder_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "FpCountry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpStakeholderRelation" ADD CONSTRAINT "FpStakeholderRelation_fromId_fkey" FOREIGN KEY ("fromId") REFERENCES "FpStakeholder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpStakeholderRelation" ADD CONSTRAINT "FpStakeholderRelation_toId_fkey" FOREIGN KEY ("toId") REFERENCES "FpStakeholder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpConsultation" ADD CONSTRAINT "FpConsultation_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "FpCountry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpConsultationParticipant" ADD CONSTRAINT "FpConsultationParticipant_consultationId_fkey" FOREIGN KEY ("consultationId") REFERENCES "FpConsultation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpConsultationParticipant" ADD CONSTRAINT "FpConsultationParticipant_stakeholderId_fkey" FOREIGN KEY ("stakeholderId") REFERENCES "FpStakeholder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpRecommendation" ADD CONSTRAINT "FpRecommendation_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "FpCountry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpRecommendation" ADD CONSTRAINT "FpRecommendation_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "FpMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpReport" ADD CONSTRAINT "FpReport_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "FpCountry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FpReport" ADD CONSTRAINT "FpReport_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "FpMember"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ═════════════════════════════════════════════════════════════════════════════
-- FP Financing Hub: integrity rules enforced by the database itself
-- (hand-written; Prisma cannot express these).
-- ═════════════════════════════════════════════════════════════════════════════

-- A currency conversion is all-or-nothing: amount, currency, rate and date together.
ALTER TABLE "FpFinancingRecord" ADD CONSTRAINT "FpFinancingRecord_conversion_complete" CHECK (
  ("convertedAmount" IS NULL AND "convertedCurrency" IS NULL AND "exchangeRate" IS NULL AND "exchangeRateDate" IS NULL)
  OR ("convertedAmount" IS NOT NULL AND "convertedCurrency" IS NOT NULL AND "exchangeRate" IS NOT NULL AND "exchangeRate" > 0 AND "exchangeRateDate" IS NOT NULL)
);
-- A record must carry a period: a defined financial year or the period as reported.
ALTER TABLE "FpFinancingRecord" ADD CONSTRAINT "FpFinancingRecord_has_period"
  CHECK ("financialYearId" IS NOT NULL OR "reportingPeriod" IS NOT NULL);
ALTER TABLE "FpFinancingRecord" ADD CONSTRAINT "FpFinancingRecord_locator_present" CHECK (length(trim("locator")) > 0);
ALTER TABLE "FpFinancingRecord" ADD CONSTRAINT "FpFinancingRecord_currency_iso" CHECK ("originalCurrency" ~ '^[A-Z]{3}$');
ALTER TABLE "FpFinancingRequirement" ADD CONSTRAINT "FpFinancingRequirement_has_period"
  CHECK ("financialYearId" IS NOT NULL OR "reportingPeriod" IS NOT NULL);
ALTER TABLE "FpFinancingRequirement" ADD CONSTRAINT "FpFinancingRequirement_locator_present" CHECK (length(trim("locator")) > 0);
ALTER TABLE "FpEvidenceExtract" ADD CONSTRAINT "FpEvidenceExtract_locator_present" CHECK (length(trim("locator")) > 0);
-- An AI extract can't be approved without a named reviewer and a review date.
ALTER TABLE "FpEvidenceExtract" ADD CONSTRAINT "FpEvidenceExtract_review_recorded" CHECK (
  "status" NOT IN ('APPROVED', 'AMENDED', 'REJECTED') OR ("reviewerId" IS NOT NULL AND "reviewedAt" IS NOT NULL)
);
ALTER TABLE "FpFinancingRecord" ADD CONSTRAINT "FpFinancingRecord_review_recorded" CHECK (
  "status" NOT IN ('APPROVED', 'AMENDED', 'REJECTED') OR ("reviewedById" IS NOT NULL AND "reviewedAt" IS NOT NULL)
);
ALTER TABLE "FpCountry" ADD CONSTRAINT "FpCountry_fy_month" CHECK ("fiscalYearStartMonth" IS NULL OR "fiscalYearStartMonth" BETWEEN 1 AND 12);
ALTER TABLE "FpFinancialYear" ADD CONSTRAINT "FpFinancialYear_order" CHECK ("endDate" > "startDate");
ALTER TABLE "FpStakeholder" ADD CONSTRAINT "FpStakeholder_scales" CHECK (
  ("influence" IS NULL OR "influence" BETWEEN 1 AND 5) AND ("interest" IS NULL OR "interest" BETWEEN 1 AND 5)
);
-- Weighted roadmap scoring needs a written rationale.
ALTER TABLE "FpRoadmapAssessment" ADD CONSTRAINT "FpRoadmapAssessment_weighting_documented" CHECK (
  "weightingEnabled" = false OR ("weightingRationale" IS NOT NULL AND length(trim("weightingRationale")) > 0 AND "weights" IS NOT NULL)
);

-- The AI's original output is never overwritten.
CREATE OR REPLACE FUNCTION fp_extract_original_immutable() RETURNS trigger AS $$
BEGIN
  IF NEW."originalValue" IS DISTINCT FROM OLD."originalValue"
     OR NEW."origin" IS DISTINCT FROM OLD."origin"
     OR NEW."aiModel" IS DISTINCT FROM OLD."aiModel" THEN
    RAISE EXCEPTION 'FpEvidenceExtract.originalValue is immutable (extract %)', OLD."ref";
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "FpEvidenceExtract_original_immutable"
  BEFORE UPDATE ON "FpEvidenceExtract"
  FOR EACH ROW EXECUTE FUNCTION fp_extract_original_immutable();

-- Validation history is append-only.
CREATE OR REPLACE FUNCTION fp_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "FpValidationEvent_append_only"
  BEFORE UPDATE OR DELETE ON "FpValidationEvent"
  FOR EACH ROW EXECUTE FUNCTION fp_append_only();

-- Approved financing figures are changed only by creating a new version.
CREATE OR REPLACE FUNCTION fp_financing_approved_locked() RETURNS trigger AS $$
BEGIN
  IF OLD."status" IN ('APPROVED', 'AMENDED') AND (
       NEW."originalAmount" IS DISTINCT FROM OLD."originalAmount"
    OR NEW."originalCurrency" IS DISTINCT FROM OLD."originalCurrency"
    OR NEW."stage" IS DISTINCT FROM OLD."stage"
    OR NEW."scope" IS DISTINCT FROM OLD."scope"
    OR NEW."financialYearId" IS DISTINCT FROM OLD."financialYearId"
    OR NEW."reportingPeriod" IS DISTINCT FROM OLD."reportingPeriod"
    OR NEW."sourceId" IS DISTINCT FROM OLD."sourceId"
    OR NEW."documentId" IS DISTINCT FROM OLD."documentId"
    OR NEW."locator" IS DISTINCT FROM OLD."locator") THEN
    RAISE EXCEPTION 'Approved financing record % is locked; create a new version instead', OLD."ref";
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "FpFinancingRecord_approved_locked"
  BEFORE UPDATE ON "FpFinancingRecord"
  FOR EACH ROW EXECUTE FUNCTION fp_financing_approved_locked();
