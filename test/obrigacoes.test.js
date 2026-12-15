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

test('obrigações: forma de baixa (clique ou só com recibo)', () => {
  const { modoBaixa } = mod._teste;
  assert.equal(modoBaixa({ id:'das' }, {}), 'clique');
  assert.equal(modoBaixa({ id:'das' }, { baixa_padrao:'recibo' }), 'recibo');
  assert.equal(modoBaixa({ id:'das', baixa:'clique' }, { baixa_padrao:'recibo' }), 'clique');
  assert.equal(modoBaixa({ id:'das', baixa:'recibo' }, {}), 'recibo');
  assert.equal(modoBaixa({ id:'das', baixa:'' }, { baixa_padrao:'recibo' }), 'recibo');
});

test('obrigações: reconhece o recibo de transmissão', () => {
  const { identificarRecibo, compsDe } = mod._teste;
  const P = { id:'11222333000181', doc:'11222333000181' }, A = { id:'45997418000153', doc:'45997418000153' }, M = { id:'27865757000102', doc:'27865757000102' };
  const pend = [
    { cli:P, mod:ob('das'), comp:'2026-11', venc:'2026-12-21' }, { cli:P, mod:ob('das'), comp:'2026-10', venc:'2026-11-20' },
    { cli:P, mod:ob('esocial'), comp:'2026-11', venc:'2026-12-15' }, { cli:P, mod:ob('dctfweb'), comp:'2026-11', venc:'2026-12-31' },
    { cli:A, mod:ob('das'), comp:'2026-11', venc:'2026-12-21' }, { cli:P, mod:ob('defis'), comp:'2026', venc:'2027-03-31' },
    { cli:M, mod:ob('das_mei'), comp:'2026-11', venc:'2026-12-21' }];
  const R = (t, n) => J(identificarRecibo(t, n, pend));
  // PGDAS-D com CNPJ formatado, PA e número do recibo
  let r = R('Recibo de Entrega da Apuração do Simples Nacional - PGDAS-D\nCNPJ Matriz: 11.222.333/0001-81\nPeríodo de Apuração (PA): 11/2026\nNº do Recibo: 11.22.33445566\nData da transmissão: 15/12/2026', 'recibo.pdf');
  assert.equal(r.certo, true); assert.equal(r.cands[0].mod.id, 'das'); assert.equal(r.cands[0].comp, '2026-11'); assert.equal(r.recibo, '11.22.33445566');
  // só pelo nome do arquivo (CNPJ e AAAAMM)
  r = R('', 'PGDASD-DECLARACAO-11222333000181-202610.pdf');
  assert.equal(r.certo, true); assert.equal(r.cands[0].comp, '2026-10');
  // CNPJ básico (8 dígitos) também serve
  r = R('DCTFWeb - Recibo de entrega\nCNPJ: 11.222.333\nPeríodo de apuração: 11/2026', 'x.pdf');
  assert.equal(r.certo, true); assert.equal(r.cands[0].mod.id, 'dctfweb');
  // eSocial: a data de envio 15/12/2026 não vira competência
  r = R('<eSocial><ideEmpregador><nrInsc>11222333000181</nrInsc></ideEmpregador><perApur>2026-11</perApur><dhRecepcao>15/12/2026</dhRecepcao></eSocial>', 'S-1299.xml');
  assert.equal(r.certo, true); assert.equal(r.cands[0].mod.id, 'esocial');
  // DEFIS: "Simples Nacional" no texto não confunde com o DAS
  r = R('DEFIS - Declaração de Informações Socioeconômicas e Fiscais do Simples Nacional\nCNPJ 11.222.333/0001-81\nAno-calendário: 2026', 'defis.pdf');
  assert.equal(r.certo, true); assert.equal(r.cands[0].mod.id, 'defis');
  // DAS-MEI não vira DAS
  r = R('PGMEI - Documento de Arrecadação do Simples Nacional\nCNPJ: 27.865.757/0001-02\nPA: 11/2026', 'das.pdf');
  assert.equal(r.certo, true); assert.equal(r.cands[0].mod.id, 'das_mei');
  // sem competência e com duas em aberto: pergunta
  r = R('PGDAS-D CNPJ 11.222.333/0001-81', 'r.pdf');
  assert.equal(r.certo, false); assert.equal(r.cands.length, 2);
  // CNPJ de quem não é cliente
  r = R('PGDAS-D CNPJ 99.888.777/0001-66 PA 11/2026', 'r.pdf');
  assert.equal(r.certo, false); assert.equal(r.cliOk, false); assert.deepEqual(r.outros, ['99888777000166']);
  // competências
  assert.deepEqual([...compsDe('PA: 03/2026 EMITIDO EM 15/12/2026 4º TRIMESTRE DE 2026 ANO-CALENDARIO 2025 <PERAPUR>2026-04</PERAPUR> 2026-12-15')].sort(), ['2025', '2026-03', '2026-04', '2026-T4']);
});

