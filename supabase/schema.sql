-- =====================================================================
-- Emissor Fiscal — estrutura do banco de dados (Supabase / Postgres)
-- Como usar: Supabase → SQL Editor → New query → cole TUDO → Run.
-- Pode rodar de novo quando houver atualização: o script é idempotente.
-- =====================================================================

-- ---------- tabelas ----------
create table if not exists public.membros (
  empresa_id text not null,
  user_id    uuid not null references auth.users(id) on delete cascade,
  papel      text not null check (papel in ('dono','gerente','operador')),
  criado_em  timestamptz not null default now(),
  primary key (empresa_id, user_id)
);

create table if not exists public.convites (
  empresa_id    text not null,
  email         text not null,
  papel         text not null check (papel in ('gerente','operador')),
  convidado_por uuid references auth.users(id) on delete set null,
  criado_em     timestamptz not null default now(),
  primary key (empresa_id, email)
);

-- administradores da plataforma (você): podem atualizar a tabela NCM global
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

-- documentos do sistema (empresas, produtos, clientes, notas, caixas...)
-- path = 'empresas/<id>' ou 'empresas/<id>/<colecao>/<doc>' ou 'ncm/<doc>'
create table if not exists public.docs (
  path           text primary key,
  col            text not null,
  empresa_id     text,
  data           jsonb not null,
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid default auth.uid(),
  constraint docs_caminho_coerente check (
    col = regexp_replace(path, '/[^/]+$', '')
    and (
      (path like 'empresas/%' and empresa_id = split_part(path, '/', 2))
      or (path not like 'empresas/%' and empresa_id is null)
    )
  )
);
create index if not exists docs_col_idx on public.docs (col);
create index if not exists docs_empresa_idx on public.docs (empresa_id);
create index if not exists docs_chave_idx on public.docs ((data->>'chave')) where col like '%/notas';
alter table public.docs replica identity full;

-- ---------- funções auxiliares ----------
create or replace function public.meu_papel(e text) returns text
language sql stable security definer set search_path = public as $$
  select papel from public.membros where empresa_id = e and user_id = auth.uid()
$$;

create or replace function public.eh_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
$$;

-- quem pode gravar em cada coleção (notas e inutilizações: só o servidor)
create or replace function public.pode_gravar(p_col text, p_empresa text) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when p_col = 'ncm' then public.eh_admin()
    -- avisos aos clientes (manutenção, instabilidade): só o administrador da plataforma grava; todos leem
    when p_col = 'avisos' then public.eh_admin()
    -- Minhas finanças (Painel NotaOne): pessoal/<id do usuário>/financas só o próprio administrador grava
    when p_col like 'pessoal/%' then p_empresa is null and p_col = 'pessoal/' || auth.uid()::text || '/financas' and public.eh_admin()
    when p_empresa is null then false
    when p_col = 'empresas' then coalesce(public.meu_papel(p_empresa) in ('dono','gerente'), false)
    when split_part(p_col, '/', 3) in ('perfis','fornecedores','compras_xml','financeiro') then coalesce(public.meu_papel(p_empresa) in ('dono','gerente'), false)
    -- produtos: o funcionário (operador) também cadastra e edita (não apaga; custo protegido pelo gatilho proteger_custo_operador)
    when split_part(p_col, '/', 3) in ('produtos','clientes','caixas') then public.meu_papel(p_empresa) is not null
    -- módulo Academia: recepção (funcionário) cadastra aluno, faz check-in e recebe mensalidade; planos só gerente/dono
    when split_part(p_col, '/', 3) in ('ac_alunos','ac_mensalidades','ac_checkins') then public.meu_papel(p_empresa) is not null
    when split_part(p_col, '/', 3) = 'ac_planos' then coalesce(public.meu_papel(p_empresa) in ('dono','gerente'), false)
    -- módulo Protocolos: qualquer pessoa da equipe abre protocolo e muda a etapa; a lista de serviços oferecidos só gerente/dono
    when split_part(p_col, '/', 3) = 'pr_protocolos' then public.meu_papel(p_empresa) is not null
    when split_part(p_col, '/', 3) = 'pr_servicos' then coalesce(public.meu_papel(p_empresa) in ('dono','gerente'), false)
    -- módulo Indústria de redes: a equipe lança pedidos e mexe na produção; fichas técnicas e prestadores só gerente/dono
    when split_part(p_col, '/', 3) in ('in_pedidos','in_ops') then public.meu_papel(p_empresa) is not null
    when split_part(p_col, '/', 3) in ('in_fichas','in_prestadores') then coalesce(public.meu_papel(p_empresa) in ('dono','gerente'), false)
    -- módulo Obrigações e certificados (escritório de contabilidade): a equipe cadastra clientes, dá baixa nas obrigações, cuida de tarefas e certificados; obrigações próprias do escritório só gerente/dono
    when split_part(p_col, '/', 3) in ('ob_clientes','ob_entregas','ob_tarefas','ob_certificados') then public.meu_papel(p_empresa) is not null
    when split_part(p_col, '/', 3) = 'ob_modelos' then coalesce(public.meu_papel(p_empresa) in ('dono','gerente'), false)
    -- módulo Escala de trabalho (escritório de contabilidade): a equipe cadastra as empresas clientes e monta as escalas
    when split_part(p_col, '/', 3) in ('es_empresas','es_escalas') then public.meu_papel(p_empresa) is not null
    -- módulo Emissor de NFS-e: a equipe guarda tomadores; empresas clientes (ns_empresas) e notas (ns_notas) só o servidor grava (api/_nfse.js)
    when split_part(p_col, '/', 3) = 'ns_tomadores' then public.meu_papel(p_empresa) is not null
    else false
  end
$$;

create or replace function public.pode_apagar(p_col text, p_empresa text) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when p_col = 'ncm' then public.eh_admin()
    when p_col = 'avisos' then public.eh_admin()
    when p_col like 'pessoal/%' then p_empresa is null and p_col = 'pessoal/' || auth.uid()::text || '/financas' and public.eh_admin()
    when p_empresa is null then false
    -- empresa com notas não pode ser apagada (guarda fiscal obrigatória)
    when p_col = 'empresas' then coalesce(public.meu_papel(p_empresa) = 'dono', false)
      and not exists (select 1 from public.docs d where d.col = 'empresas/' || p_empresa || '/notas')
    when split_part(p_col, '/', 3) in ('produtos','perfis','clientes','caixas','fornecedores','compras_xml','financeiro','ac_alunos','ac_planos','ac_mensalidades','ac_checkins','pr_protocolos','pr_servicos','in_pedidos','in_ops','in_fichas','in_prestadores','ns_tomadores','ob_clientes','ob_modelos','ob_certificados','es_empresas') then coalesce(public.meu_papel(p_empresa) in ('dono','gerente'), false)
    -- escala de trabalho: a equipe apaga escalas
    when split_part(p_col, '/', 3) = 'es_escalas' then public.meu_papel(p_empresa) is not null
    -- obrigações: quem deu baixa pode desfazer; tarefas a equipe apaga
    when split_part(p_col, '/', 3) in ('ob_entregas','ob_tarefas') then public.meu_papel(p_empresa) is not null
    else false
  end
$$;

create or replace function public.docs_carimbo() returns trigger
language plpgsql as $$
begin
  new.atualizado_em := now();
  new.atualizado_por := coalesce(auth.uid(), new.atualizado_por);
  return new;
end $$;
drop trigger if exists docs_carimbo on public.docs;
create trigger docs_carimbo before insert or update on public.docs
  for each row execute function public.docs_carimbo();

-- ao apagar uma empresa, remove os acessos dela (assim o dono pode cadastrar outra)
create or replace function public.empresa_apagada() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.membros where empresa_id = old.empresa_id;
  delete from public.convites where empresa_id = old.empresa_id;
  return old;
end $$;
drop trigger if exists empresa_apagada on public.docs;
create trigger empresa_apagada after delete on public.docs
  for each row when (old.col = 'empresas') execute function public.empresa_apagada();

-- ---------- segurança por linha (RLS) ----------
alter table public.docs enable row level security;
alter table public.membros enable row level security;
alter table public.convites enable row level security;
alter table public.admins enable row level security;

drop policy if exists docs_ler on public.docs;
create policy docs_ler on public.docs for select to authenticated
  -- empresas/<id>/segredos (senha do gerente, em hash) só o servidor lê
  -- o administrador da plataforma (tabela admins) lê tudo para o Painel NotaOne e o modo suporte (só leitura: gravar continua pelo papel na empresa)
  -- pessoal/<id>/... (Minhas finanças do administrador) só o próprio dono dos dados lê — nem outro administrador
  using (col = 'ncm' or col = 'avisos'
    or (col like 'pessoal/%' and col = 'pessoal/' || auth.uid()::text || '/financas')
    or (col not like 'pessoal/%' and (public.meu_papel(empresa_id) is not null or public.eh_admin()) and split_part(col, '/', 3) <> 'segredos'));

drop policy if exists docs_inserir on public.docs;
create policy docs_inserir on public.docs for insert to authenticated
  with check (col <> 'empresas' and public.pode_gravar(col, empresa_id));

drop policy if exists docs_alterar on public.docs;
create policy docs_alterar on public.docs for update to authenticated
  using (public.pode_gravar(col, empresa_id))
  with check (public.pode_gravar(col, empresa_id));

drop policy if exists docs_apagar on public.docs;
create policy docs_apagar on public.docs for delete to authenticated
  using (public.pode_apagar(col, empresa_id));

drop policy if exists membros_ler_proprio on public.membros;
create policy membros_ler_proprio on public.membros for select to authenticated
  using (user_id = auth.uid());

