do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
create schema auth;
create table auth.users(id uuid primary key, email text, created_at timestamptz default now(), email_confirmed_at timestamptz, last_sign_in_at timestamptz, raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
create function auth.email() returns text language sql stable as $$ select nullif(current_setting('request.jwt.claim.email', true),'') $$;
create publication supabase_realtime;
grant usage on schema public, auth to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
-- como no Supabase de verdade: funções novas já nascem com execute para anon e authenticated (por isso o schema precisa de revoke)
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
insert into auth.users (id, email, raw_user_meta_data) values ('11111111-1111-1111-1111-111111111111','dono@x.com','{"termos":{"versao":"t"}}'),('22222222-2222-2222-2222-222222222222','op@x.com','{"termos":{"versao":"t"}}');
insert into auth.users (id, email, raw_user_meta_data) values ('77777777-7777-7777-7777-777777777777','novo@x.com','{"nome":"Ana","telefone":"86999990000","cnpj":"11444777000161"}');
