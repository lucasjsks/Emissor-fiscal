// Confere se o JavaScript das páginas e dos módulos não tem erro de digitação (um erro deixa a tela em branco)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const scripts = arq => [...readFileSync(new URL('../' + arq, import.meta.url), 'utf8').matchAll(/<script(?![^>]*\bsrc=)(?![^>]*type="module")[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
for (const arq of ['index.html', 'site/acompanhar.html', 'site/confirmado.html', 'site/cadastro.html', 'site/contadores.html']){
  test('sintaxe: ' + arq, () => { for (const js of scripts(arq)) assert.doesNotThrow(() => new vm.Script(js, { filename:arq })); });
}
for (const f of readdirSync(new URL('../modulos/servico/', import.meta.url))){
  test('sintaxe: modulos/servico/' + f, () => assert.doesNotThrow(() => new vm.Script(readFileSync(new URL('../modulos/servico/' + f, import.meta.url), 'utf8'))));
}
for (const f of readdirSync(new URL('../modulos/industria/', import.meta.url))){
  test('sintaxe: modulos/industria/' + f, () => assert.doesNotThrow(() => new vm.Script(readFileSync(new URL('../modulos/industria/' + f, import.meta.url), 'utf8'))));
}
