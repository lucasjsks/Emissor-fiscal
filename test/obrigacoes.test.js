// Módulo Obrigações e certificados: calendário de obrigações por regime, dias úteis, certificados e tarefas
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const diaMais = (iso, k) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + k)).toISOString().slice(0, 10); };
const ctx = { window:{}, isoNow:() => '2026-12-14T10:00:00-03:00', diaMais, S:{ meuId:'U1', papel:'dono' },
  num:v => Number(String(v ?? '').replace(',', '.')) || 0, dig:s => String(s || '').replace(/\D/g, ''), emp:() => ({}),
  dataBR:d => d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : '' };
vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('../modulos/servico/obrigacoes.js', import.meta.url), 'utf8'), ctx);
const mod = ctx.window.NOTAONE_MODULOS[0]();
const { OB_PADRAO, calcular, vencimentosNoMes, aplica, ajusta, ultimoUtil, nUtil, somaMes, certSit, tarSit, idEntrega } = mod._teste;
const ob = id => OB_PADRAO.find(o => o.id === id);
const J = x => JSON.parse(JSON.stringify(x)); // objetos vêm de outro contexto (vm)
const venc = (id, mes) => J(vencimentosNoMes(ob(id), mes));

test('obrigações: dias úteis (fim de semana)', () => {
  assert.equal(ajusta('2026-12-20', 'prox'), '2026-12-21'); // domingo → segunda
  assert.equal(ajusta('2026-12-20', 'ant'), '2026-12-18');  // domingo → sexta
  assert.equal(ajusta('2026-12-15', 'ant'), '2026-12-15');
  assert.equal(ultimoUtil(2027, 1), '2027-01-29');           // 31/01/2027 é domingo
  assert.equal(nUtil(2026, 12, 10), '2026-12-14');
  assert.equal(nUtil(2026, 11, 1), '2026-11-02');            // 01/11/2026 é domingo
  assert.equal(somaMes('2026-12', 1), '2027-01'); assert.equal(somaMes('2026-01', -2), '2025-11');
});

test('obrigações: prazos de dezembro de 2026', () => {
  assert.deepEqual(venc('das', '2026-12'), [{ comp:'2026-11', venc:'2026-12-21' }]);
  assert.deepEqual(venc('fgts', '2026-12'), [{ comp:'2026-11', venc:'2026-12-18' }]);
  assert.deepEqual(venc('reinf', '2026-12'), [{ comp:'2026-11', venc:'2026-12-15' }]);
  assert.deepEqual(venc('dctfweb', '2026-12'), [{ comp:'2026-11', venc:'2026-12-31' }]);
  assert.deepEqual(venc('efdcontrib', '2026-12'), [{ comp:'2026-10', venc:'2026-12-14' }]);
  assert.deepEqual(venc('irpjcsll', '2026-12'), []);
  assert.deepEqual(venc('irpjcsll', '2027-01'), [{ comp:'2026-T4', venc:'2027-01-29' }]);
  assert.deepEqual(venc('defis', '2026-12'), []);
  assert.deepEqual(venc('defis', '2027-03'), [{ comp:'2026', venc:'2027-03-31' }]);
  assert.deepEqual(venc('dasn', '2026-05'), [{ comp:'2025', venc:'2026-05-29' }]); // 31/05/2026 é domingo
  assert.deepEqual(venc('ecd', '2026-06'), [{ comp:'2025', venc:'2026-06-30' }]);
  assert.deepEqual(venc('ecf', '2026-07'), [{ comp:'2025', venc:'2026-07-31' }]);
});

test('obrigações: quais valem para cada cliente', () => {
  const simples = { id:'A', regime:'simples' }, simplesFolha = { id:'B', regime:'simples', folha:true }, mei = { id:'C', regime:'mei' }, pres = { id:'D', regime:'presumido' };
  const lista = c => J(OB_PADRAO.filter(o => aplica(o, c)).map(o => o.id));
  assert.deepEqual(lista(simples), ['das', 'defis']);
  assert.deepEqual(lista(simplesFolha), ['das', 'esocial', 'fgts', 'dctfweb', 'defis']);
  assert.deepEqual(lista({ ...simples, retencoes:true }), ['das', 'reinf', 'dctfweb', 'defis']);
  assert.deepEqual(lista(mei), ['das_mei', 'dasn']);
  assert.deepEqual(lista(pres), ['reinf', 'dctfweb', 'piscofins', 'efdcontrib', 'irpjcsll', 'ecd', 'ecf']);
  assert.deepEqual(lista({ ...pres, desligadas:['ecd'], ligadas:['fgts'] }), ['fgts', 'reinf', 'dctfweb', 'piscofins', 'efdcontrib', 'irpjcsll', 'ecf']);
  // obrigação própria do escritório só para alguns regimes
  assert.equal(aplica({ id:'p_iss', quem:['presumido'] }, pres), true);
  assert.equal(aplica({ id:'p_iss', quem:['presumido'] }, simples), false);
});

test('obrigações: situação no calendário (hoje = 14/12/2026)', () => {
  const clis = [{ id:'11222333000181', razao:'PADARIA', regime:'simples', folha:true, retencoes:false, responsavel_id:'F1' }];
  const entregas = [{ id:idEntrega('11222333000181', 'esocial', '2026-11'), situacao:'entregue', em:'2026-12-14' }];
  const L = calcular('2026-12', clis, OB_PADRAO, entregas, '2026-12-14');
  const s = Object.fromEntries(L.map(o => [o.mod.id, o.sit]));
  assert.equal(s.esocial, 'entregue');
  assert.equal(s.fgts, 'afazer');      // 18/12, 4 dias
  assert.equal(s.das, 'afazer');
  assert.equal(calcular('2026-12', clis, OB_PADRAO, [], '2026-12-16').find(o => o.mod.id === 'esocial').sit, 'atrasada');
  assert.equal(calcular('2026-12', clis, OB_PADRAO, [], '2026-12-16').find(o => o.mod.id === 'fgts').sit, 'vencendo');
  assert.deepEqual(J(L.map(o => o.venc)), J(L.map(o => o.venc)).sort(), 'em ordem de vencimento');
  assert.equal(L[0].resp, 'F1');
});

test('obrigações: certificados e tarefas', () => {
  assert.equal(certSit({ valido_ate:'2026-12-10' }).k, 'vencido');
  assert.equal(certSit({ valido_ate:'2026-12-14' }).txt, 'vence hoje');
  assert.equal(certSit({ valido_ate:'2027-01-13' }).k, 'vencendo');
  assert.equal(certSit({ valido_ate:'2027-01-14' }).k, 'ok');
  assert.equal(tarSit({ venc:'2026-12-13' }).k, 'atrasada');
  assert.equal(tarSit({ venc:'2026-12-13', feita_em:'2026-12-13' }).k, 'feita');
});

test('obrigações: exemplo do modo de teste monta sem erro', () => {
  const L = {}; const add = (col, o) => { (L[col] = L[col] || {})[o.id] = o; };
  mod.demoDados(add, (d, h = '10:00') => diaMais('2026-12-14', d) + 'T' + h + ':00-03:00');
  assert.equal(Object.keys(L.ob_clientes).length, 6);
  assert.ok(Object.keys(L.ob_entregas).length > 10);
  assert.ok(Object.keys(L.ob_certificados).length >= 5);
});