-- ---------- ações (chamadas pelo sistema) ----------
create or replace function public.criar_empresa(dados jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare novo text := gen_random_uuid()::text; meta jsonb;
begin
  if auth.uid() is null then raise exception 'Faça login para cadastrar a empresa.'; end if;
  -- cada conta pode ser dona de UMA empresa (o sistema é vendido por empresa)
  perform pg_advisory_xact_lock(hashtext('criar_empresa:' || auth.uid()::text));
  if exists (select 1 from public.membros where user_id = auth.uid() and papel = 'dono') then
    raise exception 'Sua conta já tem uma empresa cadastrada. Cada conta pode ter apenas uma empresa.';
  end if;
  select raw_user_meta_data into meta from auth.users where id = auth.uid();
  -- só cria empresa quem aceitou os Termos de Uso (pedido do Lucas, 03/12/2026; a tela grava user_metadata.termos {versao, aceito_em})
  if coalesce(meta->'termos'->>'versao', '') = '' then
    raise exception 'Para cadastrar a empresa, aceite os Termos de Uso do NotaOne.';
  end if;
  -- conta criada pelo site: tipo (CNPJ/CPF), documento e ramo são os escolhidos lá, não os que a tela mandar (pedido do Lucas, 03/12/2026)
  if coalesce(meta->>'origem', '') = 'site' then
    dados := coalesce(dados, '{}'::jsonb);
    if meta->>'tipo' = 'cpf' and length(regexp_replace(coalesce(meta->>'cpf', ''), '\D', '', 'g')) = 11 then
      dados := dados || jsonb_build_object('doc_tipo', 'cpf', 'cpf', regexp_replace(meta->>'cpf', '\D', '', 'g'), 'cnpj', '');
    elsif length(regexp_replace(coalesce(meta->>'cnpj', ''), '\D', '', 'g')) = 14 then
      dados := (dados - 'cpf') || jsonb_build_object('doc_tipo', 'cnpj', 'cnpj', regexp_replace(meta->>'cnpj', '\D', '', 'g'));
    end if;
    if meta->>'modulo' in ('servico', 'industria') and coalesce(meta->>'servico', '') <> '' then
      dados := dados || jsonb_build_object('modulo', meta->>'modulo', 'servico', meta->>'servico');
    elsif meta->>'modulo' = 'comercio' then
      dados := (dados - 'servico') || '{"modulo":"comercio"}'::jsonb;
    end if;
  end if;
  -- campos que só o servidor ou o suporte gravam (plano, mensalidade, limites, funcionários, ambiente, certificado...):
  -- dentro desta função os gatilhos de proteção não barram, então tira aqui (correção de segurança de 13/12/2026)
  dados := coalesce(dados, '{}'::jsonb) - 'id' - 'termos' - 'assinatura' - 'plano' - 'sem_mensalidade' - 'liberar_tipo' - 'mensalidade_manual'
    - 'mensalidade_especial' - 'limite_caixas' - 'limite_funcionarios' - 'funcionarios' - 'senha_gerente' - 'limite_nfse' - 'nfse_ambiente'
    - 'nfse_cert' - 'ambiente' - 'certificado' - 'contador_envio' - 'contador_hist' - 'mde' - 'numeracao';
  insert into public.docs (path, col, empresa_id, data)
    values ('empresas/' || novo, 'empresas', novo, coalesce(dados, '{}'::jsonb) || jsonb_build_object('id', novo, 'termos', meta->'termos' || jsonb_build_object('por', auth.uid())));
  insert into public.membros (empresa_id, user_id, papel) values (novo, auth.uid(), 'dono');
  return novo;
end $$;

-- o CNPJ/CPF e o tipo de cadastro da empresa não mudam pela tela depois de cadastrados (pedido do Lucas, 03/12/2026);
-- o suporte libera a troca com: select public.liberar_troca_cadastro('CNPJ ou CPF', true);
create or replace function public.proteger_documento() returns trigger
language plpgsql as $$
begin
  if new.col <> 'empresas' or tg_op <> 'UPDATE' or current_user not in ('authenticated', 'anon') then return new; end if;
  if coalesce(old.data->>'liberar_tipo', '') = 'true' then return new; end if;
  new.data := (new.data - 'cnpj' - 'cpf' - 'doc_tipo') || jsonb_strip_nulls(jsonb_build_object('cnpj', old.data->'cnpj', 'cpf', old.data->'cpf', 'doc_tipo', old.data->'doc_tipo'));
  return new;
end $$;
drop trigger if exists proteger_documento on public.docs;
create trigger proteger_documento before update on public.docs
  for each row execute function public.proteger_documento();

-- documento da empresa: o CNPJ ou, na empresa cadastrada com CPF (sem nota fiscal), o CPF do dono
create or replace function public.doc_empresa(d jsonb) returns text
language sql immutable as $$
  select coalesce(nullif(regexp_replace(coalesce(d->>'cnpj', ''), '\D', '', 'g'), ''), regexp_replace(coalesce(d->>'cpf', ''), '\D', '', 'g'))
$$;

-- um CNPJ (ou CPF) só pode estar em UMA empresa do sistema (contas diferentes não podem cadastrar a mesma empresa).
-- Confere ao criar e quando o CNPJ é trocado; empresas antigas repetidas continuam podendo salvar outros dados.
create index if not exists docs_empresas_cnpj on public.docs ((regexp_replace(coalesce(data->>'cnpj', ''), '\D', '', 'g'))) where col = 'empresas';
create or replace function public.cnpj_unico() returns trigger
language plpgsql security definer set search_path = public as $$
declare d text := public.doc_empresa(new.data);
begin
  if new.col <> 'empresas' or d = '' then return new; end if;
  if tg_op = 'UPDATE' and d = public.doc_empresa(old.data) then return new; end if;
  perform pg_advisory_xact_lock(hashtext('cnpj_unico:' || d));
  if exists (select 1 from public.docs x where x.col = 'empresas' and x.path <> new.path and public.doc_empresa(x.data) = d) then
    raise exception 'Este % já está cadastrado no NotaOne em outra conta. Se a empresa é sua, entre com a conta dela ou fale com o suporte.', case when length(d) = 11 then 'CPF' else 'CNPJ' end;
  end if;
  return new;
end $$;
drop trigger if exists cnpj_unico on public.docs;
create trigger cnpj_unico before insert or update on public.docs
  for each row execute function public.cnpj_unico();

-- CAIXAS (pontos de venda) da empresa: lista em empresas/<id>.pdvs. O plano permite limite_caixas (padrão 2).
-- A tela não consegue mudar limite_caixas nem passar do limite; só o suporte (SQL abaixo / admin) aumenta.
create or replace function public.limite_caixas() returns trigger
language plpgsql as $$
declare lim int; qtd int; antes int := 0;
begin
  -- ao criar (inclusive por criar_empresa) nunca vem limite; ao alterar, só a tela (authenticated) é conferida
  if new.col <> 'empresas' or (tg_op = 'UPDATE' and current_user not in ('authenticated', 'anon')) then return new; end if;
  if tg_op = 'UPDATE' then
    new.data := (new.data - 'limite_caixas') || jsonb_strip_nulls(jsonb_build_object('limite_caixas', old.data->'limite_caixas'));
    antes := coalesce(jsonb_array_length(case when jsonb_typeof(old.data->'pdvs') = 'array' then old.data->'pdvs' end), 0);
  else
    new.data := new.data - 'limite_caixas';
  end if;
  lim := coalesce((new.data->>'limite_caixas')::int, 2);
  qtd := coalesce(jsonb_array_length(case when jsonb_typeof(new.data->'pdvs') = 'array' then new.data->'pdvs' end), 0);
  if qtd > lim and qtd > antes then
    raise exception 'Seu plano permite % caixa(s). Para usar mais caixas, fale com o suporte.', lim;
  end if;
  return new;
end $$;
drop trigger if exists limite_caixas on public.docs;
create trigger limite_caixas before insert or update on public.docs
  for each row execute function public.limite_caixas();

-- MENSALIDADE (Asaas): empresas/<id>.assinatura e .plano só são gravados pelo servidor (api/asaas.js, api/plano.js, service_role).
-- A tela não consegue criar nem mudar (nem "marcar como paga"): o valor antigo é mantido.
create or replace function public.proteger_assinatura() returns trigger
language plpgsql as $$
begin
  if new.col <> 'empresas' or current_user not in ('authenticated', 'anon') then return new; end if;
  if tg_op = 'UPDATE' then
    new.data := (new.data - 'assinatura' - 'plano' - 'sem_mensalidade' - 'liberar_tipo' - 'mensalidade_manual' - 'mensalidade_especial') || jsonb_strip_nulls(jsonb_build_object('assinatura', old.data->'assinatura', 'plano', old.data->'plano', 'sem_mensalidade', old.data->'sem_mensalidade', 'liberar_tipo', old.data->'liberar_tipo', 'mensalidade_manual', old.data->'mensalidade_manual', 'mensalidade_especial', old.data->'mensalidade_especial'));
  else
    new.data := new.data - 'assinatura' - 'plano' - 'sem_mensalidade' - 'liberar_tipo' - 'mensalidade_manual' - 'mensalidade_especial';
  end if;
  return new;
end $$;
drop trigger if exists proteger_assinatura on public.docs;
create trigger proteger_assinatura before insert or update on public.docs
  for each row execute function public.proteger_assinatura();

-- suporte: empresa sem mensalidade do NotaOne (teste, cortesia). Sem ela, a cobrança automática cria a assinatura no Asaas.
-- No SQL Editor: select public.definir_sem_mensalidade('CNPJ ou CPF', true);   (false volta a cobrar)
create or replace function public.definir_sem_mensalidade(p_doc text, p_sem boolean) returns text
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if current_setting('role', true) in ('authenticated', 'anon') and not public.eh_admin() then raise exception 'Sem permissão.'; end if; -- em security definer o current_user é o dono da função; o papel de quem chamou fica em 'role'
  update public.docs set data = case when p_sem then jsonb_set(data, '{sem_mensalidade}', 'true'::jsonb, true) else data - 'sem_mensalidade' end
   where col = 'empresas' and public.doc_empresa(data) = regexp_replace(p_doc, '\D', '', 'g');
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Nenhuma empresa com esse CNPJ/CPF.'; end if;
  return case when p_sem then 'Empresa sem mensalidade: a cobrança automática não cria assinatura para ela.' else 'Empresa volta a ter mensalidade.' end;
end $$;
revoke execute on function public.definir_sem_mensalidade(text, boolean) from public, anon, authenticated; -- só SQL Editor (suporte)

-- TIPO DE CADASTRO (CNPJ/CPF): depois do cadastro a tela só mostra o tipo escolhido (pedido do Lucas, 26/11/2026).
-- Quem abriu o CNPJ: o suporte libera a troca no SQL Editor: select public.liberar_troca_cadastro('CPF ou CNPJ', true);
create or replace function public.liberar_troca_cadastro(p_doc text, p_liberar boolean) returns text
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if current_setting('role', true) in ('authenticated', 'anon') and not public.eh_admin() then raise exception 'Sem permissão.'; end if; -- em security definer o current_user é o dono da função; o papel de quem chamou fica em 'role'
  update public.docs set data = case when p_liberar then jsonb_set(data, '{liberar_tipo}', 'true'::jsonb, true) else data - 'liberar_tipo' end
   where col = 'empresas' and public.doc_empresa(data) = regexp_replace(p_doc, '\D', '', 'g');
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Nenhuma empresa com esse CNPJ/CPF.'; end if;
  return case when p_liberar then 'Troca liberada: o dono abre Empresa → Editar e escolhe CNPJ ou CPF. Depois, rode de novo com false.' else 'Tipo de cadastro travado de novo.' end;
end $$;
revoke execute on function public.liberar_troca_cadastro(text, boolean) from public, anon, authenticated; -- só SQL Editor (suporte)

-- PAINEL NOTAONE (pedido do Lucas, 26/11/2026): resumo de todas as empresas, só para quem está na tabela admins.
-- Para se cadastrar como administrador (uma vez, no SQL Editor):
--   insert into public.admins (user_id) select id from auth.users where email = 'SEU-EMAIL' on conflict do nothing;
create or replace function public.admin_painel() returns jsonb
language plpgsql stable security definer set search_path = public, auth as $$
declare r jsonb; ini text := to_char(date_trunc('month', now() at time zone 'America/Sao_Paulo'), 'YYYY-MM-DD');
        d7 text := to_char((now() at time zone 'America/Sao_Paulo') - interval '7 days', 'YYYY-MM-DD');
begin
  if not public.eh_admin() then raise exception 'Sem permissão.'; end if;
  select coalesce(jsonb_agg(x), '[]'::jsonb) into r from (
    select jsonb_strip_nulls(jsonb_build_object(
      'id', e.empresa_id, 'fantasia', e.data->'fantasia', 'razao', e.data->'razao', 'cnpj', e.data->'cnpj', 'cpf', e.data->'cpf',
      'doc_tipo', e.data->'doc_tipo', 'modulo', e.data->'modulo', 'servico', e.data->'servico', 'plano', e.data->'plano',
      'assinatura', ((e.data->'assinatura') - 'mensalidades') || jsonb_build_object('pagas', coalesce(jsonb_path_query_array(e.data->'assinatura'->'mensalidades', '$[*] ? (@.pago_em != null)'), '[]'::jsonb)), 'sem_mensalidade', e.data->'sem_mensalidade', 'mensalidade_manual', e.data->'mensalidade_manual', 'mensalidade_especial', e.data->'mensalidade_especial', 'ambiente', e.data->'ambiente',
      'certificado', e.data->'certificado', 'telefone', e.data->'telefone', 'municipio', e.data->'municipio', 'uf', e.data->'uf',
      'funcionarios', case when jsonb_typeof(e.data->'funcionarios') = 'array' then jsonb_array_length(e.data->'funcionarios') else 0 end,
      'criado_em', dono.criado_em, 'dono_email', dono.email,
      'ultima_atividade', (select max(x.atualizado_em) from public.docs x where x.empresa_id = e.empresa_id),
      'notas_prod_mes', n.prod_mes, 'vendas_mes', n.vendas_mes, 'fat_mes', n.fat_mes, 'notas_total', n.total, 'problemas_7d', n.problemas,
      'produtos', (select count(*) from public.docs x where x.col = e.path || '/produtos'),
      'alunos', (select count(*) from public.docs x where x.col = e.path || '/ac_alunos' and coalesce(x.data->>'inativo', 'false') <> 'true'),
      'protocolos_abertos', (select count(*) from public.docs x where x.col = e.path || '/pr_protocolos' and coalesce(x.data->>'etapa', '') not in ('concluido', 'cancelado')),
      'protocolos_mes', (select count(*) from public.docs x where x.col = e.path || '/pr_protocolos' and x.data->>'criado_em' >= ini),
      -- Emissor de NFS-e: empresas clientes ativas, notas autorizadas no mês (todas e só produção = o que conta na Notaas) e valor
      'nfse_ambiente', e.data->'nfse_ambiente', 'nfse_cert', e.data->'nfse_cert', 'limite_nfse', e.data->'limite_nfse',
      'nfse_clientes', (select count(*) from public.docs x where x.col = e.path || '/ns_empresas' and coalesce(x.data->>'ativo', 'true') <> 'false'),
      'nfse_mes', (select count(*) from public.docs x where x.col = e.path || '/ns_notas' and x.data->>'status' in ('autorizada','cancelada') and x.data->>'criada_em' >= ini),
      'nfse_prod_mes', (select count(*) from public.docs x where x.col = e.path || '/ns_notas' and x.data->>'status' in ('autorizada','cancelada') and x.data->>'ambiente' = 'producao' and x.data->>'criada_em' >= ini),
      'nfse_valor_mes', (select coalesce(sum((x.data->>'valor')::numeric), 0) from public.docs x where x.col = e.path || '/ns_notas' and x.data->>'status' = 'autorizada' and x.data->>'criada_em' >= ini),
      'nfse_problemas', (select count(*) from public.docs x where x.col = e.path || '/ns_notas' and x.data->>'status' in ('rejeitada','erro_envio') and x.data->>'criada_em' >= d7),
      'mensalidades_mes', (select coalesce(sum((x.data->>'valor')::numeric), 0) from public.docs x where x.col = e.path || '/ac_mensalidades'
                             and coalesce(x.data->>'estornada', 'false') <> 'true' and x.data->>'pago_em' >= ini)
    )) as x
    from public.docs e
    left join lateral (select m.criado_em, u.email from public.membros m join auth.users u on u.id = m.user_id
                        where m.empresa_id = e.empresa_id and m.papel = 'dono' order by m.criado_em limit 1) dono on true
    left join lateral (
      select count(*) filter (where nt.data->>'modelo' in ('55','65') and nt.data->>'ambiente' = 'producao'
                                and nt.data->>'status' in ('autorizada','cancelada') and nt.data->>'data' >= ini) as prod_mes,
             count(*) filter (where nt.data->>'status' = 'autorizada' and nt.data->>'data' >= ini
                                and coalesce(nt.data->>'op', 'venda') = 'venda'
                                and coalesce(nt.data->>'ambiente', 'homologacao') = coalesce(e.data->>'ambiente', 'homologacao')) as vendas_mes,
             coalesce(sum((nt.data->>'total')::numeric) filter (where nt.data->>'status' = 'autorizada' and nt.data->>'data' >= ini
                                and coalesce(nt.data->>'op', 'venda') = 'venda'
                                and coalesce(nt.data->>'ambiente', 'homologacao') = coalesce(e.data->>'ambiente', 'homologacao')), 0) as fat_mes,
             count(*) as total,
             count(*) filter (where nt.data->>'status' in ('rejeitada','erro_envio') and nt.data->>'corrigida_por' is null and nt.data->>'data' >= d7) as problemas
        from public.docs nt where nt.col = e.path || '/notas') n on true
    where e.col = 'empresas'
  ) t;
  return r;
end $$;
revoke execute on function public.admin_painel() from public, anon;
grant execute on function public.admin_painel() to authenticated;

-- BAIXA MANUAL DA MENSALIDADE DO NOTAONE (pedido do Lucas, 26/11/2026): o administrador registra no Painel o pagamento
-- recebido por fora do Asaas (PIX direto, dinheiro…). Fica em empresas/<id>.mensalidade_manual {pago_ate, pagamentos[]}
-- (a tela da empresa não grava esse campo: proteger_assinatura). Cada baixa estende o "pago até" pelos meses pagos;
-- sem baixa nenhuma, o 1º vencimento é 30 dias depois do cadastro.
create or replace function public.admin_baixa_mensalidade(p_empresa text, p_valor numeric, p_meses int, p_forma text, p_data date, p_obs text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d jsonb; mm jsonb; criado date; de date; ate date; pg jsonb;
begin
  if not public.eh_admin() then raise exception 'Sem permissão.'; end if;
  if p_valor is null or p_valor <= 0 then raise exception 'Informe o valor recebido.'; end if;
  if p_meses is null or p_meses < 1 or p_meses > 24 then raise exception 'Quantidade de meses inválida.'; end if;
  select data into d from public.docs where path = 'empresas/' || p_empresa for update;
  if d is null then raise exception 'Empresa não encontrada.'; end if;
  mm := coalesce(d->'mensalidade_manual', '{}'::jsonb);
  select min(criado_em)::date into criado from public.membros where empresa_id = p_empresa and papel = 'dono';
  de := coalesce((mm->>'pago_ate')::date, coalesce(criado, current_date) + 30);
  ate := (de + make_interval(months => p_meses))::date;
  pg := jsonb_build_object('id', gen_random_uuid()::text, 'de', de, 'ate', ate, 'meses', p_meses, 'valor', round(p_valor, 2), 'forma', coalesce(nullif(p_forma, ''), 'pix'),
    'pago_em', coalesce(p_data, current_date), 'obs', nullif(trim(coalesce(p_obs, '')), ''), 'registrado_em', now(), 'por', auth.uid());
  mm := jsonb_build_object('pago_ate', ate, 'pagamentos', coalesce(mm->'pagamentos', '[]'::jsonb) || jsonb_build_array(jsonb_strip_nulls(pg)));
  update public.docs set data = jsonb_set(data, '{mensalidade_manual}', mm, true) where path = 'empresas/' || p_empresa;
  return mm;
end $$;
-- desfaz a ÚLTIMA baixa (lançada errada): o "pago até" volta para o início dela
create or replace function public.admin_desfazer_baixa(p_empresa text, p_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d jsonb; mm jsonb; lista jsonb; ult jsonb; n int;
begin
  if not public.eh_admin() then raise exception 'Sem permissão.'; end if;
  select data into d from public.docs where path = 'empresas/' || p_empresa for update;
  mm := coalesce(d->'mensalidade_manual', '{}'::jsonb); lista := coalesce(mm->'pagamentos', '[]'::jsonb); n := jsonb_array_length(lista);
  if n = 0 then raise exception 'Nenhuma baixa para desfazer.'; end if;
  ult := lista->(n - 1);
  if ult->>'id' <> p_id then raise exception 'Só dá para desfazer a última baixa.'; end if;
  mm := jsonb_strip_nulls(jsonb_build_object('pago_ate', case when n > 1 then ult->'de' end, 'pagamentos', lista - (n - 1)));
  update public.docs set data = jsonb_set(data, '{mensalidade_manual}', mm, true) where path = 'empresas/' || p_empresa;
  return mm;
end $$;
-- VALOR ESPECIAL DA MENSALIDADE (pedido do Lucas, 26/11/2026): o administrador combina com o cliente um valor diferente do plano.
-- Fica em empresas/<id>.mensalidade_especial {valor, obs, em, por} (a tela da empresa não grava: proteger_assinatura).
-- Valor nulo ou zero = volta ao valor do plano.
create or replace function public.admin_valor_mensalidade(p_empresa text, p_valor numeric, p_obs text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  if not public.eh_admin() then raise exception 'Sem permissão.'; end if;
  if not exists (select 1 from public.docs where path = 'empresas/' || p_empresa) then raise exception 'Empresa não encontrada.'; end if;
  if p_valor is not null and p_valor < 0 then raise exception 'Valor inválido.'; end if;
  if p_valor is null or p_valor = 0 then
    update public.docs set data = data - 'mensalidade_especial' where path = 'empresas/' || p_empresa;
    return null;
  end if;
  v := jsonb_strip_nulls(jsonb_build_object('valor', round(p_valor, 2), 'obs', nullif(trim(coalesce(p_obs, '')), ''), 'em', now(), 'por', auth.uid()));
  update public.docs set data = jsonb_set(data, '{mensalidade_especial}', v, true) where path = 'empresas/' || p_empresa;
  return v;
end $$;
revoke execute on function public.admin_valor_mensalidade(text, numeric, text) from public, anon;
grant execute on function public.admin_valor_mensalidade(text, numeric, text) to authenticated;
revoke execute on function public.admin_baixa_mensalidade(text, numeric, int, text, date, text) from public, anon;
revoke execute on function public.admin_desfazer_baixa(text, text) from public, anon;
grant execute on function public.admin_baixa_mensalidade(text, numeric, int, text, date, text) to authenticated;
grant execute on function public.admin_desfazer_baixa(text, text) to authenticated;

-- RAMO DE ATIVIDADE (pedido do Lucas, 26/11/2026): escolhido no cadastro, não muda mais pela tela.
-- Ao alterar, a tela (authenticated) não consegue trocar modulo/servico (empresa antiga sem ramo fica como comércio).
-- Suporte troca no SQL Editor: select public.definir_ramo('CNPJ ou CPF', 'academia');  (ou 'comercio', 'redes' = indústria de redes, 'protocolos')
create or replace function public.proteger_ramo() returns trigger
language plpgsql as $$
begin
  if new.col <> 'empresas' or tg_op <> 'UPDATE' or current_user not in ('authenticated', 'anon') then return new; end if;
  new.data := (new.data - 'modulo' - 'servico') || jsonb_strip_nulls(jsonb_build_object('modulo', coalesce(old.data->'modulo', '"comercio"'::jsonb), 'servico', old.data->'servico'));
  return new;
end $$;
drop trigger if exists proteger_ramo on public.docs;
create trigger proteger_ramo before update on public.docs
  for each row execute function public.proteger_ramo();
create or replace function public.definir_ramo(p_doc text, p_ramo text) returns text
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if current_setting('role', true) in ('authenticated', 'anon') and not public.eh_admin() then raise exception 'Sem permissão.'; end if; -- em security definer o current_user é o dono da função; o papel de quem chamou fica em 'role'
  if p_ramo not in ('comercio', 'academia', 'protocolos', 'redes', 'nfse', 'obrigacoes', 'escala') then raise exception 'Ramo inválido: use comercio, redes, academia, protocolos, nfse, obrigacoes ou escala.'; end if;
  update public.docs set data = (data - 'modulo' - 'servico') || case when p_ramo = 'comercio' then '{"modulo":"comercio"}'::jsonb
      when p_ramo = 'redes' then '{"modulo":"industria","servico":"redes"}'::jsonb else jsonb_build_object('modulo', 'servico', 'servico', p_ramo) end
   where col = 'empresas' and public.doc_empresa(data) = regexp_replace(p_doc, '\D', '', 'g');
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Nenhuma empresa com esse CNPJ/CPF.'; end if;
  return 'Ramo alterado para ' || p_ramo || '. Depois, escolha o plano certo em Empresa → Plano.';
end $$;
revoke execute on function public.definir_ramo(text, text) from public, anon, authenticated; -- só SQL Editor (suporte)

-- suporte: libera mais caixas para uma empresa. No SQL Editor do Supabase: select public.definir_limite_caixas('CNPJ', 3);
create or replace function public.definir_limite_caixas(p_cnpj text, p_limite int) returns text
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if current_setting('role', true) in ('authenticated', 'anon') and not public.eh_admin() then raise exception 'Sem permissão.'; end if; -- em security definer o current_user é o dono da função; o papel de quem chamou fica em 'role'
  if p_limite < 1 or p_limite > 50 then raise exception 'Limite inválido.'; end if;
  update public.docs set data = jsonb_set(data, '{limite_caixas}', to_jsonb(p_limite), true)
   where col = 'empresas' and public.doc_empresa(data) = regexp_replace(p_cnpj, '\D', '', 'g');
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Nenhuma empresa com esse CNPJ/CPF.'; end if;
  return 'Limite de caixas atualizado para ' || p_limite;
end $$;
revoke execute on function public.definir_limite_caixas(text, int) from public, anon, authenticated; -- só SQL Editor (suporte)

-- EMISSOR DE NFS-e (escritório de contabilidade; pedido do Lucas, 02/12/2026): ambiente, certificado do escritório e limite de
-- empresas clientes só o servidor grava (api/_nfse.js). Suporte aumenta o limite (padrão 10):
--   select public.definir_limite_nfse('CNPJ ou CPF do escritório', 15);
create or replace function public.proteger_nfse() returns trigger
language plpgsql as $$
begin
  if new.col <> 'empresas' or current_user not in ('authenticated', 'anon') then return new; end if;
  if tg_op = 'UPDATE' then
    new.data := (new.data - 'nfse_ambiente' - 'nfse_cert' - 'limite_nfse') || jsonb_strip_nulls(jsonb_build_object(
      'nfse_ambiente', old.data->'nfse_ambiente', 'nfse_cert', old.data->'nfse_cert', 'limite_nfse', old.data->'limite_nfse'));
  else
    new.data := new.data - 'nfse_ambiente' - 'nfse_cert' - 'limite_nfse';
  end if;
  return new;
end $$;
drop trigger if exists proteger_nfse on public.docs;
create trigger proteger_nfse before insert or update on public.docs
  for each row execute function public.proteger_nfse();
create or replace function public.definir_limite_nfse(p_doc text, p_limite int) returns text
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if current_setting('role', true) in ('authenticated', 'anon') and not public.eh_admin() then raise exception 'Sem permissão.'; end if; -- em security definer o current_user é o dono da função; o papel de quem chamou fica em 'role'
  if p_limite < 1 or p_limite > 500 then raise exception 'Limite inválido.'; end if;
  update public.docs set data = jsonb_set(data, '{limite_nfse}', to_jsonb(p_limite), true)
   where col = 'empresas' and public.doc_empresa(data) = regexp_replace(p_doc, '\D', '', 'g');
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Nenhuma empresa com esse CNPJ/CPF.'; end if;
  return 'Limite de empresas da NFS-e atualizado para ' || p_limite;
end $$;
revoke execute on function public.definir_limite_nfse(text, int) from public, anon, authenticated; -- só SQL Editor (suporte)

-- FUNCIONÁRIOS: o dono cria o acesso pelo sistema (api/equipe.js). Limite do plano em limite_funcionarios (padrão 2).
-- A tela não muda o limite (gatilho abaixo); o suporte libera mais: select public.definir_limite_funcionarios('CNPJ ou CPF', 3);
create or replace function public.proteger_limite_funcionarios() returns trigger
language plpgsql as $$
begin
  if new.col <> 'empresas' or current_user not in ('authenticated', 'anon') then return new; end if;
  -- campos que só o servidor grava: limite do plano, lista de funcionários (quadros da tela de escolha) e aviso de senha do gerente criada
  if tg_op = 'UPDATE' then
    new.data := (new.data - 'limite_funcionarios' - 'funcionarios' - 'senha_gerente') || jsonb_strip_nulls(jsonb_build_object(
      'limite_funcionarios', old.data->'limite_funcionarios', 'funcionarios', old.data->'funcionarios', 'senha_gerente', old.data->'senha_gerente'));
  else
    new.data := new.data - 'limite_funcionarios' - 'funcionarios' - 'senha_gerente';
  end if;
  return new;
end $$;
drop trigger if exists proteger_limite_funcionarios on public.docs;
create trigger proteger_limite_funcionarios before insert or update on public.docs
  for each row execute function public.proteger_limite_funcionarios();
create or replace function public.definir_limite_funcionarios(p_doc text, p_limite int) returns text
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if current_setting('role', true) in ('authenticated', 'anon') and not public.eh_admin() then raise exception 'Sem permissão.'; end if; -- em security definer o current_user é o dono da função; o papel de quem chamou fica em 'role'
  if p_limite < 0 or p_limite > 50 then raise exception 'Limite inválido.'; end if;
  update public.docs set data = jsonb_set(data, '{limite_funcionarios}', to_jsonb(p_limite), true)
   where col = 'empresas' and public.doc_empresa(data) = regexp_replace(p_doc, '\D', '', 'g');
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Nenhuma empresa com esse CNPJ/CPF.'; end if;
  return 'Limite de funcionários atualizado para ' || p_limite;
end $$;
revoke execute on function public.definir_limite_funcionarios(text, int) from public, anon, authenticated; -- só SQL Editor (suporte)

-- o funcionário (operador) cadastra e edita produtos, mas não mexe no custo (fica o que estava)
create or replace function public.proteger_custo_operador() returns trigger
language plpgsql set search_path = public as $$
begin
  if split_part(new.col, '/', 3) <> 'produtos' or current_user not in ('authenticated', 'anon')
     or coalesce(public.meu_papel(new.empresa_id), '') <> 'operador' then return new; end if;
  if tg_op = 'UPDATE' then
    new.data := (new.data - 'custo' - 'custo_medio' - 'cod_forn')
      || jsonb_strip_nulls(jsonb_build_object('custo', old.data->'custo', 'custo_medio', old.data->'custo_medio', 'cod_forn', old.data->'cod_forn'));
  else
    new.data := new.data - 'custo' - 'custo_medio' - 'cod_forn';
  end if;
  return new;
end $$;
drop trigger if exists proteger_custo_operador on public.docs;
create trigger proteger_custo_operador before insert or update on public.docs
  for each row execute function public.proteger_custo_operador();

create or replace function public.listar_membros(e text)
returns table (user_id uuid, email text, papel text, criado_em timestamptz, pendente boolean)
language sql stable security definer set search_path = public, auth as $$
  select m.user_id, u.email::text, m.papel, m.criado_em, false
    from public.membros m join auth.users u on u.id = m.user_id
   where m.empresa_id = e and public.meu_papel(e) in ('dono','gerente')
  union all
  select null::uuid, c.email, c.papel, c.criado_em, true
    from public.convites c
   where c.empresa_id = e and public.meu_papel(e) in ('dono','gerente')
$$;

-- cada empresa tem um único usuário (o dono): convites desativados
create or replace function public.convidar(e text, p_email text, p_papel text) returns text
language plpgsql security definer set search_path = public, auth as $$
begin
  raise exception 'Cada empresa tem apenas um usuário (o dono). Não é possível convidar outras pessoas.';
end $$;

create or replace function public.alterar_papel(e text, uid uuid, p_papel text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.meu_papel(e), '') <> 'dono' then raise exception 'Só o dono pode mudar papéis.'; end if;
  if p_papel not in ('gerente','operador') then raise exception 'Papel inválido.'; end if;
  update public.membros set papel = p_papel where empresa_id = e and user_id = uid and papel <> 'dono';
end $$;

create or replace function public.remover_membro(e text, uid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.meu_papel(e), '') <> 'dono' then raise exception 'Só o dono pode remover pessoas.'; end if;
  delete from public.membros where empresa_id = e and user_id = uid and papel <> 'dono';
end $$;

create or replace function public.cancelar_convite(e text, p_email text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.meu_papel(e), '') <> 'dono' then raise exception 'Só o dono pode cancelar convites.'; end if;
  delete from public.convites where empresa_id = e and email = lower(trim(p_email));
end $$;

-- chamada no login: transforma convites do seu e-mail em acesso
create or replace function public.aceitar_convites() returns int
language plpgsql security definer set search_path = public as $$
begin
  -- convites desativados (um usuário por empresa): só limpa algum convite antigo do seu e-mail
  if auth.uid() is not null and auth.email() is not null then delete from public.convites where email = lower(auth.email()); end if;
  return 0;
end $$;

-- convites antigos que ainda estavam pendentes deixam de valer
delete from public.convites;

-- ---------- funções do servidor (só a chave service_role chama) ----------
-- reserva o próximo número de NFC-e/NF-e sem risco de dois caixas pegarem o mesmo
create or replace function public.proximo_numero(e text, campo text) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if campo not in ('prox_nfce','prox_nfe','prox_venda') then raise exception 'Campo inválido.'; end if;
  update public.docs
     set data = jsonb_set(data, array[campo], to_jsonb(coalesce((data->>campo)::int, 1) + 1))
   where path = 'empresas/' || e
   returning (data->>campo)::int - 1 into n;
  if n is null then raise exception 'Empresa não encontrada.'; end if;
  return n;
end $$;

-- grava um campo do cadastro da empresa sem sobrescrever o resto (ex.: DIFAL por UF)
create or replace function public.gravar_campo_empresa(e text, caminho text[], valor jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.docs set data = jsonb_set(data, caminho, valor, true) where path = 'empresas/' || e;
end $$;

-- garante que o próximo número fique acima de uma faixa inutilizada
create or replace function public.ajustar_proximo(e text, campo text, minimo int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if campo not in ('prox_nfce','prox_nfe') then raise exception 'Campo inválido.'; end if;
  update public.docs
     set data = jsonb_set(data, array[campo], to_jsonb(greatest(coalesce((data->>campo)::int, 1), minimo)))
   where path = 'empresas/' || e;
end $$;

-- =====================================================================
-- ESTOQUE E COMPRAS
-- O saldo (estoque) e o custo médio dos produtos só mudam por movimentos:
-- compra, venda, cancelamento, devolução e ajuste. Nem a tela consegue
-- alterar o saldo diretamente (gatilho proteger_estoque).
-- =====================================================================
create or replace function public._agora() returns text
language sql stable as $$
  select to_char(now() at time zone 'America/Fortaleza', 'YYYY-MM-DD"T"HH24:MI:SS') || '-03:00'
$$;

create or replace function public.proteger_estoque() returns trigger
language plpgsql as $$
begin
  if new.col like 'empresas/%/produtos' and coalesce(current_setting('app.estoque', true), '') <> '1' then
    if tg_op = 'INSERT' then
      new.data := new.data - 'estoque' - 'custo_medio';
    else
      new.data := (new.data - 'estoque' - 'custo_medio' - 'custo')
        || jsonb_strip_nulls(jsonb_build_object('estoque', old.data->'estoque', 'custo_medio', old.data->'custo_medio', 'custo', old.data->'custo'));
    end if;
  end if;
  return new;
end $$;
drop trigger if exists proteger_estoque on public.docs;
create trigger proteger_estoque before insert or update on public.docs
  for each row execute function public.proteger_estoque();

-- MÓDULO INDÚSTRIA DE REDES (pedido do Lucas, 01/12/2026): ordem de produção (empresas/<id>/in_ops/<op>).
-- Concluir chama lancar_producao: baixa os insumos, entra a rede pronta com o custo da ordem (insumos pelo custo médio + mão de obra)
-- e recalcula o custo médio da rede. Desfazer devolve tudo. Não aplica duas vezes (estoque_aplicado, que a tela não muda).
create or replace function public.proteger_op() returns trigger
language plpgsql as $$
begin
  if new.col not like 'empresas/%/in_ops' or coalesce(current_setting('app.estoque', true), '') = '1' then return new; end if;
  if tg_op = 'INSERT' then new.data := new.data - 'estoque_aplicado' - 'custo_unit' - 'produto_antes'; return new; end if;
  if coalesce((old.data->>'estoque_aplicado')::boolean, false) then -- já lançada no estoque: o que entrou/saiu não muda pela tela
    new.data := (new.data - 'estoque_aplicado' - 'custo_unit' - 'produto_antes' - 'insumos' - 'qtd_produzida' - 'produto_id' - 'situacao')
      || jsonb_strip_nulls(jsonb_build_object('estoque_aplicado', old.data->'estoque_aplicado', 'custo_unit', old.data->'custo_unit', 'produto_antes', old.data->'produto_antes', 'insumos', old.data->'insumos',
           'qtd_produzida', old.data->'qtd_produzida', 'produto_id', old.data->'produto_id', 'situacao', old.data->'situacao'));
  else
    new.data := (new.data - 'estoque_aplicado' - 'custo_unit' - 'produto_antes') || jsonb_strip_nulls(jsonb_build_object('estoque_aplicado', old.data->'estoque_aplicado', 'custo_unit', old.data->'custo_unit', 'produto_antes', old.data->'produto_antes'));
  end if;
  return new;
end $$;
drop trigger if exists proteger_op on public.docs;
create trigger proteger_op before insert or update on public.docs
  for each row execute function public.proteger_op();

create or replace function public.lancar_producao(e text, op_id text, desfazer boolean) returns numeric
language plpgsql security definer set search_path = public as $$
declare o jsonb; caminho text := 'empresas/' || e || '/in_ops/' || op_id; it jsonb; qtd numeric; dir int; pid text; p jsonb;
        ins numeric := 0; mao numeric := 0; cu numeric; est numeric; cm numeric; doc text; tipo text; ant jsonb; resto numeric;
begin
  if public.meu_papel(e) is null then raise exception 'Sem permissão.'; end if;
  if desfazer and coalesce(public.meu_papel(e), '') not in ('dono','gerente') then raise exception 'Só gerente ou dono pode desfazer a produção.'; end if;
  select data into o from public.docs where path = caminho for update;
  if o is null then raise exception 'Ordem de produção não encontrada.'; end if;
  if desfazer <> coalesce((o->>'estoque_aplicado')::boolean, false) then return null; end if; -- já feito
  pid := o->>'produto_id'; qtd := coalesce(nullif(o->>'qtd_produzida', '')::numeric, (o->>'qtd')::numeric, 0);
  if pid is null or qtd <= 0 then raise exception 'Ordem sem produto ou quantidade.'; end if;
  dir := case when desfazer then -1 else 1 end;
  doc := 'OP nº ' || coalesce(o->>'numero', '');
  tipo := case when desfazer then 'estorno_producao' else 'producao' end;
  perform set_config('app.estoque', '1', true);
  -- insumos saem (entram de volta ao desfazer); custo pelo custo médio atual de cada insumo
  for it in select value from jsonb_array_elements(coalesce(o->'insumos', '[]'::jsonb)) loop
    if nullif(it->>'pid', '') is null or coalesce((it->>'q')::numeric, 0) = 0 then continue; end if;
    select data into p from public.docs where path = 'empresas/' || e || '/produtos/' || (it->>'pid');
    ins := ins + (it->>'q')::numeric * coalesce(nullif(p->>'custo_medio', '')::numeric, nullif(p->>'custo', '')::numeric, 0);
    perform public._mover(e, it->>'pid', -dir * (it->>'q')::numeric, tipo, op_id, doc, null, auth.uid());
  end loop;
  select coalesce(sum(coalesce(nullif(x->>'valor', '')::numeric, 0)), 0) into mao from jsonb_array_elements(coalesce(o->'etapas', '[]'::jsonb)) x;
  cu := round((ins + mao * qtd) / qtd, 4);
  -- rede pronta entra (sai ao desfazer); ao entrar, o custo médio passa a considerar o custo desta produção
  select data into p from public.docs where path = 'empresas/' || e || '/produtos/' || pid for update;
  if p is null then raise exception 'Produto da ordem não encontrado.'; end if;
  est := coalesce((p->>'estoque')::numeric, 0); cm := coalesce(nullif(p->>'custo_medio', '')::numeric, nullif(p->>'custo', '')::numeric, 0);
  if not desfazer then
    resto := case when est > 0 then round((est * cm + qtd * cu) / (est + qtd), 4) else cu end; -- novo custo médio
    -- para o desfazer voltar o custo como estava (medio_depois: se ninguém mexeu depois, volta exatamente o de antes)
    ant := jsonb_build_object('custo', p->'custo', 'custo_medio', p->'custo_medio', 'medio_depois', resto);
    update public.docs set data = data || jsonb_build_object('custo', cu, 'custo_medio', resto)
     where path = 'empresas/' || e || '/produtos/' || pid;
  else
    -- desfazer (revisão de 08/12/2026): tira o custo desta produção do custo médio e volta o "preço de compra" de antes,
    -- se ninguém mudou o custo depois (nova compra ou nova produção)
    ant := coalesce(o->'produto_antes', '{}'::jsonb); resto := est - qtd;
    cu := coalesce(nullif(o->>'custo_unit', '')::numeric, 0);
    update public.docs set data = data
      || case when nullif(ant->>'medio_depois', '')::numeric = cm then jsonb_build_object('custo_medio', coalesce(ant->'custo_medio', 'null'::jsonb))
              when resto > 0 and est * cm - qtd * cu > 0 then jsonb_build_object('custo_medio', round((est * cm - qtd * cu) / resto, 4))
              when ant ? 'custo_medio' and ant->'custo_medio' <> 'null'::jsonb then jsonb_build_object('custo_medio', ant->'custo_medio') else '{}'::jsonb end
      || case when nullif(p->>'custo', '')::numeric = cu and ant ? 'custo' and ant->'custo' <> 'null'::jsonb then jsonb_build_object('custo', ant->'custo') else '{}'::jsonb end
     where path = 'empresas/' || e || '/produtos/' || pid;
  end if;
  perform public._mover(e, pid, dir * qtd, tipo, op_id, doc, case when desfazer then null else cu end, auth.uid());
  update public.docs set data = data || jsonb_build_object('estoque_aplicado', not desfazer)
      || case when desfazer then '{}'::jsonb else jsonb_build_object('custo_unit', cu, 'produto_antes', ant) end
   where path = caminho;
  return cu;
end $$;
revoke execute on function public.lancar_producao(text, text, boolean) from public, anon;
grant execute on function public.lancar_producao(text, text, boolean) to authenticated;

-- movimento interno: soma "delta" ao saldo e registra o histórico
create or replace function public._mover(e text, pid text, delta numeric, tipo text, ref text, docnum text, custo numeric, uid uuid) returns numeric
language plpgsql security definer set search_path = public as $$
declare p jsonb; novo numeric; caminho text := 'empresas/' || e || '/produtos/' || pid;
begin
  perform set_config('app.estoque', '1', true);
  select data into p from public.docs where path = caminho for update;
  if p is null then return null; end if;
  novo := coalesce((p->>'estoque')::numeric, 0) + delta;
  update public.docs set data = data || jsonb_build_object('estoque', novo) where path = caminho;
  insert into public.docs (path, col, empresa_id, data) values (
    'empresas/' || e || '/movimentos/' || gen_random_uuid(), 'empresas/' || e || '/movimentos', e,
    jsonb_build_object('produto_id', pid, 'descricao', p->>'descricao', 'tipo', tipo, 'qtd', delta, 'saldo', novo,
      'custo_unit', custo, 'ref', ref, 'doc', docnum, 'em', public._agora(), 'por', uid));
  return novo;
end $$;

-- lança uma compra (XML ou manual): entra no estoque, atualiza custo e custo médio e guarda o vínculo fornecedor → produto
create or replace function public.lancar_compra(e text, compra jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare cid text := gen_random_uuid()::text; it jsonb; pid text; q numeric; cu numeric; p jsonb; est numeric; cm numeric;
        caminho text; chave text := nullif(compra->>'chave', ''); vk text;
        -- "Só lançar a nota" (pedido do Lucas, 03/12/2026): grava a compra (financeiro, relatórios, XML) sem mexer no estoque
        sem_est boolean := coalesce((compra->>'sem_estoque')::boolean, false);
begin
  if coalesce(public.meu_papel(e), '') not in ('dono','gerente') then raise exception 'Só gerente ou dono pode lançar compras.'; end if;
  if jsonb_array_length(coalesce(compra->'itens', '[]'::jsonb)) = 0 then raise exception 'A compra não tem itens.'; end if;
  if chave is not null and exists (select 1 from public.docs where col = 'empresas/' || e || '/compras'
       and data->>'chave' = chave and coalesce(data->>'status', '') <> 'estornada') then
    raise exception 'Esta nota de compra já foi lançada.';
  end if;
  perform set_config('app.estoque', '1', true);
  for it in select value from jsonb_array_elements(compra->'itens') loop
    exit when sem_est;
    pid := nullif(it->>'produto_id', ''); q := (it->>'qtd_estoque')::numeric; cu := coalesce((it->>'custo_unit')::numeric, 0);
    if pid is null then raise exception 'Item sem produto vinculado: %', it->>'xProd'; end if;
    if q is null or q <= 0 then raise exception 'Quantidade inválida em: %', it->>'xProd'; end if;
    caminho := 'empresas/' || e || '/produtos/' || pid;
    select data into p from public.docs where path = caminho for update;
    if p is null then raise exception 'Produto não encontrado: %', it->>'xProd'; end if;
    est := coalesce((p->>'estoque')::numeric, 0);
    cm := case when est > 0 and coalesce((p->>'custo_medio')::numeric, 0) > 0
               then round((est * (p->>'custo_medio')::numeric + q * cu) / (est + q), 4) else round(cu, 4) end;
    update public.docs set data = data || jsonb_build_object('custo', round(cu, 4), 'custo_medio', cm) where path = caminho;
    perform public._mover(e, pid, q, 'compra', cid, compra->>'numero', cu, auth.uid());
    vk := nullif(it->>'vinc_chave', '');
    if vk is not null then
      if vk !~ '^[A-Za-z0-9_.-]+$' then raise exception 'Vínculo inválido.'; end if;
      insert into public.docs (path, col, empresa_id, data) values (
        'empresas/' || e || '/vinculos/' || vk, 'empresas/' || e || '/vinculos', e,
        jsonb_build_object('fornecedor_cnpj', compra->>'fornecedor_cnpj', 'cProd', it->>'cProd', 'produto_id', pid,
          'fator', coalesce((it->>'fator')::numeric, 1), 'unidade_forn', it->>'uCom'))
      on conflict (path) do update set data = excluded.data;
    end if;
  end loop;
  insert into public.docs (path, col, empresa_id, data) values (
    'empresas/' || e || '/compras/' || cid, 'empresas/' || e || '/compras', e,
    compra || jsonb_build_object('id', cid, 'status', 'lancada', 'lancado_em', public._agora(), 'lancado_por', auth.uid()));
  return cid;
end $$;

-- desfaz uma compra lançada por engano (tira do estoque)
create or replace function public.estornar_compra(e text, cid text, motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare c jsonb; it jsonb; caminho text := 'empresas/' || e || '/compras/' || cid;
begin
  if coalesce(public.meu_papel(e), '') not in ('dono','gerente') then raise exception 'Só gerente ou dono pode estornar compras.'; end if;
  select data into c from public.docs where path = caminho for update;
  if c is null then raise exception 'Compra não encontrada.'; end if;
  if c->>'status' = 'estornada' then raise exception 'Esta compra já foi estornada.'; end if;
  for it in select value from jsonb_array_elements(c->'itens') loop
    exit when coalesce((c->>'sem_estoque')::boolean, false); -- lançada sem estoque: nada para tirar
    perform public._mover(e, it->>'produto_id', -((it->>'qtd_estoque')::numeric), 'estorno_compra', cid, c->>'numero', null, auth.uid());
  end loop;
  update public.docs set data = data || jsonb_build_object('status', 'estornada', 'estornado_em', public._agora(),
    'estornado_por', auth.uid(), 'motivo_estorno', motivo) where path = caminho;
end $$;

-- muda a conversão (1 CX = N UN) de um item de compra já lançada (pedido do Lucas, 07/12/2026):
-- acerta o estoque pela diferença, recalcula o custo do item e o custo médio do produto e atualiza o vínculo do fornecedor.
-- O custo total do item não muda; só a quantidade que entrou. Não vale para compra estornada, sem estoque ou com devolução.
create or replace function public.corrigir_fator_compra(e text, cid text, idx int, novo_fator numeric) returns numeric
language plpgsql security definer set search_path = public as $$
declare c jsonb; it jsonb; caminho text := 'empresas/' || e || '/compras/' || cid; pid text; q_old numeric; q_new numeric; cu numeric;
        ct numeric; p jsonb; est numeric; cm numeric; ncm numeric; vk text; delta numeric;
begin
  if coalesce(public.meu_papel(e), '') not in ('dono','gerente') then raise exception 'Só gerente ou dono pode mudar a conversão.'; end if;
  if novo_fator is null or novo_fator <= 0 then raise exception 'Conversão inválida.'; end if;
  select data into c from public.docs where path = caminho for update;
  if c is null then raise exception 'Compra não encontrada.'; end if;
  if c->>'status' = 'estornada' then raise exception 'Esta compra foi estornada.'; end if;
  if coalesce((c->>'sem_estoque')::boolean, false) then raise exception 'Esta nota foi lançada sem entrada no estoque.'; end if;
  if exists (select 1 from public.docs where col = 'empresas/' || e || '/notas' and data->>'op' = 'dev_compra' and data->>'compra_id' = cid
             and coalesce(data->>'status', '') not in ('cancelada','rejeitada','erro_envio','denegada')) then
    raise exception 'Esta compra já tem devolução ao fornecedor; a conversão não pode mais ser mudada.';
  end if;
  it := c->'itens'->idx;
  if it is null then raise exception 'Item não encontrado.'; end if;
  pid := nullif(it->>'produto_id', '');
  if pid is null then raise exception 'Item sem produto vinculado.'; end if;
  q_old := coalesce((it->>'qtd_estoque')::numeric, 0);
  q_new := round(coalesce((it->>'qCom')::numeric, 0) * novo_fator, 3);
  if q_new <= 0 then raise exception 'Quantidade inválida.'; end if;
  ct := coalesce((it->>'custo_total')::numeric, (it->>'custoTotal')::numeric, q_old * coalesce((it->>'custo_unit')::numeric, 0));
  cu := round(ct / q_new, 4);
  delta := q_new - q_old;
  -- custo médio: o valor do estoque não muda, só a quantidade
  select data into p from public.docs where path = 'empresas/' || e || '/produtos/' || pid for update;
  if p is null then raise exception 'Produto não encontrado.'; end if;
  est := coalesce((p->>'estoque')::numeric, 0); cm := coalesce((p->>'custo_medio')::numeric, 0);
  ncm := case when est + delta > 0 and est > 0 and cm > 0 then round(est * cm / (est + delta), 4) else cu end;
  perform set_config('app.estoque', '1', true);
  update public.docs set data = data || jsonb_build_object('custo', cu, 'custo_medio', ncm) where path = 'empresas/' || e || '/produtos/' || pid;
  if delta <> 0 then
    perform public._mover(e, pid, delta, 'ajuste_conversao', cid, c->>'numero', cu, auth.uid());
  end if;
  update public.docs set data = jsonb_set(data, array['itens', idx::text],
      it || jsonb_build_object('fator', novo_fator, 'qtd_estoque', q_new, 'custo_unit', cu, 'fator_antes', coalesce(it->'fator', '1'::jsonb),
        'fator_mudado_em', public._agora(), 'fator_mudado_por', auth.uid()))
   where path = caminho;
  vk := nullif(it->>'vinc_chave', '');
  if vk is not null and vk ~ '^[A-Za-z0-9_.-]+$' then
    update public.docs set data = data || jsonb_build_object('fator', novo_fator) where path = 'empresas/' || e || '/vinculos/' || vk;
  end if;
  return q_new;
end $$;
revoke execute on function public.corrigir_fator_compra(text, text, int, numeric) from public, anon;
grant execute on function public.corrigir_fator_compra(text, text, int, numeric) to authenticated;

-- Trocar a unidade de estoque do produto pela nota de compra (pedido do Lucas, 08/12/2026: tecido em M passa a ser controlado em CM).
-- k = quantas unidades novas há em 1 unidade antiga (= nova conversão ÷ conversão atual do item). O produto inteiro muda de unidade:
-- estoque × k, custo, custo médio e preço de venda ÷ k, alerta de estoque × k; as compras lançadas, os vínculos dos fornecedores,
-- as fichas técnicas e as ordens de produção ainda não lançadas passam a usar a nova unidade. Recusa produto já vendido ou usado em
-- produção (as notas e ordens antigas estão na unidade velha).
create or replace function public.trocar_unidade_compra(e text, cid text, idx int, nova_un text, novo_fator numeric) returns numeric
language plpgsql security definer set search_path = public as $$
declare c jsonb; it jsonb; caminho text := 'empresas/' || e || '/compras/' || cid; pid text; f_old numeric; k numeric; p jsonb; est numeric;
        un text := upper(trim(coalesce(nova_un, ''))); r record; itens jsonb; j int; x jsonb; mudou boolean;
begin
  if coalesce(public.meu_papel(e), '') not in ('dono','gerente') then raise exception 'Só gerente ou dono pode mudar a unidade.'; end if;
  if novo_fator is null or novo_fator <= 0 then raise exception 'Conversão inválida.'; end if;
  if un !~ '^[A-Z0-9]{1,6}$' then raise exception 'Unidade inválida.'; end if;
  select data into c from public.docs where path = caminho for update;
  if c is null then raise exception 'Compra não encontrada.'; end if;
  if c->>'status' = 'estornada' then raise exception 'Esta compra foi estornada.'; end if;
  if coalesce((c->>'sem_estoque')::boolean, false) then raise exception 'Esta nota foi lançada sem entrada no estoque.'; end if;
  if exists (select 1 from public.docs where col = 'empresas/' || e || '/notas' and data->>'op' = 'dev_compra' and data->>'compra_id' = cid
             and coalesce(data->>'status', '') not in ('cancelada','rejeitada','erro_envio','denegada')) then
    raise exception 'Esta compra já tem devolução ao fornecedor; a unidade não pode mais ser mudada.';
  end if;
  it := c->'itens'->idx;
  if it is null then raise exception 'Item não encontrado.'; end if;
  pid := nullif(it->>'produto_id', '');
  if pid is null then raise exception 'Item sem produto vinculado.'; end if;
  select data into p from public.docs where path = 'empresas/' || e || '/produtos/' || pid for update;
  if p is null then raise exception 'Produto não encontrado.'; end if;
  if upper(coalesce(p->>'unidade', 'UN')) = un then return public.corrigir_fator_compra(e, cid, idx, novo_fator); end if;
  if exists (select 1 from public.docs where col = 'empresas/' || e || '/movimentos' and data->>'produto_id' = pid
             and data->>'tipo' in ('venda','cancelamento','devolucao_venda','devolucao_compra','producao','estorno_producao')) then
    raise exception 'Este produto já foi vendido ou usado na produção na unidade %. Para trocar a unidade, fale com o suporte.', coalesce(p->>'unidade', 'UN');
  end if;
  f_old := coalesce(nullif(it->>'fator', '')::numeric, 1);
  k := novo_fator / f_old;
  est := coalesce((p->>'estoque')::numeric, 0);
  perform set_config('app.estoque', '1', true);
  -- produto: unidade nova, custos e preço por unidade nova
  update public.docs set data = data || jsonb_build_object('unidade', un, 'unidade_antes', coalesce(p->>'unidade', 'UN'), 'unidade_mudada_em', public._agora())
      || case when nullif(p->>'custo', '') is not null then jsonb_build_object('custo', round((p->>'custo')::numeric / k, 6)) else '{}'::jsonb end
      || case when nullif(p->>'custo_medio', '') is not null then jsonb_build_object('custo_medio', round((p->>'custo_medio')::numeric / k, 6)) else '{}'::jsonb end
      || case when coalesce(nullif(p->>'preco', '')::numeric, 0) > 0 then jsonb_build_object('preco', round((p->>'preco')::numeric / k, 4)) else '{}'::jsonb end
      || case when coalesce(nullif(p->>'estoque_min', '')::numeric, 0) > 0 then jsonb_build_object('estoque_min', round((p->>'estoque_min')::numeric * k, 3)) else '{}'::jsonb end
   where path = 'empresas/' || e || '/produtos/' || pid;
  if est <> 0 then
    perform public._mover(e, pid, round(est * k, 3) - est, 'troca_unidade', cid, coalesce(p->>'unidade', 'UN') || ' → ' || un, null, auth.uid());
  end if;
  -- compras lançadas deste produto passam para a unidade nova
  for r in select path, data from public.docs where col = 'empresas/' || e || '/compras' and data->'itens' @> jsonb_build_array(jsonb_build_object('produto_id', pid)) for update loop
    itens := r.data->'itens'; mudou := false;
    for j in 0 .. jsonb_array_length(itens) - 1 loop
      x := itens->j;
      if x->>'produto_id' = pid then
        x := x || jsonb_build_object('fator', round(coalesce(nullif(x->>'fator', '')::numeric, 1) * k, 6),
                 'qtd_estoque', round(coalesce(nullif(x->>'qtd_estoque', '')::numeric, 0) * k, 3),
                 'custo_unit', round(coalesce(nullif(x->>'custo_unit', '')::numeric, 0) / k, 6));
        if r.path = caminho and j = idx then
          x := x || jsonb_build_object('fator', novo_fator, 'fator_antes', coalesce(it->'fator', '1'::jsonb), 'unidade_antes', coalesce(p->>'unidade', 'UN'),
                   'fator_mudado_em', public._agora(), 'fator_mudado_por', auth.uid());
        end if;
        itens := jsonb_set(itens, array[j::text], x); mudou := true;
      end if;
    end loop;
    if mudou then update public.docs set data = jsonb_set(data, '{itens}', itens) where path = r.path; end if;
  end loop;
  -- vínculos dos fornecedores
  update public.docs set data = data || jsonb_build_object('fator', round(coalesce(nullif(data->>'fator', '')::numeric, 1) * k, 6))
   where col = 'empresas/' || e || '/vinculos' and data->>'produto_id' = pid;
  -- fichas técnicas e ordens de produção ainda não lançadas (indústria)
  for r in select path, data, col from public.docs where (col = 'empresas/' || e || '/in_fichas'
             or (col = 'empresas/' || e || '/in_ops' and not coalesce((data->>'estoque_aplicado')::boolean, false)))
             and data->'insumos' @> jsonb_build_array(jsonb_build_object('pid', pid)) for update loop
    itens := r.data->'insumos';
    for j in 0 .. jsonb_array_length(itens) - 1 loop
      x := itens->j;
      if x->>'pid' = pid then
        x := x || jsonb_build_object('q', round(coalesce(nullif(x->>'q', '')::numeric, 0) * k, 6))
               || case when x ? 'por' then jsonb_build_object('por', round(coalesce(nullif(x->>'por', '')::numeric, 0) * k, 6)) else '{}'::jsonb end
               || case when x ? 'u' then jsonb_build_object('u', un) else '{}'::jsonb end;
        itens := jsonb_set(itens, array[j::text], x);
      end if;
    end loop;
    update public.docs set data = jsonb_set(data, '{insumos}', itens) where path = r.path;
  end loop;
  return round(coalesce((it->>'qCom')::numeric, 0) * novo_fator, 3);
end $$;
revoke execute on function public.trocar_unidade_compra(text, text, int, text, numeric) from public, anon;
grant execute on function public.trocar_unidade_compra(text, text, int, text, numeric) to authenticated;

-- inventário: acerta o saldo para a quantidade contada
create or replace function public.ajustar_estoque(e text, pid text, novo_saldo numeric, motivo text) returns numeric
language plpgsql security definer set search_path = public as $$
declare atual numeric;
begin
  if coalesce(public.meu_papel(e), '') not in ('dono','gerente') then raise exception 'Só gerente ou dono pode ajustar o estoque.'; end if;
  select coalesce((data->>'estoque')::numeric, 0) into atual from public.docs where path = 'empresas/' || e || '/produtos/' || pid for update;
  if not found then raise exception 'Produto não encontrado.'; end if;
  if novo_saldo = atual then return atual; end if;
  return public._mover(e, pid, novo_saldo - atual, 'ajuste', null, nullif(trim(motivo), ''), null, auth.uid());
end $$;

-- preço de compra informado à mão no cadastro do produto (opcional): vira o custo e o custo médio.
-- As próximas compras lançadas recalculam o custo médio a partir dele.
create or replace function public.definir_custo(e text, pid text, p_custo numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.meu_papel(e), '') not in ('dono','gerente') then raise exception 'Só gerente ou dono pode informar o preço de compra.'; end if;
  if p_custo is null or p_custo < 0 then raise exception 'Preço de compra inválido.'; end if;
  perform set_config('app.estoque', '1', true);
  update public.docs set data = data || jsonb_build_object('custo', round(p_custo, 4), 'custo_medio', round(p_custo, 4))
   where path = 'empresas/' || e || '/produtos/' || pid;
  if not found then raise exception 'Produto não encontrado.'; end if;
end $$;
revoke execute on function public.definir_custo(text, text, numeric) from public, anon;
grant execute on function public.definir_custo(text, text, numeric) to authenticated;

-- chamada pelo servidor: venda autorizada tira do estoque; cancelamento devolve. Não aplica duas vezes.
create or replace function public.aplicar_estoque_nota(e text, p_ref text, desfazer boolean) returns void
language plpgsql security definer set search_path = public as $$
declare n jsonb; caminho text := 'empresas/' || e || '/notas/' || p_ref; it jsonb; dir int; tipo text; op text;
begin
  select data into n from public.docs where path = caminho for update;
  if n is null then return; end if;
  if desfazer <> coalesce((n->>'estoque_aplicado')::boolean, false) then return; end if;
  op := coalesce(n->>'op', 'venda');
  dir := case op when 'dev_venda' then 1 else -1 end;
  if desfazer then dir := -dir; end if;
  tipo := case when desfazer then 'cancelamento' when op = 'dev_venda' then 'devolucao_venda' when op = 'dev_compra' then 'devolucao_compra' else 'venda' end;
  for it in select value from jsonb_array_elements(coalesce(n->'itens', '[]'::jsonb)) loop
    if nullif(it->>'pid', '') is null or (it->>'q') is null then continue; end if;
    perform public._mover(e, it->>'pid', dir * (it->>'q')::numeric, tipo, p_ref,
      (case n->>'modelo' when '65' then 'NFC-e ' when '99' then 'Venda ' else 'NF-e ' end) || (n->>'numero'), null, null);
  end loop;
  update public.docs set data = data || jsonb_build_object('estoque_aplicado', not desfazer) where path = caminho;
end $$;

-- ---------- permissões de execução ----------
revoke execute on function public.proximo_numero(text, text) from public, anon, authenticated;
revoke execute on function public._mover(text, text, numeric, text, text, text, numeric, uuid) from public, anon, authenticated;
revoke execute on function public.aplicar_estoque_nota(text, text, boolean) from public, anon, authenticated;
grant execute on function public.aplicar_estoque_nota(text, text, boolean) to service_role;
revoke execute on function public.lancar_compra(text, jsonb) from public, anon;
revoke execute on function public.estornar_compra(text, text, text) from public, anon;
revoke execute on function public.ajustar_estoque(text, text, numeric, text) from public, anon;
grant execute on function public.lancar_compra(text, jsonb) to authenticated;
grant execute on function public.estornar_compra(text, text, text) to authenticated;
grant execute on function public.ajustar_estoque(text, text, numeric, text) to authenticated;
revoke execute on function public.gravar_campo_empresa(text, text[], jsonb) from public, anon, authenticated;
revoke execute on function public.ajustar_proximo(text, text, int) from public, anon, authenticated;
grant execute on function public.proximo_numero(text, text) to service_role;
grant execute on function public.gravar_campo_empresa(text, text[], jsonb) to service_role;
grant execute on function public.ajustar_proximo(text, text, int) to service_role;

revoke execute on function public.criar_empresa(jsonb) from public, anon;
revoke execute on function public.listar_membros(text) from public, anon;
revoke execute on function public.convidar(text, text, text) from public, anon;
revoke execute on function public.alterar_papel(text, uuid, text) from public, anon;
revoke execute on function public.remover_membro(text, uuid) from public, anon;
revoke execute on function public.cancelar_convite(text, text) from public, anon;
revoke execute on function public.aceitar_convites() from public, anon;
grant execute on function public.criar_empresa(jsonb) to authenticated;
grant execute on function public.listar_membros(text) to authenticated;
grant execute on function public.convidar(text, text, text) to authenticated;
grant execute on function public.alterar_papel(text, uuid, text) to authenticated;
grant execute on function public.remover_membro(text, uuid) to authenticated;
grant execute on function public.cancelar_convite(text, text) to authenticated;
grant execute on function public.aceitar_convites() to authenticated;
grant execute on function public.meu_papel(text) to authenticated;
grant execute on function public.eh_admin() to authenticated;

-- ---------- tempo real (as telas atualizam sozinhas) ----------
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'docs') then
    alter publication supabase_realtime add table public.docs;
  end if;
end $$;

-- MÓDULO PROTOCOLOS DE SERVIÇOS (pedido do Lucas, 30/11/2026)
-- O nº do protocolo (data.codigo) é único no NotaOne inteiro: o cliente consulta só por ele em /acompanhar.
create unique index if not exists docs_protocolo_codigo on public.docs ((data->>'codigo')) where col like 'empresas/%/pr_protocolos';
-- Documentos dos protocolos: bucket PRIVADO "protocolos" no Storage. Sem políticas para a tela: só o servidor
-- (api/protocolo.js, chave service_role) grava, apaga e gera links assinados de poucos minutos.
do $$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit) values ('protocolos', 'protocolos', false, 3145728)
      on conflict (id) do update set public = false, file_size_limit = 3145728;
  end if;
end $$;


-- ---------- USO DAS FERRAMENTAS DO SITE (pedido do Lucas, 01/12/2026) ----------
-- Conta quantos DANFEs foram gerados na página dos contadores (/contadores). Só o servidor (api/uso.js, service_role) chama.
-- Fica em estatisticas/site (empresa_id nulo): o administrador lê pelo Painel NotaOne; a tela não grava (pode_gravar recusa).
create or replace function public.contar_uso(p_evento text, p_qtd int) returns void
language plpgsql security definer set search_path = public as $$
declare hoje text := to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM-DD'); mes text := left(hoje, 7);
        d jsonb; ev jsonb; dias jsonb;
begin
  if p_evento not in ('danfe') or p_qtd is null or p_qtd < 1 or p_qtd > 500 then raise exception 'Uso inválido.'; end if;
  insert into public.docs(path, col, empresa_id, data) values ('estatisticas/site', 'estatisticas', null, '{}') on conflict (path) do nothing;
  select data into d from public.docs where path = 'estatisticas/site' for update;
  ev := coalesce(d->p_evento, '{}'::jsonb);
  -- guarda só os últimos 60 dias por dia; por mês guarda tudo
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) into dias from jsonb_each(coalesce(ev->'dias', '{}'::jsonb)) as x(k, v)
   where k >= to_char((now() at time zone 'America/Sao_Paulo') - interval '60 days', 'YYYY-MM-DD');
  ev := jsonb_build_object('total', coalesce((ev->>'total')::bigint, 0) + p_qtd,
    'dias', dias || jsonb_build_object(hoje, coalesce((dias->>hoje)::bigint, 0) + p_qtd),
    'meses', coalesce(ev->'meses', '{}'::jsonb) || jsonb_build_object(mes, coalesce((ev->'meses'->>mes)::bigint, 0) + p_qtd),
    'ultimo', to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS-03:00'));
  update public.docs set data = coalesce(data, '{}'::jsonb) || jsonb_build_object(p_evento, ev) where path = 'estatisticas/site';
end $$;
revoke execute on function public.contar_uso(text, int) from public, anon, authenticated;
grant execute on function public.contar_uso(text, int) to service_role;

-- VISITAS DO SITE (pedido do Lucas, 15/12/2026): cada página do site (site/visita.js → /api/config) soma 1 visita;
-- p_novo = primeira visita do dia daquele navegador (conta como visitante). Guarda em estatisticas/visitas:
-- {total, visitantes, ultimo, dias:{AAAA-MM-DD:{v,u}} (últimos 90), meses:{AAAA-MM:{v,u}}, paginas:{nome:total}, paginas_mes:{AAAA-MM:{nome:n}} (últimos 13 meses)}.
-- Só o servidor chama (service_role); o administrador lê o documento no Painel NotaOne.
create or replace function public.contar_visita(p_pagina text, p_novo boolean) returns void
language plpgsql security definer set search_path = public as $$
declare agora timestamp := now() at time zone 'America/Sao_Paulo'; hoje text := to_char(agora, 'YYYY-MM-DD'); mes text := left(hoje, 7);
        d jsonb; dias jsonb; pm jsonb; u int := case when p_novo then 1 else 0 end;
begin
  if p_pagina is null or p_pagina !~ '^[a-z0-9-]{1,40}$' then raise exception 'Uso inválido.'; end if;
  insert into public.docs(path, col, empresa_id, data) values ('estatisticas/visitas', 'estatisticas', null, '{}') on conflict (path) do nothing;
  select data into d from public.docs where path = 'estatisticas/visitas' for update;
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) into dias from jsonb_each(coalesce(d->'dias', '{}'::jsonb)) as x(k, v)
   where k >= to_char(agora - interval '90 days', 'YYYY-MM-DD');
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) into pm from jsonb_each(coalesce(d->'paginas_mes', '{}'::jsonb)) as x(k, v)
   where k >= to_char(agora - interval '13 months', 'YYYY-MM');
  d := coalesce(d, '{}'::jsonb) || jsonb_build_object(
    'total', coalesce((d->>'total')::bigint, 0) + 1,
    'visitantes', coalesce((d->>'visitantes')::bigint, 0) + u,
    'ultimo', to_char(agora, 'YYYY-MM-DD"T"HH24:MI:SS-03:00'),
    'dias', dias || jsonb_build_object(hoje, jsonb_build_object('v', coalesce((dias->hoje->>'v')::bigint, 0) + 1, 'u', coalesce((dias->hoje->>'u')::bigint, 0) + u)),
    'meses', coalesce(d->'meses', '{}'::jsonb) || jsonb_build_object(mes, jsonb_build_object('v', coalesce((d->'meses'->mes->>'v')::bigint, 0) + 1, 'u', coalesce((d->'meses'->mes->>'u')::bigint, 0) + u)),
    'paginas', coalesce(d->'paginas', '{}'::jsonb) || jsonb_build_object(p_pagina, coalesce((d->'paginas'->>p_pagina)::bigint, 0) + 1),
    'paginas_mes', pm || jsonb_build_object(mes, coalesce(pm->mes, '{}'::jsonb) || jsonb_build_object(p_pagina, coalesce((pm->mes->>p_pagina)::bigint, 0) + 1)));
  update public.docs set data = d where path = 'estatisticas/visitas';
end $$;
revoke execute on function public.contar_visita(text, boolean) from public, anon, authenticated;
grant execute on function public.contar_visita(text, boolean) to service_role;

-- CADASTROS INCOMPLETOS (Painel NotaOne; pedido do Lucas, 02/12/2026): quem criou a conta e não confirmou o e-mail,
-- ou confirmou e ainda não cadastrou a empresa. Só administrador. Funcionários (e-mail interno) e admins ficam de fora.
create or replace function public.admin_cadastros() returns jsonb
language plpgsql stable security definer set search_path = public, auth as $$
declare r jsonb;
begin
  if not public.eh_admin() then raise exception 'Sem permissão.'; end if;
  select coalesce(jsonb_agg(x order by x->>'criado_em' desc), '[]'::jsonb) into r from (
    select jsonb_strip_nulls(jsonb_build_object('id', u.id, 'email', u.email, 'criado_em', u.created_at, 'confirmado_em', u.email_confirmed_at,
      'ultimo_login', u.last_sign_in_at, 'meta', u.raw_user_meta_data)) as x
      from auth.users u
     where coalesce(u.email, '') not like '%@funcionarios.notaone.example.com'
       and not exists (select 1 from public.membros m where m.user_id = u.id)
       and not exists (select 1 from public.admins a where a.user_id = u.id)
     order by u.created_at desc limit 300) t;
  return r;
end $$;
revoke execute on function public.admin_cadastros() from public, anon;
grant execute on function public.admin_cadastros() to authenticated;

-- confirma o e-mail de um cadastro pelo Painel (quando o cliente não recebeu o e-mail de confirmação)
create or replace function public.admin_confirmar_email(p_user uuid) returns text
language plpgsql security definer set search_path = public, auth as $$
begin
  if not public.eh_admin() then raise exception 'Sem permissão.'; end if;
  update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = p_user;
  if not found then raise exception 'Cadastro não encontrado.'; end if;
  return 'E-mail confirmado: o cliente já pode entrar com o e-mail e a senha dele.';
end $$;
revoke execute on function public.admin_confirmar_email(uuid) from public, anon;
grant execute on function public.admin_confirmar_email(uuid) to authenticated;

-- Painel NotaOne: o administrador exclui uma empresa e todos os dados dela (pedido do Lucas, 03/12/2026).
-- Confirmação: o CNPJ/CPF da empresa digitado. Os logins dos funcionários da empresa (sem outro acesso) são apagados;
-- o login do dono só com p_login = true (e nunca o de um administrador ou de quem tem acesso a outra empresa).
create or replace function public.admin_excluir_empresa(p_empresa text, p_doc text, p_login boolean default false) returns text
language plpgsql security definer set search_path = public, auth as $$
declare d jsonb; nome text; equipe uuid[]; apagados int := 0;
begin
  if not public.eh_admin() then raise exception 'Sem permissão.'; end if;
  select data into d from public.docs where path = 'empresas/' || p_empresa;
  if d is null then raise exception 'Empresa não encontrada.'; end if;
  if public.doc_empresa(d) = '' or public.doc_empresa(d) <> regexp_replace(coalesce(p_doc, ''), '\D', '', 'g') then
    raise exception 'O CNPJ/CPF digitado não confere com o da empresa. Nada foi apagado.';
  end if;
  nome := coalesce(nullif(d->>'fantasia', ''), d->>'razao', p_empresa);
  select array_agg(user_id) into equipe from public.membros where empresa_id = p_empresa and (papel <> 'dono' or p_login);
  delete from public.docs     where empresa_id = p_empresa;
  delete from public.convites where empresa_id = p_empresa;
  delete from public.membros  where empresa_id = p_empresa;
  if equipe is not null then
    delete from auth.users u where u.id = any(equipe)
      and not exists (select 1 from public.membros m where m.user_id = u.id)
      and not exists (select 1 from public.admins a where a.user_id = u.id);
    get diagnostics apagados = row_count;
  end if;
  return 'Empresa ' || nome || ' excluída' || case when apagados > 0 then ' (' || apagados || ' login(s) apagado(s))' else '' end || '.';
end $$;
revoke execute on function public.admin_excluir_empresa(text, text, boolean) from public, anon;
grant execute on function public.admin_excluir_empresa(text, text, boolean) to authenticated;
