-- Run once after 0025 and before deploying the roles-only Worker.
-- Leave explicit assignments (including any revocations) untouched on retries.
UPDATE user SET roles = CASE
  WHEN EXISTS (SELECT 1 FROM photographer p WHERE p.userId=user.id AND p.enabled=1)
    THEN CASE WHEN role='admin' THEN json_array('customer','photographer','admin')
              ELSE json_array('customer','photographer') END
  WHEN role='admin' THEN json_array('customer','admin')
  ELSE json_array('customer')
END
WHERE roles IS NULL;
