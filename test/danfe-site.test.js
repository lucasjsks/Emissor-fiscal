// A página dos contadores (site/contadores.html) usa site/danfe.js, uma cópia das funções do DANFE do sistema.
// Este teste avisa se o DANFE do sistema mudar e a cópia ficar diferente: copie de novo as funções para site/danfe.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const sis = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const site = readFileSync(new URL('../site/danfe.js', import.meta.url), 'utf8');
const trecho = (s, ini, fim) => { const i = s.indexOf(ini); assert.ok(i >= 0, 'não achei ' + ini); return s.slice(i, s.indexOf(fim, i)); };

test('danfe do site: igual ao do sistema', () => {
  for (const [ini, fim] of [['const C128 = [', '// monta os mesmos dados'], ['const dataHoraBR = ', 'function imprimirDoc(']]){
    const a = trecho(sis, ini, fim), b = trecho(site, ini, ini === 'const C128 = [' ? 'const dataHoraBR = ' : '\u0000');
    assert.equal(b.trimEnd(), a.trimEnd(), 'site/danfe.js ficou diferente do index.html em: ' + ini);
  }
});
test('danfe do site: chave da NF-e vira código de barras e o DANFE sai com os dados', () => {
  const ctx = {}; vm.createContext(ctx); vm.runInContext(site, ctx);
  const svg = vm.runInContext('barras128C("22261212345678000195550010000001231000001234")', ctx);
  assert.match(svg, /^<svg/); assert.ok((svg.match(/<rect/g) || []).length > 50);
  const D = { modelo:'55', tpNF:'1', numero:'123', serie:'1', natOp:'VENDA', chave:'22261212345678000195550010000001231000001234', dhEmi:'2026-12-01T10:00:00-03:00',
    emit:{ nome:'LOJA TESTE' }, dest:{ nome:'CLIENTE' }, tot:{ vNF:150 }, transp:{}, itens:[{ cProd:'1', xProd:'PRODUTO', q:1, vun:150, vtot:150 }], dup:[] };
  ctx.D = D; const html = vm.runInContext('danfeOficialHtml(D)', ctx);
  assert.match(html, /LOJA TESTE/); assert.match(html, /000\.000\.123/); assert.match(html, /150,00/);
});
