BEGIN;
ALTER TABLE "Attachment" DROP CONSTRAINT "Attachment_verified_metadata";
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_verified_metadata" CHECK (
  "provenance" = 'LEGACY_UNVERIFIED' OR
  (("provider" IS NOT NULL AND length("objectKey") > 0 AND "sizeBytes" >= 0 AND
    (("provider" = 'DRIVE' AND "bucket" IS NULL AND "category" IN ('DOCUMENT','MEETING_REPORT')) OR
     ("provider" = 'S3' AND length("bucket") > 0))) IS TRUE)
);
COMMIT;