test('obrigações: recibo de tarefa', () => {
  const { identificarRecibo } = mod._teste;
  const P = { id:'11222333000181', doc:'11222333000181' }, N = { id:'', doc:'' };
  const tar = (id, titulo, cli, chave) => ({ tarefa:{ id, titulo }, cli, mod:{ id:'t_' + id, nome:titulo, chave:chave || '', tarefa:true }, comp:'', venc:'2026-12-20' });
  const pend = [{ cli:P, mod:ob('das'), comp:'2026-11', venc:'2026-12-21' }, tar('t1', 'Renovar alvará de funcionamento', P), tar('t2', 'Certidão negativa estadual', N, 'CND, CERTIDAO NEGATIVA')];
  let r = J(identificarRecibo('Prefeitura - Alvará de Funcionamento renovado\nCNPJ 11.222.333/0001-81\nProtocolo 2026.000.123', 'a.pdf', pend));
  assert.equal(r.certo, true); assert.equal(r.cands[0].tarefa.id, 't1');
  r = J(identificarRecibo('SEFAZ - Certidão Negativa de Débitos', 'cnd.pdf', pend));
  assert.equal(r.certo, true); assert.equal(r.cands[0].tarefa.id, 't2');
  r = J(identificarRecibo('PGDAS-D CNPJ 11.222.333/0001-81 PA 11/2026', 'x.pdf', pend));
  assert.equal(r.certo, true); assert.equal(r.cands[0].mod.id, 'das');
});

test('obrigações: modelo do recibo enviado pelo escritório', () => {
  const { identificarRecibo, palavrasModelo } = mod._teste;
  const P = { id:'11222333000181', doc:'11222333000181' }, A = { id:'45997418000153', doc:'45997418000153' };
  const recDctf = (cnpj, nome, pa) => `MINISTÉRIO DA FAZENDA Secretaria Especial da Receita Federal do Brasil
    Declaração de Débitos e Créditos Tributários Federais Previdenciários e de Outras Entidades e Fundos
    RECIBO DE ENTREGA DA DECLARAÇÃO Contribuinte: ${nome} CNPJ: ${cnpj} Período de Apuração: ${pa}
    Categoria: Geral Origem: eSocial e EFD-Reinf Situação: Ativa Número do Recibo: 0000.2026.123
    Autenticação digital Declaração recebida via Internet pelo Agente Receptor SERPRO`;
  const palavras = J(palavrasModelo(recDctf('11.222.333/0001-81', 'PADARIA PAO QUENTE LTDA', '10/2026'), 'recibo.pdf', ['PADARIA PAO QUENTE LTDA', 'Padaria Pão Quente']));
  assert.ok(palavras.length >= 10);
  assert.ok(!palavras.includes('PADARIA')); // nome do cliente não entra no modelo
  // obrigação inventada pelo escritório, sem palavras padrão: só o modelo reconhece
  const dctfMod = { id:'p_dctf', nome:'Declaração mensal', modelo:{ nome:'recibo.pdf', palavras } };
  const outra = { id:'p_outra', nome:'Outra coisa' };
  const pend = [{ cli:A, mod:dctfMod, comp:'2026-11', venc:'2026-12-31' }, { cli:A, mod:outra, comp:'2026-11', venc:'2026-12-31' }, { cli:P, mod:dctfMod, comp:'2026-11', venc:'2026-12-31' }];
  let r = J(identificarRecibo(recDctf('45.997.418/0001-53', 'ACADEMIA CORPO EM FORMA LTDA', '11/2026'), 'r.pdf', pend));
  assert.equal(r.certo, true); assert.equal(r.cands[0].mod.id, 'p_dctf'); assert.equal(r.cands[0].cli.id, A.id);
  // documento de outro tipo não confere com o modelo
  r = J(identificarRecibo('Comprovante de pagamento PIX CNPJ 45.997.418/0001-53 valor R$ 100,00', 'pix.pdf', [pend[0]]));
  assert.equal(r.obOk, false);
  // competência diferente é informada
  r = J(identificarRecibo(recDctf('45.997.418/0001-53', 'ACADEMIA', '09/2026'), 'r.pdf', [pend[0]]));
  assert.deepEqual(r.comps, ['2026-09']);
});
