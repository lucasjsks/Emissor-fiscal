// Módulo Protocolos de serviços: nº do protocolo, prazos, consulta pública e documentos (Supabase simulado)
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';

process.env.SUPABASE_URL = 'https://sb.test';
process.env.SUPABASE_ANON_KEY = 'anon';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';

// ---------- tela (módulo) ----------
const ctx = { window:{}, crypto:webcrypto, location:{ origin:'https://app.notaoneapp.com.br' }, isoNow:() => '2026-11-30T10:00:00-03:00',
  num:v => Number(String(v ?? '').replace(',', '.')) || 0, dig:s => String(s || '').replace(/\D/g, ''), emp:() => ({ fantasia:'Escritório Sousa', protocolo_publico:ctx.__publico }), S:{ meuId:'U3', papel:'operador' }, __publico:true,
  dataBR:d => d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : '' };
vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('../modulos/servico/protocolos.js', import.meta.url), 'utf8'), ctx);
const mod = ctx.window.NOTAONE_MODULOS[0]();
const { novoCodigo, normCodigo, prazoSit, msgWhats } = mod._teste;

test('protocolos: nº do protocolo = ano + 6 caracteres sem letras que confundem', () => {
  const vistos = new Set();
  for (let i = 0; i < 2000; i++){ const c = novoCodigo('2026'); assert.match(c, /^2026-[2-9A-HJKMNP-Z]{6}$/); vistos.add(c); }
  assert.ok(vistos.size > 1990, 'não repete');
  assert.equal(normCodigo(' 2026 7k4p9q '), '2026-7K4P9Q');
  assert.equal(normCodigo('20267K4P9Q'), '2026-7K4P9Q');
});
test('protocolos: situação do prazo', () => {
  assert.equal(prazoSit({ etapa:'andamento', prazo:'2026-11-28' }).k, 'atrasado');
  assert.equal(prazoSit({ etapa:'andamento', prazo:'2026-11-30' }).txt, 'prazo vence hoje');
  assert.equal(prazoSit({ etapa:'analise', prazo:'2026-12-02' }).k, 'vencendo');
  assert.equal(prazoSit({ etapa:'analise', prazo:'2026-12-20' }).k, 'ok');
  assert.equal(prazoSit({ etapa:'concluido', prazo:'2026-11-01' }), null, 'concluído não atrasa');
  assert.equal(prazoSit({ etapa:'recebido' }), null);
});
test('protocolos: mensagem do WhatsApp leva etapa, nº e link de acompanhamento', () => {
  const m = msgWhats({ cliente_nome:'Maria da Silva', servico:'Regularizar CPF', etapa:'documentos', codigo:'2026-7K4P9Q', historico:[{ etapa:'documentos', obs:'Falta o comprovante de endereço.' }] });
  assert.match(m, /Olá Maria!/); assert.match(m, /Aguardando documentos/); assert.match(m, /Falta o comprovante/);
  assert.match(m, /https:\/\/app\.notaoneapp\.com\.br\/acompanhar\?p=2026-7K4P9Q/);
});
test('protocolos: sem acompanhamento público, a mensagem não leva link', () => {
  ctx.__publico = false;
  const m = msgWhats({ cliente_nome:'Maria', servico:'Regularizar CPF', etapa:'andamento', codigo:'2026-7K4P9Q', historico:[] });
  ctx.__publico = true;
  assert.match(m, /2026-7K4P9Q/); assert.ok(!/acompanhar/.test(m));
});
test('protocolos: executor vê as demandas dele e as novas sem executor', () => {
  const { minha } = mod._teste;
  assert.equal(minha({ executor_id:'U3', etapa:'andamento' }), true);
  assert.equal(minha({ executor_id:'U9', etapa:'nova' }), false, 'mandada para outro executor');
  assert.equal(minha({ etapa:'nova' }), true, 'nova sem executor: qualquer um pega');
  assert.equal(minha({ etapa:'andamento' }), false);
  // a que ele pegou continua com ele, mesmo que depois tenha ido para outro executor (pedido do Lucas, 03/12/2026)
  assert.equal(minha({ executor_id:'U9', etapa:'concluido', historico:[{ etapa:'recebido', por:'U3' }] }), true);
  assert.equal(mod._teste.pegueiEu({ executor_id:'U3', etapa:'nova' }), false, 'mandada para ele mas ainda não pegou');
  assert.equal(mod._teste.pegueiEu({ executor_id:'U3', etapa:'concluido' }), true);
});
test('protocolos: registro do módulo', () => {
  assert.equal(mod.id, 'protocolos');
  assert.deepEqual([...mod.cols], ['pr_protocolos', 'pr_servicos']);
  for (const k of ['nfe', 'venda', 'produtos', 'caixa']) assert.ok(mod.esconder.includes(k));
  for (const [k] of mod.abas) assert.equal(typeof mod.views[k], 'function', 'cada aba tem sua tela: ' + k);
  assert.equal(typeof mod.views.relatorios, 'function');
});

