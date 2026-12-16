// Gerador de escala de trabalho (site/contadores.html#escala) — pedido do Lucas, 16/12/2026.
// Só a conta; a tela fica no contadores.html. Regras usadas nos avisos (EC 141/2026, escala 5x2):
// até 15/12/2027 o limite é de 42 h por semana; a partir de 16/12/2027, 40 h. A escala 5x2 dá duas
// folgas por semana; no comércio o repouso cai no domingo ao menos uma vez a cada 3 semanas (Lei 10.101/2000, art. 6º).
// A rotação usa o número absoluto da semana (e do dia, na 12x36): a escala do mês seguinte continua a do anterior.
(function(){
const DIA = 864e5;
const BASE_SEG = Date.UTC(1970, 0, 5); // uma segunda-feira
const NOMES_DIA = ['seg','ter','qua','qui','sex','sáb','dom'];
const LETRA_DIA = ['S','T','Q','Q','S','S','D'];
const MESES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];

const iso = t => new Date(t).toISOString().slice(0, 10);
const utc = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const dow = t => ((Math.floor((t - BASE_SEG) / DIA) % 7) + 7) % 7;        // 0 = segunda … 6 = domingo
const semana = t => Math.floor((t - BASE_SEG) / DIA / 7);                  // número absoluto da semana
const diaAbs = t => Math.floor((t - BASE_SEG) / DIA);

// "08:00" → 480 minutos
function min(s){ const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '').trim()); return m ? (+m[1]) * 60 + (+m[2]) : NaN; }
// minutos trabalhados por dia (saída depois da meia-noite vale)
function minutosDia(entrada, saida, intervalo){
  const e = min(entrada), s = min(saida), i = min(intervalo || '0:00');
  if (isNaN(e) || isNaN(s) || isNaN(i)) return NaN;
  let t = s - e; if (t <= 0) t += 1440;
  return Math.max(0, t - i);
}
// 504 → "8h24"; 2520 → "42h"
function fmtH(m){ m = Math.round(m || 0); const h = Math.floor(m / 60), r = m % 60; return h + 'h' + (r ? String(r).padStart(2, '0') : ''); }

function diasDoMes(mes){
  const [y, m] = mes.split('-').map(Number), out = [];
  for (let t = Date.UTC(y, m - 1, 1); new Date(t).getUTCMonth() === m - 1; t += DIA)
    out.push({ iso:iso(t), t, d:new Date(t).getUTCDate(), dow:dow(t), sem:semana(t), abs:diaAbs(t) });
  return out;
}

// dias de folga (0–6) de uma pessoa numa semana, na 5x2 com revezamento: uma folga fixa no mesmo dia
// da semana (assim nunca passa de 6 dias seguidos de trabalho) e a segunda no domingo a cada `ciclo`
// semanas; nas outras semanas a segunda folga roda pelos dias úteis para espalhar a equipe.
const md = (a, b) => ((a % b) + b) % b;
function folgasRevez(i, sem, ciclo){
  ciclo = Math.max(2, ciclo || 3);
  const fixa = md(i, 6);                                                   // seg … sáb
  if (md(sem + i, ciclo) === 0) return [fixa, 6];                         // semana do domingo
  let g = md(i + 3 + sem, 6); if (g === fixa) g = md(g + 1, 6);
  return [fixa, g];
}

// monta a escala: { dias, linhas:[{ nome, cel:['T'|'F'] }] }
function gerar(p){
  const dias = diasDoMes(p.mes), nomes = (p.nomes || []).map(n => String(n).trim()).filter(Boolean);
  // p.idx (opcional): posição fixa de cada pessoa no rodízio (o sistema usa a ordem do cadastro, para a escala não mudar quando alguém sai)
  const linhas = nomes.map((nome, k) => { const i = p.idx && p.idx[k] != null ? p.idx[k] : k; return { nome, cel:dias.map(d => {
    if (p.tipo === '12x36') return ((d.abs + i) % 2 === 0) ? 'T' : 'F';
    if (p.tipo === '5x2rev') return folgasRevez(i, d.sem, p.ciclo).includes(d.dow) ? 'F' : 'T';
    return d.dow >= 5 ? 'F' : 'T';                                         // 5x2 fixa: folga sábado e domingo
  }) }; });
  return { mes:p.mes, tipo:p.tipo, dias, linhas };
}

// limite semanal da emenda 141/2026 para a semana que começa em t
const limiteSemana = t => t >= utc('2027-12-16') ? 40 * 60 : 42 * 60;

