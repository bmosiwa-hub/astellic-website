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
