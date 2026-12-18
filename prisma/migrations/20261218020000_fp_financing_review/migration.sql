-- FP Hub stage 5: costed requirements get the same review, versioning and lock
-- rules as financing records. The table is empty before this migration.
ALTER TABLE "FpFinancingRequirement" ADD COLUMN "ref" TEXT NOT NULL;
ALTER TABLE "FpFinancingRequirement" ADD COLUMN "extractId" TEXT;
ALTER TABLE "FpFinancingRequirement" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "FpFinancingRequirement" ADD COLUMN "supersedesId" TEXT;
ALTER TABLE "FpFinancingRequirement" ADD COLUMN "createdById" TEXT NOT NULL;
ALTER TABLE "FpFinancingRequirement" ADD COLUMN "reviewedById" TEXT;
ALTER TABLE "FpFinancingRequirement" ADD COLUMN "reviewedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "FpFinancingRequirement_ref_key" ON "FpFinancingRequirement"("ref");
CREATE UNIQUE INDEX "FpFinancingRequirement_supersedesId_key" ON "FpFinancingRequirement"("supersedesId");

ALTER TABLE "FpFinancingRequirement" ADD CONSTRAINT "FpFinancingRequirement_extractId_fkey" FOREIGN KEY ("extractId") REFERENCES "FpEvidenceExtract"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "FpFinancingRequirement" ADD CONSTRAINT "FpFinancingRequirement_supersedesId_fkey" FOREIGN KEY ("supersedesId") REFERENCES "FpFinancingRequirement"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "FpFinancingRequirement" ADD CONSTRAINT "FpFinancingRequirement_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "FpMember"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FpFinancingRequirement" ADD CONSTRAINT "FpFinancingRequirement_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "FpMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;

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
