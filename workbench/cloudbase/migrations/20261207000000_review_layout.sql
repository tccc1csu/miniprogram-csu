-- Additive migration; preserve old container writes during rolling deployment.
SET search_path TO youth_workbench,pg_catalog;
ALTER TABLE version_annotations ADD COLUMN anchor_type TEXT NOT NULL DEFAULT 'text';
ALTER TABLE version_annotations ADD COLUMN image_index INTEGER;
ALTER TABLE version_annotations DROP CONSTRAINT version_annotations_check;
ALTER TABLE version_annotations ADD CONSTRAINT version_annotations_anchor_check CHECK (
 (anchor_type='text' AND image_index IS NULL AND start_offset>=0 AND end_offset>start_offset)
 OR (anchor_type='image' AND image_index>=0 AND start_offset=0 AND end_offset=0)
);

ALTER TABLE jobs ADD COLUMN source_required BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE article_lines DROP CONSTRAINT article_lines_check;
ALTER TABLE article_lines ADD COLUMN author_label TEXT NOT NULL DEFAULT '';
UPDATE article_lines l SET author_label=u.name FROM users u WHERE l.author_id=u.id;
CREATE TABLE wechat_bindings (
 app_id TEXT NOT NULL, open_id TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users(id),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(app_id,open_id), UNIQUE(user_id,app_id)
);
CREATE TABLE wechat_nonces (nonce TEXT PRIMARY KEY, expires_at TIMESTAMPTZ NOT NULL);

REVOKE ALL ON youth_workbench.wechat_bindings,youth_workbench.wechat_nonces FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.wb_snapshot(p_since bigint DEFAULT -1) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,youth_workbench AS $fn$
DECLARE rev bigint; tab text; data jsonb='{}'; rows jsonb;
BEGIN
 SELECT revision INTO rev FROM youth_workbench._state WHERE singleton;
 IF rev=p_since THEN RETURN jsonb_build_object('revision',rev); END IF;
 FOREACH tab IN ARRAY ARRAY['adjustments','archives','article_lines','assignments','bookings','departments','duty_rotation','duty_rotation_members','duty_slots','events','file_payloads','files','flow_defaults','jobs','labor_rules','outbox','publication_defaults','publication_routing','publications','registration_files','registrations','reminders','request_keys','report_seals','reviews','rule_revisions','saved_views','seal_rows','sessions','task_reviewers','tasks','teacher_delivery','users','version_annotations','version_files','versions','wechat_bindings','wechat_nonces','work_entries','workflow_policy','worklogs']::text[] LOOP
  -- File bytes use private object storage; never copy them into a transaction workspace.
  IF tab='file_payloads' THEN rows='[]'; ELSE
   EXECUTE format('SELECT coalesce(jsonb_agg(to_jsonb(t)),''[]''::jsonb) FROM youth_workbench.%I t',tab) INTO rows;
  END IF;
  data=data||jsonb_build_object(tab,rows);
 END LOOP;
 RETURN jsonb_build_object('revision',rev,'tables',data);
END $fn$;

