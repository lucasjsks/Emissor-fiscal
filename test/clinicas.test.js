// Simulador da reforma para clínicas (site/clinicas.js, usa site/reforma.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const sb = { window:{} }; sb.globalThis = sb;
for (const f of ['../site/reforma.js', '../site/clinicas.js']) vm.runInNewContext(readFileSync(new URL(f, import.meta.url), 'utf8'), sb);
const C = sb.window.CLINICA;
const base = { fat:'100.000', iss:'3', fora:'0', mat:'5000', outros:'10000', particular:50, convenio:40, empresas:10, consulta:'300' };

test('Lucro Presumido: saúde com 60% de redução e créditos', () => {
  const r = C.calc({ ...base, regime:'presumido' });
  assert.deepEqual([r.hoje.pisCof, r.hoje.iss, r.hoje.total], [3650, 3000, 6650]);
  const a27 = r.anos.find(a => a.ano === 2027), a33 = r.anos.find(a => a.ano === 2033), a26 = r.anos.find(a => a.ano === 2026);
  assert.equal(a26.total, 6650);                                   // 2026 é teste
  assert.deepEqual([a27.debito, a27.credito, a27.antigos, a27.total, a27.diferenca], [4200, 1260, 3000, 5940, -710]);
  assert.equal(a27.efetiva, 4.2);
  assert.deepEqual([a33.debito, a33.credito, a33.antigos, a33.total, a33.diferenca], [11160, 3348, 0, 7812, 1162]);
  assert.equal(r.consulta2027, 297.87); assert.equal(r.consulta2033, 303.49);
});

test('parte fora da lista da saúde paga a alíquota padrão', () => {
  const r = C.calc({ ...base, regime:'presumido', fora:'50' });
  assert.equal(r.fRed, 0.7);
  assert.equal(r.anos.find(a => a.ano === 2027).debito, 7350);
});

test('Lucro Real: PIS/Cofins de hoje desconta os gastos', () => {
  assert.equal(C.calc({ ...base, regime:'real' }).hoje.pisCof, 7862.5);
});

test('Simples: ficar no DAS × IBS/CBS por fora', () => {
  const r = C.calc({ ...base, regime:'simples', das:'10', anexo:'III' });
  const a27 = r.anos.find(a => a.ano === 2027);
  assert.equal(a27.ficar.total, 10000);
  assert.deepEqual([a27.sair.das, a27.sair.porFora, a27.sair.total, a27.custoSair, a27.creditoExtra], [8440, 2940, 11380, 1380, 2640]);
  assert.equal(r.decisao.em2027, 'ficar');
  assert.equal(C.calc({ ...base, regime:'simples', das:'10', empresas:60, particular:20, convenio:20 }).decisao.em2027, 'depende');
});
