-- FP Financing Hub: database rules Prisma can't express (checks, triggers).
-- Applied by scripts/fp-hub/setup-db.ts to a new, empty hub database, after
-- the tables generated from prisma/schema.prisma. Each block is copied from
-- the migration named above it; keep them in step when a migration changes.

-- ── 20261218000000_fp_financing_hub ──────────────────────────────────────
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

-- ── 20261218010000_fp_document_text ──────────────────────────────────────
ALTER TABLE "FpSourceDocument" ADD CONSTRAINT "FpSourceDocument_year_range"
  CHECK ("publicationYear" IS NULL OR "publicationYear" BETWEEN 1950 AND 2100);
-- A document is a file, a web link, or both.
ALTER TABLE "FpSourceDocument" ADD CONSTRAINT "FpSourceDocument_has_source"
  CHECK ("storagePath" IS NOT NULL OR "sourceUrl" IS NOT NULL);

-- ── 20261218020000_fp_financing_review ───────────────────────────────────
ALTER TABLE "FpFinancingRequirement" ADD CONSTRAINT "FpFinancingRequirement_review_recorded" CHECK (
  "status" NOT IN ('APPROVED', 'AMENDED', 'REJECTED') OR ("reviewedById" IS NOT NULL AND "reviewedAt" IS NOT NULL)
);
ALTER TABLE "FpFinancingRequirement" ADD CONSTRAINT "FpFinancingRequirement_currency_iso" CHECK ("currency" ~ '^[A-Z]{3}$');
ALTER TABLE "FpFinancingRequirement" ADD CONSTRAINT "FpFinancingRequirement_amount_positive" CHECK ("amount" >= 0);

-- Approved requirements are changed only by creating a new version.
CREATE OR REPLACE FUNCTION fp_requirement_approved_locked() RETURNS trigger AS $$
BEGIN
  IF OLD."status" IN ('APPROVED', 'AMENDED') AND (
       NEW."amount" IS DISTINCT FROM OLD."amount"
    OR NEW."currency" IS DISTINCT FROM OLD."currency"
    OR NEW."scope" IS DISTINCT FROM OLD."scope"
    OR NEW."financialYearId" IS DISTINCT FROM OLD."financialYearId"
    OR NEW."reportingPeriod" IS DISTINCT FROM OLD."reportingPeriod"
    OR NEW."documentId" IS DISTINCT FROM OLD."documentId"
    OR NEW."locator" IS DISTINCT FROM OLD."locator") THEN
    RAISE EXCEPTION 'Approved requirement % is locked; create a new version instead', OLD."ref";
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "FpFinancingRequirement_approved_locked"
  BEFORE UPDATE ON "FpFinancingRequirement"
  FOR EACH ROW EXECUTE FUNCTION fp_requirement_approved_locked();

-- ── 20261218030000_fp_assessment_locks ───────────────────────────────────
-- FP Hub stage 6: a finalised roadmap assessment is locked. Scores and weighting
-- can change only after a reviewer reopens it (status back to DRAFT).
CREATE OR REPLACE FUNCTION fp_roadmap_score_locked() RETURNS trigger AS $$
DECLARE s "FpReportStatus";
BEGIN
  SELECT status INTO s FROM "FpRoadmapAssessment" WHERE id = COALESCE(NEW."assessmentId", OLD."assessmentId");
  IF s = 'FINAL' THEN
    RAISE EXCEPTION 'Roadmap assessment is final; reopen it before changing scores';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "FpRoadmapScore_final_locked"
  BEFORE INSERT OR UPDATE OR DELETE ON "FpRoadmapScore"
  FOR EACH ROW EXECUTE FUNCTION fp_roadmap_score_locked();

CREATE OR REPLACE FUNCTION fp_roadmap_assessment_locked() RETURNS trigger AS $$
BEGIN
  IF OLD."status" = 'FINAL' AND NEW."status" = 'FINAL' AND (
       NEW."weightingEnabled" IS DISTINCT FROM OLD."weightingEnabled"
    OR NEW."weightingRationale" IS DISTINCT FROM OLD."weightingRationale"
    OR NEW."weights"::text IS DISTINCT FROM OLD."weights"::text
    OR NEW."roadmapDocumentId" IS DISTINCT FROM OLD."roadmapDocumentId"
    OR NEW."title" IS DISTINCT FROM OLD."title") THEN
    RAISE EXCEPTION 'Roadmap assessment % is final; reopen it before changing it', OLD."id";
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "FpRoadmapAssessment_final_locked"
  BEFORE UPDATE ON "FpRoadmapAssessment"
  FOR EACH ROW EXECUTE FUNCTION fp_roadmap_assessment_locked();

ALTER TABLE "FpStakeholder" ADD CONSTRAINT "FpStakeholder_position_values"
  CHECK ("position" IS NULL OR "position" IN ('SUPPORTIVE', 'NEUTRAL', 'OPPOSED', 'MIXED', 'UNKNOWN'));
ALTER TABLE "FpRecommendation" ADD CONSTRAINT "FpRecommendation_timeframe_values"
  CHECK ("timeframe" IS NULL OR "timeframe" IN ('SHORT', 'MEDIUM', 'LONG'));
ALTER TABLE "FpRecommendation" ADD CONSTRAINT "FpRecommendation_text_present"
  CHECK (length(trim("problem")) > 0 AND length(trim("action")) > 0);

-- ── 20261218040000_fp_report_locks ───────────────────────────────────────
-- Stage 7: reports. A final report can't be edited or deleted; reopening
-- (FINAL → DRAFT with a higher version) is the only change allowed.
ALTER TABLE "FpReport" ADD CONSTRAINT "FpReport_version_positive" CHECK ("version" >= 1);
ALTER TABLE "FpReport" ADD CONSTRAINT "FpReport_country_present" CHECK ("countryId" IS NOT NULL OR cardinality("countryIds") > 0);

CREATE OR REPLACE FUNCTION fp_report_final_locked() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."status" = 'FINAL' THEN
      RAISE EXCEPTION 'Report % is final and cannot be deleted', OLD."id";
    END IF;
    RETURN OLD;
  END IF;
  IF OLD."status" = 'FINAL' THEN
    IF NEW."sections" IS DISTINCT FROM OLD."sections"
       OR NEW."citations" IS DISTINCT FROM OLD."citations"
       OR NEW."title" IS DISTINCT FROM OLD."title"
       OR NEW."type" IS DISTINCT FROM OLD."type"
       OR NEW."countryId" IS DISTINCT FROM OLD."countryId"
       OR NEW."countryIds" IS DISTINCT FROM OLD."countryIds"
       OR NEW."createdById" IS DISTINCT FROM OLD."createdById" THEN
      RAISE EXCEPTION 'Report % is final; reopen it before changing it', OLD."id";
    END IF;
    IF NEW."status" <> 'FINAL' AND NEW."version" <= OLD."version" THEN
      RAISE EXCEPTION 'Reopening report % must start a new version', OLD."id";
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "FpReport_final_locked"
  BEFORE UPDATE OR DELETE ON "FpReport"
  FOR EACH ROW EXECUTE FUNCTION fp_report_final_locked();