// ---------- servidor (api/protocolo.js) ----------
const { default: handler, normCodigo: normSrv } = await import('../api/protocolo.js');
let docs, membros, storage, chamadas;
beforeEach(() => {
  docs = {
    'empresas/E1':{ fantasia:'Escritório Sousa', telefone:'(86) 98193-1921', municipio:'Campo Maior', uf:'PI', protocolo_publico:true },
    'empresas/E1/pr_protocolos/p1':{ id:'p1', codigo:'2026-7K4P9Q', cliente_nome:'Maria da Silva', cpf:'52998224725', servico:'Regularizar CPF', descricao:'CPF suspenso',
      obs_interna:'cliente difícil', etapa:'documentos', criado_em:'2026-11-30T10:00:00-03:00', prazo:'2026-12-15',
      historico:[{ etapa:'recebido', obs:'Pedido recebido.', em:'2026-11-30T10:00:00-03:00', por:'U1' }, { etapa:'documentos', obs:'Falta comprovante.', em:'2026-11-30T11:00:00-03:00', por:'U1' }],
      anexos:[{ id:'a1', nome:'rg.pdf', caminho:'E1/p1/x-rg.pdf', entregar:false }, { id:'a2', nome:'comprovante-final.pdf', caminho:'E1/p1/y-final.pdf', entregar:true, tamanho:2048 }] } };
  membros = { 'E1|U1':'dono', 'E1|U3':'operador' }; storage = {}; chamadas = [];
  globalThis.fetch = async (url, opt = {}) => {
    const u = new URL(url), method = opt.method || 'GET';
    chamadas.push({ url:u.pathname + u.search, method });
    const json = (o, s = 200) => ({ ok:s < 400, status:s, text:async () => JSON.stringify(o), json:async () => o });
    if (u.pathname === '/auth/v1/user') return opt.headers.Authorization === 'Bearer t1' ? json({ id:'U1' }) : opt.headers.Authorization === 'Bearer t3' ? json({ id:'U3' }) : opt.headers.Authorization === 'Bearer t9' ? json({ id:'U9' }) : json({}, 401);
    if (u.pathname === '/rest/v1/membros'){ const e = u.searchParams.get('empresa_id').slice(3), id = u.searchParams.get('user_id').slice(3); const p = membros[e + '|' + id]; return json(p ? [{ papel:p }] : []); }
    if (u.pathname === '/rest/v1/docs'){
      const p = u.searchParams.get('path'); if (p){ const d = docs[p.slice(3)]; return json(d ? [{ data:d }] : []); }
      assert.equal(u.searchParams.get('col'), 'like.empresas/*/pr_protocolos');
      const cod = u.searchParams.get('data->>codigo').slice(3);
      return json(Object.entries(docs).filter(([k, v]) => k.includes('/pr_protocolos/') && v.codigo === cod).map(([path, data]) => ({ path, empresa_id:path.split('/')[1], data })));
    }
    if (u.pathname.startsWith('/storage/v1/object/sign/protocolos/')) return json({ signedURL:'/object/sign/protocolos/' + u.pathname.split('/protocolos/')[1] + '?token=abc' });
    if (u.pathname.startsWith('/storage/v1/object/protocolos/')){
      const c = decodeURIComponent(u.pathname.split('/object/protocolos/')[1]);
      if (method === 'POST'){ storage[c] = opt.body; return json({ Key:c }); }
      if (method === 'DELETE'){ delete storage[c]; return json({}); }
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
const publico = body => chamar({ body });
const tela = (token, body) => chamar({ headers:{ authorization:'Bearer ' + token }, body });

test('consulta pública: só o que o cliente pode ver', async () => {
  const r = await publico({ acao:'consultar', codigo:'2026 7k4p9q' });
  assert.equal(r.code, 200);
  const p = r.body.protocolo;
  assert.equal(p.codigo, '2026-7K4P9Q'); assert.equal(p.etapa, 'documentos'); assert.equal(p.cliente, 'Maria');
  assert.equal(p.documento, '***.982.247-**', 'CPF mascarado');
  assert.equal(p.historico.length, 2); assert.equal(p.historico[1].obs, 'Falta comprovante.');
  assert.equal(p.documentos.length, 1, 'só o documento entregue'); assert.equal(p.documentos[0].nome, 'comprovante-final.pdf');
  assert.match(p.documentos[0].url, /^https:\/\/sb\.test\/storage\/v1\/object\/sign\/protocolos\/E1\/p1\/y-final\.pdf\?token=/);
  const txt = JSON.stringify(r.body);
  assert.ok(!txt.includes('cliente difícil') && !txt.includes('52998224725') && !txt.includes('rg.pdf') && !txt.includes('U1'), 'nada interno vaza');
  assert.equal(r.body.empresa.nome, 'Escritório Sousa');
});
test('consulta pública: ligada por padrão (sem a opção gravada)', async () => {
  delete docs['empresas/E1'].protocolo_publico;
  assert.equal((await publico({ acao:'consultar', codigo:'2026-7K4P9Q' })).code, 200);
});
test('consulta pública: desligada na empresa = não encontrado', async () => {
  docs['empresas/E1'].protocolo_publico = false;
  const r = await publico({ acao:'consultar', codigo:'2026-7K4P9Q' });
  assert.equal(r.code, 404); assert.ok(!JSON.stringify(r.body).includes('Maria'));
});
test('consulta pública: número errado ou inexistente', async () => {
  assert.equal((await publico({ codigo:'abc' })).code, 400);
  assert.equal((await publico({ codigo:'2026-ZZZZZZ' })).code, 404);
  assert.equal(normSrv('2026-7k4p9q'), '2026-7K4P9Q');
});
test('documentos: equipe anexa, abre e apaga; fora da empresa não', async () => {
  const conteudo = Buffer.from('%PDF-1.4 teste').toString('base64');
  let r = await tela('t3', { acao:'anexar', empresa_id:'E1', protocolo_id:'p1', nome:'Comprovante de endereço.pdf', tipo:'application/pdf', conteudo });
  assert.equal(r.code, 200); assert.match(r.body.caminho, /^E1\/p1\/\w+-Comprovante_de_endereco\.pdf$/);
  assert.ok(storage[r.body.caminho]);
  assert.equal((await tela('t9', { acao:'anexar', empresa_id:'E1', protocolo_id:'p1', nome:'x.pdf', conteudo })).code, 403, 'quem não é da empresa');
  assert.equal((await tela('t1', { acao:'anexar', empresa_id:'E1', protocolo_id:'p1', nome:'grande.pdf', conteudo:Buffer.alloc(3 * 1024 * 1024 + 1).toString('base64') })).code, 413);
  r = await tela('t3', { acao:'link', empresa_id:'E1', caminho:'E1/p1/x-rg.pdf' }); assert.equal(r.code, 200); assert.match(r.body.url, /token=abc/);
  assert.equal((await tela('t3', { acao:'link', empresa_id:'E1', caminho:'E2/p9/segredo.pdf' })).code, 404, 'documento de outra empresa');
  assert.equal((await tela('t3', { acao:'remover', empresa_id:'E1', caminho:'E1/p1/x-rg.pdf' })).code, 200, 'o executor (funcionário) cuida dos documentos');
  assert.equal((await tela('t9', { acao:'remover', empresa_id:'E1', caminho:'E1/p1/x-rg.pdf' })).code, 403, 'quem não é da empresa não apaga');
});

test('protocolos: demanda com valor vira conta a receber; cancelada some, salvo se já recebida', () => {
  const S0 = ctx.S;
  ctx.r2 = v => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
  ctx.S = { ...S0, pr_protocolos:[
    { id:'a', numero:1, codigo:'2026-ABCDEF', cliente_nome:'Ana', servico:'Abertura de MEI', valor:150, prazo:'2026-12-10', etapa:'recebido', criado_em:'2026-12-01T09:00:00-03:00' },
    { id:'b', numero:2, cliente_nome:'Bia', servico:'Regularizar CPF', valor:0, etapa:'nova', criado_em:'2026-12-02T09:00:00-03:00' },
    { id:'c', numero:3, cliente_nome:'Caio', servico:'IR', valor:200, etapa:'cancelado', criado_em:'2026-12-03T09:00:00-03:00' },
    { id:'d', numero:4, cliente_nome:'Davi', servico:'IR', valor:200, etapa:'cancelado', criado_em:'2026-12-04T09:00:00-03:00' }],
    financeiro:[{ id:'pr_d', origem_auto:true, pago_em:'2026-12-04', valor_pago:200, forma:'pix' }] };
  const T = mod._teste.titulosFin();
  assert.deepEqual(T.map(t => [t.id, t.tipo, t.valor, t.venc, !!t.pago_em]), [['pr_a', 'receber', 150, '2026-12-10', false], ['pr_d', 'receber', 200, '2026-12-04', true]]);
  ctx.S = S0;
});
