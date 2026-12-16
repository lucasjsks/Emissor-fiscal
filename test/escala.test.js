// Gerador de escala de trabalho (site/contadores.html#escala, conta em site/escala.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ctx = { window:{} };
vm.runInNewContext(readFileSync(new URL('../site/escala.js', import.meta.url), 'utf8'), ctx);
const E = ctx.window.ESCALA;

test('escala: horas por dia e por semana', () => {
  assert.equal(E.minutosDia('08:00', '17:24', '01:00'), 504);
  assert.equal(E.fmtH(504), '8h24'); assert.equal(E.fmtH(504 * 5), '42h');
  assert.equal(E.minutosDia('19:00', '07:00', '01:00'), 660); // passa da meia-noite
  assert.equal(E.limiteSemana(Date.UTC(2027, 11, 15)), 42 * 60);
  assert.equal(E.limiteSemana(Date.UTC(2027, 11, 16)), 40 * 60);
});

test('escala: 5x2 fixa folga sábado e domingo e não gera aviso', () => {
  const esc = E.gerar({ mes:'2027-02', tipo:'5x2', nomes:['Ana', 'Bruno'] });
  assert.equal(esc.dias.length, 28);
  assert.equal(esc.dias[0].dow, 0); // 01/02/2027 é segunda
  assert.deepEqual(esc.linhas[0].cel.slice(0, 7).join(''), 'TTTTTFF');
  const r = E.resumir(esc, 504);
  assert.equal(r.pessoas[0].trab, 20); assert.equal(r.pessoas[0].domFolga, 4);
  assert.equal(r.avisos.length, 0);
});

test('escala: 5x2 com revezamento dá 2 folgas por semana, domingo a cada 3 e cobre todos os dias', () => {
  const esc = E.gerar({ mes:'2027-03', tipo:'5x2rev', nomes:['A', 'B', 'C', 'D', 'E', 'F'], ciclo:3 });
  const r = E.resumir(esc, 504);
  r.pessoas.forEach(p => { p.semanas.forEach(s => assert.equal(s.folgas, 2)); assert.ok(p.domFolga >= 1); assert.ok(p.maior <= 6); });
  assert.ok(r.cobertura.every(c => c > 0));
  assert.equal(r.avisos.filter(a => a.g !== 'info').length, 0);
  // continuidade: domingo de folga a cada 3 semanas também na virada do mês
  const ab = E.gerar({ mes:'2027-04', tipo:'5x2rev', nomes:['A'], ciclo:3 });
  const doms = [...esc.dias.map((d, k) => [d, esc.linhas[0].cel[k]]), ...ab.dias.map((d, k) => [d, ab.linhas[0].cel[k]])].filter(([d]) => d.dow === 6).map(([, c]) => c).join('');
  assert.ok(!/TTT/.test(doms));
});

test('escala: avisos de horas, poucas folgas e 12x36 alternada', () => {
  const esc = E.gerar({ mes:'2027-02', tipo:'5x2', nomes:['Ana'] });
  esc.linhas[0].cel[5] = 'T'; // trabalhou um sábado
  const r = E.resumir(esc, 504);
  assert.ok(r.avisos.some(a => /menos de 2 folgas/.test(a.t)));
  assert.ok(r.avisos.some(a => /limite de 42h/.test(a.t)));
  assert.ok(E.resumir(E.gerar({ mes:'2027-02', tipo:'5x2', nomes:['Ana'] }), 540).avisos.some(a => /acima de 8h24/.test(a.t)));
  const p = E.gerar({ mes:'2027-02', tipo:'12x36', nomes:['A', 'B'] });
  p.linhas[0].cel.forEach((c, k) => assert.notEqual(c, p.linhas[1].cel[k]));
  assert.ok(E.csv(p, 660).includes('Trabalhando no dia'));
});
