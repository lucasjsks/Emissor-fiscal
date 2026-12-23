// Emissor de NFS-e (escritório de contabilidade) pela Notaas — Supabase e Notaas simulados
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

process.env.SUPABASE_URL = 'https://sb.test';
process.env.SUPABASE_ANON_KEY = 'anon';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
process.env.NOTAAS_ORG_TOKEN = 'ntaas_org_teste';

const { default: handler } = await import('../api/evento.js');
const { aplicarStatus, numeroDaChave, montarEnvio, conferirNota, docValido, projetoDe, erroNotaas } = await import('../api/_nfse.js');

const CLI = { id:'11222333000181', doc:'11222333000181', razao:'PADARIA BOM PAO LTDA', fantasia:'Padaria', regime:'1', ibge:'3304557', municipio:'Rio de Janeiro', uf:'RJ', cep:'20040002', logradouro:'Av Rio Branco', numero:'100', bairro:'Centro',
  padrao:{ codigo:'171901', aliquota:2, descricao:'Assessoria contábil' }, ativo:true, notaas:{ project_id:'P1', ambiente:'homologacao' } };
let docs, membros, notaasCalls, notaasResp;
beforeEach(() => {
  docs = { 'empresas/E1':{ modulo:'servico', servico:'nfse', fantasia:'Contabilidade Rio' }, 'empresas/E1/ns_empresas/11222333000181':{ ...CLI },
    'empresas/E1/segredos/notaas_11222333000181':{ key:'ntaas_proj1' } };
  membros = { 'E1|U1':'dono', 'E1|U3':'operador' }; notaasCalls = []; notaasResp = {};
  globalThis.fetch = async (url, opt = {}) => {
    const u = new URL(url), method = opt.method || 'GET';
    const json = (o, s = 200, h = {}) => ({ ok:s < 400, status:s, text:async () => JSON.stringify(o), json:async () => o, headers:{ get:k => h[k.toLowerCase()] || null } });
    if (u.host === 'platform.notaas.com.br'){
      const path = u.pathname.replace('/api/v1', '') + u.search;
      const body = opt.body && typeof opt.body === 'string' ? JSON.parse(opt.body) : opt.body;
      notaasCalls.push({ method, path, body, headers:opt.headers });
      const k = method + ' ' + path.replace(/\?.*$/, '');
      const r0 = notaasResp[k], r = (typeof r0 === 'function' ? r0(path) : r0) || ({
        'POST /org/projects':[{ id:'P9', name:'x' }, 201],
        'POST /org/projects/P9/api-keys':[{ id:'K9', key:'ntaas_proj9' }, 201],
        'POST /webhooks/endpoints':[{ id:'W1' }, 201],
        'PATCH /org/projects/P1':[{ updated:true }, 200],
        'POST /emitir':[{ queued:true, invoiceId:'INV1', status:'queued' }, 202],
        'GET /invoices/INV1/status':[{ invoiceId:'INV1', status:'issued', chNFSe:'3304557221122233300018100000000123452612123456789' + '0', numeroNfe:'DPS123456789012345678', pdfUrl:'https://cdn/x.pdf', xmlUrl:'https://cdn/x.xml', emittedAt:'2026-12-02T10:00:00Z' }, 200],
        'POST /cancelar':[{ queued:true }, 202],
        'POST /org/projects/P1/certificate':[{ validUntil:'2027-05-01T00:00:00Z', holderDocument:'99888777000155', certificateSource:'project_proxy' }, 201]
      })[k];
      if (!r) throw new Error('Notaas inesperado ' + k);
      if (typeof r[0] === 'string') return { ok:(r[1] || 200) < 400, status:r[1] || 200, text:async () => r[0], headers:{ get:() => null } };
      return json(...r);
    }
    if (u.pathname === '/auth/v1/user') return opt.headers.Authorization === 'Bearer t1' ? json({ id:'U1' }) : opt.headers.Authorization === 'Bearer t3' ? json({ id:'U3' }) : opt.headers.Authorization === 'Bearer ta' ? json({ id:'UA' }) : json({ id:'U9' });
    if (u.pathname === '/rest/v1/admins') return json(u.searchParams.get('user_id') === 'eq.UA' ? [{ user_id:'UA' }] : []);
    if (u.pathname === '/rest/v1/membros'){ const e = u.searchParams.get('empresa_id').slice(3), id = u.searchParams.get('user_id').slice(3); const p = membros[e + '|' + id]; return json(p ? [{ papel:p }] : []); }
    if (u.pathname === '/rest/v1/rpc/gravar_campo_empresa'){ const b = JSON.parse(opt.body); docs['empresas/' + b.e][b.caminho[0]] = b.valor; return json(null); }
    if (u.pathname === '/rest/v1/docs'){
      if (method === 'POST'){ const b = JSON.parse(opt.body); (Array.isArray(b) ? b : [b]).forEach(d => { docs[d.path] = d.data; }); return json(null, 201); }
      const p = u.searchParams.get('path'); if (p){ const d = docs[p.slice(3)]; return json(d ? [{ data:d }] : []); }
      const col = u.searchParams.get('col');
      if (col && col.startsWith('eq.')) return json(Object.entries(docs).filter(([k]) => k.replace(/\/[^/]+$/, '') === col.slice(3)).map(([path, data]) => ({ path, data, ch:data && data.chegou_em })));
      if (col === 'like.empresas/*/ns_notas'){ const inv = u.searchParams.get('data->>invoice_id').slice(3);
        return json(Object.entries(docs).filter(([k, v]) => k.includes('/ns_notas/') && v.invoice_id === inv).map(([path, data]) => ({ path, empresa_id:path.split('/')[1], data }))); }
    }
    throw new Error('URL inesperada ' + url);
  };
});
function chamar(req){
  return new Promise(resolve => {
    const res = { code:0, status(c){ this.code = c; return this; }, json(o){ resolve({ code:this.code, body:o }); }, setHeader(){} };
    handler({ method:'POST', headers:{}, ...req }, res);
  });
}
const tela = (token, body) => chamar({ headers:{ authorization:'Bearer ' + token, host:'app.notaoneapp.com.br' }, body:{ tipo:'nfse', empresa_id:'E1', ...body } });

