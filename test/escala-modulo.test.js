// Módulo Escala de trabalho (escritório): empresas, funcionários e escalas guardadas por mês
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

let n = 0;
const ctx = { window:{}, isoNow:() => '2026-12-16T10:00:00-03:00', S:{ meuId:'U1', papel:'dono' }, emp:() => ({}), uid:() => 'novo' + (++n),
  dig:s => String(s || '').replace(/\D/g, '') };
vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('../site/escala.js', import.meta.url), 'utf8'), ctx);
vm.runInContext(readFileSync(new URL('../modulos/servico/escala.js', import.meta.url), 'utf8'), ctx);
const mod = ctx.window.NOTAONE_MODULOS[0]();
const { mesclarFuncs, montarLinhas, novaEscala, paraConta, somaMes, novosSemEscala } = mod._teste;
const J = x => JSON.parse(JSON.stringify(x));

test('escala (módulo): lista de funcionários mantém id e posição de quem já existia', () => {
  const antes = [{ id:'a', nome:'Ana', ativo:true }, { id:'b', nome:'Bruno', ativo:true }, { id:'c', nome:'Carla', ativo:true }];
  const depois = J(mesclarFuncs(antes, 'Carla\nANA  \nDiego\nDiego'));
  assert.deepEqual(depois.map(f => [f.id, f.nome, f.ativo]), [['a','ANA',true],['b','Bruno',false],['c','Carla',true],['novo1','Diego',true]]);
});

test('escala (módulo): rodízio pela posição do cadastro não muda quando alguém sai', () => {
  const e = { id:'e1', tipo:'5x2rev', funcionarios:[{ id:'a', nome:'Ana', ativo:true }, { id:'b', nome:'Bruno', ativo:true }, { id:'c', nome:'Carla', ativo:true }] };
  const cfg = { tipo:'5x2rev', ciclo:3 }, antes = J(montarLinhas(e, cfg, '2027-01'));
  e.funcionarios[0].ativo = false;
  const depois = J(montarLinhas(e, cfg, '2027-01'));
  assert.equal(depois.length, 2);
  assert.equal(depois[0].cel, antes[1].cel); assert.equal(depois[1].cel, antes[2].cel);
});

test('escala (módulo): escala nova do mês, conferência e funcionário novo', () => {
  const e = { id:'e1', fantasia:'Mercadinho', tipo:'5x2', entrada:'08:00', saida:'17:24', intervalo:'01:00', funcionarios:[{ id:'a', nome:'Ana', ativo:true }] };
  const x = J(novaEscala(e, '2027-02'));
  assert.equal(x.id, 'e1_2027-02'); assert.equal(x.linhas[0].cel.slice(0, 7), 'TTTTTFF'); assert.equal(x.empresa_nome, 'Mercadinho');
  const r = ctx.window.ESCALA.resumir(paraConta(x), 504);
  assert.equal(r.avisos.length, 0); assert.equal(r.pessoas[0].trab, 20);
  e.funcionarios.push({ id:'b', nome:'Bruno', ativo:true });
  assert.deepEqual(J(novosSemEscala(e, x)).map(f => f.id), ['b']);
  assert.equal(somaMes('2026-12', 1), '2027-01');
});
