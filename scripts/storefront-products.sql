-- Optional catalogue backfill after 0025. Run separately from schema migrations.
-- Keep existing links and historical order snapshots intact.
UPDATE product
SET name = json_set(name, '$.sk', 'Fotopanel'),
    updated = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE json_extract(name, '$.sk') = 'Fotografia na doske';
--> statement-breakpoint
-- Copy the photo setup for staff to edit. Never publish provisional prices.
INSERT INTO product (id, name, slug, status, image, files, size, configuration, materialRules, pricing)
SELECT 'pixea-photo-magnets', '{"sk":"Magnetky","en":"Photo magnets"}',
       '{"sk":"magnetky","en":"photo-magnets"}', 'draft', image, files, size, configuration, materialRules, pricing
FROM product
WHERE status = 'active' AND image = 'photo.jpg'
  AND json_extract(name, '$.sk') IN ('Fotografie', 'Fotografia')
  AND NOT EXISTS (
    SELECT 1 FROM product
    WHERE id = 'pixea-photo-magnets'
       OR json_extract(slug, '$.sk') = 'magnetky'
       OR json_extract(slug, '$.en') = 'photo-magnets'
       OR json_extract(name, '$.sk') = 'Magnetky'
  )
ORDER BY created, id LIMIT 1;
