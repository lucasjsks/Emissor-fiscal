// Calculadora de rescisão (site/contadores.html#rescisao, conta em site/rescisao.js) — tabelas de 2026
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ctx = { window:{} };
vm.runInNewContext(readFileSync(new URL('../site/rescisao.js', import.meta.url), 'utf8'), ctx);
const R = ctx.window.RESCISAO;
const base = { salario:3000, media:0, vencidas:0, dep:0, fgts:0, adiant:0 };
const item = (r, txt) => (r.prov.find(x => x[0].startsWith(txt)) || r.desc.find(x => x[0].startsWith(txt)) || [])[1];

test('rescisao: INSS 2026 progressivo e IRRF com a redução da Lei 15.270', () => {
  assert.equal(R.calcINSS(1621), 121.58);
  assert.equal(R.calcINSS(3000), 248.60);
  assert.equal(R.calcINSS(20000), R.calcINSS(8475.55)); // teto
  assert.equal(R.calcIR(5000, R.calcINSS(5000), 0, false), 0); // até R$ 5 mil: isento pela redução
  assert.equal(R.calcIR(5900, R.calcINSS(5900), 0, false), 348.14); // redução parcial
  assert.ok(R.calcIR(10000, R.calcINSS(10000), 0, false) > 1500); // acima de 7.350: sem redução
});

test('rescisao: sem justa causa com aviso indenizado e projeção', () => {
  const r = R.calcular({ ...base, admissao:'2023-03-10', saida:'2026-12-04', motivo:'sem_justa', aviso:'indenizado' });
  assert.equal(item(r, 'Saldo de salário'), 400);
  assert.equal(item(r, 'Aviso prévio indenizado'), 3900); // 30 + 3×3 anos = 39 dias
  assert.equal(item(r, '13º salário proporcional'), 3000); // 12/12 com a projeção
  assert.equal(item(r, 'Férias proporcionais'), 2500); // 10/12
  assert.equal(item(r, 'INSS sobre 13º'), 248.60);
  assert.equal(r.fgts.pctMulta, 0.4);
  assert.equal(r.fgts.pctSaque, 1);
  assert.equal(r.liquido, 10354.73);
});

test('rescisao: pedido de demissão sem cumprir aviso, com férias vencidas', () => {
  const r = R.calcular({ ...base, salario:6000, dep:1, fgts:5000, admissao:'2025-01-15', saida:'2026-06-30', motivo:'pedido', aviso:'nao_cumprido', vencidas:1 });
  assert.equal(item(r, 'Saldo de salário'), 6000);
  assert.equal(item(r, 'Aviso prévio não cumprido'), 6000);
  assert.equal(item(r, 'Férias vencidas'), 6000);
  assert.equal(item(r, 'Férias proporcionais'), 3000); // 6/12
  assert.equal(r.fgts.multa, 0);
  assert.equal(r.fgts.saque, 0);
});

test('rescisao: justa causa só tem saldo e férias vencidas; acordo paga metade do aviso e 20%', () => {
  const j = R.calcular({ ...base, admissao:'2024-02-01', saida:'2026-05-20', motivo:'justa', vencidas:1 });
  assert.equal(JSON.stringify(j.prov.map(x => x[0].split(' (')[0])), JSON.stringify(['Saldo de salário', 'Férias vencidas', '1/3 sobre férias vencidas']));
  const a = R.calcular({ ...base, admissao:'2024-02-01', saida:'2026-05-20', motivo:'acordo', aviso:'indenizado' });
  assert.equal(item(a, 'Aviso prévio indenizado'), 1800); // (30 + 6) / 2 dias
  assert.equal(a.fgts.pctMulta, 0.2);
  assert.equal(a.fgts.pctSaque, 0.8);
});

test('rescisao: saque-aniversário saca só a multa; valores em reais', () => {
  const r = R.calcular({ ...base, salario:2000, fgts:1480, saqueAniv:true, admissao:'2026-01-14', saida:'2026-12-04', motivo:'sem_justa', aviso:'indenizado' });
  assert.equal(item(r, 'Férias proporcionais'), 2000); // 12/12 pela fração, sem completar o ano
  assert.equal(item(r, 'Férias integrais'), undefined);
  assert.equal(r.fgts.aniv, true);
  assert.equal(r.fgts.saque, r.fgts.multa);
  assert.ok(r.fgts.retido > 1480);
  const a = R.calcular({ ...base, saqueAniv:true, admissao:'2024-02-01', saida:'2026-05-20', motivo:'acordo', aviso:'indenizado' });
  assert.equal(a.fgts.saque, a.fgts.multa); // 20% no acordo
  assert.equal(R.num('2000'), 2000);
  assert.equal(R.num('2.000'), 2000);
  assert.equal(R.num('R$ 2.000,50'), 2000.5);
  assert.equal(R.num('9.5'), 9.5);
  assert.equal(R.fmtRS(2000), '2.000,00');
});

test('rescisao: 13º pago sem valor = pago inteiro (só entram os avos do ano seguinte)', () => {
  const r = R.calcular({ ...base, decimoPago:true, admissao:'2023-03-10', saida:'2026-12-04', motivo:'sem_justa', aviso:'indenizado' });
  assert.equal(item(r, '13º salário proporcional'), undefined); // projeção até 12/01/2027 não chega a 15 dias
  assert.ok(r.notas.some(n => /já pago/.test(n)));
  const v = R.calcular({ ...base, decimoPago:true, adiant:1500, admissao:'2023-03-10', saida:'2026-12-04', motivo:'sem_justa', aviso:'indenizado' });
  assert.equal(item(v, '13º salário proporcional'), 3000);
  assert.equal(item(v, '13º salário já pago'), 1500);
});
