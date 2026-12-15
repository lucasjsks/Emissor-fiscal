\set ON_ERROR_STOP 0
create or replace function pg_temp.como(uid text, em text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', uid, false); perform set_config('request.jwt.claim.email', em, false); end $$;
select pg_temp.como('11111111-1111-1111-1111-111111111111','dono@x.com');
set role authenticated;
select public.criar_empresa('{"razao":"LOJA","cnpj":"11222333000181"}') as e \gset
\echo empresa :e
select public.criar_empresa('{"razao":"OUTRA"}');  -- deve falhar
insert into docs(path,col,empresa_id,data) values ('empresas/'||:'e'||'/produtos/P1','empresas/'||:'e'||'/produtos',:'e','{"descricao":"REFRI LATA","estoque":999,"preco":5}');
select data->>'estoque' as estoque_inserido_tem_que_ser_nulo from docs where path='empresas/'||:'e'||'/produtos/P1';
select public.lancar_compra(:'e', '{"chave":"2226","numero":"10","fornecedor_cnpj":"11444777000161","itens":[{"produto_id":"P1","xProd":"REFRI CX12","cProd":"A1","uCom":"CX","fator":12,"qtd_estoque":24,"custo_unit":2.5,"vinc_chave":"11444777000161_A1"}]}') as c1 \gset
select public.lancar_compra(:'e', '{"chave":"2226","numero":"10","itens":[{"produto_id":"P1","qtd_estoque":1,"custo_unit":1}]}');  -- duplicada: falha
select public.lancar_compra(:'e', '{"numero":"11","itens":[{"produto_id":"P1","qtd_estoque":12,"custo_unit":3.1}]}');
select data->>'estoque' estoque, data->>'custo' custo, data->>'custo_medio' cm from docs where path='empresas/'||:'e'||'/produtos/P1';
update docs set data = data || '{"estoque":5000,"preco":6}' where path='empresas/'||:'e'||'/produtos/P1';
select data->>'estoque' estoque_preservado, data->>'preco' preco_novo from docs where path='empresas/'||:'e'||'/produtos/P1';
select count(*) vinculos from docs where col='empresas/'||:'e'||'/vinculos';
insert into docs(path,col,empresa_id,data) values ('empresas/'||:'e'||'/movimentos/fake','empresas/'||:'e'||'/movimentos',:'e','{}'); -- deve falhar (RLS)
insert into docs(path,col,empresa_id,data) values ('empresas/'||:'e'||'/compras_xml/'||:'c1','empresas/'||:'e'||'/compras_xml',:'e','{"xml":"<nfe/>"}');
select count(*) xml_guardado_pelo_dono from docs where col='empresas/'||:'e'||'/compras_xml';
select public.convidar(:'e','op@x.com','operador'); -- deve falhar: convites desativados
reset role;
insert into membros(empresa_id,user_id,papel) values (:'e','22222222-2222-2222-2222-222222222222','operador'); -- operador antigo (simulado)
reset role;
select pg_temp.como('22222222-2222-2222-2222-222222222222','op@x.com'); set role authenticated;
select public.lancar_compra(:'e', '{"numero":"12","itens":[{"produto_id":"P1","qtd_estoque":1,"custo_unit":1}]}'); -- operador: falha
update docs set data = data || '{"preco":1}' where path='empresas/'||:'e'||'/produtos/P1' returning data->>'preco' as operador_muda_preco_1; -- funcionário edita produto
select count(*) movimentos_visiveis_operador from docs where col='empresas/'||:'e'||'/movimentos';
insert into docs(path,col,empresa_id,data) values ('empresas/'||:'e'||'/compras_xml/x2','empresas/'||:'e'||'/compras_xml',:'e','{}'); -- operador: falha (RLS)
reset role; set role service_role;
insert into docs(path,col,empresa_id,data) values ('empresas/'||:'e'||'/notas/N1','empresas/'||:'e'||'/notas',:'e','{"modelo":"65","numero":7,"itens":[{"pid":"P1","q":2},{"d":"sem pid","q":1}]}');
select public.aplicar_estoque_nota(:'e','N1',false); select public.aplicar_estoque_nota(:'e','N1',false);
select data->>'estoque' apos_venda_34 from docs where path='empresas/'||:'e'||'/produtos/P1';
select public.aplicar_estoque_nota(:'e','N1',true);
select data->>'estoque' apos_cancel_36 from docs where path='empresas/'||:'e'||'/produtos/P1';
reset role;
select pg_temp.como('11111111-1111-1111-1111-111111111111','dono@x.com'); set role authenticated;
select public.ajustar_estoque(:'e','P1',30,'inventário') as ajustado;
select public.estornar_compra(:'e', :'c1', 'erro de lançamento');
select public.estornar_compra(:'e', :'c1', 'de novo'); -- falha
select data->>'estoque' final_6 from docs where path='empresas/'||:'e'||'/produtos/P1';
-- só lançar a nota (sem estoque): grava a compra, não mexe no saldo nem cria vínculo; estorno também não mexe
select public.lancar_compra(:'e', '{"chave":"9991","numero":"20","sem_estoque":true,"fornecedor_cnpj":"11444777000161","itens":[{"xProd":"PNEU","cProd":"Z9","qCom":4,"vinc_chave":"11444777000161_Z9"}]}') as c9 \gset
select data->>'estoque' sem_estoque_continua_6, (select count(*) from docs where path='empresas/'||:'e'||'/vinculos/11444777000161_Z9') vinculo_0 from docs where path='empresas/'||:'e'||'/produtos/P1';
select data->>'status' status_lancada from docs where path='empresas/'||:'e'||'/compras/'||:'c9';
select public.estornar_compra(:'e', :'c9', 'teste sem estoque');
select data->>'estoque' estorno_sem_estoque_continua_6 from docs where path='empresas/'||:'e'||'/produtos/P1';
select data->>'tipo' tipo, data->>'qtd' qtd, data->>'saldo' saldo from docs where col='empresas/'||:'e'||'/movimentos' order by atualizado_em, data->>'em';
delete from docs where path='empresas/'||:'e'; -- tem nota: nao apaga
select count(*) empresa_continua from docs where path='empresas/'||:'e';
-- CNPJ repetido em outra conta: recusa ao criar e ao trocar o CNPJ
reset role; select pg_temp.como('22222222-2222-2222-2222-222222222222','outro@x.com'); set role authenticated;
select public.criar_empresa('{"razao":"COPIA","cnpj":"11.222.333/0001-81"}');  -- deve falhar: CNPJ já existe
select public.criar_empresa('{"razao":"OUTRA LOJA","cnpj":"11444777000161"}') as e2 \gset
update docs set data = data || '{"cnpj":"11222333000181"}' where path='empresas/'||:'e2';  -- deve falhar
update docs set data = data || '{"razao":"OUTRA LOJA LTDA"}' where path='empresas/'||:'e2' returning data->>'razao' as salvou_sem_trocar_cnpj;
-- financeiro: dono grava e apaga contas
reset role; select pg_temp.como('11111111-1111-1111-1111-111111111111','dono@x.com'); set role authenticated;
insert into docs(path,col,empresa_id,data) values ('empresas/'||:'e'||'/financeiro/f1','empresas/'||:'e'||'/financeiro',:'e','{"tipo":"pagar","valor":100}') returning data->>'valor' as fin_gravou;
delete from docs where path='empresas/'||:'e'||'/financeiro/f1' returning 'fin_apagou';
-- caixas: limite do plano (2), a tela não muda o limite; o suporte libera mais
reset role; select pg_temp.como('11111111-1111-1111-1111-111111111111','dono@x.com'); set role authenticated;
update docs set data = data || '{"pdvs":[{"id":"a","nome":"Caixa 01"},{"id":"b","nome":"Caixa 02"}]}' where path='empresas/'||:'e' returning jsonb_array_length(data->'pdvs') as dois_caixas_ok;
update docs set data = data || '{"pdvs":[{"id":"a"},{"id":"b"},{"id":"c"}]}' where path='empresas/'||:'e'; -- deve falhar: limite 2
update docs set data = data || '{"limite_caixas":10}' where path='empresas/'||:'e' returning data->>'limite_caixas' as limite_ignorado_nulo;
select public.definir_limite_caixas('11222333000181', 3); -- dono comum: falha
reset role;
select public.definir_limite_caixas('11.222.333/0001-81', 3);
select pg_temp.como('11111111-1111-1111-1111-111111111111','dono@x.com'); set role authenticated;
update docs set data = data || '{"pdvs":[{"id":"a"},{"id":"b"},{"id":"c"}]}' where path='empresas/'||:'e' returning jsonb_array_length(data->'pdvs') as tres_caixas_ok, data->>'limite_caixas' as limite_3;
reset role;
-- mensalidade: só o servidor grava empresa.assinatura; a tela não consegue marcar como paga
reset role;
select public.gravar_campo_empresa(:'e', '{assinatura}', '{"id":"sub_1","situacao":"atrasada"}');
select pg_temp.como('11111111-1111-1111-1111-111111111111','dono@x.com'); set role authenticated;
update docs set data = data || '{"assinatura":{"id":"sub_1","situacao":"em_dia"}}' where path='empresas/'||:'e' returning data->'assinatura'->>'situacao' as assinatura_continua_atrasada;
update docs set data = data - 'assinatura' where path='empresas/'||:'e' returning data->'assinatura'->>'id' as assinatura_nao_some_sub_1;
reset role;
-- plano: só o servidor grava (api/plano.js)
select public.gravar_campo_empresa(:'e', '{plano}', '{"id":"1caixa","valor":89.99}');
select pg_temp.como('11111111-1111-1111-1111-111111111111','dono@x.com'); set role authenticated;
update docs set data = data || '{"plano":{"id":"2caixas","valor":1}}' where path='empresas/'||:'e' returning data->'plano'->>'id' as plano_continua_1caixa;
reset role;
-- ramo de atividade: a tela não muda (empresa sem ramo fica comércio); o suporte muda com definir_ramo
select pg_temp.como('11111111-1111-1111-1111-111111111111','dono@x.com'); set role authenticated;
update docs set data = data || '{"modulo":"servico","servico":"academia"}' where path='empresas/'||:'e' returning data->>'modulo' as ramo_continua_comercio, data->>'servico' as servico_vazio;
reset role;
select public.definir_ramo((select public.doc_empresa(data) from docs where path='empresas/'||:'e'), 'academia') as suporte_muda_ramo;
select data->>'modulo' as modulo_servico, data->>'servico' as servico_academia from docs where path='empresas/'||:'e';
select pg_temp.como('11111111-1111-1111-1111-111111111111','dono@x.com'); set role authenticated;
update docs set data = (data || '{"modulo":"comercio"}'::jsonb) - 'servico' where path='empresas/'||:'e' returning data->>'servico' as continua_academia;
reset role;
select public.definir_ramo((select public.doc_empresa(data) from docs where path='empresas/'||:'e'), 'comercio') as volta_comercio;
-- sem mensalidade: só o suporte marca; a tela não consegue se marcar para escapar da cobrança
select pg_temp.como('11111111-1111-1111-1111-111111111111','dono@x.com'); set role authenticated;
update docs set data = data || '{"sem_mensalidade":true}' where path='empresas/'||:'e' returning data->>'sem_mensalidade' as tela_nao_marca_vazio;
reset role;
select public.definir_sem_mensalidade((select public.doc_empresa(data) from docs where path='empresas/'||:'e'), true) as suporte_marca;
select data->>'sem_mensalidade' as sem_mensalidade_true from docs where path='empresas/'||:'e';
select public.definir_sem_mensalidade((select public.doc_empresa(data) from docs where path='empresas/'||:'e'), false) as suporte_desmarca;
-- troca de tipo de cadastro: só o suporte libera; a tela não se libera sozinha
select pg_temp.como('11111111-1111-1111-1111-111111111111','dono@x.com'); set role authenticated;
update docs set data = data || '{"liberar_tipo":true}' where path='empresas/'||:'e' returning data->>'liberar_tipo' as tela_nao_libera_vazio;
reset role;
select public.liberar_troca_cadastro((select public.doc_empresa(data) from docs where path='empresas/'||:'e'), true) as suporte_libera;
select public.liberar_troca_cadastro((select public.doc_empresa(data) from docs where path='empresas/'||:'e'), false) as suporte_trava;

-- funcionário (operador): edita e cadastra produto, mas não mexe no custo nem apaga
reset role; select pg_temp.como('22222222-2222-2222-2222-222222222222','op@x.com'); set role authenticated;
update docs set data = data || '{"preco":7,"custo":0.01,"custo_medio":0.01}' where path='empresas/'||:'e'||'/produtos/P1' returning data->>'preco' as preco_7, data->>'custo_medio' as custo_medio_nao_mudou;
insert into docs(path,col,empresa_id,data) values ('empresas/'||:'e'||'/produtos/P9','empresas/'||:'e'||'/produtos',:'e','{"descricao":"CAPINHA","preco":20,"custo":3}') returning data->>'custo' as custo_novo_nulo;
delete from docs where path='empresas/'||:'e'||'/produtos/P9' returning 'operador_apagou_NAO_DEVIA';
reset role;
-- empresa cadastrada com CPF: CPF único e numeração própria das vendas sem nota
insert into auth.users values ('33333333-3333-3333-3333-333333333333','cpf@x.com'),('44444444-4444-4444-4444-444444444444','cpf2@x.com') on conflict do nothing;
update auth.users set raw_user_meta_data = '{"termos":{"versao":"t"}}' where id in ('33333333-3333-3333-3333-333333333333','44444444-4444-4444-4444-444444444444');
select pg_temp.como('33333333-3333-3333-3333-333333333333','cpf@x.com'); set role authenticated;
select public.criar_empresa('{"razao":"ZE","doc_tipo":"cpf","cpf":"529.982.247-25"}') as ecpf \gset
reset role; select pg_temp.como('44444444-4444-4444-4444-444444444444','cpf2@x.com'); set role authenticated;
select public.criar_empresa('{"razao":"OUTRO ZE","doc_tipo":"cpf","cpf":"52998224725"}'); -- deve falhar: CPF já cadastrado
reset role; set role service_role;
select public.proximo_numero(:'ecpf', 'prox_venda') as venda_1, public.proximo_numero(:'ecpf', 'prox_venda') as venda_2;
reset role;
-- limite de funcionários: a tela não muda; o suporte libera
select pg_temp.como('11111111-1111-1111-1111-111111111111','dono@x.com'); set role authenticated;
update docs set data = data || '{"limite_funcionarios":10}' where path='empresas/'||:'e' returning data->>'limite_funcionarios' as limite_func_ignorado_nulo;
reset role;
select public.definir_limite_funcionarios('11.222.333/0001-81', 3);
select data->>'limite_funcionarios' as limite_func_3 from docs where path='empresas/'||:'e';
-- senha do gerente: a coleção segredos só o servidor lê/grava; a tela não marca senha_gerente nem muda a lista de funcionários
reset role; set role service_role;
insert into docs(path,col,empresa_id,data) values ('empresas/'||:'e'||'/segredos/gerente','empresas/'||:'e'||'/segredos',:'e','{"hash":"x"}');
reset role; select pg_temp.como('11111111-1111-1111-1111-111111111111','dono@x.com'); set role authenticated;
select count(*) as segredo_visivel_0 from docs where col='empresas/'||:'e'||'/segredos';
insert into docs(path,col,empresa_id,data) values ('empresas/'||:'e'||'/segredos/g2','empresas/'||:'e'||'/segredos',:'e','{}'); -- deve falhar (RLS)
update docs set data = data || '{"senha_gerente":true,"funcionarios":[{"email":"x"}]}' where path='empresas/'||:'e' returning data->>'senha_gerente' as senha_ger_nulo, data->>'funcionarios' as func_nulo;
reset role;
-- preço de compra informado no cadastro: só gerente/dono; vira custo e custo médio
reset role; select pg_temp.como('22222222-2222-2222-2222-222222222222','op@x.com'); set role authenticated;
select public.definir_custo(:'e', 'P1', 1.5); -- funcionário: deve falhar
reset role; select pg_temp.como('11111111-1111-1111-1111-111111111111','dono@x.com'); set role authenticated;
select public.definir_custo(:'e', 'P1', 4.25);
select data->>'custo' as custo_425, data->>'custo_medio' as cm_425 from docs where path='empresas/'||:'e'||'/produtos/P1';
reset role;

-- módulo Academia: funcionário grava aluno; plano da academia só gerente/dono
select pg_temp.como('11111111-1111-1111-1111-111111111111','dono@x.com');
select public.pode_gravar('empresas/'||:'e'||'/ac_planos', :'e') as dono_grava_plano_academia_t;
reset role;


-- Painel NotaOne: só administrador; lê todas as empresas (inclusive de outra conta); segredos continuam fora
reset role; insert into auth.users values ('55555555-5555-5555-5555-555555555555','admin@x.com') on conflict do nothing;
select pg_temp.como('55555555-5555-5555-5555-555555555555','admin@x.com'); set role authenticated;
select public.admin_painel() as sem_permissao_erro;
select count(*) as admin_comum_ve_0 from docs where col = 'empresas';
reset role; insert into public.admins values ('55555555-5555-5555-5555-555555555555') on conflict do nothing;
insert into docs (path, col, empresa_id, data) values ('empresas/'||:'e'||'/segredos/gerente', 'empresas/'||:'e'||'/segredos', :'e', '{"hash":"x"}') on conflict do nothing;
select pg_temp.como('55555555-5555-5555-5555-555555555555','admin@x.com'); set role authenticated;
select jsonb_array_length(public.admin_painel()) >= 2 as painel_lista_todas, (select count(*) from docs where col = 'empresas') >= 2 as admin_le_todas;
select (public.admin_painel()->0) ? 'dono_email' as painel_tem_email;
select count(*) as admin_nao_le_segredos_0 from docs where split_part(col, '/', 3) = 'segredos';
update docs set data = data || '{"fantasia":"HACK"}' where path='empresas/'||:'e' returning 1 as admin_nao_grava_vazio;
reset role;

-- baixa manual da mensalidade do NotaOne (Painel): só admin; estende o pago até; desfaz só a última
select pg_temp.como('55555555-5555-5555-5555-555555555555','admin@x.com'); set role authenticated;
select (public.admin_baixa_mensalidade(:'e', 89.99, 1, 'pix', '2026-11-26', 'teste')->>'pago_ate') is not null as baixa_1_ok;
select public.admin_baixa_mensalidade(:'e', 179.98, 2, 'dinheiro', null, null) as mm \gset
select jsonb_array_length((:'mm')::jsonb->'pagamentos') as duas_baixas, ((:'mm')::jsonb->>'pago_ate')::date - ((:'mm')::jsonb->'pagamentos'->1->>'de')::date between 59 and 62 as dois_meses;
select public.admin_desfazer_baixa(:'e', (:'mm')::jsonb->'pagamentos'->0->>'id') as so_ultima_erro;
select jsonb_array_length(public.admin_desfazer_baixa(:'e', (:'mm')::jsonb->'pagamentos'->1->>'id')->'pagamentos') as sobra_uma;
reset role; select pg_temp.como('11111111-1111-1111-1111-111111111111','dono@x.com'); set role authenticated;
select public.admin_baixa_mensalidade(:'e', 1, 1, 'pix', null, null) as dono_nao_da_baixa_erro;
update docs set data = data || '{"mensalidade_manual":{"pago_ate":"2099-01-01"}}' where path='empresas/'||:'e' returning data->'mensalidade_manual'->>'pago_ate' <> '2099-01-01' as tela_nao_altera_t;
reset role;
-- valor especial da mensalidade (Painel): só admin grava; a tela da empresa não altera; zero volta ao plano
select pg_temp.como('55555555-5555-5555-5555-555555555555','admin@x.com'); set role authenticated;
select (public.admin_valor_mensalidade(:'e', 59.9, 'piloto')->>'valor')::numeric = 59.9 as valor_especial_ok;
reset role; select pg_temp.como('11111111-1111-1111-1111-111111111111','dono@x.com'); set role authenticated;
select public.admin_valor_mensalidade(:'e', 1, null) as dono_nao_muda_valor_erro;
update docs set data = data || '{"mensalidade_especial":{"valor":1}}' where path='empresas/'||:'e' returning (data->'mensalidade_especial'->>'valor')::numeric = 59.9 as tela_nao_muda_valor_t;
reset role; select pg_temp.como('55555555-5555-5555-5555-555555555555','admin@x.com'); set role authenticated;
select public.admin_valor_mensalidade(:'e', 0, null) is null as volta_ao_plano;
select not (data ? 'mensalidade_especial') as sem_especial from docs where path='empresas/'||:'e';
reset role;

-- módulo Protocolos: funcionário grava protocolo, não grava serviços oferecidos; nº do protocolo único no NotaOne inteiro
reset role; select pg_temp.como('11111111-1111-1111-1111-111111111111','dono@x.com'); set role authenticated;
select public.pode_gravar('empresas/'||:'e'||'/pr_protocolos', :'e') as dono_grava_protocolo, public.pode_gravar('empresas/'||:'e'||'/pr_servicos', :'e') as dono_grava_servicos;
insert into docs (path, col, empresa_id, data) values ('empresas/'||:'e'||'/pr_protocolos/pa', 'empresas/'||:'e'||'/pr_protocolos', :'e', '{"codigo":"2026-AAAAAA","etapa":"recebido"}');
insert into docs (path, col, empresa_id, data) values ('empresas/'||:'e'||'/pr_protocolos/pb', 'empresas/'||:'e'||'/pr_protocolos', :'e', '{"codigo":"2026-AAAAAA","etapa":"recebido"}');
select count(*) = 1 as codigo_unico_ok from docs where data->>'codigo' = '2026-AAAAAA';
reset role;
select public.definir_ramo((select public.doc_empresa(data) from docs where path='empresas/'||:'e'), 'protocolos') as ramo_protocolos;
select data->>'servico' = 'protocolos' as virou_protocolos from docs where path='empresas/'||:'e';
select public.definir_ramo((select public.doc_empresa(data) from docs where path='empresas/'||:'e'), 'comercio') as volta_comercio_2;

-- Minhas finanças (Painel NotaOne): só o próprio administrador lê e grava pessoal/<id>/financas
reset role; insert into auth.users values ('66666666-6666-6666-6666-666666666666','admin2@x.com') on conflict do nothing;
insert into public.admins values ('66666666-6666-6666-6666-666666666666') on conflict do nothing;
select pg_temp.como('55555555-5555-5555-5555-555555555555','admin@x.com'); set role authenticated;
insert into docs (path, col, empresa_id, data) values ('pessoal/55555555-5555-5555-5555-555555555555/financas/f1', 'pessoal/55555555-5555-5555-5555-555555555555/financas', null, '{"tipo":"gasto","valor":100}');
select count(*) = 1 as admin_le_suas_financas from docs where col = 'pessoal/55555555-5555-5555-5555-555555555555/financas';
insert into docs (path, col, empresa_id, data) values ('pessoal/66666666-6666-6666-6666-666666666666/financas/x', 'pessoal/66666666-6666-6666-6666-666666666666/financas', null, '{}') returning 1 as grava_de_outro_erro;
reset role; select pg_temp.como('66666666-6666-6666-6666-666666666666','admin2@x.com'); set role authenticated;
select count(*) as outro_admin_nao_le_0 from docs where col like 'pessoal/%';
delete from docs where col like 'pessoal/%' returning 1 as outro_admin_nao_apaga_vazio;
reset role; select pg_temp.como('11111111-1111-1111-1111-111111111111','dono@x.com'); set role authenticated;
select count(*) as dono_empresa_nao_le_0 from docs where col like 'pessoal/%';
insert into docs (path, col, empresa_id, data) values ('pessoal/11111111-1111-1111-1111-111111111111/financas/y', 'pessoal/11111111-1111-1111-1111-111111111111/financas', null, '{}') returning 1 as nao_admin_nao_grava_erro;
reset role; select pg_temp.como('55555555-5555-5555-5555-555555555555','admin@x.com'); set role authenticated;
delete from docs where path = 'pessoal/55555555-5555-5555-5555-555555555555/financas/f1' returning 1 as admin_apaga_o_seu;
reset role;

-- Indústria de redes: concluir a ordem de produção baixa insumos, entra a rede e calcula o custo; não aplica duas vezes
select pg_temp.como('11111111-1111-1111-1111-111111111111','dono@x.com'); set role authenticated;
insert into docs(path,col,empresa_id,data) values ('empresas/'||:'e'||'/produtos/R1','empresas/'||:'e'||'/produtos',:'e','{"descricao":"REDE CASAL","preco":190}'),
  ('empresas/'||:'e'||'/produtos/FIO','empresas/'||:'e'||'/produtos',:'e','{"descricao":"FIO","unidade":"KG"}');
select public.ajustar_estoque(:'e','FIO',100,'inicial'); select public.definir_custo(:'e','FIO',20);
insert into docs(path,col,empresa_id,data) values ('empresas/'||:'e'||'/in_ops/OP1','empresas/'||:'e'||'/in_ops',:'e',
  '{"numero":1,"produto_id":"R1","qtd":10,"estoque_aplicado":true,"insumos":[{"pid":"FIO","q":12}],"etapas":[{"nome":"Tecelagem","valor":15},{"nome":"Varanda","valor":5}]}');
select data->>'estoque_aplicado' as forjado_na_insercao_tem_que_ser_nulo from docs where path='empresas/'||:'e'||'/in_ops/OP1';
select public.lancar_producao(:'e','OP1',false) as custo_unit_44;  -- (12×20 + 20×10)/10 = 44
select public.lancar_producao(:'e','OP1',false) as segunda_vez_nulo;
select (select data->>'estoque' from docs where path='empresas/'||:'e'||'/produtos/FIO') fio_88, (select data->>'estoque' from docs where path='empresas/'||:'e'||'/produtos/R1') rede_10,
  (select data->>'custo_medio' from docs where path='empresas/'||:'e'||'/produtos/R1') custo_medio_44;
update docs set data = data || '{"estoque_aplicado":false,"insumos":[]}' where path='empresas/'||:'e'||'/in_ops/OP1';
select data->>'estoque_aplicado' aplicado_continua_true, jsonb_array_length(data->'insumos') insumos_preservados_1 from docs where path='empresas/'||:'e'||'/in_ops/OP1';
reset role; select pg_temp.como('22222222-2222-2222-2222-222222222222','op@x.com'); set role authenticated;
select public.lancar_producao(:'e','OP1',true); -- funcionário não desfaz: falha
insert into docs(path,col,empresa_id,data) values ('empresas/'||:'e'||'/in_pedidos/PD1','empresas/'||:'e'||'/in_pedidos',:'e','{"numero":1}') returning 1 as funcionario_lanca_pedido;
insert into docs(path,col,empresa_id,data) values ('empresas/'||:'e'||'/in_fichas/F1','empresas/'||:'e'||'/in_fichas',:'e','{}'); -- funcionário não cria ficha: falha (RLS)
reset role; select pg_temp.como('11111111-1111-1111-1111-111111111111','dono@x.com'); set role authenticated;
select public.lancar_producao(:'e','OP1',true) as desfeito;
select (select data->>'estoque' from docs where path='empresas/'||:'e'||'/produtos/FIO') fio_volta_100, (select data->>'estoque' from docs where path='empresas/'||:'e'||'/produtos/R1') rede_0;
-- desfazer volta o custo médio e o preço de compra do produto pronto como estavam (revisão de 08/12/2026)
insert into docs(path,col,empresa_id,data) values ('empresas/'||:'e'||'/produtos/R2','empresas/'||:'e'||'/produtos',:'e','{"descricao":"REDE SOLTEIRO","preco":150}');
select public.ajustar_estoque(:'e','R2',10,'inicial'); select public.definir_custo(:'e','R2',30);
insert into docs(path,col,empresa_id,data) values ('empresas/'||:'e'||'/in_ops/OP2','empresas/'||:'e'||'/in_ops',:'e',
  '{"numero":2,"produto_id":"R2","qtd":10,"insumos":[{"pid":"FIO","q":12}],"etapas":[{"nome":"Tecelagem","valor":20}],"produto_antes":{"custo":1}}');
select public.lancar_producao(:'e','OP2',false) as custo_unit_44;
select data->>'custo_medio' as r2_custo_medio_37, data->>'custo' as r2_custo_44 from docs where path='empresas/'||:'e'||'/produtos/R2';
select data->'produto_antes'->>'custo' as antes_30_nao_o_forjado from docs where path='empresas/'||:'e'||'/in_ops/OP2';
select public.lancar_producao(:'e','OP2',true) as desfeito;
select data->>'estoque' r2_estoque_10, data->>'custo_medio' as r2_custo_medio_volta_30, data->>'custo' as r2_custo_volta_30 from docs where path='empresas/'||:'e'||'/produtos/R2';
reset role;

-- Uso do site dos contadores: contar_uso só pelo servidor (service_role); soma total, dia e mês
reset role; set role authenticated;
select public.contar_uso('danfe', 1); -- usuário comum não pode: falha
reset role; set role service_role;
select public.contar_uso('danfe', 3); select public.contar_uso('danfe', 2);
reset role;
select data->'danfe'->>'total' as total_5, jsonb_array_length(jsonb_path_query_array(data->'danfe'->'dias', '$.*')) as dias_1 from docs where path = 'estatisticas/site';

-- Visitas do site: contar_visita só pelo servidor; soma visitas, visitantes (novo), dia, mês e páginas
reset role; set role authenticated;
select public.contar_visita('inicio', true); -- usuário comum não pode: falha
reset role; set role anon;
select public.contar_visita('inicio', true); -- visitante sem login também não: falha
reset role; set role service_role;
select public.contar_visita('inicio', true); select public.contar_visita('inicio', false); select public.contar_visita('blog', false);
select public.contar_visita('Nome Ruim', false); -- nome inválido: falha
reset role;
select data->>'total' as vis_total_3, data->>'visitantes' as vis_visitantes_1, data->'paginas'->>'inicio' as vis_inicio_2,
       (select v->>'v' from jsonb_each(data->'dias') x(k, v)) as vis_dia_3, (select v->>'u' from jsonb_each(data->'meses') x(k, v)) as vis_mes_u_1
  from docs where path = 'estatisticas/visitas';

-- Emissor de NFS-e: tomadores a equipe grava; empresas clientes e notas só o servidor; ambiente/certificado/limite protegidos
reset role; select pg_temp.como('22222222-2222-2222-2222-222222222222','op@x.com'); set role authenticated;
insert into docs(path,col,empresa_id,data) values ('empresas/'||:'e'||'/ns_tomadores/52998224725','empresas/'||:'e'||'/ns_tomadores',:'e','{"nome":"Maria"}') returning 1 as funcionario_grava_tomador;
insert into docs(path,col,empresa_id,data) values ('empresas/'||:'e'||'/ns_notas/X','empresas/'||:'e'||'/ns_notas',:'e','{"status":"autorizada"}'); -- nota forjada pela tela: falha (RLS)
reset role; select pg_temp.como('11111111-1111-1111-1111-111111111111','dono@x.com'); set role authenticated;
insert into docs(path,col,empresa_id,data) values ('empresas/'||:'e'||'/ns_empresas/X','empresas/'||:'e'||'/ns_empresas',:'e','{}'); -- empresa cliente pela tela: falha (RLS)
update docs set data = data || '{"nfse_ambiente":"producao","limite_nfse":99}' where path = 'empresas/'||:'e';
select data->>'nfse_ambiente' as ambiente_nfse_nulo, data->>'limite_nfse' as limite_nfse_nulo from docs where path = 'empresas/'||:'e';
reset role;

-- Painel: cadastros incompletos (só admin) e confirmar e-mail pelo Painel
reset role; select pg_temp.como('11111111-1111-1111-1111-111111111111','dono@x.com'); set role authenticated;
select public.admin_cadastros(); -- quem não é admin: falha
reset role; insert into public.admins (user_id) values ('22222222-2222-2222-2222-222222222222') on conflict do nothing;
select pg_temp.como('22222222-2222-2222-2222-222222222222','op@x.com'); set role authenticated;
select jsonb_array_length(public.admin_cadastros()) as dois_sem_empresa, (select string_agg(x->>'email', ',' order by x->>'email') from jsonb_array_elements(public.admin_cadastros()) x) as cpf2_e_novo;
select public.admin_confirmar_email('77777777-7777-7777-7777-777777777777');
reset role; select email_confirmed_at is not null as confirmado from auth.users where email = 'novo@x.com';
-- conta criada pelo site: CNPJ/CPF, tipo e ramo vêm do cadastro do site; depois o documento não muda pela tela
reset role;
insert into auth.users (id, email, raw_user_meta_data) values ('88888888-8888-8888-8888-888888888888','site@x.com','{"origem":"site","cnpj":"34.028.316/0001-03","modulo":"servico","servico":"nfse","plano":"nfse","termos":{"versao":"2026-12-03"}}') on conflict do nothing;
select pg_temp.como('88888888-8888-8888-8888-888888888888','site@x.com'); set role authenticated;
select public.criar_empresa('{"razao":"ESCRITORIO","cnpj":"11.111.111/0001-91","modulo":"comercio","doc_tipo":"cpf","cpf":"12345678909"}') as esite \gset
select data->>'cnpj' as cnpj_do_site_34028316000103, data->>'doc_tipo' as cnpj, data->>'modulo' as servico, data->>'servico' as nfse, data->>'cpf' as cpf_nulo from docs where path='empresas/'||:'esite';
update docs set data = data || '{"cnpj":"47960950000121","doc_tipo":"cpf","cpf":"52998224725"}' where path='empresas/'||:'esite' returning data->>'cnpj' as continua_34028316000103, data->>'doc_tipo' as continua_cnpj, data->>'cpf' as cpf_continua_nulo;
reset role;
select public.liberar_troca_cadastro('34028316000103', true);
select pg_temp.como('88888888-8888-8888-8888-888888888888','site@x.com'); set role authenticated;
update docs set data = data || '{"cnpj":"47960950000121"}' where path='empresas/'||:'esite' returning data->>'cnpj' as liberado_troca_47960950000121;
reset role;
-- Painel: administrador exclui uma empresa (confere o CNPJ; apaga dados, membros e, se pedido, o login do dono)
reset role; select pg_temp.como('88888888-8888-8888-8888-888888888888','site@x.com'); set role authenticated;
select public.admin_excluir_empresa(:'esite', '47960950000121', true); -- não é admin: falha
reset role; select pg_temp.como('22222222-2222-2222-2222-222222222222','op@x.com'); set role authenticated;
select public.admin_excluir_empresa(:'esite', '11111111111111', true); -- CNPJ errado: falha
select public.admin_excluir_empresa(:'esite', '47.960.950/0001-21', true) as excluiu;
reset role;
select count(*) as docs_zero from docs where empresa_id = :'esite';
select count(*) as membros_zero from membros where empresa_id = :'esite';
select count(*) as login_zero from auth.users where id = '88888888-8888-8888-8888-888888888888';
-- Termos de Uso: conta sem aceite não cria empresa
reset role; insert into auth.users (id, email) values ('99999999-9999-9999-9999-999999999999','semtermos@x.com') on conflict do nothing;
select pg_temp.como('99999999-9999-9999-9999-999999999999','semtermos@x.com'); set role authenticated;
select public.criar_empresa('{"razao":"SEM TERMOS","cnpj":"45723174000110"}'); -- deve falhar: não aceitou os termos
reset role; update auth.users set raw_user_meta_data = '{"termos":{"versao":"2026-12-03"}}' where id = '99999999-9999-9999-9999-999999999999';
select pg_temp.como('99999999-9999-9999-9999-999999999999','semtermos@x.com'); set role authenticated;
select public.criar_empresa('{"razao":"COM TERMOS","cnpj":"45723174000110"}') as etermos \gset
select data->'termos'->>'versao' as termos_na_empresa_2026_12_03 from docs where path='empresas/'||:'etermos';
reset role;
-- avisos aos clientes: só o administrador grava; qualquer usuário logado lê
select pg_temp.como('55555555-5555-5555-5555-555555555555','adm@x.com'); set role authenticated;
insert into docs(path,col,data) values ('avisos/A1','avisos','{"titulo":"Manutenção"}');
reset role; select pg_temp.como('99999999-9999-9999-9999-999999999999','semtermos@x.com'); set role authenticated;
select count(*) cliente_le_aviso_1 from docs where col='avisos';
insert into docs(path,col,data) values ('avisos/A2','avisos','{"titulo":"x"}'); -- cliente: falha (RLS)
update docs set data='{"titulo":"hack"}' where path='avisos/A1' returning 1 as cliente_nao_altera_nada;
reset role;
-- mudar a conversão de uma compra já lançada (pedido do Lucas, 07/12/2026): 2 CX lançadas como 1 = 1, depois 1 CX = 12
reset role; select pg_temp.como('11111111-1111-1111-1111-111111111111','dono@x.com'); set role authenticated;
select data->>'estoque' estoque_antes_fc from docs where path='empresas/'||:'e'||'/produtos/P1' \gset
select public.lancar_compra(:'e', '{"numero":"30","fornecedor_cnpj":"11444777000161","itens":[{"produto_id":"P1","xProd":"REFRI CX12","cProd":"FC1","uCom":"CX","qCom":2,"fator":1,"qtd_estoque":2,"custo_unit":30,"custo_total":60,"vinc_chave":"11444777000161_FC1"}]}') as cfc \gset
select public.corrigir_fator_compra(:'e', :'cfc', 0, 12) as qtd_nova_24;
select (data->>'estoque')::numeric - :'estoque_antes_fc'::numeric as entrou_no_total_24 from docs where path='empresas/'||:'e'||'/produtos/P1';
select data->'itens'->0->>'fator' fator_12, data->'itens'->0->>'qtd_estoque' qtd_24, data->'itens'->0->>'custo_unit' custo_2_5 from docs where path='empresas/'||:'e'||'/compras/'||:'cfc';
select data->>'fator' vinculo_fator_12 from docs where path='empresas/'||:'e'||'/vinculos/11444777000161_FC1';
select public.corrigir_fator_compra(:'e', :'cfc', 0, 0); -- conversão zero: falha
reset role; select pg_temp.como('22222222-2222-2222-2222-222222222222','op@x.com'); set role authenticated;
select public.corrigir_fator_compra(:'e', :'cfc', 0, 6); -- operador: falha
reset role;
-- trocar a unidade do produto pela nota de compra (pedido do Lucas, 08/12/2026): tecido em M passa para CM
select pg_temp.como('11111111-1111-1111-1111-111111111111','dono@x.com'); set role authenticated;
insert into docs(path,col,empresa_id,data) values ('empresas/'||:'e'||'/produtos/TEC','empresas/'||:'e'||'/produtos',:'e','{"descricao":"TECIDO","unidade":"M","preco":30,"estoque_min":5}'),
  ('empresas/'||:'e'||'/in_fichas/FT','empresas/'||:'e'||'/in_fichas',:'e','{"produto_id":"R1","insumos":[{"pid":"TEC","q":1.5}]}');
select public.lancar_compra(:'e', '{"numero":"40","fornecedor_cnpj":"11444777000161","itens":[{"produto_id":"TEC","xProd":"TECIDO","cProd":"T1","uCom":"M","qCom":100,"fator":1,"qtd_estoque":100,"custo_unit":20,"custo_total":2000,"vinc_chave":"11444777000161_T1"}]}') as ctec \gset
select public.trocar_unidade_compra(:'e', :'ctec', 0, 'CM', 100) as qtd_10000;
select data->>'unidade' un_cm, data->>'estoque' est_10000, data->>'custo_medio' cm_0_2, data->>'preco' preco_0_3, data->>'estoque_min' min_500 from docs where path='empresas/'||:'e'||'/produtos/TEC';
select data->'itens'->0->>'fator' fator_100, data->'itens'->0->>'qtd_estoque' qtd_10000, data->'itens'->0->>'custo_unit' cu_0_2 from docs where path='empresas/'||:'e'||'/compras/'||:'ctec';
select data->>'fator' vinculo_100 from docs where path='empresas/'||:'e'||'/vinculos/11444777000161_T1';
select data->'insumos'->0->>'q' ficha_150 from docs where path='empresas/'||:'e'||'/in_fichas/FT';
select public.trocar_unidade_compra(:'e', :'cfc', 0, 'XX!', 1); -- unidade inválida: falha
reset role;
-- segurança (13/12/2026): funções do suporte não podem ser chamadas pela tela, e criar_empresa ignora campos protegidos
insert into auth.users (id, email, raw_user_meta_data) values ('88888888-8888-8888-8888-888888888888','ataque@x.com','{"termos":{"versao":"t"}}') on conflict do nothing;
select pg_temp.como('88888888-8888-8888-8888-888888888888','ataque@x.com'); set role authenticated;
select public.definir_limite_caixas('11.222.333/0001-81', 50); -- falha (permission denied)
select public.definir_sem_mensalidade('11.222.333/0001-81', true); -- falha
select public.definir_ramo('11.222.333/0001-81', 'academia'); -- falha
select public.criar_empresa('{"razao":"ESPERTA","cnpj":"04252011000110","sem_mensalidade":true,"limite_funcionarios":40,"plano":{"id":"2caixas","valor":0},"mensalidade_manual":{"pago_ate":"2099-12-31"},"ambiente":"producao","assinatura":{"id":"x"}}') as eatq \gset
select coalesce(data->>'sem_mensalidade','-') sem_mens_vazio, coalesce(data->>'limite_funcionarios','-') lim_func_vazio, coalesce(data->>'plano','-') plano_vazio,
  coalesce(data->>'mensalidade_manual','-') mm_vazio, coalesce(data->>'ambiente','-') amb_vazio, coalesce(data->>'assinatura','-') ass_vazio from docs where path='empresas/'||:'eatq';
reset role;
select data->>'limite_caixas' limite_continua_3 from docs where path='empresas/'||:'e';