test('nfse: cadastrar empresa cliente cria o projeto, a chave (guardada em segredos) e o webhook', async () => {
  const r = await tela('t1', { acao:'empresa_salvar', cliente:{ doc:'11.444.777/0001-61', razao:'Mercado Central', fantasia:'Mercado', regime:'3', ibge:'3304557', municipio:'Rio de Janeiro', uf:'rj', padrao:{ codigo:'171901', aliquota:'5', cst_ibscbs:'000', cclasstrib:'000001', indop:'100301', nbs:'114012100' } } });
  assert.equal(r.code, 200, JSON.stringify(r.body));
  const proj = notaasCalls.find(c => c.path === '/org/projects');
  assert.equal(proj.body.cnpj, '11444777000161'); assert.equal(proj.body.razaoSocial, 'MERCADO CENTRAL'); assert.equal(proj.body.codigoMunicipio, '3304557'); assert.equal(proj.body.ambiente, 1, 'nasce em produção (padrão)');
  assert.equal(proj.headers['x-api-key'], 'ntaas_org_teste');
  assert.equal(proj.body.defaultCstIbscbs, '000'); assert.equal(proj.body.defaultClassificacaoTributaria, '000001'); assert.equal(proj.body.defaultIndicadorOperacao, '100301'); assert.equal(proj.body.defaultNbs, '114012100');
  assert.equal(docs['empresas/E1/segredos/notaas_11444777000161'].key, 'ntaas_proj9', 'chave guardada só no servidor');
  assert.ok(!JSON.stringify(r.body).includes('ntaas_proj9'), 'a chave não volta para a tela');
  const wh = notaasCalls.find(c => c.path === '/webhooks/endpoints');
  assert.equal(wh.body.url, 'https://app.notaoneapp.com.br/api/evento'); assert.equal(wh.headers['x-api-key'], 'ntaas_proj9');
  const c = docs['empresas/E1/ns_empresas/11444777000161'];
  assert.equal(c.razao, 'MERCADO CENTRAL'); assert.equal(c.uf, 'RJ'); assert.equal(c.notaas.project_id, 'P9'); assert.equal(c.padrao.aliquota, 5);
});
test('nfse: os quatro regimes vão para a Notaas com o código certo (1 normal, 2 MEI, 3 Simples, 3e excesso)', async () => {
  const casos = [['normal', '1'], ['mei', '2'], ['simples', '3'], ['excesso', '3e'], ['3', '1'], ['1', '3']];
  for (const [regime, esperado] of casos){
    notaasCalls.length = 0; delete docs['empresas/E1/ns_empresas/11444777000161'];
    const r = await tela('t1', { acao:'empresa_salvar', cliente:{ doc:'11444777000161', razao:'Mercado', regime, regime_iss:1, aliquota_simples:6, regime_especial:6, ibge:'3304557' } });
    assert.equal(r.code, 200, regime + ': ' + JSON.stringify(r.body));
    const p = notaasCalls.find(c => c.path === '/org/projects');
    assert.equal(p.body.regimeTributario, esperado, regime);
    if (esperado === '3'){ assert.equal(p.body.regimeIss, 1); assert.equal(p.body.aliquotaSimples, 6); }
    else if (esperado === '3e') assert.equal(p.body.regimeIss, 2, 'no excesso de sublimite o ISS sai do DAS');
    else { assert.ok(!('regimeIss' in p.body)); assert.ok(!('aliquotaSimples' in p.body)); }
    assert.equal(docs['empresas/E1/ns_empresas/11444777000161'].regime_especial, 6);
  }
  assert.equal((await tela('t1', { acao:'empresa_salvar', cliente:{ doc:'11444777000161', razao:'Mercado', regime:'xyz', ibge:'3304557' } })).code, 400, 'regime desconhecido');
});
test('nfse: MEI não manda tributos federais; regime especial vai na nota', async () => {
  docs['empresas/E1/ns_empresas/11222333000181'] = { ...docs['empresas/E1/ns_empresas/11222333000181'], regime:'mei', regime_especial:5, notaas:{ project_id:'P1', regime:'2' } };
  const r = await tela('t1', { acao:'emitir', nota:{ id:'nsmei01', cliente_id:'11222333000181', servico:{ descricao:'Corte de cabelo' }, valores:{ total:100, aliquota:0, federais:{ ret_irrf:10, aliq_pis:1 } } } });
  assert.equal(r.code, 200, JSON.stringify(r.body));
  const env = notaasCalls.find(c => c.path === '/emitir');
  assert.deepEqual(env.body.valores, { total:100, aliquotaIss:0, issRetido:false, regimeEspecialTributacao:5 });
  assert.ok(!notaasCalls.some(c => c.method === 'PATCH'), 'projeto já está com o regime certo');
});
test('nfse: escritório que escolheu homologação cadastra a empresa em homologação', async () => {
  docs['empresas/E1'].nfse_ambiente = 'homologacao';
  await tela('t1', { acao:'empresa_salvar', cliente:{ doc:'11444777000161', razao:'Mercado', regime:'1', ibge:'3304557' } });
  assert.equal(notaasCalls.find(c => c.path === '/org/projects').body.ambiente, 2);
  assert.equal(docs['empresas/E1/ns_empresas/11444777000161'].notaas.ambiente, 'homologacao');
});
test('nfse: dados errados, funcionário e sem limite de empresas', async () => {
  assert.equal((await tela('t1', { acao:'empresa_salvar', cliente:{ doc:'11111111111111', razao:'X', regime:'1' } })).code, 400);
  const r0 = await tela('t1', { acao:'empresa_salvar', cliente:{ doc:'11444777000161', razao:'Mercado', regime:'1', ibge:'3304557', padrao:{ cclasstrib:'123' } } });
  assert.equal(r0.code, 400); assert.match(r0.body.erro, /cClassTrib tem 6 dígitos/);
  assert.equal((await tela('t3', { acao:'empresa_salvar', cliente:{ doc:'11444777000161', razao:'Mercado', regime:'1', ibge:'3304557' } })).code, 403, 'funcionário não cadastra empresa');
  docs['empresas/E1'].limite_nfse = 1; // limite antigo gravado não bloqueia mais (pedido do Lucas, 04/12/2026)
  const r = await tela('t1', { acao:'empresa_salvar', cliente:{ doc:'11444777000161', razao:'Mercado', regime:'1', ibge:'3304557' } });
  assert.equal(r.code, 200, JSON.stringify(r.body));
  assert.equal((await tela('t9', { acao:'status', nota_id:'x' })).code, 403, 'quem não é da empresa');
});
test('nfse: empresa que não é do Emissor de NFS-e não usa', async () => {
  docs['empresas/E1'].servico = 'protocolos';
  assert.equal((await tela('t1', { acao:'emitir', nota:{} })).code, 400);
});
test('nfse: emitir manda a nota para a Notaas com a chave da empresa e não repete', async () => {
  const nota = { id:'nsteste01', cliente_id:'11222333000181', tomador:{ doc:'529.982.247-25', nome:'Maria Oliveira', email:'maria@x.com', telefone:'(21) 99888-1122' },
    servico:{ descricao:'Assessoria contábil de novembro', codigo:'' }, valores:{ total:850, desconto:50, aliquota:2, iss_retido:false }, competencia:'2026-11' };
  const r = await tela('t3', { acao:'emitir', nota, guardar_tomador:true });
  assert.equal(r.code, 200, JSON.stringify(r.body));
  const env = notaasCalls.find(c => c.path === '/emitir');
  assert.equal(env.headers['x-api-key'], 'ntaas_proj1'); assert.equal(env.headers['Idempotency-Key'], 'notaone-nsteste01');
  assert.equal(env.body.tomador.cpf, '52998224725'); assert.equal(env.body.servico.codigo, '171901', 'usa o código padrão da empresa');
  assert.deepEqual(env.body.valores, { total:850, aliquotaIss:2, issRetido:false, regimeApuracaoSimplesNacional:1, descontoIncondicionado:50 });
  // cadastro antigo ('1' = Simples no NotaOne) tinha ido para a Notaas como "Não Optante": acerta o projeto antes da nota
  const pt = notaasCalls.find(c => c.method === 'PATCH' && /\/org\/projects\//.test(c.path));
  assert.ok(pt, 'atualiza o projeto'); assert.equal(pt.body.regimeTributario, '3', 'Simples ME/EPP na Notaas = "3"'); assert.equal(pt.body.regimeIss, 1);
  assert.ok(notaasCalls.indexOf(pt) < notaasCalls.indexOf(env), 'antes de emitir');
  assert.equal(docs['empresas/E1/ns_empresas/11222333000181'].regime, 'simples'); assert.equal(docs['empresas/E1/ns_empresas/11222333000181'].notaas.regime, '3');
  assert.equal(env.body.competencia, '2026-11'); assert.equal(env.body.referencia, 'nsteste01'); assert.ok(!('__idem' in env.body));
  const n = docs['empresas/E1/ns_notas/nsteste01'];
  assert.equal(n.status, 'processando'); assert.equal(n.invoice_id, 'INV1'); assert.equal(n.iss, 16); assert.equal(n.emitida_por, 'U3');
  assert.equal(docs['empresas/E1/ns_tomadores/52998224725'].nome, 'Maria Oliveira', 'tomador guardado');
  const de_novo = await tela('t3', { acao:'emitir', nota, guardar_tomador:true });
  assert.equal(de_novo.body.repetida, true); assert.equal(notaasCalls.filter(c => c.path === '/emitir').length, 1, 'a mesma nota não sai duas vezes');
});
test('nfse: nota recusada na hora fica com o motivo', async () => {
  notaasResp['POST /emitir'] = [{ message:'Alíquota inválida', code:'VALIDATION' }, 400];
  const r = await tela('t1', { acao:'emitir', nota:{ id:'nsteste02', cliente_id:'11222333000181', servico:{ descricao:'Consultoria' }, valores:{ total:100, aliquota:2 } } });
  assert.equal(r.code, 200); assert.equal(r.body.nota.status, 'rejeitada'); assert.match(r.body.nota.erro.mensagem, /Alíquota inválida/);
  assert.equal((await tela('t1', { acao:'emitir', nota:{ cliente_id:'11222333000181', servico:{ descricao:'x' }, valores:{ total:0, aliquota:9 } } })).code, 400, 'conferência antes de enviar');
});
test('nfse: consultar situação, PDF, cancelar e webhook', async () => {
  docs['empresas/E1/ns_notas/nsA'] = { id:'nsA', cliente_id:'11222333000181', invoice_id:'INV1', status:'processando', valor:850 };
  let r = await tela('t3', { acao:'status', nota_id:'nsA' });
  assert.equal(r.body.nota.status, 'autorizada'); assert.equal(r.body.nota.numero, '12345', 'nº curto tirado da chave'); assert.equal(r.body.nota.pdf_url, 'https://cdn/x.pdf');
  r = await tela('t3', { acao:'pdf', nota_id:'nsA' }); assert.equal(r.body.url, 'https://cdn/x.pdf');
  assert.equal((await tela('t3', { acao:'cancelar', nota_id:'nsA', motivo:'valor errado na nota' })).code, 403, 'funcionário não cancela');
  assert.equal((await tela('t1', { acao:'cancelar', nota_id:'nsA', motivo:'curto' })).code, 400);
  r = await tela('t1', { acao:'cancelar', nota_id:'nsA', motivo:'Valor do serviço informado errado', codigo:'1' });
  assert.equal(r.body.nota.status, 'cancelando');
  const can = notaasCalls.find(c => c.path === '/cancelar'); assert.deepEqual(can.body, { invoiceId:'INV1', motivo:'Valor do serviço informado errado', codigoMotivo:1 });
  // webhook: sem login, só dispara a consulta
  docs['empresas/E1/ns_notas/nsA'].status = 'processando';
  const w = await chamar({ headers:{ 'x-notaas-event':'nfse.issued' }, body:{ event:'nfse.issued', data:{ invoiceId:'INV1' } } });
  assert.equal(w.code, 200); assert.equal(docs['empresas/E1/ns_notas/nsA'].status, 'autorizada');
  const w2 = await chamar({ headers:{ 'x-notaas-event':'nfse.issued' }, body:{ data:{ invoiceId:'NAO-EXISTE' } } });
  assert.equal(w2.body.ignorado, true);
});
test('nfse: certificado do escritório vai com procuração para as empresas e não é guardado', async () => {
  const pfx = Buffer.from('certificado-falso').toString('base64');
  assert.equal((await tela('t3', { acao:'certificado', pfx, senha:'123' })).code, 403);
  const r = await tela('t1', { acao:'certificado', modo:'escritorio', pfx, senha:'123456' });
  assert.equal(r.code, 200, JSON.stringify(r.body));
  const env = notaasCalls.find(c => c.path === '/org/projects/P1/certificate');
  assert.equal(env.body.get('allowProxy'), 'true'); assert.equal(env.body.get('password'), '123456');
  assert.equal(docs['empresas/E1/ns_empresas/11222333000181'].cert.modo, 'procuracao');
  assert.equal(docs['empresas/E1'].nfse_cert.valido_ate, '2027-05-01T00:00:00Z');
  assert.ok(!JSON.stringify(docs).includes('123456') && !JSON.stringify(docs).includes(pfx), 'senha e arquivo não ficam no banco');
});
test('nfse: ambiente só o dono muda, e muda na Notaas', async () => {
  membros['E1|U2'] = 'gerente';
  const r = await tela('t1', { acao:'ambiente', ambiente:'producao' });
  assert.equal(r.code, 200); assert.equal(docs['empresas/E1'].nfse_ambiente, 'producao');
  assert.deepEqual(notaasCalls.find(c => c.method === 'PATCH').body, { ambiente:1 });
  notaasResp['PATCH /org/projects/P1'] = [{ code:'PAYWALL_PRODUCTION_PROJECT_REQUIRED' }, 402];
  const r2 = await tela('t1', { acao:'ambiente', ambiente:'producao' });
  assert.equal(r2.code, 400); assert.match(r2.body.erro, /plano grátis/);
});
test('nfse: funções de apoio', () => {
  assert.equal(numeroDaChave('3304557221122233300018100000000123452612123456789' + '0'), '12345');
  assert.equal(docValido('52998224725'), true); assert.equal(docValido('11222333000181'), true); assert.equal(docValido('11222333000182'), false);
  const o = aplicarStatus({ status:'processando' }, { status:'error', errorMessage:'Recusada', errors:[{ Codigo:'E0310', Descricao:'Código não permitido' }] });
  assert.equal(o.status, 'rejeitada'); assert.deepEqual(o.erro.detalhes, ['E0310 — Código não permitido']);
  assert.equal(aplicarStatus({ status:'cancelando' }, { status:'issued', cancelOutcome:'rejected' }).cancel.recusado, true);
  const e = montarEnvio(CLI, { ref:'r1', tomador:{}, servico:{ descricao:'Serviço' }, valores:{ total:10, aliquota:2 } });
  assert.ok(!e.valores.ibscbs, 'sem padrão de IBS/CBS a Notaas resolve');
  const e2 = montarEnvio({ ...CLI, padrao:{ ...CLI.padrao, cst_ibscbs:'000', cclasstrib:'000001', indop:'100301', nbs:'114012100' } }, { ref:'r2', tomador:{}, servico:{ descricao:'Serviço' }, valores:{ total:10, aliquota:2 } });
  assert.deepEqual(e2.valores.ibscbs, { cst:'000', classificacaoTributaria:'000001', indicadorOperacao:'100301' }); assert.equal(e2.servico.nbs, '114012100');
  assert.deepEqual(e.tomador, {}, 'consumidor não identificado'); assert.equal(e.servico.codigo, '171901');
  assert.ok(conferirNota(CLI, { servico:{ descricao:'Serviço ok' }, valores:{ total:10, aliquota:2 }, tomador:{ doc:'123' } }).some(x => /tomador inválido/.test(x)));
  // tributos federais e IBS/CBS da nota (pedido do Lucas, 03/12/2026)
  const e3 = montarEnvio({ ...CLI, padrao:{ ...CLI.padrao, cst_ibscbs:'000', cclasstrib:'000001' } }, { ref:'r3', tomador:{}, servico:{ descricao:'Serviço' },
    valores:{ total:1000, desconto:100, aliquota:2, ibscbs:{ cst:'200', cclasstrib:'200001' }, federais:{ pis_cst:'1', aliq_pis:0.65, aliq_cofins:3, ret_irrf:13.5, ret_csll:9, ret_cp:0 } } });
  assert.deepEqual(e3.valores.pisCofins, { cst:'01', baseCalculo:900, aliquotaPis:0.65, valorPis:5.85, aliquotaCofins:3, valorCofins:27 });
  assert.equal(e3.valores.retencaoIrrf, 13.5); assert.equal(e3.valores.retencaoCsll, 9); assert.ok(!('retencaoCp' in e3.valores), 'retenção zerada não vai');
  assert.deepEqual(e3.valores.ibscbs, { cst:'200', classificacaoTributaria:'200001' }, 'a nota troca o padrão do prestador');
  assert.ok(!e.valores.pisCofins && !('retencaoIrrf' in e.valores), 'Simples sem nada informado: em branco');
  assert.ok(conferirNota(CLI, { servico:{ descricao:'Serviço ok' }, valores:{ total:10, aliquota:2, federais:{ ret_irrf:6, ret_cp:5 } }, tomador:{} }).some(x => /retenções/.test(x)));
  assert.equal(projetoDe({ ...CLI, doc:'52998224725' }, 'producao').cpf, '52998224725');
  assert.match(erroNotaas({ status:422, body:{ code:'PROXY_CERTIFICATE_UNSUPPORTED_ENGINE' } }), /Emissor Nacional/);
});

// ---------- NFS-e recebidas (pedido do Lucas, 08/12/2026) ----------
const CH1 = '33045572' + '44555666000154' + '0000000000000500' + '1234567890' + '00', CH2 = '33045572' + '55666777000145' + '0000000000000501' + '1234567890' + '00';
const lote = [{ tipo:'nfse', chaveAcesso:CH1, papelEmpresa:'toma', emitente:{ documento:'44555666000154', nome:'LIMPA TUDO LTDA' }, numero:'500', dhEmissao:'2026-11-20T10:00:00-03:00', valorTotal:1200, valorLiquido:1150, nsu:10, eventos:[] },
  { tipo:'nfse', chaveAcesso:CH2, papelEmpresa:'toma', emitente:{ documento:'55666777000145', nome:'TI SOLUCOES' }, numero:'501', dhEmissao:'2026-11-25T09:00:00-03:00', valorTotal:3450, nsu:11, eventos:[{ tpEvento:'101101', dhRegEvento:'2026-11-26T10:00:00-03:00' }] }];
test('nfse recebidas: busca pela chave do projeto, grava as notas, guarda o cursor e não conta de novo', async () => {
  notaasResp['GET /recebidas'] = p => /cursor=c1/.test(p) ? [{ items:[], nextCursor:'c1' }] : [{ items:lote, nextCursor:'c1' }];
  // por enquanto só o administrador do NotaOne (pedido do Lucas, 09/12/2026): nem o dono nem o funcionário do escritório
  for (const t of ['t1', 't3']){ const x = await tela(t, { acao:'recebidas_buscar' }); assert.equal(x.code, 403); assert.match(x.body.erro, /administrador do NotaOne/); }
  assert.equal(notaasCalls.length, 0);
  const r = await tela('ta', { acao:'recebidas_buscar' });
  assert.equal(r.code, 200, JSON.stringify(r.body)); assert.equal(r.body.novas, 2);
  const chamadas = notaasCalls.filter(c => c.path.startsWith('/recebidas'));
  assert.match(chamadas[0].path, /tipo=nfse/); assert.equal(chamadas[0].headers['x-api-key'], 'ntaas_proj1', 'usa a chave do projeto da empresa cliente');
  assert.match(chamadas[1].path, /cursor=c1/);
  const a = docs['empresas/E1/ns_recebidas/11222333000181_' + CH1], b = docs['empresas/E1/ns_recebidas/11222333000181_' + CH2];
  assert.equal(a.papel, 'tomador'); assert.equal(a.emitente.nome, 'LIMPA TUDO LTDA'); assert.equal(a.valor, 1200); assert.equal(a.valor_liquido, 1150); assert.equal(a.cancelada, false);
  assert.equal(b.cancelada, true, 'evento de cancelamento marca a nota');
  const cli = docs['empresas/E1/ns_empresas/11222333000181'];
  assert.equal(cli.notaas.rec_cursor, 'c1'); assert.ok(cli.notaas.rec_sinc_em); assert.equal(cli.notaas.rec_erro, null); assert.equal(cli.notaas.project_id, 'P1', 'não perde os dados do projeto');
  const chegou = a.chegou_em; a.chegou_em = '2026-11-01T00:00:00-03:00';
  notaasResp['GET /recebidas'] = [{ items:lote, nextCursor:'c1' }];
  const r2 = await tela('ta', { acao:'recebidas_buscar' });
  assert.equal(r2.body.novas, 0, 'nota já guardada não conta como nova'); assert.ok(chegou);
  assert.equal(docs['empresas/E1/ns_recebidas/11222333000181_' + CH1].chegou_em, '2026-11-01T00:00:00-03:00', 'mantém a data em que chegou');
});
test('nfse recebidas: recurso não liberado na Notaas vira aviso simples e fica anotado na empresa', async () => {
  notaasResp['GET /recebidas'] = [{ error:'Not found' }, 404];
  const r = await tela('ta', { acao:'recebidas_buscar' });
  assert.equal(r.code, 502); assert.match(r.body.erro, /ainda não está liberada na Notaas/);
  assert.match(docs['empresas/E1/ns_empresas/11222333000181'].notaas.rec_erro, /liberada/);
});
test('nfse recebidas: XML da nota e ZIP do mês (só o administrador)', async () => {
  notaasResp['GET /recebidas'] = [{ items:lote }];
  await tela('ta', { acao:'recebidas_buscar' });
  notaasResp['GET /recebidas/nfse/' + CH1 + '/xml'] = ['<?xml version="1.0"?><NFSe><infNFSe Id="NFS' + CH1 + '"><nNFSe>500</nNFSe></infNFSe></NFSe>'];
  notaasResp['GET /recebidas/nfse/' + CH2 + '/xml'] = ['<?xml version="1.0"?><NFSe><infNFSe Id="NFS' + CH2 + '"><nNFSe>501</nNFSe></infNFSe></NFSe>'];
  assert.equal((await tela('t1', { acao:'recebida_xml', id:'11222333000181_' + CH1 })).code, 403);
  const x = await tela('ta', { acao:'recebida_xml', id:'11222333000181_' + CH1 });
  assert.equal(x.code, 200, JSON.stringify(x.body)); assert.match(x.body.xml, /<nNFSe>500<\/nNFSe>/);
  assert.equal((await tela('t1', { acao:'recebidas_zip', cliente_id:'todas', mes:'2026-11' })).code, 403);
  const z = await tela('ta', { acao:'recebidas_zip', cliente_id:'todas', mes:'2026-11' });
  assert.equal(z.code, 200, JSON.stringify(z.body)); assert.equal(z.body.total, 2); assert.match(z.body.nome, /NFS-e capturadas todas as empresas 2026-11\.zip/);
  const zip = Buffer.from(z.body.arquivo, 'base64').toString('latin1');
  assert.ok(zip.includes('Padaria - 11222333000181/NFSe-500'), 'uma pasta por empresa');
  // separadas por tomadas × prestadas (Captura NFS-e, pedido do Lucas, 09/12/2026)
  const zt = await tela('ta', { acao:'recebidas_zip', cliente_id:'11222333000181', mes:'2026-11', papel:'tomador' });
  assert.equal(zt.body.total, 2); assert.match(zt.body.nome, /NFS-e tomadas Padaria 2026-11\.zip/);
  assert.equal((await tela('ta', { acao:'recebidas_zip', cliente_id:'11222333000181', mes:'2026-11', papel:'prestador' })).body.erro, 'Nenhuma nota prestada neste mês.');
  const px = await tela('ta', { acao:'recebidas_xmls', cliente_id:'11222333000181', mes:'2026-11', papel:'tomador' });
  assert.equal(px.code, 200, JSON.stringify(px.body)); assert.deepEqual(px.body.notas.map(n => n.id), ['11222333000181_' + CH1, '11222333000181_' + CH2], 'em ordem de emissão');
  assert.equal((await tela('t1', { acao:'recebidas_xmls', cliente_id:'11222333000181', mes:'2026-11' })).code, 403);
  assert.equal((await tela('ta', { acao:'recebidas_zip', cliente_id:'todas', mes:'2026-10' })).body.erro, 'Nenhuma NFS-e recebida neste mês.');
});

// ---------- tela (módulo) ----------
const ctx = { window:{}, S:{}, isoNow:() => '2026-12-02T10:00:00-03:00', num:v => Number(String(v ?? '').replace(',', '.')) || 0, dig:s => String(s || '').replace(/\D/g, ''),
  dataBR:d => d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : '', brl:v => 'R$ ' + (Number(v) || 0).toFixed(2).replace('.', ','), emp:() => ({}),
  numRS:v => { const s = String(v || '').replace(/R\$\s?/, '').trim(); if (!s) return NaN; return s.includes(',') ? Number(s.replace(/\./g, '').replace(',', '.')) : parseFloat(s); } };
vm.createContext(ctx);
{ // fmtDoc, cpfOk e cnpjOk do núcleo (ficam juntos no index.html)
  const nucleo = readFileSync(new URL('../index.html', import.meta.url), 'utf8'), i = nucleo.indexOf('function fmtDoc(');
  vm.runInContext(nucleo.slice(i, nucleo.indexOf('\nfunction', nucleo.indexOf('function cnpjOk(')) + 1), ctx);
}
vm.runInContext(readFileSync(new URL('../modulos/servico/nfse.js', import.meta.url), 'utf8'), ctx);
const mod = ctx.window.NOTAONE_MODULOS[0]();
test('nfse (tela): registro do módulo', () => {
  assert.equal(mod.id, 'nfse');
  assert.deepEqual([...mod.cols], ['ns_empresas', 'ns_notas', 'ns_tomadores', 'ns_recebidas']);
  for (const k of ['nfe', 'venda', 'produtos', 'caixa', 'notas']) assert.ok(mod.esconder.includes(k));
  for (const [k] of mod.abas) assert.equal(typeof mod.views[k], 'function', 'cada aba tem sua tela: ' + k);
  assert.ok(!mod.abas.some(([k]) => k === 'ns_recebidas'), 'NFS-e recebidas some para o cliente');
  ctx.S.adminPlat = true; const cap = mod.abas.find(([k]) => k === 'ns_recebidas'); assert.ok(cap, 'o administrador do NotaOne vê');
  assert.equal(cap[1], 'Captura NFS-e'); assert.equal(cap[3], 'Captura', 'seção própria no menu'); ctx.S.adminPlat = false;
  assert.equal(typeof mod.views.ns_recebidas, 'function');
  assert.equal(typeof mod.views.relatorios, 'function'); assert.equal(typeof mod.demoDados, 'function');
});
test('nfse (tela): certificado, valores e mensagem', () => {
  const { certTxt, rs, msgNota } = mod._teste;
  assert.equal(certTxt({})[1], 'b'); assert.match(certTxt({ cert:{ modo:'procuracao', valido_ate:'2099-01-01' } })[0], /procuração/);
  assert.equal(certTxt({ cert:{ modo:'proprio', valido_ate:'2020-01-01' } })[0], 'certificado vencido');
  assert.equal(rs('R$ 1.250,50'), 1250.5); assert.equal(rs(''), 0); assert.equal(rs('9.5'), 9.5);
  assert.match(msgNota({ cliente_id:'x', cliente_nome:'Padaria', numero:'12', valor:850, tomador:{ nome:'Maria Oliveira' }, pdf_url:'https://cdn/x.pdf' }), /Olá Maria! .*nº 12 de Padaria.*R\$ 850,00[\s\S]*https:\/\/cdn\/x\.pdf/);
});
test('nfse (tela): sugestões das tabelas oficiais (código do serviço, NBS, cIndOp, cClassTrib)', async () => {
  const { filtrar, fmtNbs, itemDe } = mod._teste;
  const src = readFileSync(new URL('../modulos/servico/nfse-tabelas.js', import.meta.url), 'utf8');
  const T = JSON.parse(src.slice(src.indexOf('{'), src.lastIndexOf(';')));
  assert.ok(T.ctn.length > 300 && T.a8.length > 1000 && T.indop.length > 10 && T.cclass.length > 10);
  assert.equal(fmtNbs('115021000'), '1.1502.10.00'); assert.equal(itemDe('171401'), '17.14');
  assert.ok(filtrar(T.ctn, 'advoc').some(([c]) => c === '171401'), 'busca pelo nome, sem acento');
  assert.deepEqual(filtrar(T.ctn, '17.14')[0][0], '171401', 'busca pelo código com pontos');
  // toda linha do Anexo VIII tem item, NBS, cIndOp e cClassTrib válidos
  // com o código do serviço escolhido, NBS/cIndOp/cClassTrib só mostram o que o Anexo VIII permite para ele
  const campos = { nsePCod:'010101', nsePNbs:'' }; ctx.val = id => campos[id] || ''; mod._teste.usarTabelas(T);
  const nbs = mod._teste.opcoes('nsePNbs', ''); assert.ok(nbs.length && nbs.every(([n]) => T.a8.some(r => r[0] === '01.01' && r[1] === n)));
  campos.nsePNbs = '1.1502.10.00'; assert.equal(mod._teste.opcoes('nsePIndOp', '').map(x => x[0]).join(), '100301');
  assert.ok(mod._teste.opcoes('nsePClass', '').some(x => x[0] === '000001'));
  for (const [item, nbs, ind, cl] of T.a8){ assert.match(item, /^\d\d\.\d\d(\.\d\d)?$/); assert.match(nbs, /^\d\.\d{4}\.\d\d\.\d\d$/); assert.match(ind, /^\d{6}$/); assert.match(cl, /^\d{6}$/); }
});

test('nfse: XMLs da competência num ZIP (por empresa e de todas), funcionário não baixa', async () => {
  const base = globalThis.fetch;
  globalThis.fetch = async (url, opt) => { const u = new URL(url);
    if (u.host === 'cdn') return { ok:true, status:200, text:async () => `<?xml version="1.0"?><NFSe id="${u.pathname}"/>` };
    return base(url, opt); };
  docs['empresas/E1/ns_empresas/22333444000172'] = { ...CLI, id:'22333444000172', doc:'22333444000172', fantasia:'Clínica', notaas:{ project_id:'P2' } };
  docs['empresas/E1/segredos/notaas_22333444000172'] = { key:'ntaas_proj2' };
  docs['empresas/E1/ns_notas/a1'] = { id:'a1', cliente_id:CLI.id, invoice_id:'INV1', status:'autorizada', numero:'7', competencia:'2026-11', xml_url:'https://cdn/7.xml' };
  docs['empresas/E1/ns_notas/a2'] = { id:'a2', cliente_id:CLI.id, invoice_id:'INV2', status:'cancelada', numero:'8', competencia:'2026-11' };
  docs['empresas/E1/ns_notas/a3'] = { id:'a3', cliente_id:CLI.id, invoice_id:'INV3', status:'rejeitada', competencia:'2026-11' };
  docs['empresas/E1/ns_notas/a4'] = { id:'a4', cliente_id:CLI.id, invoice_id:'INV4', status:'autorizada', numero:'9', competencia:'2026-10', xml_url:'https://cdn/9.xml' };
  docs['empresas/E1/ns_notas/b1'] = { id:'b1', cliente_id:'22333444000172', invoice_id:'INV5', status:'autorizada', numero:'1', competencia:'2026-11', xml_url:'https://cdn/c1.xml' };
  notaasResp['GET /invoices/INV2/xml'] = [{}, 302, { location:'https://cdn/8.xml' }];
  assert.equal((await tela('t3', { acao:'xml_zip', cliente_id:CLI.id, mes:'2026-11' })).code, 403, 'funcionário não baixa');
  const r = await tela('t1', { acao:'xml_zip', cliente_id:CLI.id, mes:'2026-11' });
  assert.equal(r.code, 200, JSON.stringify(r.body));
  const zip = Buffer.from(r.body.arquivo, 'base64').toString('latin1');
  assert.equal(r.body.total, 3, 'nota 7, nota 8 e o cancelamento da 8 (rejeitada e outro mês ficam de fora)');
  assert.ok(zip.includes('NFSe-7.xml') && zip.includes('NFSe-8.xml') && zip.includes('NFSe-8-cancelamento.xml') && !zip.includes('NFSe-9'));
  assert.match(r.body.nome, /Padaria 2026-11\.zip$/);
  const t = await tela('t1', { acao:'xml_zip', cliente_id:'todas', mes:'2026-11' });
  assert.equal(t.body.total, 4); const zt = Buffer.from(t.body.arquivo, 'base64').toString('latin1');
  assert.ok(zt.includes('Padaria - 11222333000181/NFSe-7.xml') && zt.includes('Clinica - 22333444000172/NFSe-1.xml'), 'uma pasta por empresa');
  assert.match((await tela('t1', { acao:'xml_zip', cliente_id:CLI.id, mes:'2026-09' })).body.erro, /Nenhuma nota/);
  globalThis.fetch = base;
});

test('importação de tomadores por planilha: cabeçalho, zeros, repetidos, atualização sem apagar', () => {
  const { lerPlanilhaTom } = mod._teste;
  assert.ok(lerPlanilhaTom([['a', 'b'], ['1', '2']], []).erro);
  const ja = [{ id:'11222333000181', doc:'11222333000181', nome:'Antigo', email:'velho@x.com', endereco:{ cidade:'Niterói', uf:'RJ' } }];
  const r = lerPlanilhaTom([
    ['CPF ou CNPJ *', 'Nome / razão social *', 'Inscrição municipal', 'E-mail', 'WhatsApp', 'CEP', 'Rua', 'Número', 'Bairro', 'Cidade', 'UF'],
    ['11.222.333/0001-81', 'Novo Nome', '', '', '', '', '', '', '', '', ''],
    [52998224725, 'Maria', '', 'MARIA@X.COM', '21999990000', 20040002, 'Av', '1', 'Centro', 'Rio de Janeiro', 'rj'],
    [3018337026, 'CPF sem zero', '', '', '', '', '', '', '', '', ''],
    ['', '', '', '', '', '', '', '', '', '', ''],
    ['123', 'Errado', '', '', '', '', '', '', '', '', ''],
    ['529.982.247-25', 'Repetida', '', '', '', '', '', '', '', '', ''],
    ['39053344705', 'X', '', '', '', '', '', '', '', '', ''],
  ], ja);
  assert.equal(r.itens.length, 3); assert.equal(r.novos, 2); assert.equal(r.atualiza, 1);
  const a = r.itens[0]; assert.equal(a.nome, 'Novo Nome'); assert.equal(a.email, 'velho@x.com'); assert.equal(a.endereco.cidade, 'Niterói');
  const m = r.itens[1]; assert.equal(m.doc, '52998224725'); assert.equal(m.email, 'maria@x.com'); assert.equal(m.endereco.uf, 'RJ'); assert.equal(m.endereco.cep, '20040002');
  assert.equal(r.itens[2].doc, '03018337026');
  assert.equal(r.erros.map(e => e.linha).join(), '6,7,8');
});

test('importação de prestadores por planilha: regime por texto, já cadastrada, erros e Receita', async () => {
  const { lerPlanilhaPrest, completarPrest, faltaPrest } = mod._teste;
  assert.ok(lerPlanilhaPrest([['x']], []).erro);
  const cab = ['CNPJ ou CPF *', 'Razão social', 'Nome fantasia', 'Inscrição municipal', 'Regime tributário', 'ISS no Simples', 'Alíquota do Simples (%)', 'Regime especial do ISS', 'E-mail', 'Telefone', 'CEP', 'Rua', 'Número', 'Bairro', 'Cidade', 'UF', 'Código IBGE', 'Código do serviço (6 dígitos)', 'Alíquota do ISS (%)', 'Descrição padrão do serviço'];
  const r = lerPlanilhaPrest([cab,
    ['11.222.333/0001-81', '', '', '123', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
    ['11444777000161', 'MERCADO', '', '', 'Lucro Real', '', '', 'Sociedade de profissionais', '', '', '20040-002', '', '', '', 'Rio', 'rj', '3304557', 171901, 5, 'Consultoria'],
    ['52998224725', 'Maria', '', '', 'Simples - excesso de sublimite', 'No DAS', '6,5', '', '', '', '', '', '', '', '', '', '', '', '', ''],
    ['39053344705', 'Fulano', '', '', 'Lucro Imaginário', '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
    ['123', 'Errada'],
    ['11222333000181', 'Repetida'],
  ], [{ doc:'11444777000161' }]);
  assert.equal(r.jaCad.length, 1); assert.equal(r.itens.length, 2);
  assert.equal(r.erros.map(e => e.linha).join(), '5,6,7');
  const m = r.itens[1].c; assert.equal(m.regime, 'excesso'); assert.equal(m.regime_iss, 2, 'excesso paga o ISS fora'); assert.equal(m.aliquota_simples, 6.5);
  const a = r.itens[0].c; assert.equal(a.regime, ''); assert.equal(a.im, '123');
  // Lucro Real vira regime normal com PIS/COFINS 1,65/7,6
  const r2 = lerPlanilhaPrest([cab, ['11444777000161', 'MERCADO', '', '', 'Lucro Real', '', '', 'Sociedade de profissionais', '', '', '20040-002', '', '', '', 'Rio', 'rj', '3304557', 171901, 5, 'Consultoria']], []);
  const n = r2.itens[0].c; assert.equal(n.regime, 'normal'); assert.equal(n.padrao.aliq_cofins, 7.6); assert.equal(n.regime_especial, 6); assert.equal(n.padrao.codigo, '171901'); assert.equal(n.padrao.aliquota, 5); assert.equal(n.uf, 'RJ');
  assert.equal(faltaPrest(n).length, 0);
  // CNPJ em branco no resto: completa pela Receita
  ctx.consultaCnpj = async () => ({ razao_social:'Padaria Bom Pao Ltda', cep:'20040002', municipio:'RIO DE JANEIRO', uf:'RJ', codigo_municipio_ibge:3304557, opcao_pelo_simples:true });
  ctx.buscarCep = async () => { throw new Error('não deveria'); };
  await completarPrest(a);
  assert.equal(a.razao, 'PADARIA BOM PAO LTDA'); assert.equal(a.regime, 'simples'); assert.equal(a.ibge, '3304557'); assert.equal(faltaPrest(a).length, 0);
  assert.ok(faltaPrest(m).some(x => /IBGE/.test(x)), 'CPF sem CEP não entra');
});
