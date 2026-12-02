// Consulta CNAE + Anexos do Simples (site/contadores.html): dados gerados por scripts/gerar-cnae-simples.py
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../site/cnae-simples.js', import.meta.url), 'utf8');
const D = JSON.parse(src.slice(src.indexOf('{'), src.lastIndexOf(';')));
const an = c => (D.cnae.find(x => x[0] === c) || [])[2];
test('cnae-simples: tabela completa e anexos das regras da LC 123', () => {
  assert.ok(D.cnae.length > 1300, 'todas as subclasses da CNAE 2.3');
  assert.equal(an('9602501'), 'III');  // cabeleireiros
  assert.equal(an('6920601'), 'III');  // contabilidade (§5º-B, XIV)
  assert.equal(an('6201501'), 'R');    // software sob encomenda: Fator R
  assert.equal(an('8630504'), 'R');    // odontologia: Fator R
  assert.equal(an('9313100'), 'R');    // academias: Fator R
  assert.equal(an('5611201'), 'I');    // restaurantes
  assert.equal(an('4711302'), 'I');    // comércio
  assert.equal(an('1091101'), 'II');   // indústria
  assert.equal(an('4120400'), 'IV');   // construção
  assert.equal(an('6911701'), 'IV');   // advocacia
  assert.equal(an('6810202'), 'X');    // aluguel de imóveis próprios: vedado
  assert.equal(an('7820500'), 'X');    // locação de mão de obra: vedado
  assert.equal(an('4618499'), 'R');    // representante comercial
});
test('cnae-simples: ocupações do MEI apontam para CNAEs da tabela', () => {
  const cods = new Set(D.cnae.map(x => x[0]));
  assert.ok(Object.keys(D.mei).length > 300);
  for (const c of Object.keys(D.mei)) assert.ok(cods.has(c), c);
  assert.ok(D.mei['9602501'].some(o => /CABELEIREIRO/.test(o)));
  assert.equal(D.mei['6201501'], undefined); // software não é MEI
});
