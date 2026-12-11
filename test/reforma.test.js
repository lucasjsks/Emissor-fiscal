// Simulador da reforma tributária (site/contadores.html#reforma, conta em site/reforma.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ctx = { window:{} };
vm.runInNewContext(readFileSync(new URL('../site/reforma.js', import.meta.url), 'utf8'), ctx);
const F = ctx.window.REFORMA;

test('reforma: alíquotas da transição (CBS 2027 = 10,5% − 0,1)', () => {
  assert.equal(F.CBS_REF, 10.5);
  const a26 = F.ano(2026), a27 = F.ano(2027), a30 = F.ano(2030), a33 = F.ano(2033);
  assert.ok(a26.teste && a26.pisCof); assert.equal(a26.cbs, 0.9); assert.equal(a26.ibs, 0.1);
  assert.equal(a27.cbs, 10.4); assert.equal(a27.ibs, 0.1); assert.equal(a27.pisCof, false); assert.equal(a27.estimado, false);
  assert.equal(F.ano(2028).estimado, true);
  assert.equal(a30.antigos, 0.8); assert.equal(a30.ibs, 3.48);
  assert.equal(a33.antigos, 0); assert.equal(a33.ibs, 17.4);
  assert.equal(F.ano(2033, { cbsRef:9, ibsCheio:18 }).ibs, 18);
  assert.equal(F.linhaDoTempo().length, 8);
});

test('reforma: preço mantém o mesmo líquido', () => {
  const r = F.preco({ preco:'R$ 100,00', icms:'18', pisCof:'3,65', iss:'0', reducao:'padrao' });
  assert.equal(r.hoje.liquido, 78.35);
  const a26 = r.anos[0], a27 = r.anos[1], a33 = r.anos[7];
  assert.equal(a26.total, 100); // teste: nada muda
  assert.equal(a27.base, 95.55); // sem PIS/Cofins, com ICMS por dentro
  assert.ok(Math.abs(a27.total - (95.55 + 95.55 * 0.105)) < 0.02);
  assert.equal(a33.base, 78.35); assert.ok(Math.abs(a33.total - 78.35 * 1.279) < 0.02);
  const zero = F.preco({ preco:100, icms:18, pisCof:3.65, reducao:'zero' });
  assert.equal(zero.anos[7].total, 78.35);
});
const r2 = v => Math.round((v + Number.EPSILON) * 100) / 100;

test('reforma: carga do Presumido e do Real com créditos', () => {
  const p = F.carga({ regime:'presumido', fat:1000000, compras:400000, despesas:100000, icms:5, iss:0, reducao:'padrao' });
  assert.equal(p.hoje.total, 36500 + 50000);
  assert.equal(p.anos[0].total, p.hoje.total); // 2026 teste
  assert.equal(p.anos[1].antigos, 50000); assert.equal(p.anos[1].novos, r2((1000000 - 500000) * 0.105));
  assert.equal(p.anos[7].antigos, 0); assert.equal(p.anos[7].novos, r2(500000 * 0.279));
  const re = F.carga({ regime:'real', fat:1000000, compras:400000, despesas:100000, icms:0, iss:0 });
  assert.equal(re.hoje.pisCof, 46250);
  const s = F.carga({ regime:'real', fat:100, compras:500, despesas:0 });
  assert.equal(s.anos[7].novos, 0); assert.ok(s.anos[7].sobra > 0);
});

test('reforma: Simples — ficar no DAS ou IBS/CBS por fora', () => {
  const b2b = F.simples({ fat:1000000, compras:600000, das:10, anexo:'I', reducao:'padrao', ano:2033 });
  assert.equal(b2b.parteNovaPct, 49.5);
  assert.equal(b2b.ficar.total, 100000); assert.equal(b2b.ficar.creditoCliente, 49500);
  assert.equal(b2b.sair.das, 50500); assert.equal(b2b.sair.porFora, r2(400000 * 0.279));
  assert.equal(b2b.conclusao, 'depende');
  const a27 = F.simples({ fat:1000000, compras:0, das:10, anexo:'III', ano:2027 });
  assert.equal(a27.parteNovaPct, 15.6); // em 2027 só PIS/Cofins viram CBS
  const muitaCompra = F.simples({ fat:1000000, compras:900000, das:12, anexo:'I', ano:2033 });
  assert.equal(muitaCompra.conclusao, 'sair');
  const servico = F.simples({ fat:500000, compras:0, das:6, anexo:'III', ano:2033 });
  assert.equal(servico.conclusao, 'ficar');
});
