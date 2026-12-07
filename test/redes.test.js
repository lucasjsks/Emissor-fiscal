// Módulo Indústria de redes (modulos/industria/redes.js): custo pela ficha técnica, ordem de produção e mão de obra a pagar
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const S = { produtos:[{ id:'r1', descricao:'REDE CASAL', unidade:'UN', preco:190 }, { id:'fio', descricao:'FIO', unidade:'KG', custo_medio:24 }, { id:'pun', descricao:'PUNHO', unidade:'PAR', custo:6.5 }, { id:'var', descricao:'VARANDA', unidade:'M' }],
  in_fichas:[{ id:'f1', produto_id:'r1', insumos:[{ pid:'fio', q:1.2 }, { pid:'pun', q:1 }, { pid:'var', q:5 }], etapas:[{ nome:'Tecelagem', valor:18 }, { nome:'Varanda', valor:9 }] }],
  in_ops:[], financeiro:[] };
const ctx = { window:{}, S, document:{ addEventListener(){}, createElement:() => ({}), head:{ appendChild(){} } }, isoNow:() => '2026-12-01T10:00:00-03:00', diaMais:(d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10), uid:(() => { let n = 0; return () => 'id' + (++n); })(),
  num:v => Number(String(v ?? '').replace(',', '.')) || 0, r2:v => Math.round((Number(v) + Number.EPSILON) * 100) / 100 };
vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('../modulos/industria/redes.js', import.meta.url), 'utf8'), ctx);
const mod = ctx.window.NOTAONE_MODULOS[0]();
const { custoFicha, novaOp, titulosFin } = mod._teste;

test('redes: custo de produção pela ficha técnica (insumos pelo custo médio + mão de obra)', () => {
  const c = custoFicha(S.in_fichas[0]);
  assert.equal(c.insumos, 35.3);   // 1,2 × 24 + 1 × 6,5 + 5 × 0 (varanda sem custo)
  assert.equal(c.mao, 27);
  assert.equal(c.total, 62.3);
  assert.deepEqual([...c.semCusto], ['VARANDA']);
});
test('redes: ordem de produção copia etapas e calcula os insumos pela quantidade', () => {
  const o = novaOp(S.produtos[0], 25);
  assert.equal(o.qtd, 25);
  assert.deepEqual(o.etapas.map(e => e.nome), ['Tecelagem', 'Varanda']);
  assert.deepEqual(o.insumos.map(i => [i.pid, i.q]), [['fio', 30], ['pun', 25], ['var', 125]]);
});
test('redes: etapa feita por prestador vira conta a pagar (quantidade × valor por peça)', () => {
  S.in_ops = [{ id:'o1', numero:7, produto_nome:'REDE CASAL', qtd:25, qtd_produzida:24, situacao:'concluida', etapas:[
    { nome:'Tecelagem', valor:18, prestador_id:'s1', prestador_nome:'Antônio', feita_em:'2026-11-28' },
    { nome:'Varanda', valor:9, prestador_id:'', feita_em:'2026-11-29' },          // produção própria: não gera conta
    { nome:'Punho', valor:6, prestador_id:'s2', prestador_nome:'Rita', feita_em:'' } ] }]; // não feita
  S.financeiro = [{ id:'in_o1_0', origem_auto:true, pago_em:'2026-11-30', valor_pago:432 }];
  const T = titulosFin();
  assert.equal(T.length, 1);
  assert.equal(T[0].valor, 432); assert.equal(T[0].pessoa, 'Antônio'); assert.equal(T[0].tipo, 'pagar'); assert.equal(T[0].pago_em, '2026-11-30');
});
test('redes: registro do módulo', () => {
  assert.equal(mod.id, 'redes');
  assert.deepEqual([...mod.cols], ['in_pedidos', 'in_ops', 'in_fichas', 'in_prestadores']);
  assert.equal(mod.esconder.length, 0, 'a indústria continua com tudo do comércio');
  for (const [k] of mod.abas) assert.equal(typeof mod.views[k], 'function', 'cada aba tem sua tela: ' + k);
});

test('redes: indústria usa o plano Indústria (R$ 119,99)', async () => {
  const { docDaEmpresa, planoPorId, planoDaEmpresa } = await import('../api/_planos.js');
  const e = { modulo:'industria', servico:'redes', cnpj:'11222333000181', plano:{ id:'industria' } };
  assert.equal(docDaEmpresa(e), 'industria');
  assert.equal(planoPorId('industria').valor, 119.99);
  assert.equal(planoDaEmpresa(e).id, 'industria');
  assert.equal(planoDaEmpresa({ ...e, plano:{ id:'1caixa' } }), null); // plano do comércio não vale para indústria
});
test('redes: ficha técnica usa o preço de compra do produto (última nota), não o custo médio antigo', () => {
  S.produtos.push({ id:'fg', descricao:'FIO RECICLADO (G)', unidade:'G', custo:0.0062, custo_medio:3.1 });
  const c = custoFicha({ insumos:[{ pid:'fg', q:200 }], etapas:[] });
  assert.equal(c.insumos, 1.24);   // 200 g × R$ 0,0062
  S.produtos.pop();
});
