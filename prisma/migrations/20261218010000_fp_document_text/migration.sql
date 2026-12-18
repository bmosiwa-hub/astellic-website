-- FP Hub: publication year when no full date is known, text-extraction status, notes.
ALTER TABLE "FpSourceDocument" ADD COLUMN "publicationYear" INTEGER;
ALTER TABLE "FpSourceDocument" ADD COLUMN "textStatus" TEXT;
ALTER TABLE "FpSourceDocument" ADD COLUMN "textWarnings" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "FpSourceDocument" ADD COLUMN "segmentCount" INTEGER;
ALTER TABLE "FpSourceDocument" ADD COLUMN "notes" TEXT;
ALTER TABLE "FpSourceDocument" ADD CONSTRAINT "FpSourceDocument_year_range"
  CHECK ("publicationYear" IS NULL OR "publicationYear" BETWEEN 1950 AND 2100);
-- A document is a file, a web link, or both.
ALTER TABLE "FpSourceDocument" ADD CONSTRAINT "FpSourceDocument_has_source"
  CHECK ("storagePath" IS NOT NULL OR "sourceUrl" IS NOT NULL);