CREATE OR REPLACE FUNCTION public.wb_command(p_request_id text,p_digest text,p_revision bigint,p_changes jsonb,p_result jsonb,p_auth jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,youth_workbench AS $fn$
DECLARE rev bigint; previous youth_workbench._requests; change jsonb; tab text; op text; cols text; assignments text; predicate text; affected bigint; row_data jsonb; actor youth_workbench.users;
BEGIN
 IF length(p_request_id)>180 OR length(p_request_id)<1 OR p_digest !~ '^[a-f0-9]{64}$' OR jsonb_typeof(p_changes)!='array' OR jsonb_array_length(p_changes)>20000 THEN
  RAISE EXCEPTION 'Invalid command' USING ERRCODE='22023'; END IF;
 SELECT revision INTO rev FROM youth_workbench._state WHERE singleton FOR UPDATE;
 -- Repeat authorization inside the same transaction as the writes.
 IF p_auth IS NOT NULL THEN
  SELECT u.* INTO actor FROM youth_workbench.sessions s JOIN youth_workbench.users u ON u.id=s.user_id
   WHERE s.token_hash=p_auth->>'session' AND s.expires_at>now() AND u.active AND u.id=p_auth->>'id';
  IF actor.id IS NULL OR actor.role IS DISTINCT FROM p_auth->>'role' OR actor.department_id IS DISTINCT FROM p_auth->>'department_id'
   OR actor.payable IS DISTINCT FROM (p_auth->>'payable')::boolean THEN
   RAISE EXCEPTION 'Session changed' USING ERRCODE='28000'; END IF;
 END IF;
 SELECT * INTO previous FROM youth_workbench._requests WHERE id=p_request_id;
 IF FOUND THEN
  IF previous.digest!=p_digest THEN RAISE EXCEPTION 'Request key reused' USING ERRCODE='22023'; END IF;
  RETURN jsonb_build_object('revision',previous.revision,'result',previous.result,'duplicate',true);
 END IF;
 IF rev!=p_revision THEN RETURN jsonb_build_object('conflict',true,'revision',rev); END IF;
 FOR change IN SELECT value FROM jsonb_array_elements(p_changes) LOOP
  tab=change->>'table'; op=change->>'op';
  -- Only fixed application tables are writable. No SQL, schema, column expressions or function names are accepted.
  IF NOT tab=ANY(ARRAY['adjustments','archives','article_lines','assignments','bookings','departments','duty_rotation','duty_rotation_members','duty_slots','events','file_payloads','files','flow_defaults','jobs','labor_rules','outbox','publication_defaults','publication_routing','publications','registration_files','registrations','reminders','request_keys','report_seals','reviews','rule_revisions','saved_views','seal_rows','sessions','task_reviewers','tasks','teacher_delivery','users','version_annotations','version_files','versions','wechat_bindings','wechat_nonces','work_entries','workflow_policy','worklogs']::text[]) OR tab='file_payloads' OR op NOT IN('INSERT','UPDATE','DELETE') THEN
   RAISE EXCEPTION 'Unknown mutation target' USING ERRCODE='22023'; END IF;
  SELECT string_agg(format('%I',a.attname),',' ORDER BY a.attnum),
   string_agg(format('%I=r.%I',a.attname,a.attname),',' ORDER BY a.attnum)
   INTO cols,assignments FROM pg_attribute a WHERE a.attrelid=format('youth_workbench.%I',tab)::regclass AND a.attnum>0 AND NOT a.attisdropped;
  SELECT string_agg(format('t.%I IS NOT DISTINCT FROM k.%I',a.attname,a.attname),' AND ' ORDER BY a.attnum)
   INTO predicate FROM pg_index i JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=ANY(i.indkey)
   WHERE i.indrelid=format('youth_workbench.%I',tab)::regclass AND i.indisprimary;
  IF predicate IS NULL THEN RAISE EXCEPTION 'Missing primary key'; END IF;
  row_data=change->'new';
  -- Preserve new fields if an older container commits during a rolling update.
  IF tab='tasks' AND op IN('INSERT','UPDATE') AND NOT row_data ? 'source_url' THEN
   row_data=row_data||jsonb_build_object('source_url',coalesce((SELECT source_url FROM youth_workbench.tasks WHERE id=row_data->>'id'),''));
  END IF;
  IF tab='version_annotations' THEN
   IF NOT row_data ? 'anchor_type' THEN row_data=row_data||jsonb_build_object('anchor_type','text','image_index',NULL); END IF;
  ELSIF tab='jobs' AND NOT row_data ? 'source_required' THEN
   row_data=row_data||jsonb_build_object('source_required',coalesce((SELECT source_required FROM youth_workbench.jobs WHERE task_id=row_data->>'task_id'),false));
  ELSIF tab='article_lines' AND NOT row_data ? 'author_label' THEN
   row_data=row_data||jsonb_build_object('author_label',coalesce((SELECT author_label FROM youth_workbench.article_lines WHERE task_id=row_data->>'task_id' AND position=(row_data->>'position')::int),(SELECT name FROM youth_workbench.users WHERE id=row_data->>'author_id'),'转载原作者'));
  END IF;
  IF op='INSERT' THEN
   EXECUTE format('INSERT INTO youth_workbench.%I (%s) SELECT %s FROM jsonb_populate_record(NULL::youth_workbench.%I,$1) r',tab,cols,cols,tab) USING row_data;
  ELSIF op='UPDATE' THEN
   EXECUTE format('UPDATE youth_workbench.%I t SET %s FROM jsonb_populate_record(NULL::youth_workbench.%I,$1) r,jsonb_populate_record(NULL::youth_workbench.%I,$2) k WHERE %s',tab,assignments,tab,tab,predicate) USING row_data,change->'old';
  ELSE
   EXECUTE format('DELETE FROM youth_workbench.%I t USING jsonb_populate_record(NULL::youth_workbench.%I,$1) k WHERE %s',tab,tab,predicate) USING change->'old';
  END IF;
  GET DIAGNOSTICS affected=ROW_COUNT;
  IF affected!=1 THEN RAISE EXCEPTION 'Mutation lost its row' USING ERRCODE='40001'; END IF;
 END LOOP;
 UPDATE youth_workbench._state SET revision=revision+1 WHERE singleton RETURNING revision INTO rev;
 INSERT INTO youth_workbench._requests(id,digest,result,revision) VALUES(p_request_id,p_digest,p_result,rev);
 RETURN jsonb_build_object('revision',rev,'result',p_result,'duplicate',false);
END $fn$;



UPDATE youth_workbench._state SET revision=revision+1 WHERE singleton;
RESET search_path;
NOTIFY pgrst,'reload schema';
