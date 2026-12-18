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
