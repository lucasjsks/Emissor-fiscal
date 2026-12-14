/* =====================================================================
   NotaOne — MÓDULO SERVIÇO › OBRIGAÇÕES E CERTIFICADOS (pedido do Lucas, 14/12/2026)
   Para ESCRITÓRIO DE CONTABILIDADE: controle das obrigações acessórias e tarefas de todos os
   clientes do escritório, com prazos, responsáveis, baixa com comprovante, e controle do
   vencimento dos certificados digitais. Enquanto o Lucas confere, só aparece no modo de teste
   do Painel NotaOne (não está no site nem no cadastro).
   O calendário NÃO é gravado: as obrigações de cada mês são calculadas pelo regime do cliente
   (OB_PADRAO + obrigações próprias do escritório em ob_modelos); só a baixa é gravada (ob_entregas).
   Prazos conferidos em 14/12/2026. Fim de semana: antecipa ou prorroga conforme a regra de cada
   obrigação; FERIADOS NÃO são considerados (a tela avisa).
   Usa as funções do núcleo (index.html): S, put, del, esc, num, isoNow, diaMais, dataBR, fld, sel,
   openModal, closeModal, mhead, toast, safe, val, $, uid, dig, fmtDoc, pode, render, emp, api,
   consultaCnpj, cnpjOk, cpfOk, clone, dKpi.
   Coleções (empresas/<id>/...): ob_clientes, ob_entregas, ob_tarefas, ob_certificados (equipe grava)
   e ob_modelos (obrigações próprias do escritório; gerente/dono).
   ===================================================================== */
