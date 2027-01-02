-- Adds the OBC & Softwares subsystem to databases that are already provisioned.
-- Fresh databases get it from canonical provisioning instead.
INSERT INTO "Subsystem" ("id", "key", "name", "slug", "description", "color", "updatedAt")
SELECT 'cobcsoftware000000000001', 'OBC_SOFTWARE', 'OBC & Softwares', 'obc-software',
       'On-board computer and flight software', '#c4a8ff', CURRENT_TIMESTAMP
WHERE EXISTS (SELECT 1 FROM "Subsystem" WHERE "key" IS NOT NULL)
ON CONFLICT DO NOTHING;
