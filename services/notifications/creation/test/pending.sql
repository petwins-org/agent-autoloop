-- A tiny delivery queue must not run the private history lookup on every past session.
BEGIN;
INSERT INTO public.petwins_creation_sessions(session_id,user_id)
 SELECT 'history:'||id,id FROM (SELECT gen_random_uuid() id FROM generate_series(1,500)) t;
INSERT INTO public.petwins_users(id) SELECT user_id FROM public.petwins_creation_sessions WHERE session_id LIKE 'history:%';
INSERT INTO public.petwins_creation_sessions(session_id) VALUES ('onboarding:pending');
ANALYZE public.petwins_creation_sessions;
ANALYZE public.petwins_users;
ANALYZE creation_push.queue;
SET LOCAL ROLE petwins_creation_delivery;
DO $$
DECLARE plan jsonb; reads int;
BEGIN
 EXECUTE 'EXPLAIN (ANALYZE, FORMAT JSON) SELECT * FROM creation_push.cards ORDER BY delay,id LIMIT 1' INTO plan;
 SELECT max((p->>'Actual Loops')::int) INTO reads
 FROM jsonb_path_query(plan, 'strict $.** ? (@."Relation Name" == "petwins_app_analytics_events")') p;
 RAISE NOTICE 'max analytics reads per lookup %', reads;
 IF reads IS NULL OR reads > 10 THEN RAISE EXCEPTION 'history expanded outside pending sessions'; END IF;
END $$;
ROLLBACK;