(window.NOTAONE_MODULOS = window.NOTAONE_MODULOS || []).push(() => {
  const hojeISO = () => isoNow().slice(0, 10);
  const MES = ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
  const MES_LONGO = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
  const mesNome = m => m ? MES_LONGO[+m.slice(5, 7) - 1] + ' de ' + m.slice(0, 4) : '';
  const compNome = c => /^\d{4}$/.test(c) ? 'ano ' + c : /^\d{4}-\d{2}$/.test(c) ? MES[+c.slice(5, 7) - 1] + '/' + c.slice(0, 4) : c;
  const dias = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
  const fone = t => { const d = dig(t); return d.length >= 10 ? (d.startsWith('55') ? d : '55' + d) : ''; };
  const p2 = n => String(n).padStart(2, '0');

  /* ---------------- datas: dias úteis (só fim de semana; feriado não entra) ---------------- */
  const iso = (a, m, d) => new Date(Date.UTC(a, m - 1, d)).toISOString().slice(0, 10);
  const dow = d => new Date(d + 'T12:00:00Z').getUTCDay();
  const util = d => dow(d) !== 0 && dow(d) !== 6;
  function ajusta(d, modo){ if (!modo) return d; let x = d; while (!util(x)) x = diaMais(x, modo === 'prox' ? 1 : -1); return x; }
  const ultimoDia = (a, m) => new Date(Date.UTC(a, m, 0)).getUTCDate();
  const ultimoUtil = (a, m) => ajusta(iso(a, m, ultimoDia(a, m)), 'ant');
  function nUtil(a, m, n){ let x = iso(a, m, 1), k = util(x) ? 1 : 0; while (k < n){ x = diaMais(x, 1); if (util(x)) k++; } return x; }
  const somaMes = (mes, k) => { const [a, m] = mes.split('-').map(Number), t = a * 12 + (m - 1) + k; return Math.floor(t / 12) + '-' + p2(t % 12 + 1); };

  /* ---------------- catálogo de obrigações (prazos conferidos em 14/12/2026) ----------------
     regra: { per:'mensal'|'trimestral'|'anual', k = meses depois da competência, dia | util:n (n-º dia útil) | ultimo:true, aj:'ant'|'prox' (fim de semana), mes (anual) }
     quem: regimes; cond: 'folha' (tem funcionários), 'reinf' (presumido/real ou com retenções), 'dctf' (presumido/real ou folha/retenções) */
  const REGIMES = [['simples','Simples Nacional'],['mei','MEI'],['presumido','Lucro Presumido'],['real','Lucro Real']];
  const nomeRegime = r => (REGIMES.find(x => x[0] === r) || [, 'regime não informado'])[1];
  const TODOS = ['simples', 'mei', 'presumido', 'real'], NORMAL = ['presumido', 'real'];
  const OB_PADRAO = [
    { id:'das', nome:'DAS e PGDAS-D', desc:'Apuração e guia do Simples Nacional', quem:['simples'], per:'mensal', k:1, dia:20, aj:'prox' },
    { id:'das_mei', nome:'DAS-MEI', desc:'Guia mensal do MEI', quem:['mei'], per:'mensal', k:1, dia:20, aj:'prox' },
    { id:'esocial', nome:'eSocial (folha do mês)', desc:'Eventos periódicos da folha de pagamento', quem:TODOS, cond:'folha', per:'mensal', k:1, dia:15, aj:'prox' },
    { id:'fgts', nome:'FGTS Digital', desc:'Guia do FGTS dos empregados', quem:TODOS, cond:'folha', per:'mensal', k:1, dia:20, aj:'ant' },
    { id:'reinf', nome:'EFD-Reinf', desc:'Retenções e informações fiscais', quem:TODOS, cond:'reinf', per:'mensal', k:1, dia:15, aj:'prox' },
    { id:'dctfweb', nome:'DCTFWeb (com MIT)', desc:'Declaração dos débitos federais', quem:TODOS, cond:'dctf', per:'mensal', k:1, ultimo:true },
    { id:'inss', nome:'DARF previdenciário (DCTFWeb)', desc:'Contribuições da folha', quem:NORMAL, cond:'folha', per:'mensal', k:1, dia:20, aj:'ant' },
    { id:'piscofins', nome:'DARF PIS e Cofins', desc:'Pagamento mensal', quem:NORMAL, per:'mensal', k:1, dia:25, aj:'ant' },
    { id:'efdcontrib', nome:'EFD-Contribuições', desc:'Escrituração do PIS e da Cofins', quem:NORMAL, per:'mensal', k:2, util:10 },
    { id:'irpjcsll', nome:'DARF IRPJ e CSLL (trimestral)', desc:'Imposto de renda e contribuição social do trimestre', quem:NORMAL, per:'trimestral', k:1, ultimo:true },
    { id:'defis', nome:'DEFIS', desc:'Declaração anual do Simples Nacional', quem:['simples'], per:'anual', mes:3, dia:31, aj:'ant' },
    { id:'dasn', nome:'DASN-SIMEI', desc:'Declaração anual do MEI', quem:['mei'], per:'anual', mes:5, dia:31, aj:'ant' },
    { id:'ecd', nome:'ECD', desc:'Escrituração Contábil Digital', quem:NORMAL, per:'anual', mes:6, ultimo:true },
    { id:'ecf', nome:'ECF', desc:'Escrituração Contábil Fiscal', quem:NORMAL, per:'anual', mes:7, ultimo:true }
  ];
  // obrigações próprias do escritório (ob_modelos): ids começam com 'p_'; um ob_modelos com id do catálogo ajusta o prazo daquela obrigação
  const modelos = () => {
    const prop = S.ob_modelos || [], mapa = Object.fromEntries(prop.map(m => [m.id, m]));
    return [...OB_PADRAO.map(o => mapa[o.id] ? { ...o, ...mapa[o.id], padrao:true, id:o.id } : { ...o, padrao:true }), ...prop.filter(m => !OB_PADRAO.some(o => o.id === m.id))];
  };
  const modeloDe = id => modelos().find(m => m.id === id);

  // vencimento de uma regra num mês de vencimento ('2026-12') → [{ comp, venc }] (pode não ter nada naquele mês)
  function vencimentosNoMes(m, mesV){
    const [a, mm] = mesV.split('-').map(Number), k = Number(m.k ?? 1);
    const venc = () => m.ultimo ? ultimoUtil(a, mm) : m.util ? nUtil(a, mm, m.util) : ajusta(iso(a, mm, Math.min(Number(m.dia) || 1, ultimoDia(a, mm))), m.aj || '');
    if (m.per === 'anual'){ if (Number(m.mes) !== mm) return []; return [{ comp:String(Number(m.k) === 0 ? a : a - 1), venc:venc() }]; }
    const comp = somaMes(mesV, -k);
    if (m.per === 'trimestral' && +comp.slice(5, 7) % 3 !== 0) return [];
    return [{ comp:m.per === 'trimestral' ? comp.slice(0, 4) + '-T' + (+comp.slice(5, 7) / 3) : comp, venc:venc() }];
  }
  // a obrigação vale para este cliente?
  function aplica(m, c){
    const reg = c.regime || '', desl = c.desligadas || [], lig = c.ligadas || [];
    if (lig.includes(m.id)) return true;
    if (desl.includes(m.id)) return false;
    if (m.clientes && m.clientes.length && !m.clientes.includes(c.id)) return false;
    if (m.quem && m.quem.length && !m.quem.includes(reg)) return false;
    if (m.cond === 'folha') return !!c.folha;
    if (m.cond === 'reinf') return NORMAL.includes(reg) || !!c.retencoes;
    if (m.cond === 'dctf') return NORMAL.includes(reg) || !!c.folha || !!c.retencoes;
    return true;
  }
  const clientes = () => (S.ob_clientes || []).slice().sort((a, b) => nomeCli(a).localeCompare(nomeCli(b)));
  const ativos = () => clientes().filter(c => c.ativo !== false);
  const nomeCli = c => (c && (c.fantasia || c.razao)) || '';
  const cliDe = id => (S.ob_clientes || []).find(c => c.id === id);
  const idEntrega = (cid, mid, comp) => `${cid}_${mid}_${comp}`.replace(/[^\w-]/g, '-');
  const entregaDe = (cid, mid, comp) => (S.ob_entregas || []).find(e => e.id === idEntrega(cid, mid, comp));

  // lista de obrigações com vencimento no mês, já com a situação (conta pura: clientes, obrigações e baixas vêm de fora)
  function calcular(mesV, clis, mods, entregas, hoje = hojeISO()){
    const E = new Map((entregas || []).map(e => [e.id, e])), out = [];
    for (const c of clis) for (const m of mods) if (aplica(m, c)) for (const v of vencimentosNoMes(m, mesV)){
      const e = E.get(idEntrega(c.id, m.id, v.comp));
      const sit = e ? (e.situacao === 'dispensada' ? 'dispensada' : 'entregue') : v.venc < hoje ? 'atrasada' : dias(hoje, v.venc) <= 3 ? 'vencendo' : 'afazer';
      out.push({ cli:c, mod:m, comp:v.comp, venc:v.venc, entrega:e || null, sit, resp:c.responsavel_id || '' });
    }
    return out.sort((a, b) => a.venc.localeCompare(b.venc) || nomeCli(a.cli).localeCompare(nomeCli(b.cli)));
  }
  const obrigacoesDoMes = (mesV, L = ativos()) => calcular(mesV, L, modelos(), S.ob_entregas);
  // atrasadas de meses anteriores (até 3 meses para trás) — para não sumirem quando o mês vira
  function atrasadasAnteriores(mesV){ let L = []; for (let k = 1; k <= 3; k++) L = L.concat(obrigacoesDoMes(somaMes(mesV, -k)).filter(o => o.sit === 'atrasada')); return L; }

  /* ---------------- equipe ---------------- */
  const eu = () => S.meuId || null;
  const souFunc = () => S.papel === 'operador';
  const equipe = () => [{ id:'', nome:'Sem responsável' }, ...((emp() || {}).funcionarios || []).map(f => ({ id:f.user_id, nome:f.nome || 'Funcionário' })), ...(eu() && !souFunc() ? [{ id:eu(), nome:'Eu (administrador)' }] : [])];
  const nomeResp = id => !id ? 'Sem responsável' : (equipe().find(x => x.id === id) || {}).nome || 'Administrador';

  /* ---------------- certificados ---------------- */
  const certificados = () => (S.ob_certificados || []).slice().sort((a, b) => String(a.valido_ate || '9').localeCompare(String(b.valido_ate || '9')));
  function certSit(c){
    if (!c.valido_ate) return { k:'sem', txt:'sem data de vencimento', cls:'' };
    const d = dias(hojeISO(), c.valido_ate);
    if (d < 0) return { k:'vencido', txt:`vencido há ${-d} dia${d === -1 ? '' : 's'}`, cls:'b', d };
    if (d <= 30) return { k:'vencendo', txt:d === 0 ? 'vence hoje' : `vence em ${d} dia${d === 1 ? '' : 's'}`, cls:'w', d };
    return { k:'ok', txt:'válido até ' + dataBR(c.valido_ate), cls:'g', d };
  }
  const titularCert = c => c.titular || nomeCli(cliDe(c.cliente_id)) || 'Certificado';

  /* ---------------- tarefas ---------------- */
  const tarefas = () => (S.ob_tarefas || []).slice().sort((a, b) => String(a.venc || '9').localeCompare(String(b.venc || '9')));
  function tarSit(t){
    if (t.feita_em) return { k:'feita', txt:'feita em ' + dataBR(t.feita_em), cls:'g' };
    if (!t.venc) return { k:'afazer', txt:'sem prazo', cls:'' };
    const d = dias(hojeISO(), t.venc);
    if (d < 0) return { k:'atrasada', txt:`atrasada há ${-d} dia${d === -1 ? '' : 's'}`, cls:'b' };
    if (d <= 3) return { k:'vencendo', txt:d === 0 ? 'vence hoje' : `vence em ${d} dia${d === 1 ? '' : 's'}`, cls:'w' };
    return { k:'afazer', txt:'vence ' + dataBR(t.venc), cls:'' };
  }

  const SIT = { entregue:['Entregue','g'], dispensada:['Sem movimento','g'], atrasada:['Atrasada','b'], vencendo:['Vence logo','w'], afazer:['A fazer',''] };
  const tagSit = (s, venc) => { let t = SIT[s][0]; if (s === 'vencendo' && venc){ const d = dias(hojeISO(), venc); t = d === 0 ? 'Vence hoje' : d === 1 ? 'Vence amanhã' : `Em ${d} dias`; } return `<span class="tag ${SIT[s][1]}">${t}</span>`; };
  const clsLinha = s => s === 'atrasada' ? 'vencido' : s === 'vencendo' ? 'hoje' : '';
  const mesSel = () => /^\d{4}-\d{2}$/.test(S.obMes || '') ? S.obMes : hojeISO().slice(0, 7);

  /* ======================= ABA OBRIGAÇÕES ======================= */
  function vObrigacoes(){
    estilo();
    const mes = mesSel(), atual = mes === hojeISO().slice(0, 7);
    const resp = S.obResp ?? (souFunc() ? eu() : ''), q = (S.obBusca || '').trim().toLowerCase();
    const base = [...(atual ? atrasadasAnteriores(mes) : []), ...obrigacoesDoMes(mes)].filter(o => resp === '' || resp === null ? true : resp === '-' ? !o.resp : o.resp === resp);
    const F = [['pend','A fazer', o => !o.entrega], ['atrasadas','Atrasadas', o => o.sit === 'atrasada'], ['feitas','Entregues', o => !!o.entrega], ['todas','Todas', () => true]];
    const f = F.some(x => x[0] === S.obFiltro) ? S.obFiltro : 'pend', fil = F.find(x => x[0] === f)[2];
    const lista = base.filter(o => q ? [nomeCli(o.cli), o.cli.doc, o.mod.nome].some(x => String(x || '').toLowerCase().includes(q)) : fil(o));
    const doMes = base.filter(o => o.venc.slice(0, 7) === mes), feitas = doMes.filter(o => o.entrega).length, tot = doMes.length;
    const atras = base.filter(o => o.sit === 'atrasada').length, sete = doMes.filter(o => !o.entrega && o.venc >= hojeISO() && dias(hojeISO(), o.venc) <= 7).length;
    const pct = tot ? Math.round(feitas / tot * 100) : 0, lim = S.obLim || 40;
    const EQ = equipe();
    return `<div class="row" style="align-items:center"><h2 style="flex:1">Obrigações</h2>
        <div class="ob-mes"><button class="btn sm" data-act="obMes" data-d="-1" aria-label="Mês anterior">‹</button><b>${mesNome(mes)}</b><button class="btn sm" data-act="obMes" data-d="1" aria-label="Próximo mês">›</button>${atual ? '' : '<button class="btn sm" data-act="obMes" data-d="0">Hoje</button>'}</div></div>
      ${!ativos().length ? `<div class="msg info">Cadastre os clientes do escritório em <b>Clientes</b>: o calendário de obrigações de cada um é montado sozinho pelo regime tributário.</div>` : ''}
      <div class="card"><div class="ob-kpis">
        <div><b>${tot}</b><span>obrigações no mês</span></div>
        <div class="ok"><b>${feitas}</b><span>entregues</span></div>
        <div class="${atras ? 'bad' : ''}" data-act="obFiltro" data-f="atrasadas"><b>${atras}</b><span>atrasadas</span></div>
        <div class="${sete ? 'warn' : ''}" data-act="obFiltro" data-f="pend"><b>${sete}</b><span>vencem em 7 dias</span></div></div>
        <div class="ob-barra" title="${pct}% entregue"><i style="width:${pct}%"></i></div><p class="small" style="margin:6px 0 0">${pct}% do mês entregue${atual && base.some(o => o.venc.slice(0, 7) < mes) ? ' · inclui atrasadas dos meses anteriores' : ''}</p></div>
      <div class="card"><div class="row" style="margin:0"><input id="obBusca" placeholder="Buscar cliente, CNPJ ou obrigação…" value="${esc(S.obBusca || '')}" autocomplete="off" style="flex:3">
        <select id="obResp" style="flex:1;min-width:170px"><option value="" ${resp === '' ? 'selected' : ''}>Todos os responsáveis</option>${EQ.filter(x => x.id).map(x => `<option value="${esc(x.id)}" ${resp === x.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}<option value="-" ${resp === '-' ? 'selected' : ''}>Sem responsável</option></select></div>
        ${q ? '<p class="small" style="margin:6px 0 0">Buscando no mês todo.</p>' : `<div class="seg" style="margin-top:8px;flex-wrap:wrap">${F.map(([k, l, fn]) => `<button data-act="obFiltro" data-f="${k}" class="${f === k ? 'on' : ''}">${l} (${base.filter(fn).length})</button>`).join('')}</div>`}</div>
      <div class="card">${lista.length ? `<div class="fin-lista">${lista.slice(0, lim).map(o => linhaOb(o)).join('')}</div>
        ${lista.length > lim ? `<div class="actions"><button class="btn" data-act="obMais">Mostrar mais (${lista.length - lim})</button></div>` : ''}`
        : `<p class="empty">${base.length ? (f === 'pend' ? 'Tudo entregue neste mês. 🎉' : 'Nada neste filtro.') : 'Nenhuma obrigação neste mês.'}</p>`}
        <p class="small" style="margin:10px 0 0">Prazos calculados pelo regime de cada cliente. Fim de semana já está considerado; <b>feriados não</b> — confira quando o vencimento cair perto de um feriado.</p></div>`;
  }
  const dadosOb = o => `data-c="${esc(o.cli.id)}" data-m="${esc(o.mod.id)}" data-p="${esc(o.comp)}" data-v="${esc(o.venc)}"`;
  function linhaOb(o){
    return `<div class="fin-l nt-l ${clsLinha(o.sit)}" data-act="obVer" ${dadosOb(o)}>
      <div class="fin-v">${o.venc.slice(8, 10)}/${o.venc.slice(5, 7)}<small>${esc(compNome(o.comp))}</small></div>
      <div class="fin-d"><b>${esc(o.mod.nome)}</b><span><span class="ob-cli">${esc(nomeCli(o.cli))}</span> · ${esc(nomeResp(o.resp))}${o.entrega ? ` · ${o.entrega.situacao === 'dispensada' ? 'sem movimento' : 'entregue'} em ${dataBR(o.entrega.em)}${o.entrega.anexo ? ' · 📎 comprovante' : ''}` : ''}</span></div>
      <div class="fin-r">${tagSit(o.sit, o.venc)}${!o.entrega ? ` <button class="btn sm pri" data-act="obEntregar" ${dadosOb(o)}>Entregar</button>` : ''}</div></div>`;
  }
  function verOb(t){
    const c = cliDe(t.dataset.c), m = modeloDe(t.dataset.m); if (!c || !m) return;
    const comp = t.dataset.p, venc = t.dataset.v, e = entregaDe(c.id, m.id, comp);
    const regra = textoRegra(m);
    openModal(`${mhead(esc(m.nome))}
      <div class="ob-ficha"><div><small>Cliente</small><b>${esc(nomeCli(c))}</b><span>${esc(fmtDoc(c.doc))} · ${esc(nomeRegime(c.regime))}</span></div>
        <div><small>Competência</small><b>${esc(compNome(comp))}</b><span>vence ${dataBR(venc)}</span></div>
        <div><small>Responsável</small><b>${esc(nomeResp(c.responsavel_id))}</b><span>${esc(regra)}</span></div></div>
      ${m.desc ? `<p class="small">${esc(m.desc)}</p>` : ''}
      ${e ? `<div class="msg ${e.situacao === 'dispensada' ? 'info' : 'ok'}" style="margin:10px 0"><b>${e.situacao === 'dispensada' ? 'Marcada como sem movimento' : 'Entregue'}</b> em ${dataBR(e.em)}${e.por_nome ? ' por ' + esc(e.por_nome) : ''}${e.recibo ? '<br>Recibo/protocolo: <b>' + esc(e.recibo) + '</b>' : ''}${e.obs ? '<br>' + esc(e.obs) : ''}</div>
        ${e.anexo ? `<div class="actions" style="justify-content:flex-start"><button class="btn" data-act="obVerAnexo" data-id="${esc(e.id)}">📎 Ver comprovante (${esc(e.anexo.nome)})</button></div>` : ''}
        <div class="actions"><button class="btn bad" data-act="obDesfazer" data-id="${esc(e.id)}">Desfazer a baixa</button></div>`
      : `<div class="actions" style="justify-content:flex-start;flex-wrap:wrap"><button class="btn pri" data-act="obEntregar" ${dadosObDe(c, m, comp, venc)}>Marcar como entregue</button><button class="btn" data-act="obDispensar" ${dadosObDe(c, m, comp, venc)}>Sem movimento / não se aplica</button>${fone(c.telefone) ? `<a class="btn" target="_blank" rel="noopener" href="https://wa.me/${fone(c.telefone)}?text=${encodeURIComponent(`Olá! Precisamos dos documentos para a ${m.nome} de ${compNome(comp)}, que vence em ${dataBR(venc)}. Pode nos enviar?`)}">Pedir documentos no WhatsApp</a>` : ''}</div>`}`);
  }
  const dadosObDe = (c, m, comp, venc) => `data-c="${esc(c.id)}" data-m="${esc(m.id)}" data-p="${esc(comp)}" data-v="${esc(venc)}"`;
  function formEntrega(t, dispensar){
    const c = cliDe(t.dataset.c), m = modeloDe(t.dataset.m); if (!c || !m) return;
    S.obEnt = { c:c.id, m:m.id, comp:t.dataset.p, venc:t.dataset.v, dispensar, arquivo:null };
    openModal(`${mhead(dispensar ? 'Sem movimento' : 'Dar baixa na obrigação')}
      <p><b>${esc(m.nome)}</b> · ${esc(nomeCli(c))} · ${esc(compNome(t.dataset.p))}</p>
      <div class="row">${fld('obEntData', dispensar ? 'Data' : 'Entregue em', hojeISO(), 'type="date"')}${dispensar ? '' : fld('obEntRecibo', 'Nº do recibo / protocolo (opcional)', '', 'placeholder="ex.: número do recibo da Receita"')}</div>
      <div class="row">${fld('obEntObs', 'Observação (opcional)', '', dispensar ? 'placeholder="ex.: sem faturamento no mês"' : '')}</div>
      ${dispensar ? '' : `<div><label for="obEntArq">Comprovante (opcional, até 3 MB)</label><input id="obEntArq" type="file" accept=".pdf,.png,.jpg,.jpeg,.xml,.txt,.rec"><p class="small" id="obEntArqNome" style="margin:4px 0 0"></p></div>`}
      <div id="errM"></div>
      <div class="actions"><button class="btn pri" data-act="obSalvarEnt">${dispensar ? 'Marcar sem movimento' : 'Dar baixa'}</button></div>`);
  }
  async function salvarEntrega(btn){
    const x = S.obEnt; if (!x) return;
    const em = val('obEntData') || hojeISO(), arq = x.dispensar ? null : (($('#obEntArq') || {}).files || [])[0];
    if (arq && arq.size > 3 * 1024 * 1024) return $('#errM').innerHTML = '<div class="msg err">O comprovante passa de 3 MB. Diminua o arquivo e tente de novo.</div>';
    const id = idEntrega(x.c, x.m, x.comp);
    const e = { id, cliente_id:x.c, modelo_id:x.m, comp:x.comp, venc:x.venc, situacao:x.dispensar ? 'dispensada' : 'entregue', em, recibo:x.dispensar ? '' : val('obEntRecibo'), obs:val('obEntObs'),
      por:eu(), por_nome:nomeResp(eu()) === 'Administrador' ? 'Administrador' : nomeResp(eu()), registrado_em:isoNow() };
    if (btn) btn.disabled = true;
    if (arq){
      if (S.demo) e.anexo = { nome:arq.name, tamanho:arq.size, demo:true };
      else {
        try { const r = await api('protocolo', { acao:'anexar', empresa_id:S.empId, protocolo_id:'ob-' + id, nome:arq.name, tipo:arq.type || 'application/octet-stream', conteudo:await b64(arq) });
          e.anexo = { nome:arq.name, tamanho:arq.size, caminho:r.caminho }; }
        catch(err){ if (btn) btn.disabled = false; return $('#errM').innerHTML = `<div class="msg err">Não foi possível enviar o comprovante: ${esc(err.message)}</div>`; }
      }
    }
    if (await safe(() => put('ob_entregas', e), x.dispensar ? 'Marcada como sem movimento.' : 'Baixa registrada.')){ S.obEnt = null; closeModal(); }
    else if (btn) btn.disabled = false;
  }
  const b64 = f => new Promise((ok, erro) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = erro; r.readAsDataURL(f); });
  async function verAnexo(id){
    const e = (S.ob_entregas || []).find(x => x.id === id); if (!e || !e.anexo) return;
    if (e.anexo.demo || !e.anexo.caminho) return toast('Modo de teste: o arquivo não é guardado de verdade.');
    const w = window.open('about:blank', '_blank');
    try { const r = await api('protocolo', { acao:'link', empresa_id:S.empId, caminho:e.anexo.caminho }); if (w) w.location = r.url; else location.href = r.url; }
    catch(err){ if (w) w.close(); toast(err.message); }
  }
  function textoRegra(m){
    const fim = m.aj === 'ant' ? ' (antecipa no fim de semana)' : m.aj === 'prox' ? ' (passa para segunda no fim de semana)' : '';
    const quando = m.ultimo ? 'último dia útil' : m.util ? m.util + 'º dia útil' : 'dia ' + m.dia;
    if (m.per === 'anual') return `anual: ${quando} de ${MES_LONGO[(m.mes || 1) - 1]}${m.ultimo || m.util ? '' : fim}`;
    const k = Number(m.k ?? 1), dep = k === 0 ? 'do próprio mês' : k === 1 ? 'do mês seguinte' : `do ${k}º mês seguinte`;
    return `${m.per === 'trimestral' ? 'trimestral' : 'mensal'}: ${quando} ${dep}${m.ultimo || m.util ? '' : fim}`;
  }

  /* ======================= ABA CLIENTES ======================= */
  function vClientes(){
    estilo();
    const q = (S.obCliBusca || '').trim().toLowerCase(), mes = hojeISO().slice(0, 7), ob = obrigacoesDoMes(mes, clientes());
    const L = clientes().filter(c => !q || [c.razao, c.fantasia, c.doc].some(x => String(x || '').toLowerCase().includes(q)) || (dig(q) && dig(c.doc).includes(dig(q))));
    const certDe = id => certificados().find(x => x.cliente_id === id);
    return `<div class="row" style="align-items:center"><h2 style="flex:1">Clientes do escritório</h2><button class="btn pri" data-act="obCliNovo" style="flex:0 0 auto">+ Novo cliente</button></div>
      <div class="card"><input id="obCliBusca" placeholder="Buscar por nome ou CNPJ…" value="${esc(S.obCliBusca || '')}" autocomplete="off"></div>
      <div class="card">${L.length ? `<div class="fin-lista">${L.map(c => {
        const o = ob.filter(x => x.cli.id === c.id), atr = o.filter(x => x.sit === 'atrasada').length, ok = o.filter(x => x.entrega).length, ce = certDe(c.id), cs = ce ? certSit(ce) : null;
        return `<div class="fin-l nt-l ${c.ativo === false ? 'ob-ina' : ''}" data-act="obCliEditar" data-id="${esc(c.id)}">
          <div class="fin-v ob-ini" style="background:${corDe(c.id)}">${esc(iniciais(nomeCli(c)))}</div>
          <div class="fin-d"><b>${esc(nomeCli(c))}</b><span>${esc(fmtDoc(c.doc))} · ${esc(nomeRegime(c.regime))} · ${esc(nomeResp(c.responsavel_id))}</span></div>
          <div class="fin-r">${c.ativo === false ? '<span class="tag">inativo</span>' : `<span class="tag ${atr ? 'b' : o.length && ok === o.length ? 'g' : 'ob-n'}">${ok}/${o.length} no mês${atr ? ' · ' + atr + ' atrasada' + (atr > 1 ? 's' : '') : ''}</span>`}${cs && cs.k !== 'ok' ? ` <span class="tag ${cs.cls}">cert. ${cs.k === 'vencido' ? 'vencido' : 'vencendo'}</span>` : ''}</div></div>`; }).join('')}</div>`
        : `<p class="empty">${clientes().length ? 'Nenhum cliente encontrado.' : 'Nenhum cliente ainda. Toque em <b>+ Novo cliente</b> e digite o CNPJ: o nome e o regime vêm da Receita.'}</p>`}</div>`;
  }
  const iniciais = n => String(n || '?').split(/\s+/).filter(w => w.length > 2 || /^[A-Z]/.test(w)).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
  const CORES = ['#0A1630', '#257de0', '#6a4ce2', '#0ea5a4', '#13804a', '#b07800', '#c2362f', '#8a4fd0'];
  const corDe = id => CORES[[...String(id)].reduce((s, ch) => s + ch.charCodeAt(0), 0) % CORES.length];

  function formCliente(c){
    const novo = !c; c = c || { regime:'simples', ativo:true };
    S.obCliForm = { id:c.id || null };
    const EQ = equipe();
    openModal(`${mhead(novo ? 'Novo cliente do escritório' : 'Editar cliente')}
      <div class="row">${fld('obcDoc', 'CNPJ ou CPF *', c.doc ? fmtDoc(c.doc) : '', `inputmode="numeric" placeholder="só números" ${novo ? '' : 'readonly'}`)}${novo ? '<div style="flex:0 0 auto;align-self:flex-end"><button class="btn" data-act="obcReceita">Buscar na Receita</button></div>' : ''}</div>
      <p class="small" id="obcMsg" style="margin:-4px 0 6px"></p>
      <div class="row">${fld('obcRazao', 'Razão social / nome *', c.razao)}${fld('obcFant', 'Nome fantasia', c.fantasia)}</div>
      <div class="row">${sel('obcReg', 'Regime tributário *', c.regime || 'simples', REGIMES)}${sel('obcResp', 'Responsável no escritório', c.responsavel_id || '', EQ.map(x => [x.id, x.nome]))}</div>
      <div class="ob-checks"><label><input type="checkbox" id="obcFolha" ${c.folha ? 'checked' : ''}> Tem funcionários (folha)</label><label><input type="checkbox" id="obcRet" ${c.retencoes ? 'checked' : ''}> Tem retenções na fonte (serviços tomados/prestados)</label></div>
      <div class="row">${fld('obcFone', 'WhatsApp do cliente', c.telefone, 'inputmode="tel" placeholder="(86) 99999-0000"')}${fld('obcEmail', 'E-mail', c.email, 'type="email"')}</div>
      <div class="row">${fld('obcObs', 'Observações', c.obs)}</div>
      <div id="obcLista">${listaObCliente(c)}</div>
      ${novo ? '' : `<label class="ob-chk" style="margin-top:8px"><input type="checkbox" id="obcAtivo" ${c.ativo === false ? '' : 'checked'}> Cliente ativo (inativo não gera obrigações)</label>`}
      <div id="errM"></div>
      <div class="actions">${!novo && pode('empresa') ? `<button class="btn bad" data-act="obCliExcluir" data-id="${esc(c.id)}">Excluir</button>` : ''}<button class="btn pri" data-act="obCliSalvar">Salvar</button></div>`);
  }
  // quais obrigações valem para o cliente (dá para ligar/desligar uma por uma)
  function listaObCliente(c){
    const tmp = { ...c, regime:c.regime, folha:c.folha, retencoes:c.retencoes, desligadas:[], ligadas:[] };
    return `<details class="ob-det" ${c.id ? '' : 'open'}><summary>Obrigações deste cliente</summary><p class="small" style="margin:6px 0">Marcadas pelo regime e pelas opções acima. Desmarque o que não se aplica ou marque uma obrigação extra.</p>
      <div class="ob-oblist">${modelos().map(m => { const auto = aplica(m, tmp), on = (c.ligadas || []).includes(m.id) || (auto && !(c.desligadas || []).includes(m.id));
        return `<label><input type="checkbox" data-ob="${esc(m.id)}" data-auto="${auto ? 1 : 0}" ${on ? 'checked' : ''}><span><b>${esc(m.nome)}</b><small>${esc(textoRegra(m))}</small></span></label>`; }).join('')}</div></details>`;
  }
  async function buscarReceita(){
    const d = dig(val('obcDoc')), msg = $('#obcMsg');
    if (d.length !== 14 || !cnpjOk(d)) { if (msg) msg.innerHTML = '<span style="color:#c2362f">Digite um CNPJ válido para buscar.</span>'; return; }
    if (msg) msg.textContent = 'Buscando na Receita Federal…';
    try {
      const j = await consultaCnpj(d, t => { if (msg) msg.textContent = t; });
      const set = (id, v) => { const el = $('#' + id); if (el && v) el.value = v; };
      set('obcRazao', String(j.razao_social || '').toUpperCase()); set('obcFant', j.nome_fantasia); set('obcFone', j.ddd_telefone_1); set('obcEmail', String(j.email || '').toLowerCase());
      const reg = j.opcao_pelo_mei === true ? 'mei' : j.opcao_pelo_simples === true ? 'simples' : j.opcao_pelo_simples === false ? 'presumido' : '';
      if (reg){ $('#obcReg').value = reg; atualizarListaOb(); }
      if (msg) msg.innerHTML = `✓ Dados da Receita preenchidos${reg ? ' · regime: <b>' + esc(nomeRegime(reg)) + '</b>' + (reg === 'presumido' ? ' (fora do Simples: confira se é Presumido ou Real)' : '') : ''}.`;
    } catch(err){ if (msg) msg.textContent = err.message + ' Preencha à mão.'; }
  }
  function atualizarListaOb(){
    const box = $('#obcLista'); if (!box) return;
    const c = { ...(cliDe((S.obCliForm || {}).id) || {}), regime:val('obcReg'), folha:($('#obcFolha') || {}).checked, retencoes:($('#obcRet') || {}).checked, desligadas:[], ligadas:[] };
    box.innerHTML = listaObCliente(c).replace('<details class="ob-det" >', '<details class="ob-det" open>');
  }
  async function salvarCliente(){
    const id = (S.obCliForm || {}).id, antigo = id ? cliDe(id) : null, doc = dig(val('obcDoc'));
    const erros = [];
    if (!(doc.length === 14 ? cnpjOk(doc) : doc.length === 11 ? cpfOk(doc) : false)) erros.push('CNPJ ou CPF inválido.');
    if (val('obcRazao').length < 3) erros.push('Informe a razão social ou o nome.');
    if (!antigo && clientes().some(c => c.doc === doc)) erros.push('Este cliente já está cadastrado.');
    if (erros.length) return $('#errM').innerHTML = `<div class="msg err">${erros.join('<br>')}</div>`;
    const ligadas = [], desligadas = [];
    document.querySelectorAll('#obcLista [data-ob]').forEach(ch => { const auto = ch.dataset.auto === '1'; if (auto && !ch.checked) desligadas.push(ch.dataset.ob); if (!auto && ch.checked) ligadas.push(ch.dataset.ob); });
    const c = { ...(antigo || {}), id:id || doc, doc, razao:val('obcRazao').toUpperCase(), fantasia:val('obcFant'), regime:val('obcReg'), responsavel_id:val('obcResp'),
      folha:$('#obcFolha').checked, retencoes:$('#obcRet').checked, telefone:val('obcFone'), email:val('obcEmail'), obs:val('obcObs'), ligadas, desligadas,
      ativo:$('#obcAtivo') ? $('#obcAtivo').checked : true, ...(antigo ? {} : { criado_em:isoNow() }) };
    if (await safe(() => put('ob_clientes', c), 'Cliente salvo.')) closeModal();
  }

  /* ======================= ABA TAREFAS ======================= */
  function vTarefas(){
    estilo();
    const resp = S.obTResp ?? (souFunc() ? eu() : ''), L = tarefas().filter(t => resp === '' || resp === null ? true : resp === '-' ? !t.responsavel_id : t.responsavel_id === resp);
    const F = [['abertas','A fazer', t => !t.feita_em], ['atrasadas','Atrasadas', t => tarSit(t).k === 'atrasada'], ['feitas','Feitas', t => !!t.feita_em], ['todas','Todas', () => true]];
    const f = F.some(x => x[0] === S.obTFiltro) ? S.obTFiltro : 'abertas', lista = L.filter(F.find(x => x[0] === f)[2]);
    if (f === 'feitas') lista.sort((a, b) => String(b.feita_em).localeCompare(String(a.feita_em)));
    const EQ = equipe();
    return `<div class="row" style="align-items:center"><h2 style="flex:1">Tarefas</h2><button class="btn pri" data-act="obTarNova" style="flex:0 0 auto">+ Nova tarefa</button></div>
      <p class="small" style="margin:-4px 0 10px">Para o que não é obrigação fixa: alvará, certidão, parcelamento, reunião com cliente… Tarefa que se repete todo mês volta sozinha quando é concluída.</p>
      <div class="card"><div class="row" style="margin:0;align-items:center"><div class="seg" style="flex:3;flex-wrap:wrap">${F.map(([k, l, fn]) => `<button data-act="obTFiltro" data-f="${k}" class="${f === k ? 'on' : ''}">${l} (${L.filter(fn).length})</button>`).join('')}</div>
        <select id="obTResp" style="flex:1;min-width:170px"><option value="" ${resp === '' ? 'selected' : ''}>Todos os responsáveis</option>${EQ.filter(x => x.id).map(x => `<option value="${esc(x.id)}" ${resp === x.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}<option value="-" ${resp === '-' ? 'selected' : ''}>Sem responsável</option></select></div></div>
      <div class="card">${lista.length ? `<div class="fin-lista">${lista.map(t => { const s = tarSit(t), c = cliDe(t.cliente_id);
        return `<div class="fin-l nt-l ${s.k === 'atrasada' ? 'vencido' : s.k === 'vencendo' ? 'hoje' : ''}" data-act="obTarEditar" data-id="${esc(t.id)}">
          <div class="fin-v">${t.venc ? t.venc.slice(8, 10) + '/' + t.venc.slice(5, 7) : '—'}<small>${t.repetir === 'mensal' ? 'todo mês' : ''}</small></div>
          <div class="fin-d"><b style="${t.feita_em ? 'text-decoration:line-through;color:#5a6478' : ''}">${esc(t.titulo)}</b><span>${c ? esc(nomeCli(c)) + ' · ' : ''}${esc(nomeResp(t.responsavel_id))} · ${s.txt}</span></div>
          <div class="fin-r">${t.feita_em ? '<span class="tag g">Feita</span>' : `<button class="btn sm pri" data-act="obTarFeita" data-id="${esc(t.id)}">Concluir</button>`}</div></div>`; }).join('')}</div>`
        : `<p class="empty">${L.length ? 'Nada neste filtro.' : 'Nenhuma tarefa ainda.'}</p>`}</div>`;
  }
  function formTarefa(t){
    const novo = !t; t = t || { venc:hojeISO(), responsavel_id:souFunc() ? eu() : '' };
    S.obTarForm = { id:t.id || null };
    openModal(`${mhead(novo ? 'Nova tarefa' : 'Editar tarefa')}
      <div class="row">${fld('obtTit', 'O que precisa ser feito *', t.titulo, 'placeholder="ex.: Renovar alvará de funcionamento"')}</div>
      <div class="row">${sel('obtCli', 'Cliente (opcional)', t.cliente_id || '', [['', '— nenhum —'], ...ativos().map(c => [c.id, nomeCli(c)])])}${sel('obtResp', 'Responsável', t.responsavel_id || '', equipe().map(x => [x.id, x.nome]))}</div>
      <div class="row">${fld('obtVenc', 'Prazo', t.venc || '', 'type="date"')}${sel('obtRep', 'Repetir', t.repetir || '', [['', 'Não repete'], ['mensal', 'Todo mês']])}</div>
      <div class="row">${fld('obtObs', 'Observações', t.obs)}</div>
      <div id="errM"></div>
      <div class="actions">${!novo ? `<button class="btn bad" data-act="obTarExcluir" data-id="${esc(t.id)}">Excluir</button>` : ''}${!novo && t.feita_em ? `<button class="btn" data-act="obTarReabrir" data-id="${esc(t.id)}">Reabrir</button>` : ''}<button class="btn pri" data-act="obTarSalvar">Salvar</button></div>`);
  }
  async function salvarTarefa(){
    const id = (S.obTarForm || {}).id, antigo = id ? (S.ob_tarefas || []).find(x => x.id === id) : null;
    const t = { ...(antigo || {}), id:id || uid(), titulo:val('obtTit'), cliente_id:val('obtCli'), responsavel_id:val('obtResp'), venc:val('obtVenc'), repetir:val('obtRep'), obs:val('obtObs'), ...(antigo ? {} : { criado_em:isoNow(), criado_por:eu() }) };
    if (t.titulo.length < 3) return $('#errM').innerHTML = '<div class="msg err">Escreva o que precisa ser feito.</div>';
    if (await safe(() => put('ob_tarefas', t), 'Tarefa salva.')) closeModal();
  }
  async function concluirTarefa(id){
    const t = (S.ob_tarefas || []).find(x => x.id === id); if (!t) return;
    const feita = { ...t, feita_em:hojeISO(), feita_por:eu() };
    if (!await safe(() => put('ob_tarefas', feita), t.repetir === 'mensal' ? 'Tarefa concluída. A do mês que vem já foi criada.' : 'Tarefa concluída.')) return;
    if (t.repetir === 'mensal' && t.venc){
      const [a, m, d] = t.venc.split('-').map(Number), prox = somaMes(t.venc.slice(0, 7), 1), [pa, pm] = prox.split('-').map(Number);
      const { feita_em, feita_por, ...resto } = t;
      await safe(() => put('ob_tarefas', { ...resto, id:uid(), venc:iso(pa, pm, Math.min(d, ultimoDia(pa, pm))), criado_em:isoNow(), anterior:t.id }));
    }
    closeModal();
  }

  /* ======================= ABA CERTIFICADOS ======================= */
  function vCertificados(){
    estilo();
    const L = certificados(), S2 = L.map(c => ({ c, s:certSit(c) }));
    const venc = S2.filter(x => x.s.k === 'vencido').length, vend = S2.filter(x => x.s.k === 'vencendo').length, ok = S2.filter(x => x.s.k === 'ok').length;
    const F = [['atencao','Vencidos e vencendo', x => ['vencido', 'vencendo'].includes(x.s.k)], ['todos','Todos', () => true]];
    const f = F.some(x => x[0] === S.obCFiltro) ? S.obCFiltro : (venc + vend ? 'atencao' : 'todos'), lista = S2.filter(F.find(x => x[0] === f)[2]);
    return `<div class="row" style="align-items:center"><h2 style="flex:1">Certificados digitais</h2><button class="btn pri" data-act="obCertNovo" style="flex:0 0 auto">+ Novo certificado</button></div>
      <div class="card"><div class="ob-kpis" style="grid-template-columns:repeat(3,1fr)">
        <div class="${venc ? 'bad' : ''}"><b>${venc}</b><span>vencidos</span></div><div class="${vend ? 'warn' : ''}"><b>${vend}</b><span>vencem em 30 dias</span></div><div class="ok"><b>${ok}</b><span>em dia</span></div></div></div>
      <div class="card"><div class="seg" style="margin-bottom:8px">${F.map(([k, l, fn]) => `<button data-act="obCFiltro" data-f="${k}" class="${f === k ? 'on' : ''}">${l} (${S2.filter(fn).length})</button>`).join('')}</div>
        ${lista.length ? `<div class="fin-lista">${lista.map(({ c, s }) => `<div class="fin-l nt-l ${s.k === 'vencido' ? 'vencido' : s.k === 'vencendo' ? 'hoje' : ''}" data-act="obCertEditar" data-id="${esc(c.id)}">
          <div class="fin-v">${c.valido_ate ? c.valido_ate.slice(8, 10) + '/' + c.valido_ate.slice(5, 7) : '—'}<small>${c.valido_ate ? c.valido_ate.slice(0, 4) : ''}</small></div>
          <div class="fin-d"><b>${esc(titularCert(c))}</b><span>${esc(c.tipo || 'A1')}${c.doc ? ' · ' + esc(fmtDoc(c.doc)) : ''}${c.certificadora ? ' · ' + esc(c.certificadora) : ''}</span></div>
          <div class="fin-r"><span class="tag ${s.cls}">${s.txt}</span>${s.k !== 'ok' && fone(telCert(c)) ? ` <a class="btn sm" href="${linkAvisoCert(c)}" data-act="obLink">Avisar</a>` : ''}</div></div>`).join('')}</div>`
        : `<p class="empty">${L.length ? 'Nenhum certificado vencido ou vencendo nos próximos 30 dias. ✓' : 'Nenhum certificado cadastrado ainda.'}</p>`}</div>`;
  }
  const telCert = c => c.telefone || (cliDe(c.cliente_id) || {}).telefone || '';
  const linkAvisoCert = c => { const s = certSit(c);
    return `https://wa.me/${fone(telCert(c))}?text=${encodeURIComponent(`Olá! O certificado digital ${c.tipo || 'A1'} de ${titularCert(c)} ${s.k === 'vencido' ? 'venceu em' : 'vence em'} ${dataBR(c.valido_ate)}. Sem ele não conseguimos emitir notas nem entregar as declarações. Vamos providenciar a renovação?`)}`; };
  function formCert(c){
    const novo = !c; c = c || { tipo:'A1' };
    S.obCertForm = { id:c.id || null };
    openModal(`${mhead(novo ? 'Novo certificado digital' : 'Editar certificado')}
      <div class="row">${sel('obkCli', 'Cliente do escritório', c.cliente_id || '', [['', '— outro titular (digitar o nome) —'], ...clientes().map(x => [x.id, nomeCli(x)])])}${fld('obkTit', 'Titular (se não for cliente)', c.titular, 'placeholder="ex.: sócio, pessoa física"')}</div>
      <div class="row">${sel('obkTipo', 'Tipo', c.tipo || 'A1', [['A1', 'A1 (arquivo)'], ['A3', 'A3 (token/cartão)'], ['e-CPF A1', 'e-CPF A1'], ['e-CPF A3', 'e-CPF A3'], ['Nuvem', 'Em nuvem']])}${fld('obkDoc', 'CNPJ/CPF do certificado', c.doc ? fmtDoc(c.doc) : '', 'inputmode="numeric"')}</div>
      <div class="row">${fld('obkVal', 'Válido até *', c.valido_ate || '', 'type="date"')}${fld('obkEmi', 'Certificadora (opcional)', c.certificadora, 'placeholder="ex.: Serasa, Certisign, Valid…"')}</div>
      <div class="row">${fld('obkFone', 'WhatsApp para aviso (vazio = o do cliente)', c.telefone, 'inputmode="tel"')}${fld('obkObs', 'Observações', c.obs)}</div>
      <div id="errM"></div>
      <div class="actions">${!novo && pode('empresa') ? `<button class="btn bad" data-act="obCertExcluir" data-id="${esc(c.id)}">Excluir</button>` : ''}${!novo ? `<button class="btn" data-act="obCertRenovar" data-id="${esc(c.id)}">Renovou? +1 ano</button>` : ''}<button class="btn pri" data-act="obCertSalvar">Salvar</button></div>`);
  }
  async function salvarCert(){
    const id = (S.obCertForm || {}).id, antigo = id ? (S.ob_certificados || []).find(x => x.id === id) : null;
    const k = { ...(antigo || {}), id:id || uid(), cliente_id:val('obkCli'), titular:val('obkTit'), tipo:val('obkTipo'), doc:dig(val('obkDoc')), valido_ate:val('obkVal'), certificadora:val('obkEmi'), telefone:val('obkFone'), obs:val('obkObs') };
    if (!k.cliente_id && k.titular.length < 3) return $('#errM').innerHTML = '<div class="msg err">Escolha o cliente ou digite o nome do titular.</div>';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k.valido_ate)) return $('#errM').innerHTML = '<div class="msg err">Informe até quando o certificado vale.</div>';
    if (!k.doc && k.cliente_id) k.doc = (cliDe(k.cliente_id) || {}).doc || '';
    if (await safe(() => put('ob_certificados', k), 'Certificado salvo.')) closeModal();
  }

  /* ======================= EMPRESA: obrigações próprias ======================= */
  function empresaHtml(){
    if (!pode('empresa')) return '';
    const prop = modelos().filter(m => !m.padrao);
    return `<div class="card"><h3 style="margin-top:0">Obrigações do escritório</h3>
      <p class="small">O NotaOne já monta o calendário federal pelo regime de cada cliente (DAS, eSocial, FGTS Digital, EFD-Reinf, DCTFWeb, EFD-Contribuições, DEFIS, ECD, ECF…). Cadastre aqui as obrigações próprias do escritório ou do seu estado e município (ICMS, ISS, alvarás…) e ajuste um prazo quando a Receita mudar.</p>
      ${prop.length ? `<div class="list">${prop.map(m => `<div class="it" data-act="obModEditar" data-id="${esc(m.id)}" style="cursor:pointer"><div class="grow"><div class="t">${esc(m.nome)}</div><div class="s">${esc(textoRegra(m))} · ${m.quem && m.quem.length < 4 ? esc(m.quem.map(nomeRegime).join(', ')) : 'todos os regimes'}</div></div></div>`).join('')}</div>` : ''}
      <div class="actions" style="flex-wrap:wrap"><button class="btn" data-act="obModPadrao">Ver o calendário padrão</button><button class="btn pri" data-act="obModNovo">+ Nova obrigação</button></div></div>`;
  }
  function verPadrao(){
    openModal(`${mhead('Calendário padrão de obrigações')}<p class="small">Prazos conferidos em dezembro de 2026. Toque em uma obrigação para ajustar o prazo se a Receita mudar.</p>
      <div class="fin-lista">${modelos().filter(m => m.padrao).map(m => `<div class="fin-l nt-l" data-act="obModEditar" data-id="${esc(m.id)}"><div class="fin-d"><b>${esc(m.nome)}</b><span>${esc(textoRegra(m))} · ${esc((m.quem || TODOS).map(nomeRegime).join(', '))}${m.cond === 'folha' ? ' · quem tem funcionários' : m.cond === 'reinf' ? ' · Simples/MEI só com retenções' : m.cond === 'dctf' ? ' · Simples/MEI só com folha ou retenções' : ''}</span></div></div>`).join('')}</div>`);
  }
  function formModelo(m){
    const novo = !m, padrao = m && m.padrao; m = m || { per:'mensal', k:1, dia:10, aj:'ant', quem:TODOS.slice() };
    S.obModForm = { id:m.id || null, padrao };
    const tipo = m.ultimo ? 'ultimo' : m.util ? 'util' : 'dia';
    openModal(`${mhead(novo ? 'Nova obrigação do escritório' : padrao ? 'Ajustar prazo · ' + esc(m.nome) : 'Editar obrigação')}
      <div class="row">${fld('obmNome', 'Nome *', m.nome, `placeholder="ex.: ISS próprio (prefeitura)" ${padrao ? 'readonly' : ''}`)}${sel('obmPer', 'Periodicidade', m.per, [['mensal', 'Mensal'], ['trimestral', 'Trimestral'], ['anual', 'Anual']])}</div>
      <div class="row">${sel('obmTipo', 'Vence no', tipo, [['dia', 'dia do mês'], ['util', 'nº dia útil'], ['ultimo', 'último dia útil']])}${fld('obmDia', 'Dia / nº do dia útil', tipo === 'util' ? m.util : m.dia || '', 'inputmode="numeric"')}${sel('obmK', 'De qual mês', String(m.k ?? 1), [['0', 'do próprio mês'], ['1', 'do mês seguinte'], ['2', 'do 2º mês seguinte']])}</div>
      <div class="row">${sel('obmMes', 'Mês (anual)', String(m.mes || 3), MES_LONGO.map((n, i) => [String(i + 1), n]))}${sel('obmAj', 'Se cair no fim de semana', m.aj || '', [['ant', 'antecipa (sexta)'], ['prox', 'passa para segunda'], ['', 'mantém a data']])}</div>
      ${padrao ? '' : `<div class="ob-checks"><span class="small">Vale para:</span> ${REGIMES.map(([k, l]) => `<label><input type="checkbox" data-reg="${k}" ${(m.quem || TODOS).includes(k) ? 'checked' : ''}> ${l}</label>`).join('')}</div>
      <div class="row">${fld('obmDesc', 'Descrição (opcional)', m.desc)}</div>`}
      <div id="errM"></div>
      <div class="actions">${!novo ? `<button class="btn bad" data-act="obModExcluir" data-id="${esc(m.id)}">${padrao ? 'Voltar ao prazo padrão' : 'Excluir'}</button>` : ''}<button class="btn pri" data-act="obModSalvar">Salvar</button></div>`);
  }
  async function salvarModelo(){
    const x = S.obModForm || {}, tipo = val('obmTipo'), n = Math.round(num(val('obmDia')));
    const m = { id:x.id || 'p_' + uid(), nome:val('obmNome'), per:val('obmPer'), k:Number(val('obmK')), mes:Number(val('obmMes')), aj:val('obmAj'),
      ...(tipo === 'ultimo' ? { ultimo:true, dia:null, util:null } : tipo === 'util' ? { util:n, dia:null, ultimo:false } : { dia:n, util:null, ultimo:false }) };
    if (!x.padrao){ m.quem = [...document.querySelectorAll('[data-reg]')].filter(ch => ch.checked).map(ch => ch.dataset.reg); m.desc = val('obmDesc'); }
    if (!x.padrao && m.nome.length < 3) return $('#errM').innerHTML = '<div class="msg err">Informe o nome da obrigação.</div>';
    if (tipo !== 'ultimo' && !(n >= 1 && n <= (tipo === 'util' ? 22 : 31))) return $('#errM').innerHTML = '<div class="msg err">Informe o dia do vencimento.</div>';
    if (!x.padrao && !m.quem.length) return $('#errM').innerHTML = '<div class="msg err">Marque pelo menos um regime.</div>';
    if (x.padrao){ delete m.nome; }
    if (await safe(() => put('ob_modelos', m), x.padrao ? 'Prazo ajustado.' : 'Obrigação salva.')) closeModal();
  }

  /* ======================= INÍCIO ======================= */
  function inicioHtml(){
    estilo();
    const hoje = hojeISO(), mes = hoje.slice(0, 7), ob = [...atrasadasAnteriores(mes), ...obrigacoesDoMes(mes)];
    const meu = o => !souFunc() || o.resp === eu();
    const atr = ob.filter(o => o.sit === 'atrasada' && meu(o)), hj = ob.filter(o => !o.entrega && o.venc === hoje && meu(o)), sete = ob.filter(o => !o.entrega && o.venc > hoje && dias(hoje, o.venc) <= 7 && meu(o));
    const doMes = ob.filter(o => o.venc.slice(0, 7) === mes), pct = doMes.length ? Math.round(doMes.filter(o => o.entrega).length / doMes.length * 100) : 0;
    const certs = certificados().map(c => ({ c, s:certSit(c) })).filter(x => ['vencido', 'vencendo'].includes(x.s.k));
    const tars = tarefas().filter(t => !t.feita_em && t.venc && t.venc <= diaMais(hoje, 3) && (!souFunc() || t.responsavel_id === eu()));
    const bloco = (tit, L) => L.length ? `<h3 style="margin:8px 0 2px;font-size:13.5px">${tit}</h3><div class="fin-lista">${L.slice(0, 6).map(linhaOb).join('')}</div>${L.length > 6 ? `<p class="small" style="margin:4px 0 0">e mais ${L.length - 6}… <a href="#" data-act="obIr" data-f="pend">ver todas</a></p>` : ''}` : '';
    return `<div class="card"><div class="row" style="align-items:center"><h3 style="margin:0;flex:1">Obrigações de ${mesNome(mes)}</h3><button class="btn sm" data-act="obIr" data-f="pend" style="flex:0 0 auto">Abrir obrigações</button></div>
      <div class="ob-kpis" style="margin-top:8px">
        <div class="${atr.length ? 'bad' : ''}" data-act="obIr" data-f="atrasadas"><b>${atr.length}</b><span>atrasadas</span></div>
        <div class="${hj.length ? 'warn' : ''}" data-act="obIr" data-f="pend"><b>${hj.length}</b><span>vencem hoje</span></div>
        <div data-act="obIr" data-f="pend"><b>${sete.length}</b><span>próximos 7 dias</span></div>
        <div class="ok" data-act="obIr" data-f="feitas"><b>${pct}%</b><span>do mês entregue</span></div></div>
      <div class="ob-barra"><i style="width:${pct}%"></i></div>
      ${bloco('Atrasadas', atr)}${bloco('Vencem hoje', hj)}${!atr.length && !hj.length ? bloco('Próximos 7 dias', sete) : ''}</div>
      ${certs.length || tars.length ? `<div class="pr-grid ob-grid">
        ${certs.length ? `<div class="card"><h3 style="margin-top:0">Certificados vencendo</h3><div class="fin-lista">${certs.slice(0, 5).map(({ c, s }) => `<div class="fin-l nt-l ${s.k === 'vencido' ? 'vencido' : 'hoje'}" data-act="obIrCert"><div class="fin-d"><b>${esc(titularCert(c))}</b><span>${esc(c.tipo || 'A1')} · ${dataBR(c.valido_ate)}</span></div><div class="fin-r"><span class="tag ${s.cls}">${s.txt}</span></div></div>`).join('')}</div></div>` : ''}
        ${tars.length ? `<div class="card"><h3 style="margin-top:0">Tarefas para os próximos dias</h3><div class="fin-lista">${tars.slice(0, 5).map(t => { const s = tarSit(t); return `<div class="fin-l nt-l ${s.k === 'atrasada' ? 'vencido' : 'hoje'}" data-act="obTarEditar" data-id="${esc(t.id)}"><div class="fin-d"><b>${esc(t.titulo)}</b><span>${esc(nomeResp(t.responsavel_id))} · ${s.txt}</span></div><div class="fin-r"><button class="btn sm pri" data-act="obTarFeita" data-id="${esc(t.id)}">Concluir</button></div></div>`; }).join('')}</div></div>` : ''}</div>` : ''}`;
  }

  /* ======================= RELATÓRIOS ======================= */
  function vRelatorios(){
    estilo();
    const mes = mesSel(), ob = obrigacoesDoMes(mes), hoje = hojeISO();
    const noPrazo = o => o.entrega && o.entrega.em <= o.venc, foraPrazo = o => o.entrega && o.entrega.em > o.venc;
    const porResp = {}; ob.forEach(o => { const k = o.resp || '-'; const r = porResp[k] = porResp[k] || { nome:nomeResp(o.resp), tot:0, ok:0, atraso:0, pend:0 };
      r.tot++; if (noPrazo(o)) r.ok++; else if (foraPrazo(o)) r.atraso++; else if (o.venc < hoje) r.atraso++; else r.pend++; });
    const porOb = {}; ob.forEach(o => { const r = porOb[o.mod.id] = porOb[o.mod.id] || { nome:o.mod.nome, tot:0, feitas:0 }; r.tot++; if (o.entrega) r.feitas++; });
    const tot = ob.length, ok = ob.filter(noPrazo).length, fora = ob.filter(foraPrazo).length, atr = ob.filter(o => !o.entrega && o.venc < hoje).length, avencer = ob.filter(o => !o.entrega && o.venc >= hoje).length;
    return `<div class="row" style="align-items:center"><h2 style="flex:1">Relatórios</h2><div class="ob-mes"><button class="btn sm" data-act="obMes" data-d="-1" aria-label="Mês anterior">‹</button><b>${mesNome(mes)}</b><button class="btn sm" data-act="obMes" data-d="1" aria-label="Próximo mês">›</button></div></div>
      <div class="dsh-kpis">${dKpi('Obrigações do mês', tot, '')}${dKpi('Entregues no prazo', ok, tot ? Math.round(ok / tot * 100) + '%' : '', '#13804a')}${dKpi('Entregues com atraso', fora, '', '#b07800')}${dKpi('Atrasadas', atr, 'vencidas e não entregues', atr ? '#c2362f' : '#0A1630')}${dKpi('A vencer', avencer, 'ainda no prazo')}</div>
      <div class="card"><h3 style="margin-top:0">Por responsável</h3><div class="ob-tab"><div class="h"><span>Responsável</span><span>Total</span><span>No prazo</span><span>Atraso</span><span>A fazer</span></div>
        ${Object.values(porResp).sort((a, b) => b.tot - a.tot).map(r => `<div><span>${esc(r.nome)}</span><span>${r.tot}</span><span style="color:#13804a">${r.ok}</span><span style="color:${r.atraso ? '#c2362f' : 'inherit'}">${r.atraso}</span><span>${r.pend}</span></div>`).join('') || '<p class="empty">Sem obrigações no mês.</p>'}</div></div>
      <div class="card"><h3 style="margin-top:0">Por obrigação</h3><div class="ob-tab ob-tab3"><div class="h"><span>Obrigação</span><span>Clientes</span><span>Entregues</span></div>
        ${Object.values(porOb).sort((a, b) => b.tot - a.tot).map(r => `<div><span>${esc(r.nome)}</span><span>${r.tot}</span><span>${r.feitas} (${Math.round(r.feitas / r.tot * 100)}%)</span></div>`).join('') || '<p class="empty">Sem obrigações no mês.</p>'}</div></div>`;
  }

  // telas compactas (pedido do Lucas, 14/12/2026): tudo do módulo fica dentro de .ob-pg, que aperta espaços, linhas e botões
  const pg = f => () => '<div class="ob-pg">' + f() + '</div>';

  /* ======================= estilo ======================= */
  function estilo(){
    if (typeof document === 'undefined' || document.getElementById('obEstilo')) return;
    const s = document.createElement('style'); s.id = 'obEstilo';
    s.textContent = `.ob-mes{display:flex;align-items:center;gap:6px;flex:0 0 auto}.ob-mes b{min-width:150px;text-align:center;font-family:'Space Grotesk',Inter,sans-serif}
      .ob-kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}.ob-kpis>div{background:#f4f6fa;border-radius:12px;padding:10px;min-width:0}.ob-kpis>div[data-act]{cursor:pointer}
      .ob-kpis b{display:block;font-family:'Space Grotesk',Inter,sans-serif;font-size:24px}.ob-kpis span{font-size:12px;color:#5a6478}.ob-kpis .bad b{color:#c2362f}.ob-kpis .warn b{color:#b07800}.ob-kpis .ok b{color:#13804a}
      .ob-barra{height:10px;border-radius:999px;background:#e1e6ef;overflow:hidden;margin-top:12px}.ob-barra i{display:block;height:100%;background:#13804a;border-radius:999px}
      .ob-ficha{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px}.ob-ficha>div{background:#f4f6fa;border-radius:12px;padding:10px;min-width:0}.ob-ficha small{display:block;font-size:11px;color:#5a6478;text-transform:uppercase}.ob-ficha b{display:block}.ob-ficha span{font-size:12px;color:#5a6478}
      .ob-ini{width:40px;height:40px;border-radius:12px;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px;flex:0 0 40px}
      .ob-ina{opacity:.55}.tag.ob-n{background:#eef1f6;color:#5a6478}.ob-cli{color:#0A1630;font-weight:600}.ob-checks{display:flex;gap:8px 18px;flex-wrap:wrap;align-items:center;margin:4px 0 10px}.ob-checks label,.ob-chk{display:flex!important;gap:8px;align-items:center;font-size:14px;font-weight:500;margin:0;flex:0 1 auto}
      .ob-checks input,.ob-chk input,.ob-oblist input{width:auto!important;flex:0 0 auto;margin:2px 0 0;min-height:0;padding:0}
      .ob-det{border:1px solid #e1e6ef;border-radius:12px;padding:8px 12px;margin-top:6px}.ob-det summary{cursor:pointer;font-weight:700}
      .ob-oblist{display:grid;grid-template-columns:1fr 1fr;gap:4px 14px}.ob-oblist label{display:flex!important;gap:8px;align-items:flex-start;margin:0;font-size:13px;font-weight:500;padding:4px 0}.ob-oblist small{display:block;color:#5a6478;font-size:11px;font-weight:400}
      .ob-tab>div{display:grid;grid-template-columns:2fr 1fr 1fr 1fr 1fr;gap:8px;padding:8px 2px;border-bottom:1px solid #eef1f6;font-size:14px}.ob-tab3>div{grid-template-columns:2fr 1fr 1fr}.ob-tab .h{font-size:11px;color:#5a6478;text-transform:uppercase}
      .ob-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.ob-grid>.card{margin:0 0 12px;min-width:0}
      .ob-pg>.row{margin:0 0 8px}.ob-pg h2{margin:0;font-size:21px}.ob-pg .card{padding:10px 12px;margin-bottom:8px}.ob-pg .card h3{font-size:15px;margin-bottom:6px}.ob-pg .row{gap:8px}
      .ob-pg .ob-kpis{gap:6px}.ob-pg .ob-kpis>div{display:flex;align-items:baseline;gap:8px;padding:7px 10px;border-radius:10px}.ob-pg .ob-kpis b{font-size:19px;display:inline}.ob-pg .ob-kpis span{font-size:12px}
      .ob-pg .ob-barra{height:6px;margin-top:8px}.ob-pg .ob-barra+p{margin-top:4px!important;font-size:12px}
      .ob-pg .fin-l{padding:3px 4px;gap:10px}.ob-pg .fin-d b{font-size:13.5px}.ob-pg .fin-d span{font-size:12px}.ob-pg .fin-v{font-size:13px;min-width:44px;line-height:1.15}.ob-pg .fin-v small{font-size:10px}
      .ob-pg .btn{padding:7px 12px;font-size:13px;min-height:0}.ob-pg .btn.sm{padding:3px 10px;font-size:12px;border-radius:8px}.ob-pg .tag{padding:2px 7px;font-size:11px}
      .ob-pg .seg button{padding:4px 10px;font-size:12.5px}.ob-pg .seg{margin-top:6px!important}
      .ob-pg input,.ob-pg select{height:34px;padding:5px 10px;font-size:14px;min-height:0}
      .ob-pg .ob-ini{width:30px;height:30px;flex:0 0 30px;border-radius:9px;font-size:12px}.ob-pg .ob-mes b{min-width:130px;font-size:14px}
      .ob-pg .dsh-kpis{gap:6px;margin-bottom:8px}.ob-pg .dsh-kpi{padding:8px 12px}.ob-pg .dsh-kpi b{font-size:20px}
      .ob-pg .ob-tab>div{padding:5px 2px;font-size:13px}.ob-pg .ob-grid{gap:8px}.ob-pg .ob-grid>.card{margin:0 0 8px}.ob-pg h3+.fin-lista{margin-top:0}
      .ob-pg>.small,.ob-pg p.small{margin:2px 0 6px}
      @media(min-width:761px){.ob-pg .fin-d{flex-direction:row;align-items:baseline;gap:10px}.ob-pg .fin-d b{flex:0 0 auto;max-width:45%}.ob-pg .fin-v{display:flex;align-items:baseline;gap:5px;flex:0 0 100px;text-align:left}.ob-pg .fin-v small{display:inline;font-weight:600}.ob-pg .fin-v.ob-ini{flex:0 0 30px!important;width:30px;justify-content:center;align-items:center}}
      @media(max-width:760px){.ob-kpis,.ob-ficha{grid-template-columns:repeat(2,1fr)}.ob-oblist,.ob-grid{grid-template-columns:1fr}.ob-mes b{min-width:0;font-size:14px}.ob-tab>div{font-size:13px}}`;
    document.head.appendChild(s);
  }

  /* ======================= campos e ações ======================= */
  if (typeof document !== 'undefined'){
    const ativo = () => modServ() && modServ().id === 'obrigacoes';
    const foco = id => { const c = $('#' + id); if (c){ c.focus(); c.setSelectionRange(c.value.length, c.value.length); } };
    document.addEventListener('input', ev => {
      const t = ev.target; if (!ativo()) return;
      if (t.id === 'obBusca'){ S.obBusca = t.value; S.obLim = 40; render(); foco('obBusca'); }
      else if (t.id === 'obCliBusca'){ S.obCliBusca = t.value; render(); foco('obCliBusca'); }
    });
    document.addEventListener('change', ev => {
      const t = ev.target; if (!ativo()) return;
      if (t.id === 'obResp'){ S.obResp = t.value; S.obLim = 40; render(); }
      else if (t.id === 'obTResp'){ S.obTResp = t.value; render(); }
      else if (['obcReg', 'obcFolha', 'obcRet'].includes(t.id)) atualizarListaOb();
      else if (t.id === 'obEntArq'){ const f = (t.files || [])[0], n = $('#obEntArqNome'); if (n) n.textContent = f ? '📎 ' + f.name : ''; }
      else if (t.id === 'obkCli'){ const c = cliDe(t.value), d = $('#obkDoc'); if (c && d && !d.value) d.value = fmtDoc(c.doc); }
    });
  }

  async function acoes(a, t, id){
    switch (a){
      case 'obMes': { const d = Number(t.dataset.d); S.obMes = d === 0 ? null : somaMes(mesSel(), d); S.obLim = 40; render(); return true; }
      case 'obFiltro': S.obFiltro = t.dataset.f; S.obBusca = ''; S.obLim = 40; render(); return true;
      case 'obIr': S.tab = 'ob_obrigacoes'; S.obFiltro = t.dataset.f; S.obMes = null; S.obBusca = ''; render(); window.scrollTo(0, 0); return true;
      case 'obIrCert': S.tab = 'ob_certificados'; S.obCFiltro = 'atencao'; render(); window.scrollTo(0, 0); return true;
      case 'obLink': window.open(t.getAttribute('href'), '_blank', 'noopener'); return true;
      case 'obMais': S.obLim = (S.obLim || 40) + 40; render(); return true;
      case 'obVer': verOb(t); return true;
      case 'obEntregar': formEntrega(t, false); return true;
      case 'obDispensar': formEntrega(t, true); return true;
      case 'obSalvarEnt': await salvarEntrega(t); return true;
      case 'obVerAnexo': await verAnexo(id); return true;
      case 'obDesfazer': { const e = (S.ob_entregas || []).find(x => x.id === id); if (!e || !confirm('Desfazer a baixa desta obrigação? Ela volta para "a fazer".')) return true;
        if (e.anexo && e.anexo.caminho && !S.demo){ try { await api('protocolo', { acao:'remover', empresa_id:S.empId, caminho:e.anexo.caminho }); } catch(_){} }
        if (await safe(() => del('ob_entregas', id), 'Baixa desfeita.')) closeModal(); return true; }
      case 'obCliNovo': formCliente(); return true;
      case 'obCliEditar': formCliente({ ...cliDe(id) }); return true;
      case 'obcReceita': await buscarReceita(); return true;
      case 'obCliSalvar': await salvarCliente(); return true;
      case 'obCliExcluir': { const c = cliDe(id); if (!c || !confirm(`Excluir ${nomeCli(c)}? As baixas já registradas ficam guardadas. Prefira desmarcar "Cliente ativo" para manter o histórico.`)) return true;
        if (await safe(() => del('ob_clientes', id), 'Cliente excluído.')) closeModal(); return true; }
      case 'obTFiltro': S.obTFiltro = t.dataset.f; render(); return true;
      case 'obTarNova': formTarefa(); return true;
      case 'obTarEditar': formTarefa({ ...(S.ob_tarefas || []).find(x => x.id === id) }); return true;
      case 'obTarSalvar': await salvarTarefa(); return true;
      case 'obTarFeita': await concluirTarefa(id); return true;
      case 'obTarReabrir': { const x = (S.ob_tarefas || []).find(y => y.id === id); if (x && await safe(() => put('ob_tarefas', { ...x, feita_em:null, feita_por:null }), 'Tarefa reaberta.')) closeModal(); return true; }
      case 'obTarExcluir': if (confirm('Excluir esta tarefa?') && await safe(() => del('ob_tarefas', id), 'Tarefa excluída.')) closeModal(); return true;
      case 'obCFiltro': S.obCFiltro = t.dataset.f; render(); return true;
      case 'obCertNovo': formCert(); return true;
      case 'obCertEditar': formCert({ ...(S.ob_certificados || []).find(x => x.id === id) }); return true;
      case 'obCertSalvar': await salvarCert(); return true;
      case 'obCertRenovar': { const k = (S.ob_certificados || []).find(x => x.id === id); if (!k) return true;
        const base = k.valido_ate && k.valido_ate > hojeISO() ? k.valido_ate : hojeISO(), [y, m, d] = base.split('-').map(Number);
        if (await safe(() => put('ob_certificados', { ...k, valido_ate:iso(y + 1, m, Math.min(d, ultimoDia(y + 1, m))), renovado_em:isoNow() }), 'Validade renovada por mais 1 ano. Confira a data no certificado novo.')) closeModal(); return true; }
      case 'obCertExcluir': if (confirm('Excluir este certificado da lista?') && await safe(() => del('ob_certificados', id), 'Certificado excluído.')) closeModal(); return true;
      case 'obModNovo': formModelo(); return true;
      case 'obModPadrao': verPadrao(); return true;
      case 'obModEditar': formModelo({ ...modeloDe(id) }); return true;
      case 'obModSalvar': await salvarModelo(); return true;
      case 'obModExcluir': { const m = modeloDe(id); if (!m) return true;
        if (!(S.ob_modelos || []).some(x => x.id === id)){ closeModal(); return true; }
        if (confirm(m.padrao ? 'Voltar esta obrigação ao prazo padrão?' : 'Excluir esta obrigação? As baixas já registradas ficam guardadas.') && await safe(() => del('ob_modelos', id), m.padrao ? 'Prazo padrão de volta.' : 'Obrigação excluída.')) closeModal(); return true; }
    }
    return false;
  }

  /* ======================= exemplo do modo de teste ======================= */
  function demoDados(add, dh){
    const hoje = hojeISO(), E = 'DEMO';
    const C = [['11222333000181', 'PADARIA PÃO QUENTE LTDA', 'Padaria Pão Quente', 'simples', true, false, 'demo-f1', '(86) 99911-1001'],
      ['45997418000153', 'ACADEMIA CORPO EM FORMA LTDA', 'Academia Corpo em Forma', 'simples', true, true, 'demo-f2', '(86) 99911-1002'],
      ['19131243000197', 'DISTRIBUIDORA NORTE LTDA', 'Distribuidora Norte', 'presumido', true, true, 'demo-f1', '(86) 99911-1003'],
      ['33683111000107', 'CONSTRUTORA HORIZONTE LTDA', 'Construtora Horizonte', 'real', true, true, 'demo-f2', '(86) 99911-1004'],
      ['27865757000102', 'JOSÉ DA SILVA SERVIÇOS', 'José Eletricista (MEI)', 'mei', false, false, '', '(86) 99911-1005'],
      ['60746948000112', 'CLÍNICA SORRIR LTDA', 'Clínica Sorrir', 'presumido', true, true, 'demo-f1', '(86) 99911-1006']];
    C.forEach(([doc, razao, fantasia, regime, folha, retencoes, resp, telefone]) => add('ob_clientes', { id:doc, doc, razao, fantasia, regime, folha, retencoes, responsavel_id:resp, telefone, ativo:true, criado_em:dh(-60) }));
    add('ob_modelos', { id:'p_iss', nome:'ISS próprio (prefeitura)', desc:'Guia do ISS dos prestadores de serviço', per:'mensal', k:1, dia:10, aj:'prox', quem:['presumido', 'real'] });
    // baixas: os 3 meses anteriores entregues (algumas esquecidas no mês passado, algumas com atraso) e parte do que já venceu no mês atual
    const L = [], mes = hoje.slice(0, 7);
    const clis = C.map(([doc, razao, fantasia, regime, folha, retencoes, resp]) => ({ id:doc, razao, fantasia, regime, folha, retencoes, responsavel_id:resp, ativo:true }));
    const mods = [...OB_PADRAO, { id:'p_iss', nome:'ISS próprio (prefeitura)', per:'mensal', k:1, dia:10, aj:'prox', quem:['presumido', 'real'] }];
    let i = 0;
    for (const k of [3, 2, 1]) for (const o of calcular(somaMes(mes, -k), clis, mods, [])){ i++; if (k === 1 && i % 17 === 3) continue; L.push({ o, em:i % 11 === 5 ? diaMais(o.venc, 2) : diaMais(o.venc, -1) }); }
    for (const o of calcular(mes, clis, mods, [])){ if (o.venc < hoje && (i++ % 4)) L.push({ o, em:diaMais(o.venc, -1) }); }
    L.forEach(({ o, em }, k) => add('ob_entregas', { id:idEntrega(o.cli.id, o.mod.id, o.comp), cliente_id:o.cli.id, modelo_id:o.mod.id, comp:o.comp, venc:o.venc, situacao:'entregue', em, recibo:k % 3 ? '' : '25.04.' + String(1000 + k), por:o.resp, por_nome:o.resp === 'demo-f1' ? 'Joana Lima' : o.resp === 'demo-f2' ? 'Pedro Alves' : 'Administrador', registrado_em:dh(-1) }));
    // tarefas
    [['t1', 'Renovar alvará de funcionamento', '11222333000181', 'demo-f1', diaMais(hoje, 2), ''], ['t2', 'Enviar balancete mensal ao cliente', '19131243000197', 'demo-f1', diaMais(hoje, -1), 'mensal'],
     ['t3', 'Pedir extratos bancários', '33683111000107', 'demo-f2', diaMais(hoje, 5), 'mensal'], ['t4', 'Parcelamento do Simples: emitir parcela', '45997418000153', 'demo-f2', diaMais(hoje, 9), 'mensal'],
     ['t5', 'Certidão negativa para licitação', '33683111000107', '', diaMais(hoje, -6), '']].forEach(([id, titulo, cliente_id, responsavel_id, venc, repetir], k) =>
      add('ob_tarefas', { id, titulo, cliente_id, responsavel_id, venc, repetir, criado_em:dh(-10), ...(k === 4 ? { feita_em:diaMais(hoje, -6) } : {}) }));
    // certificados
    [['k1', '11222333000181', 'A1', diaMais(hoje, 12), 'Serasa'], ['k2', '45997418000153', 'A1', diaMais(hoje, 140), 'Certisign'], ['k3', '19131243000197', 'A3', diaMais(hoje, -4), 'Valid'],
     ['k4', '33683111000107', 'A1', diaMais(hoje, 25), 'Soluti'], ['k5', '60746948000112', 'A1', diaMais(hoje, 300), 'Serasa']].forEach(([id, cliente_id, tipo, valido_ate, certificadora]) =>
      add('ob_certificados', { id, cliente_id, doc:cliente_id, tipo, valido_ate, certificadora }));
    add('ob_certificados', { id:'k6', titular:'Maria Souza (sócia da Clínica Sorrir)', tipo:'e-CPF A3', doc:'52998224725', valido_ate:diaMais(hoje, 20), telefone:'(86) 99911-1006' });
  }

  return {
    id:'obrigacoes', nome:'Obrigações',
    cols:['ob_clientes', 'ob_entregas', 'ob_tarefas', 'ob_certificados', 'ob_modelos'],
    // [chave, rótulo, funcionário vê?]
    abas:[['ob_obrigacoes', 'Obrigações', true], ['ob_tarefas_v', 'Tarefas', true], ['ob_certificados', 'Certificados', true], ['ob_clientes_v', 'Clientes', true]],
    // escritório não vende produtos: fica Início, as abas do módulo, Relatórios e Empresa
    esconder:['nfe', 'clientes', 'venda', 'notas', 'compras', 'produtos', 'caixa', 'financeiro'],
    views:{ ob_obrigacoes:pg(vObrigacoes), ob_tarefas_v:pg(vTarefas), ob_certificados:pg(vCertificados), ob_clientes_v:pg(vClientes), relatorios:pg(vRelatorios) },
    icones:{ ob_obrigacoes:'<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M8 15l2 2 4-4"/>',
      ob_tarefas_v:'<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/>',
      ob_certificados:'<circle cx="12" cy="9" r="6"/><path d="M8.5 13.5L7 22l5-3 5 3-1.5-8.5"/>',
      ob_clientes_v:'<path d="M3 21h18M5 21V7l7-4 7 4v14"/><path d="M9 21v-6h6v6"/>' },
    // funcionário: dá baixa, cuida de tarefas, cadastra cliente e certificado; obrigações próprias e excluir: gerente/dono
    perm:{ obCliExcluir:'empresa', obCertExcluir:'empresa', obModNovo:'empresa', obModEditar:'empresa', obModSalvar:'empresa', obModExcluir:'empresa', obModPadrao:'empresa' },
    acoes, inicioHtml:pg(inicioHtml), empresaHtml, demoDados,
    equipeTextos:() => ({ titulo:'Equipe do escritório', um:'funcionário', Um:'Funcionário', varios:'funcionários', renomear:true,
      texto:'Cada funcionário entra com o nome e a senha dele (sem e-mail), vê as obrigações e tarefas do escritório (já filtradas pelas que são dele), dá baixa com o comprovante e cuida dos certificados. Ele não vê os dados da empresa.' }),
    _teste:{ OB_PADRAO, calcular, vencimentosNoMes, aplica, ajusta, ultimoUtil, nUtil, somaMes, certSit, tarSit, idEntrega } // usado pelos testes automáticos
  };
});
