// Simulador da reforma tributária (site/contadores.html#reforma) — pedido do Lucas, 11/12/2026.
// Só a conta; a tela fica no contadores.html. Valores conferidos em 11/12/2026:
//  - CBS 2027: alíquota de referência 10,5% (Resolução do Senado nº 61/2026); em 2027 e 2028 cai 0,1 ponto (IBS de 0,1%).
//  - 2026 é ano de teste: CBS 0,9% e IBS 0,1% destacados na nota e compensados com PIS/Cofins (sem custo a mais).
//  - 2029 a 2032: ICMS e ISS caem 10% por ano e o IBS sobe na mesma proporção; 2033: só IBS/CBS.
//  - IBS cheio: ainda não fixado. Padrão 17,4% para a soma ficar perto da estimativa de 27,91% do Comitê Gestor do IBS.
// Ao sair a alíquota de referência de um ano novo, atualizar CBS_REF/ANO_OFICIAL aqui.
(function(){
const CBS_REF = 10.5, IBS_CHEIO = 17.4, ANO_OFICIAL = 2027;
const ANOS = [2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033];
const REDUCOES = {
  padrao:{ red:0, nome:'Alíquota padrão' },
  r30:{ red:0.3, nome:'Redução de 30%' },
  r60:{ red:0.6, nome:'Redução de 60%' },
  zero:{ red:1, nome:'Alíquota zero' }
};
// parte do DAS (1ª faixa, LC 123) que é PIS/Cofins e que é ICMS ou ISS — vira CBS e IBS dentro do Simples
const ANEXOS = {
  I:{ nome:'Anexo I — Comércio', pisCof:15.50, icmsIss:34 },
  II:{ nome:'Anexo II — Indústria', pisCof:14.00, icmsIss:32 },
  III:{ nome:'Anexo III — Serviços', pisCof:15.60, icmsIss:33.5 },
  IV:{ nome:'Anexo IV — Serviços (obra, limpeza, vigilância, advocacia)', pisCof:21.50, icmsIss:44.5 },
  V:{ nome:'Anexo V — Serviços intelectuais', pisCof:17.15, icmsIss:14 }
};

const r2 = v => Math.round((v + Number.EPSILON) * 100) / 100;
function num(s){
  if (s == null || s === '') return 0; if (typeof s === 'number') return s;
  s = String(s).trim().replace(/\s|R\$|%/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = parseFloat(s); return isNaN(n) ? 0 : n;
}
const fmtRS = v => (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits:2, maximumFractionDigits:2 });
const pct = v => (Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits:2 }) + '%';
const par = p => ({ cbsRef: p && p.cbsRef > 0 ? p.cbsRef : CBS_REF, ibsCheio: p && p.ibsCheio > 0 ? p.ibsCheio : IBS_CHEIO });

// alíquotas e regras de cada ano da transição (em %)
function ano(a, p){
  const { cbsRef, ibsCheio } = par(p);
  if (a <= 2026) return { ano:2026, cbs:0.9, ibs:0.1, antigos:1, pisCof:true, teste:true, estimado:false };
  if (a <= 2028) return { ano:a, cbs:r2(cbsRef - 0.1), ibs:0.1, antigos:1, pisCof:false, teste:false, estimado:a > ANO_OFICIAL };
  if (a <= 2032){ const k = a - 2028; return { ano:a, cbs:cbsRef, ibs:r2(ibsCheio * k / 10), antigos:r2(1 - k / 10), pisCof:false, teste:false, estimado:true }; }
  return { ano:2033, cbs:cbsRef, ibs:ibsCheio, antigos:0, pisCof:false, teste:false, estimado:true };
}
const fatorRed = r => 1 - ((REDUCOES[r] || REDUCOES.padrao).red);

function linhaDoTempo(p){
  const txt = {
    2026:'Ano de teste: CBS e IBS aparecem na nota, mas são compensados com PIS/Cofins. Nada muda no valor pago.',
    2027:'Começa a CBS de verdade. PIS e Cofins acabam. IPI zerado (menos Zona Franca). Começa o Imposto Seletivo.',
    2028:'Igual a 2027.',
    2029:'ICMS e ISS caem 10%. O IBS começa a subir.',
    2030:'ICMS e ISS caem 20%.',
    2031:'ICMS e ISS caem 30%.',
    2032:'ICMS e ISS caem 40%.',
    2033:'ICMS e ISS acabam. Ficam só CBS, IBS e o Imposto Seletivo.'
  };
  return ANOS.map(a => ({ ...ano(a, p), texto:txt[a] }));
}

// 1) preço de venda: mantém o mesmo valor líquido que a empresa recebe hoje
// hoje = { preco, icms, pisCof, iss } (% embutidos no preço); IBS/CBS são cobrados "por fora"
function preco(d, p){
  const pr = num(d.preco), ic = num(d.icms), pc = num(d.pisCof), is = num(d.iss), f = fatorRed(d.reducao);
  const tribHoje = r2(pr * (ic + pc + is) / 100), liquido = r2(pr - tribHoje);
  const anos = ANOS.map(a => {
    const A = ano(a, p);
    const dentro = (ic + is) * A.antigos + (A.pisCof ? pc : 0);
    const base = dentro < 100 ? r2(liquido / (1 - dentro / 100)) : 0;
    const cbs = r2(base * A.cbs * f / 100), ibs = r2(base * A.ibs * f / 100);
    const total = A.teste ? base : r2(base + cbs + ibs);
    return { ...A, antigosValor:r2(base - liquido), base, cbsValor:cbs, ibsValor:ibs, total,
      credito:A.teste ? 0 : r2(cbs + ibs), variacao:pr ? r2((total / pr - 1) * 100) : 0 };
  });
  return { hoje:{ preco:pr, tributos:tribHoje, liquido }, anos };
}

// 2) carga da empresa no ano (Lucro Presumido ou Real)
// d = { regime:'presumido'|'real', fat, compras, despesas, icms (% efetivo a recolher sobre o faturamento), iss, reducao }
function carga(d, p){
  const fat = num(d.fat), compras = num(d.compras), desp = num(d.despesas), f = fatorRed(d.reducao);
  const real = d.regime === 'real';
  const pisCof = real ? r2(Math.max(0, fat - compras - desp) * 0.0925) : r2(fat * 0.0365);
  const icms = r2(fat * num(d.icms) / 100), iss = r2(fat * num(d.iss) / 100);
  const hoje = { pisCof, icms, iss, total:r2(pisCof + icms + iss) };
  const anos = ANOS.map(a => {
    const A = ano(a, p), taxa = A.cbs + A.ibs;
    const antigos = r2((A.pisCof ? pisCof : 0) + (icms + iss) * A.antigos);
    const debito = A.teste ? 0 : r2(fat * taxa * f / 100);
    const credito = A.teste ? 0 : r2((compras + desp) * taxa / 100);
    const novos = Math.max(0, r2(debito - credito)), sobra = r2(Math.max(0, credito - debito));
    const total = r2(antigos + novos);
    return { ...A, antigos, debito, credito, novos, sobra, total, diferenca:r2(total - hoje.total),
      cargaPct:fat ? r2(total / fat * 100) : 0 };
  });
  return { hoje:{ ...hoje, cargaPct:fat ? r2(hoje.total / fat * 100) : 0 }, anos };
}

// 3) Simples Nacional: continuar com IBS/CBS no DAS ou recolher IBS/CBS por fora (regime regular)
// d = { fat, compras, das (% efetivo), anexo, reducao, ano }
function simples(d, p){
  const fat = num(d.fat), compras = num(d.compras), das = num(d.das), f = fatorRed(d.reducao);
  const an = ANEXOS[d.anexo] || ANEXOS.I, A = ano(Math.max(2027, Number(d.ano) || 2033), p), taxa = A.cbs + A.ibs;
  const dasValor = r2(fat * das / 100);
  // parte do DAS que já é CBS/IBS no ano (PIS/Cofins viram CBS em 2027; ICMS/ISS viram IBS aos poucos)
  const parteNova = (an.pisCof + an.icmsIss * (1 - A.antigos)) / 100;
  const ficar = { das:dasValor, porFora:0, total:dasValor, creditoCliente:r2(dasValor * parteNova) };
  const das2 = r2(dasValor * (1 - parteNova));
  const debito = r2(fat * taxa * f / 100), credito = r2(compras * taxa / 100);
  const porFora = Math.max(0, r2(debito - credito));
  const sair = { das:das2, debito, credito, porFora, sobra:r2(Math.max(0, credito - debito)), total:r2(das2 + porFora), creditoCliente:debito };
  const custoExtra = r2(sair.total - ficar.total), creditoExtra = r2(sair.creditoCliente - ficar.creditoCliente);
  let conclusao;
  if (custoExtra <= 0) conclusao = 'sair';           // sai mais barato e ainda dá mais crédito
  else if (creditoExtra > custoExtra) conclusao = 'depende'; // custa mais, mas o cliente empresa ganha mais crédito do que isso
  else conclusao = 'ficar';
  return { ano:A, anexo:an, parteNovaPct:r2(parteNova * 100), ficar, sair, custoExtra, creditoExtra, conclusao };
}

window.REFORMA = { CBS_REF, IBS_CHEIO, ANO_OFICIAL, ANOS, REDUCOES, ANEXOS, ano, linhaDoTempo, preco, carga, simples, num, fmtRS, pct, r2 };
})();