// totais e avisos, sempre calculados a partir das células (valem depois de editar à mão)
function resumir(esc, minDia){
  const { dias, linhas, tipo } = esc, avisos = [];
  const pessoas = linhas.map(l => {
    const trab = l.cel.filter(c => c === 'T').length, folgas = l.cel.length - trab;
    const domFolga = dias.filter((d, k) => d.dow === 6 && l.cel[k] === 'F').length;
    const domTotal = dias.filter(d => d.dow === 6).length;
    // maior sequência de dias seguidos de trabalho dentro do mês
    let seq = 0, maior = 0; l.cel.forEach(c => { seq = c === 'T' ? seq + 1 : 0; maior = Math.max(maior, seq); });
    // semanas completas (segunda a domingo) dentro do mês
    const sems = {}; dias.forEach((d, k) => { (sems[d.sem] = sems[d.sem] || []).push(k); });
    const semanas = Object.values(sems).filter(ks => ks.length === 7).map(ks => ({
      ini:dias[ks[0]].iso, t:dias[ks[0]].t,
      trab:ks.filter(k => l.cel[k] === 'T').length, folgas:ks.filter(k => l.cel[k] === 'F').length }));
    return { nome:l.nome, trab, folgas, domFolga, domTotal, maior, semanas, minutos:trab * (minDia || 0) };
  });
  if (tipo !== '12x36'){
    pessoas.forEach(p => {
      const poucas = p.semanas.filter(s => s.folgas < 2);
      if (poucas.length) avisos.push({ g:'alto', t:`${p.nome}: ${poucas.length === 1 ? 'uma semana' : poucas.length + ' semanas'} com menos de 2 folgas (a 5x2 exige duas por semana).` });
      if (p.maior > 6) avisos.push({ g:'alto', t:`${p.nome}: ${p.maior} dias seguidos de trabalho (o descanso semanal precisa vir a cada 6 dias, no máximo).` });
      const acima = p.semanas.filter(s => s.trab * (minDia || 0) > limiteSemana(s.t));
      if (minDia && acima.length) avisos.push({ g:'alto', t:`${p.nome}: ${fmtH(acima[0].trab * minDia)} na semana de ${acima[0].ini.split('-').reverse().join('/')} (limite de ${fmtH(limiteSemana(acima[0].t))} por semana).` });
      if (tipo === '5x2rev' && p.domTotal >= 3 && p.domFolga === 0) avisos.push({ g:'medio', t:`${p.nome}: nenhum domingo de folga no mês (no comércio, o repouso deve cair no domingo ao menos uma vez a cada 3 semanas).` });
    });
    if (minDia > 600) avisos.push({ g:'alto', t:`Jornada de ${fmtH(minDia)} por dia: passa de 10 horas, o máximo mesmo com acordo de compensação.` });
    else if (minDia > 504) avisos.push({ g:'medio', t:`Jornada de ${fmtH(minDia)} por dia: acima de 8h24 só com acordo ou convenção coletiva (até 15/12/2027).` });
  } else {
    avisos.push({ g:'info', t:'A escala 12x36 precisa estar prevista em lei, convenção ou acordo coletivo (ou acordo individual escrito, conforme o caso). Confira a convenção da categoria.' });
  }
  const cobertura = dias.map((d, k) => linhas.filter(l => l.cel[k] === 'T').length);
  return { pessoas, avisos, cobertura };
}

function tituloMes(mes){ const [y, m] = mes.split('-').map(Number); return MESES[m - 1] + ' de ' + y; }

// planilha (CSV com ponto e vírgula, abre direto no Excel)
function csv(esc, minDia){
  const r = resumir(esc, minDia), q = s => '"' + String(s).replace(/"/g, '""') + '"';
  const linhas = [];
  linhas.push(['Funcionário', ...esc.dias.map(d => String(d.d).padStart(2, '0') + ' ' + NOMES_DIA[d.dow]), 'Dias trabalhados', 'Folgas', 'Domingos de folga', 'Horas no mês'].map(q).join(';'));
  esc.linhas.forEach((l, i) => linhas.push([l.nome, ...l.cel.map(c => c === 'T' ? 'Trabalho' : 'Folga'), r.pessoas[i].trab, r.pessoas[i].folgas, r.pessoas[i].domFolga, fmtH(r.pessoas[i].minutos)].map(q).join(';')));
  linhas.push(['Trabalhando no dia', ...r.cobertura, '', '', '', ''].map(q).join(';'));
  return '﻿' + linhas.join('\r\n');
}

window.ESCALA = { min, gerar, resumir, csv, minutosDia, fmtH, diasDoMes, folgasRevez, tituloMes, limiteSemana, NOMES_DIA, LETRA_DIA };
})();
