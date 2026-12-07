ALTER TABLE version_annotations ADD COLUMN anchor_type TEXT NOT NULL DEFAULT 'text';
ALTER TABLE version_annotations ADD COLUMN image_index INTEGER;
ALTER TABLE version_annotations DROP CONSTRAINT version_annotations_check;
ALTER TABLE version_annotations ADD CONSTRAINT version_annotations_anchor_check CHECK (
 (anchor_type='text' AND image_index IS NULL AND start_offset>=0 AND end_offset>start_offset)
 OR (anchor_type='image' AND image_index>=0 AND start_offset=0 AND end_offset=0)
);
