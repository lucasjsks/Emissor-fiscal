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
    return [...OB_PADRAO.map(o => mapa[o.id] ? { ...o, ...mapa[o.id], padrao:true, id:o.id } : { ...o, padrao:true }), ...prop.filter(m => !String(m.id).startsWith('_') && !OB_PADRAO.some(o => o.id === m.id))];
  };
  const modeloDe = id => modelos().find(m => m.id === id);
  // como a obrigação recebe baixa (pedido do Lucas, 15/12/2026): 'clique' ou 'recibo' (só anexando o recibo de transmissão)
  // padrão do escritório em ob_modelos/_cfg {baixa_padrao}; cada obrigação pode ter o seu em m.baixa ('' = segue o padrão)
  const cfgOb = () => (S.ob_modelos || []).find(m => m.id === '_cfg') || {};
  const modoBaixa = (m, cfg = cfgOb()) => (m && (m.baixa === 'recibo' || m.baixa === 'clique')) ? m.baixa : cfg.baixa_padrao === 'recibo' ? 'recibo' : 'clique';
  const exigeRecibo = m => modoBaixa(m) === 'recibo';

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
  // FUNCIONÁRIO SÓ VÊ O QUE É DELE (pedido do Lucas, 15/12/2026): clientes em que ele é o responsável, as tarefas dele,
  // os certificados desses clientes (ou que ele cadastrou) e só o nome dele nas listas de responsáveis.
  const meuCli = c => !souFunc() || (c && c.responsavel_id === eu());
  const clientes = () => (S.ob_clientes || []).filter(meuCli).slice().sort((a, b) => nomeCli(a).localeCompare(nomeCli(b)));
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
  const equipe = () => souFunc() ? [{ id:eu(), nome:quemSouF() }] : [{ id:'', nome:'Sem responsável' }, ...((emp() || {}).funcionarios || []).map(f => ({ id:f.user_id, nome:f.nome || 'Funcionário' })), ...(eu() && !souFunc() ? [{ id:eu(), nome:'Eu (administrador)' }] : [])];
  const quemSouF = () => (((emp() || {}).funcionarios || []).find(f => f.user_id === eu()) || {}).nome || 'Eu';
  const nomeResp = id => !id ? 'Sem responsável' : (equipe().find(x => x.id === id) || {}).nome || 'Administrador';

  /* ---------------- certificados ---------------- */
  const meuCert = k => !souFunc() || k.criado_por === eu() || (k.cliente_id && meuCli(cliDe(k.cliente_id)));
  const certificados = () => (S.ob_certificados || []).filter(meuCert).slice().sort((a, b) => String(a.valido_ate || '9').localeCompare(String(b.valido_ate || '9')));
  function certSit(c){
    if (!c.valido_ate) return { k:'sem', txt:'sem data de vencimento', cls:'' };
    const d = dias(hojeISO(), c.valido_ate);
    if (d < 0) return { k:'vencido', txt:`vencido há ${-d} dia${d === -1 ? '' : 's'}`, cls:'b', d };
    if (d <= 30) return { k:'vencendo', txt:d === 0 ? 'vence hoje' : `vence em ${d} dia${d === 1 ? '' : 's'}`, cls:'w', d };
    return { k:'ok', txt:'válido até ' + dataBR(c.valido_ate), cls:'g', d };
  }
  const titularCert = c => c.titular || nomeCli(cliDe(c.cliente_id)) || 'Certificado';

  /* ---------------- tarefas ---------------- */
  const tarefas = () => (S.ob_tarefas || []).filter(t => !souFunc() || t.responsavel_id === eu()).slice().sort((a, b) => String(a.venc || '9').localeCompare(String(b.venc || '9')));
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
    const resp = souFunc() ? eu() : (S.obResp ?? ''), q = (S.obBusca || '').trim().toLowerCase();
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
        ${souFunc() ? '' : `<select id="obResp" style="flex:1;min-width:170px"><option value="" ${resp === '' ? 'selected' : ''}>Todos os responsáveis</option>${EQ.filter(x => x.id).map(x => `<option value="${esc(x.id)}" ${resp === x.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}<option value="-" ${resp === '-' ? 'selected' : ''}>Sem responsável</option></select>`}</div>
        ${q ? '<p class="small" style="margin:6px 0 0">Buscando no mês todo.</p>' : `<div class="seg" style="margin-top:8px;flex-wrap:wrap">${F.map(([k, l, fn]) => `<button data-act="obFiltro" data-f="${k}" class="${f === k ? 'on' : ''}">${l} (${base.filter(fn).length})</button>`).join('')}</div>`}</div>
      <div class="card">${lista.length ? `<div class="ob-lista">${listaAgrupada(lista.slice(0, lim))}</div>
        ${lista.length > lim ? `<div class="actions"><button class="btn" data-act="obMais">Mostrar mais (${lista.length - lim})</button></div>` : ''}`
        : `<p class="empty">${base.length ? (f === 'pend' ? 'Tudo entregue neste mês. 🎉' : 'Nada neste filtro.') : 'Nenhuma obrigação neste mês.'}</p>`}
        <p class="small" style="margin:10px 0 0">Prazos calculados pelo regime de cada cliente. Fim de semana já está considerado; <b>feriados não</b> — confira quando o vencimento cair perto de um feriado.</p></div>`;
  }
  const dadosOb = o => `data-c="${esc(o.cli.id)}" data-m="${esc(o.mod.id)}" data-p="${esc(o.comp)}" data-v="${esc(o.venc)}"`;
  // linha da obrigação em colunas alinhadas (pedido do Lucas, 15/12/2026: lista mais organizada)
  // semData: dentro de um grupo por data (aba Obrigações) a data não se repete em cada linha
  function botaoOb(o){
    if (o.entrega) return `<span class="ob-feito">${o.entrega.situacao === 'dispensada' ? 'Sem movimento' : '✓ ' + dataBR(o.entrega.em).slice(0, 5)}${o.entrega.anexo ? ' 📎' : ''}</span>`;
    return exigeRecibo(o.mod) ? `<button class="ob-bt rec" data-act="obAnexarRec" ${dadosOb(o)} title="Esta obrigação só recebe baixa com o recibo de transmissão">📎 <span class="lng">Anexar recibo</span><span class="cur">Recibo</span></button>`
      : `<button class="ob-bt ok" data-act="obClique" ${dadosOb(o)} title="Dar baixa agora">✓ Entregue</button>`;
  }
  function linhaOb(o, semData){
    return `<div class="ob-row ${semData ? '' : 'cd'} ${clsLinha(o.sit)}" data-act="obVer" ${dadosOb(o)}>
      ${semData ? '' : `<div class="ob-c-dt"><b>${o.venc.slice(8, 10)}/${o.venc.slice(5, 7)}</b></div>`}
      <div class="ob-c-ob"><b>${esc(o.mod.nome)}</b><small>${esc(compNome(o.comp))}</small></div>
      <div class="ob-c-cli">${esc(nomeCli(o.cli))}</div>
      <div class="ob-c-resp" title="${esc(nomeResp(o.resp))}"><i>${esc(o.resp ? iniciais(nomeResp(o.resp)) : '—')}</i><span>${esc(o.resp ? nomeResp(o.resp) : 'Sem responsável')}</span></div>
      <div class="ob-c-sit">${tagSit(o.sit, o.venc)}</div>
      <div class="ob-c-ac">${botaoOb(o)}</div></div>`;
  }
  // lista agrupada: Atrasadas primeiro, depois um grupo por dia de vencimento
  function listaAgrupada(L){
    const hoje = hojeISO(), G = new Map();
    for (const o of L){
      const k = o.sit === 'atrasada' ? 'atr' : o.venc;
      if (!G.has(k)) G.set(k, []); G.get(k).push(o);
    }
    const SEM = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
    const titulo = k => { if (k === 'atr') return ['Atrasadas', 'b'];
      const d = dias(hoje, k), [y, m, dd] = k.split('-').map(Number), sem = SEM[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()];
      return [`${dd < 10 ? '0' + dd : dd}/${m < 10 ? '0' + m : m} · ${sem}${d === 0 ? ' · hoje' : d === 1 ? ' · amanhã' : ''}`, d === 0 ? 'w' : d < 0 ? 'p' : ''];
    };
    const chaves = [...G.keys()].sort((a, b) => a === 'atr' ? -1 : b === 'atr' ? 1 : a.localeCompare(b));
    return `<div class="ob-cab"><span>Obrigação</span><span>Cliente</span><span>Responsável</span><span>Situação</span><span></span></div>` + chaves.map(k => { const [t, c] = titulo(k), it = G.get(k);
      return `<div class="ob-grupo ${c}"><span>${t}</span><small>${it.length}</small></div>${it.map(o => linhaOb(o, true)).join('')}`; }).join('');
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
      : `${exigeRecibo(m) ? `<div class="msg info" style="margin:10px 0">📎 Esta obrigação só recebe baixa com o <b>recibo de transmissão</b> anexado.${souFunc() ? ' Se não houver o que transmitir, fale com o gerente.' : ''}</div>` : ''}
        <div class="actions" style="justify-content:flex-start;flex-wrap:wrap"><button class="btn pri" data-act="obEntregar" ${dadosObDe(c, m, comp, venc)}>${exigeRecibo(m) ? '📎 Anexar recibo e dar baixa' : 'Marcar como entregue'}</button>${exigeRecibo(m) && souFunc() ? '' : `<button class="btn" data-act="obDispensar" ${dadosObDe(c, m, comp, venc)}>Sem movimento / não se aplica</button>`}${fone(c.telefone) ? `<a class="btn" target="_blank" rel="noopener" href="https://wa.me/${fone(c.telefone)}?text=${encodeURIComponent(`Olá! Precisamos dos documentos para a ${m.nome} de ${compNome(comp)}, que vence em ${dataBR(venc)}. Pode nos enviar?`)}">Pedir documentos no WhatsApp</a>` : ''}</div>`}`);
  }
  const dadosObDe = (c, m, comp, venc) => `data-c="${esc(c.id)}" data-m="${esc(m.id)}" data-p="${esc(comp)}" data-v="${esc(venc)}"`;
  function formEntrega(t, dispensar){
    const c = cliDe(t.dataset.c), m = modeloDe(t.dataset.m); if (!c || !m) return;
    if (dispensar && exigeRecibo(m) && souFunc()) return toast('Esta obrigação só recebe baixa com o recibo. Fale com o gerente se não houver o que transmitir.');
    const rec = !dispensar && exigeRecibo(m);
    S.obEnt = { c:c.id, m:m.id, comp:t.dataset.p, venc:t.dataset.v, dispensar, arquivo:null, rec };
    openModal(`${mhead(dispensar ? 'Sem movimento' : rec ? 'Anexar recibo e dar baixa' : 'Dar baixa na obrigação')}
      <p><b>${esc(m.nome)}</b> · ${esc(nomeCli(c))} · ${esc(compNome(t.dataset.p))}</p>
      <div class="row">${fld('obEntData', dispensar ? 'Data' : 'Entregue em', hojeISO(), 'type="date"')}${dispensar ? '' : fld('obEntRecibo', 'Nº do recibo / protocolo (opcional)', '', 'placeholder="ex.: número do recibo da Receita"')}</div>
      <div class="row">${fld('obEntObs', 'Observação (opcional)', '', dispensar ? 'placeholder="ex.: sem faturamento no mês"' : '')}</div>
      ${dispensar ? '' : `<div><label for="obEntArq">${rec ? '<b>Recibo de transmissão *</b> (PDF, XML ou imagem, até 3 MB)' : 'Comprovante (opcional, até 3 MB)'}</label><input id="obEntArq" type="file" accept=".pdf,.png,.jpg,.jpeg,.xml,.txt,.rec"><p class="small" id="obEntArqNome" style="margin:4px 0 0"></p></div>`}
      <div id="errM"></div>
      <div class="actions"><button class="btn pri" data-act="obSalvarEnt">${dispensar ? 'Marcar sem movimento' : 'Dar baixa'}</button></div>`);
  }
  async function salvarEntrega(btn){
    const x = S.obEnt; if (!x) return;
    const em = val('obEntData') || hojeISO(), arq = x.dispensar ? null : (($('#obEntArq') || {}).files || [])[0];
    if (x.rec && !arq) return $('#errM').innerHTML = '<div class="msg err">Anexe o recibo de transmissão: esta obrigação só recebe baixa com o recibo.</div>';
    if (arq && arq.size > 3 * 1024 * 1024) return $('#errM').innerHTML = '<div class="msg err">O comprovante passa de 3 MB. Diminua o arquivo e tente de novo.</div>';
    const id = idEntrega(x.c, x.m, x.comp);
    const e = { id, cliente_id:x.c, modelo_id:x.m, comp:x.comp, venc:x.venc, situacao:x.dispensar ? 'dispensada' : 'entregue', em, recibo:x.dispensar ? '' : val('obEntRecibo'), obs:val('obEntObs'),
      via:x.dispensar ? 'dispensa' : arq ? 'recibo' : 'clique', por:eu(), por_nome:quemSou(), registrado_em:isoNow() };
    if (btn) btn.disabled = true;
    if (arq && !e.recibo){ try { e.recibo = identificarRecibo(await textoDoArquivo(arq), arq.name, []).recibo || ''; } catch(_){} }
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
  async function verAnexo(id, tarefa){
    const e = (tarefa ? S.ob_tarefas : S.ob_entregas || []).find(x => x.id === id); if (!e || !e.anexo) return;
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

  /* ======================= BAIXA PELO RECIBO (pedido do Lucas, 15/12/2026) =======================
     O funcionário envia os recibos de transmissão (PDF, XML, TXT ou imagem); o sistema lê o texto e o nome do arquivo,
     acha o CNPJ/CPF do cliente, a obrigação e a competência e dá a baixa sozinho quando só sobra uma obrigação em aberto.
     Quando fica em dúvida, mostra as opções para o funcionário escolher. */
  const quemSou = () => nomeResp(eu()) === 'Administrador' ? 'Administrador' : nomeResp(eu());
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // palavras que aparecem nos recibos de cada obrigação: [texto, peso] (* no fim = começo de palavra)
  const CHAVES = {
    das:[['PGDAS-D', 3], ['PGDASD', 3], ['PGDAS', 3], ['DOCUMENTO DE ARRECADACAO DO SIMPLES', 2], ['DAS', 1]],
    das_mei:[['PGMEI', 3], ['DAS-MEI', 3], ['DAS MEI', 3], ['DASMEI', 3], ['MICROEMPREENDEDOR', 2]],
    esocial:[['ESOCIAL', 3], ['E-SOCIAL', 3]],
    fgts:[['FGTS DIGITAL', 3], ['GFD', 2], ['FGTS', 2]],
    reinf:[['EFD-REINF', 3], ['REINF', 3]],
    dctfweb:[['DCTFWEB', 3], ['DCTF WEB', 3], ['DCTF', 2]],
    inss:[['DARF PREVIDENCIARIO', 3], ['PREVIDENCIARI*', 2]],
    piscofins:[['PIS/COFINS', 3], ['PIS E COFINS', 3], ['PIS/PASEP', 2], ['COFINS', 2]],
    efdcontrib:[['EFD-CONTRIBUICOES', 3], ['EFD CONTRIBUICOES', 3], ['EFDCONTRIB*', 3]],
    irpjcsll:[['IRPJ', 2], ['CSLL', 2]],
    defis:[['DEFIS', 3]],
    dasn:[['DASN-SIMEI', 3], ['DASN', 3]],
    ecd:[['ECD', 3], ['ESCRITURACAO CONTABIL DIGITAL', 3]],
    ecf:[['ECF', 3], ['ESCRITURACAO CONTABIL FISCAL', 3]]
  };
  function chavesDe(m){
    if (CHAVES[m.id]) return CHAVES[m.id];
    const prop = String(m.chave || '').split(/[,;]/).map(x => norm(x).trim()).filter(x => x.length >= 2);
    if (prop.length) return prop.map(k => [k, 3]);
    const p = norm(m.nome).split(/[^A-Z0-9-]+/).filter(x => x.length >= 3 && !['DAS', 'DOS', 'PARA', 'COM', 'PROPRIO', 'PROPRIA'].includes(x));
    return p.length ? [[norm(m.nome).trim(), 3], [p[0], 2]] : [];
  }
  const PARADAS = ['PARA', 'COMO', 'COM', 'DOS', 'DAS', 'NOS', 'NAS', 'MENSAL', 'CLIENTE', 'FAZER', 'ENVIAR', 'PEDIR', 'EMITIR'];
  // tarefa: palavras do campo "palavras do recibo" (peso 3) ou pelo menos 2 palavras do título no recibo (peso 2)
  function pesoTarefa(m, T){
    const ch = String(m.chave || '').split(/[,;]/).map(x => norm(x).trim()).filter(x => x.length >= 2);
    if (ch.some(k => new RegExp('(^|[^A-Z0-9])' + escRe(k) + '([^A-Z0-9]|$)').test(T))) return 3;
    const pal = [...new Set(norm(m.nome).split(/[^A-Z0-9]+/).filter(x => x.length >= 4 && !PARADAS.includes(x)))];
    const hits = pal.filter(w => new RegExp('(^|[^A-Z0-9])' + escRe(w) + '([^A-Z0-9]|$)').test(T)).length;
    return hits >= Math.min(2, pal.length) && hits > 0 ? 2 : 0;
  }
  /* MODELO DO RECIBO (pedido do Lucas, 15/12/2026): o administrador envia um recibo de exemplo de cada obrigação;
     o sistema guarda as palavras fixas do documento (títulos, rótulos), sem números, datas e nomes dos clientes,
     em m.modelo {nome, palavras, em, por}. Recibo novo é dessa obrigação quando tem pelo menos metade dessas palavras. */
  const PARADAS_MOD = new Set(['PARA', 'COMO', 'ESTE', 'ESTA', 'ESSE', 'ESSA', 'PELO', 'PELA', 'PELOS', 'PELAS', 'SOBRE', 'ENTRE', 'MAIS', 'MENOS', 'COMPLETO', 'TOTAL', 'PAGINA', 'PAGE', 'HTTP', 'HTTPS', 'WWW']);
  function palavrasModelo(texto, nomeArq, nomesCli = []){
    const bruto = String(texto || '') + ' ' + String(nomeArq || '').replace(/\.[a-z0-9]+$/i, '').replace(/[_\-.]+/g, ' ');
    const T = norm(bruto), fora = new Set(nomesCli.flatMap(n => norm(n).split(/[^A-Z0-9]+/)));
    const siglas = (bruto.match(/\b[A-Z]{3}\b/g) || []).map(norm);
    const L = [...T.split(/[^A-Z]+/).filter(w => w.length >= 4), ...siglas].filter(w => !PARADAS_MOD.has(w) && !fora.has(w));
    return [...new Set(L)].slice(0, 60);
  }
  function pesoModelo(md, T){
    const tok = new Set(T.split(/[^A-Z0-9]+/)), p = md.palavras || [];
    const sc = p.filter(w => tok.has(w)).length / p.length;
    return sc >= 0.5 ? 4 + sc : 0;
  }
  const temModelo = m => !!(m && m.modelo && (m.modelo.palavras || []).length >= 5);
  const pesoOb = (m, T) => m.tarefa ? pesoTarefa(m, T) : temModelo(m) ? pesoModelo(m.modelo, T) : Math.max(0, ...chavesDe(m).map(([k, w]) => new RegExp('(^|[^A-Z0-9])' + escRe(k.replace(/\*$/, '')) + (k.endsWith('*') ? '' : '([^A-Z0-9]|$)')).test(T) ? w : 0));
  // competências escritas no recibo: '2026-11', '2026-T4' ou '2025' (ano-calendário)
  function compsDe(T){
    const c = new Set(); let r;
    const R1 = /(?:^|[^\d\/])(0[1-9]|1[0-2])\s?\/\s?(20\d{2})(?![\d\/])/g; while ((r = R1.exec(T))) c.add(r[2] + '-' + r[1]);
    const R2 = /(?:^|[^\d])(20\d{2})(0[1-9]|1[0-2])(?!\d)/g; while ((r = R2.exec(T))) c.add(r[1] + '-' + r[2]);
    const R3 = /(?:^|[^\d])(0[1-9]|1[0-2])[-_.](20\d{2})(?!\d)/g; while ((r = R3.exec(T))) c.add(r[2] + '-' + r[1]);
    const R4 = /([1-4])\s*[ºO°]?\s*TRIMESTRE\D{0,8}(20\d{2})/g; while ((r = R4.exec(T))) c.add(r[2] + '-T' + r[1]);
    const R6 = /(?:^|[^\d-])(20\d{2})-(0[1-9]|1[0-2])(?![\d-])/g; while ((r = R6.exec(T))) c.add(r[1] + '-' + r[2]);
    const R5 = /ANO[- ]?CALENDARIO\D{0,6}(20\d{2})/g; while ((r = R5.exec(T))) c.add(r[1]);
    return c;
  }
  function numeroRecibo(T, docs){
    const R = [/N[UO]MERO\s+DO\s+RECIBO\D{0,20}(\d[\d.\-\/ ]{5,}\d)/, /RECIBO\s+(?:DE\s+ENTREGA\s+)?N[º°O.]*\s*:?\s*(\d[\d.\-\/]{5,}\d)/, /N[º°O.]*\s*(?:DO\s+)?RECIBO\D{0,20}(\d[\d.\-\/]{5,}\d)/, /PROTOCOLO\D{0,20}(\d[\d.\-\/]{5,}\d)/];
    for (const re of R){ const m = T.match(re); if (m){ const n = m[1].trim(); if (!docs.some(d => d && dig(n) === d)) return n; } }
    return '';
  }
  // pend: [{ cli:{id, doc}, mod, comp, venc }] (obrigações em aberto) → { cands, certo, recibo, cliOk, obOk, compOk, outros }
  function identificarRecibo(texto, nome, pend){
    const bruto = String(texto || '') + '\n' + String(nome || '').replace(/[_]+/g, ' ');
    const T = norm(bruto), D = bruto.replace(/(\d)[.\-\/](?=\d)/g, '$1');
    const temDoc = d => { d = dig(d); if (!d) return false;
      if (d.length === 14) return D.includes(d) || new RegExp('(^|\\D)' + d.slice(0, 8) + '(\\D|$)').test(D);
      return new RegExp('(^|\\D)' + d + '(\\D|$)').test(D); };
    const docsCli = [...new Set(pend.map(o => dig(o.cli.doc)))];
    const achados = docsCli.filter(temDoc);
    // CNPJs escritos no recibo que não são de nenhum cliente em aberto (para avisar)
    const outros = [...new Set((bruto.match(/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/g) || []).map(dig))].filter(d => !docsCli.includes(d));
    let cands = pend.filter(o => achados.includes(dig(o.cli.doc)));
    const cliOk = cands.length > 0;
    // tarefa sem cliente: só pelas palavras
    if (!cliOk){
      const semCli = pend.filter(o => o.tarefa && !dig(o.cli.doc) && pesoOb(o.mod, T) >= 2);
      return { cands:semCli, certo:semCli.length === 1, recibo:numeroRecibo(T, outros), cliOk:false, obOk:semCli.length > 0, compOk:false, outros };
    }
    let obOk = false, compOk = false, cs = new Set();
    if (cliOk){
      const pesos = new Map(cands.map(o => [o.mod.id, pesoOb(o.mod, T)])), max = Math.max(0, ...pesos.values());
      if (max > 0){ cands = cands.filter(o => pesos.get(o.mod.id) === max); obOk = true; }
      cs = compsDe(T);
      if (cs.size){ const f = cands.filter(o => !o.tarefa && cs.has(o.comp)); if (f.length){ cands = f; compOk = true; } }
    }
    const docs = achados.concat(outros);
    return { cands, certo:cliOk && obOk && cands.length === 1, recibo:numeroRecibo(T, docs), cliOk, obOk, compOk, outros, comps:[...cs] };
  }
  // obrigações em aberto que podem receber um recibo: vencimentos de 3 meses atrás até o mês que vem
  function pendentes(){
    const mes = hojeISO().slice(0, 7), vistos = new Set(), L = [];
    for (let k = -3; k <= 1; k++) for (const o of obrigacoesDoMes(somaMes(mes, k))){ // obrigacoesDoMes já usa só os clientes do funcionário
      const id = idEntrega(o.cli.id, o.mod.id, o.comp);
      if (o.entrega || vistos.has(id) || (S.obRecFeitos || []).includes(id)) continue;
      vistos.add(id); L.push(o);
    }
    for (const t of tarefas()) if (!t.feita_em && !(S.obRecFeitos || []).includes('T' + t.id)){
      const c = cliDe(t.cliente_id) || { id:'', doc:'' };
      L.push({ tarefa:t, cli:c, mod:{ id:'t_' + t.id, nome:t.titulo || 'Tarefa', chave:t.chave || '', tarefa:true }, comp:'', venc:t.venc || '', resp:t.responsavel_id || '' });
    }
    return L.sort((a, b) => String(a.venc || '9').localeCompare(String(b.venc || '9')));
  }
  const rotuloOb = o => o.tarefa ? `Tarefa: ${o.tarefa.titulo}${o.cli.id ? ' · ' + nomeCli(o.cli) : ''}${o.venc ? ' (prazo ' + dataBR(o.venc) + ')' : ''}` : `${o.mod.nome} · ${nomeCli(o.cli)} · ${compNome(o.comp)} (vence ${dataBR(o.venc)})`;
  const chaveOb = o => o.tarefa ? 'T|' + o.tarefa.id : [o.cli.id, o.mod.id, o.comp].join('|');
  const obDaChave = k => { const [c, m, comp] = String(k).split('|'); return pendentes().find(o => c === 'T' ? o.tarefa && o.tarefa.id === m : !o.tarefa && o.cli.id === c && o.mod.id === m && o.comp === comp); };

  // texto do arquivo: XML/TXT direto; PDF pelo pdf.js (carregado do jsDelivr só quando precisa); imagem: só o nome do arquivo
  let PDFJS = null;
  async function carregarPdfJs(){
    if (PDFJS) return PDFJS;
    const base = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.2.108/build/';
    const m = await import(base + 'pdf.min.mjs'); m.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
    return (PDFJS = m);
  }
  async function textoDoArquivo(f){
    const n = String(f.name || '').toLowerCase();
    try {
      if (/\.(xml|txt|rec|csv|html?)$/.test(n) || /^text\//.test(f.type || '')) return (await f.text()).slice(0, 300000);
      if (/\.pdf$/.test(n) || f.type === 'application/pdf'){
        const pdf = await carregarPdfJs(), doc = await pdf.getDocument({ data:new Uint8Array(await f.arrayBuffer()) }).promise;
        let t = '';
        for (let i = 1; i <= Math.min(doc.numPages, 4); i++){ const c = await (await doc.getPage(i)).getTextContent(); t += c.items.map(x => x.str + (x.hasEOL ? '\n' : ' ')).join('') + '\n'; }
        return t;
      }
    } catch(_){}
    return '';
  }
  // grava a baixa com o recibo anexado (usada pela área de recibos e pelo botão "Anexar recibo")
  async function baixarComRecibo(o, arq, extra = {}){
    if (arq.size > 3 * 1024 * 1024) throw new Error('o arquivo passa de 3 MB');
    const id = idEntrega(o.cli.id, o.mod.id, o.comp);
    if (entregaDe(o.cli.id, o.mod.id, o.comp)) throw new Error('esta obrigação já tinha baixa');
    const e = { id, cliente_id:o.cli.id, modelo_id:o.mod.id, comp:o.comp, venc:o.venc, situacao:'entregue', em:hojeISO(), recibo:extra.recibo || '', obs:extra.obs || '',
      via:extra.via || 'recibo', por:eu(), por_nome:quemSou(), registrado_em:isoNow() };
    if (S.demo) e.anexo = { nome:arq.name, tamanho:arq.size, demo:true };
    else { const r = await api('protocolo', { acao:'anexar', empresa_id:S.empId, protocolo_id:'ob-' + id, nome:arq.name, tipo:arq.type || 'application/octet-stream', conteudo:await b64(arq) });
      e.anexo = { nome:arq.name, tamanho:arq.size, caminho:r.caminho }; }
    try { await put('ob_entregas', e); }
    catch(err){ if (e.anexo.caminho){ try { await api('protocolo', { acao:'remover', empresa_id:S.empId, caminho:e.anexo.caminho }); } catch(_){} } throw err; }
    S.obRecFeitos = [...(S.obRecFeitos || []), id];
    return e;
  }
  // conclui a tarefa com o recibo anexado
  async function baixarTarefa(o, arq, extra = {}){
    const t = (S.ob_tarefas || []).find(x => x.id === o.tarefa.id);
    if (!t || t.feita_em) throw new Error('esta tarefa já estava concluída');
    if (arq.size > 3 * 1024 * 1024) throw new Error('o arquivo passa de 3 MB');
    let anexo;
    if (S.demo) anexo = { nome:arq.name, tamanho:arq.size, demo:true };
    else { const r = await api('protocolo', { acao:'anexar', empresa_id:S.empId, protocolo_id:'obt-' + t.id, nome:arq.name, tipo:arq.type || 'application/octet-stream', conteudo:await b64(arq) });
      anexo = { nome:arq.name, tamanho:arq.size, caminho:r.caminho }; }
    await gravarConclusao(t, { anexo, recibo:extra.recibo || '', via:'recibo' });
    S.obRecFeitos = [...(S.obRecFeitos || []), 'T' + t.id];
    return { id:'T' + t.id, tarefa_id:t.id };
  }
  const baixarItem = (o, arq, extra) => o.tarefa ? baixarTarefa(o, arq, extra) : baixarComRecibo(o, arq, extra);
  const ACEITA = '.pdf,.xml,.txt,.rec,.png,.jpg,.jpeg';
  // botão "📎 Anexar recibo" de uma obrigação: escolhe o arquivo e já dá a baixa
  function anexarRecibo(t){
    const c = cliDe(t.dataset.c), m = modeloDe(t.dataset.m); if (!c || !m) return;
    const o = { cli:c, mod:m, comp:t.dataset.p, venc:t.dataset.v };
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = ACEITA;
    inp.onchange = async () => {
      const arq = (inp.files || [])[0]; if (!arq) return;
      const r = identificarRecibo(await textoDoArquivo(arq), arq.name, [o]);
      const erro = problemaRecibo(r, o);
      // funcionário, em obrigação "só com recibo": o sistema precisa reconhecer o documento (não há baixa manual)
      if (erro && souFunc() && exigeRecibo(m)) return recusarRecibo(erro, m, c);
      if (erro && !confirm(erro + '\n\nDar baixa mesmo assim?')) return;
      try { await baixarComRecibo(o, arq, { recibo:r.recibo }); closeModal(); toast(`Baixa dada: ${m.nome} · ${nomeCli(c)}.`); render(); }
      catch(err){ toast('Não foi possível dar a baixa: ' + err.message); }
    };
    inp.click();
  }
  // o que não bate entre o recibo e a obrigação (null = tudo certo)
  function problemaRecibo(r, o){
    if (!r.cliOk) return r.outros.length ? `O recibo é de outro CNPJ (${r.outros.map(fmtDoc).join(', ')}), não de ${nomeCli(o.cli)}.` : `Não encontrei o CNPJ/CPF de ${nomeCli(o.cli)} no recibo.`;
    if (!r.obOk) return temModelo(o.mod) ? `Este documento não confere com o modelo de recibo de ${o.mod.nome} cadastrado pelo escritório.` : `Não reconheci este documento como recibo de ${o.mod.nome}.`;
    if (r.comps.length && !r.comps.includes(o.comp)) return `O recibo é de outra competência (${r.comps.map(compNome).join(', ')}), e a obrigação é de ${compNome(o.comp)}.`;
    return null;
  }
  function recusarRecibo(erro, m, c){
    openModal(`${mhead('Recibo não aceito')}<div class="msg err" style="margin:6px 0 10px">${esc(erro)}</div>
      <p class="small"><b>${esc(m.nome)}</b> só recebe baixa quando o sistema reconhece o recibo de transmissão${c ? ' de <b>' + esc(nomeCli(c)) + '</b>' : ''}. Confira se escolheu o arquivo certo (o PDF original do recibo). Se estiver certo, fale com o administrador do escritório.</p>
      <div class="actions"><button class="btn pri" data-act="fecharModal">Entendi</button></div>`);
  }
  // baixa com um clique (obrigação no modo "clique")
  async function baixaClique(t){
    const c = cliDe(t.dataset.c), m = modeloDe(t.dataset.m); if (!c || !m) return;
    if (exigeRecibo(m)) return anexarRecibo(t);
    const id = idEntrega(c.id, m.id, t.dataset.p);
    await safe(() => put('ob_entregas', { id, cliente_id:c.id, modelo_id:m.id, comp:t.dataset.p, venc:t.dataset.v, situacao:'entregue', em:hojeISO(), recibo:'', obs:'', via:'clique', por:eu(), por_nome:quemSou(), registrado_em:isoNow() }), `Baixa dada: ${m.nome} · ${nomeCli(c)}.`);
  }

  // processa os arquivos enviados na área de recibos
  async function processarRecibos(files){
    const L = [...files]; if (!L.length) return;
    S.obRecLote = S.obRecLote || [];
    for (const arq of L){
      const it = { id:uid(), arq, nome:arq.name, st:'lendo' }; S.obRecLote.unshift(it); render();
      if (arq.size > 3 * 1024 * 1024){ it.st = 'erro'; it.msg = 'O arquivo passa de 3 MB.'; render(); continue; }
      const pend = pendentes(), r = identificarRecibo(await textoDoArquivo(arq), arq.name, pend);
      it.recibo = r.recibo;
      if (r.certo){
        const o = r.cands[0];
        try { const e = await baixarItem(o, arq, { recibo:r.recibo, via:'area' }); it.st = 'ok'; it.eid = e.id; it.tid = e.tarefa_id || null; it.desc = rotuloOb(o); }
        catch(err){ it.st = 'erro'; it.msg = 'Não foi possível dar a baixa: ' + err.message; }
      } else {
        it.st = 'escolher';
        const pode = o => !(souFunc() && !o.tarefa && exigeRecibo(o.mod)); // só recibo reconhecido: sem escolha manual
        it.opcoes = (r.cands.length ? r.cands : pend).filter(pode).map(chaveOb);
        if (!it.opcoes.length) it.opcoes = pend.filter(pode).map(chaveOb);
        it.msg = !r.cliOk && r.cands.length ? 'Reconheci o recibo, mas há mais de uma tarefa parecida.' : !r.cliOk ? (r.outros.length ? `O CNPJ do recibo (${r.outros.map(fmtDoc).join(', ')}) não é de nenhum cliente com obrigação em aberto.` : 'Não achei o CNPJ/CPF de nenhum cliente no recibo.')
          : !r.obOk ? 'Achei o cliente, mas não reconheci qual obrigação é.' : r.cands.length > 1 ? 'Achei o cliente e a obrigação, mas há mais de uma competência em aberto.' : 'Não achei a obrigação em aberto para este recibo.';
        it.sel = r.cands.length === 1 && it.opcoes.includes(chaveOb(r.cands[0])) ? chaveOb(r.cands[0]) : '';
        if (souFunc() && r.cands.some(o => !o.tarefa && exigeRecibo(o.mod)) && !it.sel){
          it.msg += ' As obrigações que exigem recibo só recebem baixa quando o sistema reconhece o documento — confira o arquivo ou fale com o administrador.';
          if (!it.opcoes.length){ it.st = 'erro'; }
        }
      }
      render();
    }
  }
  async function recEscolher(id, btn){
    const it = (S.obRecLote || []).find(x => x.id === id); if (!it) return;
    const k = ($('#obRecSel_' + id) || {}).value || it.sel, o = obDaChave(k);
    if (!o) return toast('Escolha a obrigação deste recibo.');
    if (souFunc() && !o.tarefa && exigeRecibo(o.mod)) return toast('Esta obrigação só recebe baixa quando o sistema reconhece o recibo.');
    if (btn) btn.disabled = true;
    try { const e = await baixarItem(o, it.arq, { recibo:it.recibo, via:'area' }); it.st = 'ok'; it.eid = e.id; it.tid = e.tarefa_id || null; it.desc = rotuloOb(o); it.manual = true; }
    catch(err){ toast('Não foi possível dar a baixa: ' + err.message); if (btn) btn.disabled = false; return; }
    render();
  }
  async function recDesfazer(id){
    const it = (S.obRecLote || []).find(x => x.id === id); if (!it) return;
    if (it.tid){ // tarefa: reabre e apaga a do mês seguinte criada na conclusão
      const t = (S.ob_tarefas || []).find(x => x.id === it.tid); if (!t || !confirm('Desfazer? A tarefa volta para "a fazer".')) return;
      const prox = (S.ob_tarefas || []).find(x => x.anterior === t.id && !x.feita_em);
      if (t.anexo && t.anexo.caminho && !S.demo){ try { await api('protocolo', { acao:'remover', empresa_id:S.empId, caminho:t.anexo.caminho }); } catch(_){} }
      const { feita_em, feita_por, feita_por_nome, anexo, recibo, via, ...resto } = t;
      if (await safe(async () => { await put('ob_tarefas', resto); if (prox) await del('ob_tarefas', prox.id); }, 'Tarefa reaberta.')){ S.obRecFeitos = (S.obRecFeitos || []).filter(x => x !== it.eid); it.st = 'escolher'; it.tid = null; it.opcoes = pendentes().map(chaveOb); it.sel = ''; it.msg = 'Baixa desfeita. Escolha o certo ou tire o recibo da lista.'; render(); }
      return;
    }
    const e = (S.ob_entregas || []).find(x => x.id === it.eid);
    if (!confirm('Desfazer esta baixa? A obrigação volta para "a fazer".')) return;
    if (e && e.anexo && e.anexo.caminho && !S.demo){ try { await api('protocolo', { acao:'remover', empresa_id:S.empId, caminho:e.anexo.caminho }); } catch(_){} }
    if (await safe(() => del('ob_entregas', it.eid), 'Baixa desfeita.')){ S.obRecFeitos = (S.obRecFeitos || []).filter(x => x !== it.eid); it.st = 'escolher'; it.opcoes = pendentes().map(chaveOb); it.sel = ''; it.msg = 'Baixa desfeita. Escolha a obrigação certa ou remova o recibo da lista.'; render(); }
  }
  // modo de teste: cria um recibo de exemplo de uma obrigação em aberto
  function reciboExemplo(){
    const p = pendentes(), o = p.find(x => exigeRecibo(x.mod) && CHAVES[x.mod.id] && /^\d{4}-\d{2}$/.test(x.comp)) || p.find(x => CHAVES[x.mod.id] && /^\d{4}-\d{2}$/.test(x.comp));
    if (!o) return toast('Não há obrigação mensal em aberto para simular.');
    const k = CHAVES[o.mod.id][0][0], [a, m] = o.comp.split('-');
    const txt = `RECIBO DE ENTREGA - ${k}\nContribuinte: ${o.cli.razao || nomeCli(o.cli)}\nCNPJ/CPF: ${fmtDoc(o.cli.doc)}\nPeríodo de apuração: ${m}/${a}\nNúmero do recibo: ${String(Date.now()).slice(-12).replace(/(\d{2})(\d{2})(\d{8})/, '$1.$2.$3')}\nData da transmissão: ${dataBR(hojeISO())}`;
    processarRecibos([new File([txt], `recibo-${k.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${dig(o.cli.doc)}.txt`, { type:'text/plain' })]);
  }

  /* ---------------- QUADRO "ENVIAR RECIBO" (topo do Início; pedido do Lucas, 15/12/2026) ---------------- */
  function quadroRecibos(){
    const lote = S.obRecLote || [];
    const okN = lote.filter(x => x.st === 'ok').length, escN = lote.filter(x => x.st === 'escolher').length;
    const linhaLote = it => {
      const ic = it.st === 'ok' ? '✓' : it.st === 'lendo' ? '…' : it.st === 'erro' ? '!' : '?';
      const cor = it.st === 'ok' ? 'g' : it.st === 'erro' ? 'b' : it.st === 'escolher' ? 'w' : '';
      return `<div class="ob-rl ${cor}"><i>${ic}</i><div class="grow"><b>${esc(it.nome)}</b>
        ${it.st === 'lendo' ? '<span>Lendo o recibo…</span>'
        : it.st === 'ok' ? `<span>${it.tid ? 'Tarefa concluída' : 'Baixa dada'}${it.manual ? '' : ' automaticamente'}: <b>${esc(it.desc)}</b>${it.recibo ? ' · recibo nº ' + esc(it.recibo) : ''}</span>`
        : it.st === 'erro' ? `<span>${esc(it.msg)}</span>`
        : `<span>${esc(it.msg)}</span><div class="row" style="margin:6px 0 0"><select id="obRecSel_${it.id}" style="flex:1;min-width:220px"><option value="">Escolha a obrigação ou tarefa deste recibo…</option>${it.opcoes.map(k => obDaChave(k)).filter(Boolean).map(o => `<option value="${esc(chaveOb(o))}" ${it.sel === chaveOb(o) ? 'selected' : ''}>${esc(rotuloOb(o))}</option>`).join('')}</select><button class="btn sm pri" style="flex:0 0 auto" data-act="obRecEscolher" data-id="${it.id}">Dar baixa</button></div>`}</div>
        ${it.st === 'ok' ? `<button class="btn sm" style="flex:0 0 auto" data-act="obRecDesfazer" data-id="${it.id}">Desfazer</button>` : it.st !== 'lendo' ? `<button class="btn sm" style="flex:0 0 auto" data-act="obRecTirar" data-id="${it.id}" aria-label="Tirar da lista">×</button>` : ''}</div>`;
    };
    return `<div class="card ob-recq"><label class="ob-drop" id="obDrop" for="obRecArq"><input id="obRecArq" type="file" multiple accept="${ACEITA}" hidden>
        <b>📎 Arraste o recibo aqui</b><span>ou toque para escolher · o sistema lê o recibo e dá baixa na obrigação ou na tarefa · PDF, XML, TXT ou imagem, vários de uma vez</span></label>
      ${S.demo ? '<div class="actions" style="justify-content:flex-start;margin-top:6px"><button class="btn sm" style="flex:0 0 auto" data-act="obRecExemplo">Simular um recibo (modo de teste)</button></div>' : ''}
      ${lote.length ? `<div class="row" style="align-items:center;margin:10px 0 2px"><h3 style="flex:1;margin:0">Recibos enviados agora</h3><span class="small">${okN} com baixa${escN ? ` · <b>${escN} para conferir</b>` : ''}</span><button class="btn sm" style="flex:0 0 auto" data-act="obRecLimpar">Limpar</button></div>${lote.map(linhaLote).join('')}` : ''}</div>`;
  }

  /* ---------------- configuração: como dar baixa ---------------- */
  function formBaixaCfg(){
    const cfg = cfgOb(), L = modelos();
    S.obBaixaForm = true;
    const op = (v, atual) => [['', 'Padrão do escritório'], ['clique', 'Com um clique'], ['recibo', 'Só com o recibo']].map(([k, l]) => `<option value="${k}" ${String(atual || '') === k ? 'selected' : ''}>${l}</option>`).join('');
    openModal(`${mhead('Como dar baixa nas obrigações')}
      <p class="small">Com um clique, o funcionário marca a obrigação como entregue. <b>Só com o recibo</b>, a baixa acontece apenas quando o recibo de transmissão é anexado — pela própria obrigação ou no quadro <b>Arraste o recibo aqui</b> do Início, onde o sistema reconhece o recibo e dá a baixa sozinho.</p>
      <div class="row">${sel('obbPadrao', 'Padrão do escritório', cfg.baixa_padrao === 'recibo' ? 'recibo' : 'clique', [['clique', 'Com um clique'], ['recibo', 'Só com o recibo de transmissão']])}</div>
      <p class="small" style="margin:8px 0 4px">📄 <b>Modelo do recibo:</b> envie um recibo de verdade de cada obrigação que exige recibo. O sistema aprende como é o documento e só aceita a baixa quando o recibo enviado pelo funcionário confere com o modelo.</p>
      <div class="ob-bx">${L.map(m => `<div><span><b>${esc(m.nome)}</b><small id="obbm_${esc(m.id)}">${txtModelo(m)}</small></span>
        <button class="btn sm" style="flex:0 0 auto" data-act="obModeloRec" data-id="${esc(m.id)}">📄 ${temModelo(m) ? 'Trocar modelo' : 'Enviar modelo'}</button><select data-obb="${esc(m.id)}">${op(m.id, m.baixa)}</select></div>`).join('')}</div>
      <div id="errM"></div><div class="actions"><button class="btn pri" data-act="obBaixaSalvar">Salvar</button></div>`);
  }
  const txtModelo = m => temModelo(m) ? `<span class="ob-mok">✓ modelo: ${esc(m.modelo.nome)}</span> · <a href="#" data-act="obModeloTirar" data-id="${esc(m.id)}">tirar</a>` : (m.padrao ? 'calendário padrão' : 'do escritório') + (exigeRecibo(m) ? ' · <span class="ob-msem">sem modelo (usa as palavras padrão)</span>' : '');
  function enviarModeloRecibo(id){
    const m = modeloDe(id); if (!m) return;
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.pdf,.xml,.txt,.rec';
    inp.onchange = async () => {
      const arq = (inp.files || [])[0]; if (!arq) return;
      const lbl = document.getElementById('obbm_' + id); if (lbl) lbl.textContent = 'Lendo o modelo…';
      const texto = await textoDoArquivo(arq);
      const pal = palavrasModelo(texto, arq.name, (S.ob_clientes || []).flatMap(c => [c.razao, c.fantasia]));
      if (!texto.trim() || pal.length < 5){ if (lbl) lbl.innerHTML = txtModelo(m); return toast('Não consegui ler o texto desse arquivo. Envie o PDF original do recibo (não foto nem digitalização).'); }
      const atual = (S.ob_modelos || []).find(x => x.id === id);
      const novo = { ...(atual || { id }), modelo:{ nome:arq.name, palavras:pal, em:isoNow(), por:quemSou() } };
      if (await safe(() => put('ob_modelos', novo), `Modelo salvo: o sistema vai reconhecer os recibos de ${m.nome} por ele.`) && lbl) lbl.innerHTML = txtModelo({ ...m, modelo:novo.modelo });
      else if (lbl) lbl.innerHTML = txtModelo(m);
    };
    inp.click();
  }
  async function tirarModeloRecibo(id){
    const atual = (S.ob_modelos || []).find(x => x.id === id), m = modeloDe(id); if (!atual || !confirm('Tirar o modelo do recibo desta obrigação? O sistema volta a usar as palavras padrão.')) return;
    const { modelo, ...resto } = atual;
    if (await safe(() => put('ob_modelos', resto), 'Modelo retirado.')){ const lbl = document.getElementById('obbm_' + id); if (lbl) lbl.innerHTML = txtModelo({ ...m, modelo:null }); }
  }
  async function salvarBaixaCfg(btn){
    const pad = val('obbPadrao') === 'recibo' ? 'recibo' : 'clique', prop = S.ob_modelos || [], grav = [];
    if ((cfgOb().baixa_padrao || 'clique') !== pad) grav.push({ ...cfgOb(), id:'_cfg', baixa_padrao:pad });
    for (const s of document.querySelectorAll('[data-obb]')){
      const id = s.dataset.obb, v = s.value, atual = (S.ob_modelos || []).find(x => x.id === id);
      if (String((atual || {}).baixa || '') === v) continue;
      grav.push(atual ? { ...atual, baixa:v } : { id, baixa:v });
    }
    if (!grav.length){ closeModal(); return; }
    if (btn) btn.disabled = true;
    if (await safe(async () => { for (const m of grav) await put('ob_modelos', m); }, 'Forma de baixa salva.')) closeModal();
    else if (btn) btn.disabled = false;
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
    if (!antigo && (S.ob_clientes || []).some(c => c.doc === doc)) erros.push(souFunc() && !clientes().some(c => c.doc === doc) ? 'Este cliente já está cadastrado no escritório com outro responsável. Fale com o administrador.' : 'Este cliente já está cadastrado.');
    if (souFunc() && antigo && !meuCli(antigo)) erros.push('Este cliente não é seu. Fale com o administrador.');
    if (erros.length) return $('#errM').innerHTML = `<div class="msg err">${erros.join('<br>')}</div>`;
    const ligadas = [], desligadas = [];
    document.querySelectorAll('#obcLista [data-ob]').forEach(ch => { const auto = ch.dataset.auto === '1'; if (auto && !ch.checked) desligadas.push(ch.dataset.ob); if (!auto && ch.checked) ligadas.push(ch.dataset.ob); });
    const c = { ...(antigo || {}), id:id || doc, doc, razao:val('obcRazao').toUpperCase(), fantasia:val('obcFant'), regime:val('obcReg'), responsavel_id:souFunc() ? eu() : val('obcResp'),
      folha:$('#obcFolha').checked, retencoes:$('#obcRet').checked, telefone:val('obcFone'), email:val('obcEmail'), obs:val('obcObs'), ligadas, desligadas,
      ativo:$('#obcAtivo') ? $('#obcAtivo').checked : true, ...(antigo ? {} : { criado_em:isoNow() }) };
    if (await safe(() => put('ob_clientes', c), 'Cliente salvo.')) closeModal();
  }

  /* ======================= ABA TAREFAS ======================= */
  function vTarefas(){
    estilo();
    const resp = souFunc() ? eu() : (S.obTResp ?? ''), L = tarefas().filter(t => resp === '' || resp === null ? true : resp === '-' ? !t.responsavel_id : t.responsavel_id === resp);
    const F = [['abertas','A fazer', t => !t.feita_em], ['atrasadas','Atrasadas', t => tarSit(t).k === 'atrasada'], ['feitas','Feitas', t => !!t.feita_em], ['todas','Todas', () => true]];
    const f = F.some(x => x[0] === S.obTFiltro) ? S.obTFiltro : 'abertas', lista = L.filter(F.find(x => x[0] === f)[2]);
    if (f === 'feitas') lista.sort((a, b) => String(b.feita_em).localeCompare(String(a.feita_em)));
    const EQ = equipe();
    return `<div class="row" style="align-items:center"><h2 style="flex:1">Tarefas</h2><button class="btn pri" data-act="obTarNova" style="flex:0 0 auto">+ Nova tarefa</button></div>
      <p class="small" style="margin:-4px 0 10px">Para o que não é obrigação fixa: alvará, certidão, parcelamento, reunião com cliente… Tarefa que se repete todo mês volta sozinha quando é concluída.</p>
      <div class="card"><div class="row" style="margin:0;align-items:center"><div class="seg" style="flex:3;flex-wrap:wrap">${F.map(([k, l, fn]) => `<button data-act="obTFiltro" data-f="${k}" class="${f === k ? 'on' : ''}">${l} (${L.filter(fn).length})</button>`).join('')}</div>
        ${souFunc() ? '' : `<select id="obTResp" style="flex:1;min-width:170px"><option value="" ${resp === '' ? 'selected' : ''}>Todos os responsáveis</option>${EQ.filter(x => x.id).map(x => `<option value="${esc(x.id)}" ${resp === x.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}<option value="-" ${resp === '-' ? 'selected' : ''}>Sem responsável</option></select>`}</div></div>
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
      <div class="row">${fld('obtObs', 'Observações', t.obs)}${fld('obtChave', 'Palavras do recibo (opcional)', t.chave, 'placeholder="ex.: alvará, CND — para reconhecer o recibo"')}</div>
      ${t.feita_em ? `<p class="small">Concluída em ${dataBR(t.feita_em)}${t.feita_por_nome ? ' por ' + esc(t.feita_por_nome) : ''}${t.recibo ? ' · recibo nº ' + esc(t.recibo) : ''}</p>${t.anexo ? `<div class="actions" style="justify-content:flex-start"><button class="btn" style="flex:0 0 auto" data-act="obVerAnexoTar" data-id="${esc(t.id)}">📎 Ver recibo (${esc(t.anexo.nome)})</button></div>` : ''}` : ''}
      <div id="errM"></div>
      <div class="actions">${!novo ? `<button class="btn bad" data-act="obTarExcluir" data-id="${esc(t.id)}">Excluir</button>` : ''}${!novo && t.feita_em ? `<button class="btn" data-act="obTarReabrir" data-id="${esc(t.id)}">Reabrir</button>` : ''}<button class="btn pri" data-act="obTarSalvar">Salvar</button></div>`);
  }
  async function salvarTarefa(){
    const id = (S.obTarForm || {}).id, antigo = id ? (S.ob_tarefas || []).find(x => x.id === id) : null;
    if (souFunc() && antigo && antigo.responsavel_id !== eu()) return $('#errM').innerHTML = '<div class="msg err">Esta tarefa não é sua.</div>';
    const t = { ...(antigo || {}), id:id || uid(), titulo:val('obtTit'), cliente_id:val('obtCli'), responsavel_id:souFunc() ? eu() : val('obtResp'), venc:val('obtVenc'), repetir:val('obtRep'), obs:val('obtObs'), chave:val('obtChave'), ...(antigo ? {} : { criado_em:isoNow(), criado_por:eu() }) };
    if (t.titulo.length < 3) return $('#errM').innerHTML = '<div class="msg err">Escreva o que precisa ser feito.</div>';
    if (await safe(() => put('ob_tarefas', t), 'Tarefa salva.')) closeModal();
  }
  // grava a conclusão (e cria a do mês seguinte quando repete); usada pelo botão Concluir e pelo recibo
  async function gravarConclusao(t, extra = {}){
    await put('ob_tarefas', { ...t, ...extra, feita_em:hojeISO(), feita_por:eu(), feita_por_nome:quemSou() });
    if (t.repetir === 'mensal' && t.venc){
      const [, , d] = t.venc.split('-').map(Number), prox = somaMes(t.venc.slice(0, 7), 1), [pa, pm] = prox.split('-').map(Number);
      const { feita_em, feita_por, feita_por_nome, anexo, recibo, via, ...resto } = t;
      await put('ob_tarefas', { ...resto, id:uid(), venc:iso(pa, pm, Math.min(d, ultimoDia(pa, pm))), criado_em:isoNow(), anterior:t.id });
    }
  }
  async function concluirTarefa(id){
    const t = (S.ob_tarefas || []).find(x => x.id === id); if (!t) return;
    if (await safe(() => gravarConclusao(t), t.repetir === 'mensal' ? 'Tarefa concluída. A do mês que vem já foi criada.' : 'Tarefa concluída.')) closeModal();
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
      <div class="ob-certler">
        <b>📄 ${novo ? 'Envie o certificado e a senha' : 'Renovou? Envie o certificado novo'}</b>
        <p class="small">O sistema lê sozinho a data de vencimento, o titular, o CNPJ/CPF e a certificadora. O arquivo e a senha <b>não saem do seu computador</b> e não são gravados.</p>
        <div class="row"><div><label for="obkArq">Arquivo do certificado (.pfx ou .p12)</label><input id="obkArq" type="file" accept=".pfx,.p12,.cer,.crt,.pem,.der"></div>
          <div><label for="obkSenha">Senha do certificado</label><input id="obkSenha" type="password" autocomplete="off" placeholder="a senha do arquivo .pfx"></div>
          <div style="flex:0 0 auto;align-self:flex-end"><button class="btn pri" data-act="obCertLer">Ler certificado</button></div></div>
        <p class="small" style="margin:6px 0 0">Certificado A3 (token ou cartão): exporte o certificado público (.cer) pelo programa do token e envie aqui, sem senha.</p>
        <div id="obkLido"></div>
      </div>
      <div class="row">${sel('obkCli', 'Cliente do escritório', c.cliente_id || '', [['', '— outro titular (digitar o nome) —'], ...clientes().map(x => [x.id, nomeCli(x)])])}${fld('obkTit', 'Titular (se não for cliente)', c.titular, 'placeholder="ex.: sócio, pessoa física"')}</div>
      <div class="row">${sel('obkTipo', 'Tipo', c.tipo || 'A1', [['A1', 'A1 (arquivo)'], ['A3', 'A3 (token/cartão)'], ['e-CPF A1', 'e-CPF A1'], ['e-CPF A3', 'e-CPF A3'], ['Nuvem', 'Em nuvem']])}${fld('obkDoc', 'CNPJ/CPF do certificado', c.doc ? fmtDoc(c.doc) : '', 'inputmode="numeric"')}</div>
      <div class="row">${fld('obkVal', 'Válido até * (lido do certificado)', c.valido_ate || '', 'type="date"')}${fld('obkEmi', 'Certificadora (opcional)', c.certificadora, 'placeholder="ex.: Serasa, Certisign, Valid…"')}</div>
      <div class="row">${fld('obkFone', 'WhatsApp para aviso (vazio = o do cliente)', c.telefone, 'inputmode="tel"')}${fld('obkObs', 'Observações', c.obs)}</div>
      <div id="errM"></div>
      <div class="actions">${!novo && pode('empresa') ? `<button class="btn bad" data-act="obCertExcluir" data-id="${esc(c.id)}">Excluir</button>` : ''}${!novo ? `<button class="btn" data-act="obCertRenovar" data-id="${esc(c.id)}">Renovou? +1 ano</button>` : ''}<button class="btn pri" data-act="obCertSalvar">Salvar</button></div>`);
  }
  // lê o certificado no navegador (modulos/servico/cert-a1.js, carregado só quando precisa) — pedido do Lucas, 18/12/2026
  let leitorCert = null;
  const carregarLeitorCert = () => leitorCert || (leitorCert = new Promise((ok, erro) => {
    if (window.CERT_A1) return ok(window.CERT_A1);
    const sc = document.createElement('script'); sc.src = 'modulos/servico/cert-a1.js';
    sc.onload = () => ok(window.CERT_A1); sc.onerror = () => { leitorCert = null; erro(new Error('Não foi possível carregar o leitor do certificado. Confira a internet e tente de novo.')); };
    document.head.appendChild(sc);
  }));
  async function lerCertificado(btn){
    const box = $('#obkLido'), arq = ($('#obkArq') || {}).files, f = arq && arq[0], senhaEl = $('#obkSenha');
    const msg = (cls, h) => { if (box) box.innerHTML = `<div class="msg ${cls}" style="margin-top:8px">${h}</div>`; };
    if (!f) return msg('err', 'Escolha o arquivo do certificado (.pfx ou .p12).');
    if (f.size > 200000) return msg('err', 'Este arquivo é grande demais para ser um certificado digital.');
    const ext = (String(f.name).toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1] || '', pfx = ext === 'pfx' || ext === 'p12';
    if (pfx && !(senhaEl && senhaEl.value)) return msg('err', 'Digite a senha do certificado.');
    const t0 = btn ? btn.textContent : ''; if (btn){ btn.disabled = true; btn.textContent = 'Lendo…'; }
    let r;
    try { const L = await carregarLeitorCert(); r = await L.ler(new Uint8Array(await f.arrayBuffer()), senhaEl ? senhaEl.value : ''); }
    catch (e){ if (btn){ btn.disabled = false; btn.textContent = t0; } return msg('err', esc(e.message || 'Não foi possível ler o certificado.')); }
    if (btn){ btn.disabled = false; btn.textContent = t0; }
    if (senhaEl) senhaEl.value = ''; // a senha não fica na tela
    const set = (id, v) => { const el = $('#' + id); if (el) el.value = v; };
    set('obkVal', r.valido_ate);
    if (r.doc) set('obkDoc', fmtDoc(r.doc));
    if (r.certificadora) set('obkEmi', r.certificadora);
    const tipoEl = $('#obkTipo');
    if (tipoEl && pfx) tipoEl.value = r.tipo_doc === 'cpf' ? 'e-CPF A1' : 'A1';
    else if (tipoEl && r.tipo_doc === 'cpf' && !/e-CPF/.test(tipoEl.value)) tipoEl.value = /A1/.test(tipoEl.value) ? 'e-CPF A1' : 'e-CPF A3';
    // cliente do escritório pelo CNPJ/CPF do certificado
    const cliEl = $('#obkCli'), cli = r.doc ? clientes().find(x => dig(x.doc || x.id) === r.doc) : null, avisos = [];
    if (cli && cliEl){ cliEl.value = cli.id; set('obkTit', ''); }
    else if (cliEl && cliEl.value){ const esc2 = cliDe(cliEl.value); if (esc2 && r.doc && dig(esc2.doc || esc2.id) !== r.doc) avisos.push(`O ${r.tipo_doc === 'cpf' ? 'CPF' : 'CNPJ'} do certificado é diferente do cliente escolhido (${esc(nomeCli(esc2))}). Confira se é o arquivo certo.`); }
    else set('obkTit', r.nome);
    // já existe esse certificado na lista? ao salvar, atualiza o mesmo (renovação)
    if (!S.obCertForm.id && r.doc){
      const mesmos = (S.ob_certificados || []).filter(x => dig(x.doc) === r.doc);
      const ja = mesmos.length === 1 ? mesmos[0] : mesmos.find(x => /A1/.test(x.tipo || 'A1') === /A1/.test((tipoEl && tipoEl.value) || 'A1'));
      if (ja){ S.obCertForm.id = ja.id; avisos.push(`Este certificado já estava na lista (vencia em ${dataBR(ja.valido_ate)}). Ao salvar, ele será atualizado com a nova validade.`); }
    }
    S.obCertForm.lido = { em:isoNow(), arquivo:f.name, titular:r.nome, doc:r.doc, emissor:r.emissor, valido_de:r.valido_de, valido_ate:r.valido_ate };
    const d = dias(hojeISO(), r.valido_ate), sit = d < 0 ? `<b>já venceu há ${-d} dia${d === -1 ? '' : 's'}</b>` : d === 0 ? '<b>vence hoje</b>' : `faltam ${d} dia${d === 1 ? '' : 's'}`;
    msg(d < 0 ? 'err' : d <= 30 ? 'warn' : 'ok', `✓ Certificado lido: <b>válido até ${dataBR(r.valido_ate)}</b> (${sit})<br>${esc(r.nome || '')}${r.doc ? ' · ' + (r.tipo_doc === 'cpf' ? 'CPF ' : 'CNPJ ') + fmtDoc(r.doc) : ''}${r.certificadora ? ' · ' + esc(r.certificadora) : ''}${avisos.length ? '<br>' + avisos.join('<br>') : ''}<br>Confira e clique em <b>Salvar</b>.`);
  }
  async function salvarCert(){
    const F = S.obCertForm || {}, id = F.id, antigo = id ? (S.ob_certificados || []).find(x => x.id === id) : null;
    const k = { ...(antigo || {}), ...(F.lido ? { lido:F.lido } : {}), id:id || uid(), cliente_id:val('obkCli'), titular:val('obkTit'), tipo:val('obkTipo'), doc:dig(val('obkDoc')), valido_ate:val('obkVal'), certificadora:val('obkEmi'), telefone:val('obkFone'), obs:val('obkObs'), ...(antigo ? {} : { criado_por:eu() }) };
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
      ${prop.length ? `<div class="list">${prop.map(m => `<div class="it" data-act="obModEditar" data-id="${esc(m.id)}" style="cursor:pointer"><div class="grow"><div class="t">${esc(m.nome)}</div><div class="s">${esc(textoRegra(m))} · ${m.quem && m.quem.length < 4 ? esc(m.quem.map(nomeRegime).join(', ')) : 'todos os regimes'}${exigeRecibo(m) ? ' · 📎 só com recibo' : ''}</div></div></div>`).join('')}</div>` : ''}
      <div class="ob-bxr"><div><b>Como dar baixa</b><span>Padrão: ${cfgOb().baixa_padrao === 'recibo' ? 'só com o recibo de transmissão' : 'com um clique'} · ${(n => n ? n + (n === 1 ? ' obrigação exige' : ' obrigações exigem') + ' o recibo' : 'nenhuma exige o recibo')(modelos().filter(exigeRecibo).length)}</span></div><button class="btn" data-act="obBaixaCfg">Como dar baixa</button></div>
      <div class="actions" style="flex-wrap:wrap"><button class="btn" data-act="obModPadrao">Ver o calendário padrão</button><button class="btn pri" data-act="obModNovo">+ Nova obrigação</button></div></div>`;
  }
  function verPadrao(){
    openModal(`${mhead('Calendário padrão de obrigações')}<p class="small">Prazos conferidos em dezembro de 2026. Toque em uma obrigação para ajustar o prazo se a Receita mudar.</p>
      <div class="fin-lista">${modelos().filter(m => m.padrao).map(m => `<div class="fin-l nt-l" data-act="obModEditar" data-id="${esc(m.id)}"><div class="fin-d"><b>${esc(m.nome)}</b><span>${exigeRecibo(m) ? '📎 só com recibo · ' : ''}${esc(textoRegra(m))} · ${esc((m.quem || TODOS).map(nomeRegime).join(', '))}${m.cond === 'folha' ? ' · quem tem funcionários' : m.cond === 'reinf' ? ' · Simples/MEI só com retenções' : m.cond === 'dctf' ? ' · Simples/MEI só com folha ou retenções' : ''}</span></div></div>`).join('')}</div>`);
  }
  function formModelo(m){
    const novo = !m, padrao = m && m.padrao; m = m || { per:'mensal', k:1, dia:10, aj:'ant', quem:TODOS.slice() };
    S.obModForm = { id:m.id || null, padrao };
    const tipo = m.ultimo ? 'ultimo' : m.util ? 'util' : 'dia';
    openModal(`${mhead(novo ? 'Nova obrigação do escritório' : padrao ? 'Ajustar prazo · ' + esc(m.nome) : 'Editar obrigação')}
      <div class="row">${fld('obmNome', 'Nome *', m.nome, `placeholder="ex.: ISS próprio (prefeitura)" ${padrao ? 'readonly' : ''}`)}${sel('obmPer', 'Periodicidade', m.per, [['mensal', 'Mensal'], ['trimestral', 'Trimestral'], ['anual', 'Anual']])}</div>
      <div class="row">${sel('obmTipo', 'Vence no', tipo, [['dia', 'dia do mês'], ['util', 'nº dia útil'], ['ultimo', 'último dia útil']])}${fld('obmDia', 'Dia / nº do dia útil', tipo === 'util' ? m.util : m.dia || '', 'inputmode="numeric"')}${sel('obmK', 'De qual mês', String(m.k ?? 1), [['0', 'do próprio mês'], ['1', 'do mês seguinte'], ['2', 'do 2º mês seguinte']])}</div>
      <div class="row">${sel('obmMes', 'Mês (anual)', String(m.mes || 3), MES_LONGO.map((n, i) => [String(i + 1), n]))}${sel('obmAj', 'Se cair no fim de semana', m.aj || '', [['ant', 'antecipa (sexta)'], ['prox', 'passa para segunda'], ['', 'mantém a data']])}</div>
      <div class="row">${sel('obmBaixa', 'Como dar baixa', m.baixa === 'recibo' || m.baixa === 'clique' ? m.baixa : '', [['', 'Padrão do escritório (' + (cfgOb().baixa_padrao === 'recibo' ? 'só com recibo' : 'com um clique') + ')'], ['clique', 'Com um clique'], ['recibo', 'Só com o recibo de transmissão']])}${padrao ? '' : fld('obmChave', 'Palavras do recibo (opcional)', m.chave, 'placeholder="ex.: ISSQN, DAM — para reconhecer o recibo"')}</div>
      ${padrao ? '' : `<div class="ob-checks"><span class="small">Vale para:</span> ${REGIMES.map(([k, l]) => `<label><input type="checkbox" data-reg="${k}" ${(m.quem || TODOS).includes(k) ? 'checked' : ''}> ${l}</label>`).join('')}</div>
      <div class="row">${fld('obmDesc', 'Descrição (opcional)', m.desc)}</div>`}
      <div id="errM"></div>
      <div class="actions">${!novo ? `<button class="btn bad" data-act="obModExcluir" data-id="${esc(m.id)}">${padrao ? 'Voltar ao prazo padrão' : 'Excluir'}</button>` : ''}<button class="btn pri" data-act="obModSalvar">Salvar</button></div>`);
  }
  async function salvarModelo(){
    const x = S.obModForm || {}, tipo = val('obmTipo'), n = Math.round(num(val('obmDia')));
    const m = { id:x.id || 'p_' + uid(), nome:val('obmNome'), per:val('obmPer'), k:Number(val('obmK')), mes:Number(val('obmMes')), aj:val('obmAj'),
      ...(tipo === 'ultimo' ? { ultimo:true, dia:null, util:null } : tipo === 'util' ? { util:n, dia:null, ultimo:false } : { dia:n, util:null, ultimo:false }) };
    m.baixa = val('obmBaixa');
    if (!x.padrao){ m.quem = [...document.querySelectorAll('[data-reg]')].filter(ch => ch.checked).map(ch => ch.dataset.reg); m.desc = val('obmDesc'); m.chave = val('obmChave'); }
    if (!x.padrao && m.nome.length < 3) return $('#errM').innerHTML = '<div class="msg err">Informe o nome da obrigação.</div>';
    if (tipo !== 'ultimo' && !(n >= 1 && n <= (tipo === 'util' ? 22 : 31))) return $('#errM').innerHTML = '<div class="msg err">Informe o dia do vencimento.</div>';
    if (!x.padrao && !m.quem.length) return $('#errM').innerHTML = '<div class="msg err">Marque pelo menos um regime.</div>';
    if (x.padrao){ delete m.nome; }
    if (await safe(() => put('ob_modelos', m), x.padrao ? 'Prazo ajustado.' : 'Obrigação salva.')) closeModal();
  }


  /* ======================= PAINEL DE INDICADORES (pedido do Lucas, 15/12/2026) =======================
     5 colunas no topo da tela inicial (Início do administrador e Obrigações do funcionário):
     Entregas, A realizar, Recibos, Tarefas e Certificados. Funcionário vê só os clientes/tarefas dele. */
  function indicadores(mes, hoje = hojeISO()){
    const meu = o => !souFunc() || o.resp === eu();
    const doMes = obrigacoesDoMes(mes).filter(meu);
    const E = doMes.filter(o => o.entrega), P = doMes.filter(o => !o.entrega), ent = E.filter(o => o.entrega.situacao !== 'dispensada');
    const emDe = o => String(o.entrega.em || '').slice(0, 10);
    const atual = mes === hoje.slice(0, 7);
    const ant = atual ? atrasadasAnteriores(mes).filter(meu) : [];
    const tars = tarefas().filter(t => !souFunc() || t.responsavel_id === eu());
    const tMes = tars.filter(t => String(t.venc || '').slice(0, 7) === mes || (!t.venc && !t.feita_em));
    const tAbertas = tars.filter(t => !t.feita_em), tAtr = tAbertas.filter(t => t.venc && t.venc < hoje);
    const certs = certificados().filter(c => !souFunc() || (cliDe(c.cliente_id) || {}).responsavel_id === eu()).map(c => certSit(c).k);
    return {
      entregas:{ n:E.length, antecipadas:ent.filter(o => emDe(o) < o.venc).length, nodia:ent.filter(o => emDe(o) === o.venc).length,
        atraso:ent.filter(o => emDe(o) > o.venc).length, semmov:E.length - ent.length },
      realizar:{ n:P.length, folga:P.filter(o => o.venc > hoje && dias(hoje, o.venc) > 7).length, sete:P.filter(o => o.venc > hoje && dias(hoje, o.venc) <= 7).length,
        hoje:P.filter(o => o.venc === hoje).length, atrasadas:P.filter(o => o.venc < hoje).length, anteriores:ant.length, recibo:P.filter(o => exigeRecibo(o.mod)).length },
      recibos:{ n:ent.filter(o => o.entrega.anexo).length, auto:ent.filter(o => o.entrega.anexo && o.entrega.via === 'area').length,
        manual:ent.filter(o => o.entrega.anexo && o.entrega.via !== 'area').length, sem:ent.filter(o => !o.entrega.anexo).length, base:ent.length },
      tarefas:{ n:tMes.length, feitas:tMes.filter(t => t.feita_em).length, abertas:tMes.filter(t => !t.feita_em).length, atrasadas:tAtr.length, recibo:tMes.filter(t => t.anexo).length },
      certs:{ n:certs.length, ok:certs.filter(k => k === 'ok').length, vencendo:certs.filter(k => k === 'vencendo').length, vencidos:certs.filter(k => k === 'vencido').length, sem:certs.filter(k => k === 'sem').length }
    };
  }
  // mesFixo: o painel segue o mês da página (aba Obrigações) e não mostra setas próprias
  function painelHtml(mesFixo){
    const hoje = hojeISO(), mes = mesFixo || (/^\d{4}-\d{2}$/.test(S.obPMes || '') ? S.obPMes : hoje.slice(0, 7)), atual = mes === hoje.slice(0, 7);
    const I = indicadores(mes, hoje);
    const pct = (v, t) => t ? Math.round(v / t * 100) : 0;
    const pill = (v, t, cor, semPct) => `<span class="obp-p ${cor}">${v}${semPct ? '' : `<small>/${pct(v, t)}%</small>`}</span>`;
    const lin = (rot, v, t, cor, act, extra = '', semPct) => `<div class="obp-l${act ? ' ck' : ''}" ${act || ''}><span class="${cor}t">${rot}</span>${pill(v, t, cor, semPct)}${extra}</div>`;
    const col = (cls, tit, n, sub, act, linhas) => `<div class="obp-c ${cls}"><div class="obp-h ck" ${act}><span>${tit}</span><b>${n}</b><small>${sub}</small></div>${linhas}</div>`;
    const ir = f => `data-act="obIr" data-f="${f}" data-m="${mes}"`;
    const { entregas:e, realizar:r, recibos:d, tarefas:t, certs:c } = I;
    return `<div class="obp"><div class="obp-top"><div><h3>Painel de indicadores</h3><small>${souFunc() ? 'Seus clientes · ' : ''}${mesNome(mes)}</small></div>
        ${mesFixo ? '' : `<div class="ob-mes"><button class="btn sm" data-act="obPMes" data-d="-1" aria-label="Mês anterior">‹</button><button class="btn sm" data-act="obPMes" data-d="1" aria-label="Próximo mês">›</button>${atual ? '' : '<button class="btn sm" data-act="obPMes" data-d="0">Mês atual</button>'}</div>`}</div>
      <div class="obp-g">
      ${col('verde', 'Entregas', e.n, 'obrigações entregues', ir('feitas'),
        lin('Antecipadas', e.antecipadas, e.n, 'az', ir('feitas'), '', false) + lin('No dia do vencimento', e.nodia, e.n, 'la', ir('feitas')) + lin('Com atraso', e.atraso, e.n, 'vm', ir('feitas')) + lin('Sem movimento', e.semmov, e.n, 'cz', ir('feitas')))}
      ${col('laranja', 'A realizar', r.n, 'em aberto no mês', ir('pend'),
        lin('Com folga (+7 dias)', r.folga, r.n, 'az', ir('pend')) + lin('Vencem em 7 dias', r.sete, r.n, 'la', ir('pend')) + lin('Vencem hoje', r.hoje, r.n, 'la', ir('pend')) + lin('Atrasadas', r.atrasadas, r.n, 'vm', ir('atrasadas'))
        + (atual && r.anteriores ? lin('↳ de meses anteriores', r.anteriores, 0, 'vm', ir('atrasadas'), '', true) : '') + lin('Exigem recibo', r.recibo, r.n, 'cz', ir('pend')))}
      ${col('azul', 'Recibos', d.n, 'entregas com recibo', ir('feitas'),
        lin('Lidos sozinhos', d.auto, d.n, 'az', ir('feitas')) + lin('Anexados à mão', d.manual, d.n, 'az', ir('feitas')) + lin('Entregues sem recibo', d.sem, d.base, 'vm', ir('feitas')))}
      ${col('roxo', 'Tarefas', t.n, 'tarefas do mês', 'data-act="obIrTar" data-f="abertas"',
        lin('Concluídas', t.feitas, t.n, 'az', 'data-act="obIrTar" data-f="feitas"') + lin('Em aberto', t.abertas, t.n, 'la', 'data-act="obIrTar" data-f="abertas"') + lin('Atrasadas', t.atrasadas, 0, 'vm', 'data-act="obIrTar" data-f="atrasadas"', '', true) + lin('Concluídas com recibo', t.recibo, t.feitas, 'cz', 'data-act="obIrTar" data-f="feitas"'))}
      ${col('cinza', 'Certificados', c.n, 'certificados digitais', 'data-act="obIrCert"',
        lin('Válidos', c.ok, c.n, 'az', 'data-act="obIrCert"') + lin('Vencem em 30 dias', c.vencendo, c.n, 'la', 'data-act="obIrCert"') + lin('Vencidos', c.vencidos, c.n, 'vm', 'data-act="obIrCert"') + (c.sem ? lin('Sem data', c.sem, c.n, 'cz', 'data-act="obIrCert"') : ''))}
      </div></div>`;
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
    const bloco = (tit, L) => L.length ? `<h3 style="margin:8px 0 2px;font-size:13.5px">${tit}</h3><div class="ob-lista">${L.slice(0, 6).map(o => linhaOb(o)).join('')}</div>${L.length > 6 ? `<p class="small" style="margin:4px 0 0">e mais ${L.length - 6}… <a href="#" data-act="obIr" data-f="pend">ver todas</a></p>` : ''}` : '';
    return `${painelHtml()}${quadroRecibos()}<div class="card"><div class="row" style="align-items:center"><h3 style="margin:0;flex:1">Obrigações de ${mesNome(mes)}</h3><button class="btn sm" data-act="obIr" data-f="pend" style="flex:0 0 auto">Abrir obrigações</button></div>
      <div class="ob-barra"><i style="width:${pct}%"></i></div><p class="small" style="margin:4px 0 0">${pct}% do mês entregue</p>
      ${bloco('Atrasadas', atr)}${bloco('Vencem hoje', hj)}${!atr.length && !hj.length ? bloco('Próximos 7 dias', sete) : ''}${!atr.length && !hj.length && !sete.length ? '<p class="empty">Nada vencendo nos próximos dias. 🎉</p>' : ''}</div>
      ${certs.length || tars.length ? `<div class="pr-grid ob-grid">
        ${certs.length ? `<div class="card"><h3 style="margin-top:0">Certificados vencendo</h3><div class="fin-lista">${certs.slice(0, 5).map(({ c, s }) => `<div class="fin-l nt-l ${s.k === 'vencido' ? 'vencido' : 'hoje'}" data-act="obIrCert"><div class="fin-d"><b>${esc(titularCert(c))}</b><span>${esc(c.tipo || 'A1')} · ${dataBR(c.valido_ate)}</span></div><div class="fin-r"><span class="tag ${s.cls}">${s.txt}</span></div></div>`).join('')}</div></div>` : ''}
        ${tars.length ? `<div class="card"><h3 style="margin-top:0">Tarefas para os próximos dias</h3><div class="fin-lista">${tars.slice(0, 5).map(t => { const s = tarSit(t); return `<div class="fin-l nt-l ${s.k === 'atrasada' ? 'vencido' : 'hoje'}" data-act="obTarEditar" data-id="${esc(t.id)}"><div class="fin-d"><b>${esc(t.titulo)}</b><span>${esc(nomeResp(t.responsavel_id))} · ${s.txt}</span></div><div class="fin-r"><button class="btn sm pri" data-act="obTarFeita" data-id="${esc(t.id)}">Concluir</button></div></div>`; }).join('')}</div></div>` : ''}</div>` : ''}`;
  }

  /* ======================= RELATÓRIOS ======================= */
  /* RELATÓRIOS (visual novo, pedido do Lucas, 15/12/2026): rosca do mês, números, um cartão por responsável
     com barra colorida, obrigações com barra de progresso e clientes com pendências */
  function vRelatorios(){
    estilo();
    const mes = mesSel(), ob = obrigacoesDoMes(mes), hoje = hojeISO();
    const sit = o => o.entrega ? (o.entrega.situacao === 'dispensada' || String(o.entrega.em).slice(0, 10) <= o.venc ? 'ok' : 'tarde') : o.venc < hoje ? 'atr' : 'fazer';
    const C = { ok:['#13804a', 'Entregues no prazo'], tarde:['#d99100', 'Entregues com atraso'], atr:['#d4453b', 'Atrasadas (não entregues)'], fazer:['#c5cdda', 'A vencer'] };
    const conta = L => { const r = { ok:0, tarde:0, atr:0, fazer:0, tot:L.length }; L.forEach(o => r[sit(o)]++); return r; };
    const T = conta(ob), pct = (v, t) => t ? Math.round(v / t * 100) : 0, feito = T.ok + T.tarde;
    // rosca (conic-gradient) com o % entregue no meio
    let ac = 0; const fat = ['ok', 'tarde', 'atr', 'fazer'].map(k => { const ini = ac; ac += T.tot ? T[k] / T.tot * 100 : 0; return `${C[k][0]} ${ini}% ${ac}%`; }).join(',');
    const barra = r => `<div class="obr-bar">${['ok', 'tarde', 'atr', 'fazer'].filter(k => r[k]).map(k => `<i style="width:${r[k] / r.tot * 100}%;background:${C[k][0]}" title="${C[k][1]}: ${r[k]}"></i>`).join('')}</div>`;
    const kpi = (cor, n, rot, sub) => `<div class="obr-k"><i style="background:${cor}"></i><b>${n}</b><span>${rot}</span>${sub ? `<small>${sub}</small>` : ''}</div>`;
    // por responsável
    const grupos = (fn, nome) => { const G = {}; ob.forEach(o => { const k = fn(o); (G[k] = G[k] || { nome:nome(o), L:[] }).L.push(o); }); return Object.values(G).map(g => ({ ...g, ...conta(g.L) })); };
    const resp = grupos(o => o.resp || '-', o => nomeResp(o.resp)).sort((x, y) => pct(y.ok, y.tot) - pct(x.ok, x.tot) || y.tot - x.tot);
    const obs = grupos(o => o.mod.id, o => o.mod.nome).sort((x, y) => (y.atr - x.atr) || (pct(x.ok + x.tarde, x.tot) - pct(y.ok + y.tarde, y.tot)) || y.tot - x.tot);
    const clis = grupos(o => o.cli.id, o => nomeCli(o.cli)).filter(g => g.atr || g.fazer).sort((x, y) => y.atr - x.atr || y.fazer - x.fazer).slice(0, 8);
    const corPct = v => v >= 80 ? '#13804a' : v >= 50 ? '#d99100' : '#d4453b';
    const vazio = '<p class="empty">Sem obrigações neste mês.</p>';
    return `<div class="row" style="align-items:center"><h2 style="flex:1">Relatórios</h2><div class="ob-mes"><button class="btn sm" data-act="obMes" data-d="-1" aria-label="Mês anterior">‹</button><b>${mesNome(mes)}</b><button class="btn sm" data-act="obMes" data-d="1" aria-label="Próximo mês">›</button></div></div>
      <div class="card obr-topo">
        <div class="obr-rosca" style="background:${T.tot ? `conic-gradient(${fat})` : '#e1e6ef'}"><div><b>${pct(feito, T.tot)}%</b><span>entregue</span></div></div>
        <div class="obr-res"><h3>Resumo de ${mesNome(mes)}</h3><p class="small">${T.tot} obrigações com vencimento no mês · ${feito} entregues · ${T.atr + T.fazer} em aberto</p>
          <div class="obr-ks">${kpi('#0A1630', T.tot, 'Obrigações do mês')}${kpi(C.ok[0], T.ok, 'Entregues no prazo', pct(T.ok, T.tot) + '%')}${kpi(C.tarde[0], T.tarde, 'Entregues com atraso', pct(T.tarde, T.tot) + '%')}${kpi(C.atr[0], T.atr, 'Atrasadas', 'vencidas e não entregues')}${kpi('#7b8699', T.fazer, 'A vencer', 'ainda no prazo')}</div>
          <div class="obr-leg">${['ok', 'tarde', 'atr', 'fazer'].map(k => `<span><i style="background:${C[k][0]}"></i>${C[k][1]}</span>`).join('')}</div></div></div>
      <div class="card"><h3 style="margin-top:0">Por responsável</h3>${resp.length ? `<div class="obr-resp">${resp.map((r, i) => { const p = pct(r.ok, r.tot);
        return `<div class="obr-rc"><div class="obr-rh"><span class="ob-ini" style="background:${r.nome === 'Sem responsável' ? '#7b8699' : ['#0A1630', '#257de0', '#6a4ce2', '#0ea5a4', '#13804a', '#b07800'][i % 6]}">${esc(r.nome === 'Sem responsável' ? '—' : iniciais(r.nome))}</span><div><b>${esc(r.nome)}</b><small>${r.tot} obrigaç${r.tot === 1 ? 'ão' : 'ões'}</small></div><em style="color:${corPct(p)}">${p}%<small>no prazo</small></em></div>
          ${barra(r)}<div class="obr-nums"><span style="color:${C.ok[0]}"><b>${r.ok}</b> no prazo</span><span style="color:#a06c00"><b>${r.tarde}</b> com atraso</span><span style="color:${C.atr[0]}"><b>${r.atr}</b> atrasadas</span><span><b>${r.fazer}</b> a fazer</span></div></div>`; }).join('')}</div>` : vazio}</div>
      <div class="ob-grid obr-g2">
        <div class="card"><h3 style="margin-top:0">Por obrigação</h3>${obs.length ? `<div class="obr-ob">${obs.map(r => { const p = pct(r.ok + r.tarde, r.tot);
          return `<div class="obr-ol"><div class="obr-ot"><b>${esc(r.nome)}</b><span>${r.ok + r.tarde} de ${r.tot} cliente${r.tot === 1 ? '' : 's'}${r.atr ? ` · <em>${r.atr} atrasada${r.atr === 1 ? '' : 's'}</em>` : ''}</span><strong style="color:${corPct(p)}">${p}%</strong></div>${barra(r)}</div>`; }).join('')}</div>` : vazio}</div>
        <div class="card"><h3 style="margin-top:0">Clientes com pendências</h3>${clis.length ? `<div class="obr-ob">${clis.map(r => `<div class="obr-cl"><span class="ob-ini" style="background:${r.atr ? '#d4453b' : '#7b8699'}">${esc(iniciais(r.nome))}</span><div><b>${esc(r.nome)}</b><span>${r.atr ? `<em>${r.atr} atrasada${r.atr === 1 ? '' : 's'}</em> · ` : ''}${r.fazer} a vencer</span></div><strong>${r.atr + r.fazer}</strong></div>`).join('')}</div>` : '<p class="empty">Nenhum cliente com pendência neste mês. 🎉</p>'}</div></div>`;
  }

  // telas compactas (pedido do Lucas, 14/12/2026): tudo do módulo fica dentro de .ob-pg, que aperta espaços, linhas e botões
  const pg = f => () => '<div class="ob-pg">' + f() + '</div>';

  /* ======================= estilo ======================= */
  function estilo(){
    if (typeof document === 'undefined' || document.getElementById('obEstilo')) return;
    const s = document.createElement('style'); s.id = 'obEstilo';
    s.textContent = `.ob-certler{border:1.5px dashed #C6D2E6;background:#F7F9FD;border-radius:14px;padding:12px 14px;margin:0 0 12px}.ob-certler>b{display:block;font-family:'Space Grotesk',Inter,sans-serif;font-size:15px}.ob-certler .small{margin:4px 0 8px}.ob-certler input[type=file]{padding:7px;background:#fff}
.ob-mes{display:flex;align-items:center;gap:6px;flex:0 0 auto}.ob-mes b{min-width:150px;text-align:center;font-family:'Space Grotesk',Inter,sans-serif}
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
      .obr-topo{display:flex;gap:26px;align-items:center}.obr-rosca{flex:0 0 170px;height:170px;border-radius:50%;display:flex;align-items:center;justify-content:center}
      .obr-rosca>div{width:118px;height:118px;border-radius:50%;background:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center}.obr-rosca b{font-family:'Space Grotesk',Inter,sans-serif;font-size:32px;line-height:1}.obr-rosca span{font-size:12px;color:#5a6478}
      .obr-res{flex:1;min-width:0}.obr-res h3{margin:0;text-transform:none}.obr-res>p{margin:2px 0 10px!important}
      .obr-ks{display:grid;grid-template-columns:repeat(5,1fr);gap:8px}.obr-k{position:relative;background:#f4f6fa;border-radius:12px;padding:9px 10px 9px 14px;min-width:0}.obr-k>i{position:absolute;left:0;top:10px;bottom:10px;width:4px;border-radius:4px}
      .obr-k b{display:block;font-family:'Space Grotesk',Inter,sans-serif;font-size:24px;line-height:1.1}.obr-k span{display:block;font-size:12px;font-weight:600;color:#0A1630}.obr-k small{display:block;font-size:11px;color:#5a6478}
      .obr-leg{display:flex;gap:6px 16px;flex-wrap:wrap;margin-top:10px;font-size:12px;color:#5a6478}.obr-leg i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:5px;vertical-align:-1px}
      .obr-bar{display:flex;height:10px;border-radius:999px;overflow:hidden;background:#eef1f6}.obr-bar i{display:block;height:100%}
      .obr-resp{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px}.obr-rc{border:1px solid #e1e6ef;border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:9px}
      .obr-rh{display:flex;align-items:center;gap:10px}.obr-rh>div{flex:1;min-width:0}.obr-rh b{display:block;font-size:14px}.obr-rh small{font-size:12px;color:#5a6478}
      .obr-rh em{font-style:normal;font-family:'Space Grotesk',Inter,sans-serif;font-size:22px;font-weight:700;text-align:right;line-height:1}.obr-rh em small{display:block;font-family:Inter,sans-serif;font-size:10.5px;font-weight:500;color:#7b8699}
      .obr-nums{display:grid;grid-template-columns:1fr 1fr;gap:2px 10px;font-size:12px;color:#5a6478}.obr-nums b{font-size:13px}
      .obr-ob{display:flex;flex-direction:column;gap:11px}.obr-ot{display:flex;align-items:baseline;gap:8px;margin-bottom:5px}.obr-ot b{font-size:13.5px}.obr-ot span{flex:1;font-size:12px;color:#5a6478}.obr-ot em,.obr-cl em{font-style:normal;color:#c2362f;font-weight:600}
      .obr-ot strong{font-family:'Space Grotesk',Inter,sans-serif;font-size:15px}
      .obr-cl{display:flex;align-items:center;gap:10px;padding-bottom:9px;border-bottom:1px solid #eef1f6}.obr-cl:last-child{border:0;padding-bottom:0}.obr-cl>div{flex:1;min-width:0}.obr-cl b{display:block;font-size:13.5px}.obr-cl span{font-size:12px;color:#5a6478}.obr-cl strong{font-family:'Space Grotesk',Inter,sans-serif;font-size:18px}
      .obr-g2{grid-template-columns:1.4fr 1fr}
      @media(max-width:900px){.obr-ks{grid-template-columns:repeat(3,1fr)}.obr-g2{grid-template-columns:1fr}}
      @media(max-width:600px){.obr-topo{flex-direction:column;align-items:stretch}.obr-rosca{align-self:center}.obr-ks{grid-template-columns:repeat(2,1fr)}}
      .ob-lista{display:flex;flex-direction:column}
      .ob-row,.ob-cab{display:grid;grid-template-columns:minmax(0,2.1fr) minmax(0,2fr) minmax(0,1.3fr) 104px 132px;gap:12px;align-items:center;padding:7px 8px;border-bottom:1px solid #eef1f6}
      .ob-row.cd{grid-template-columns:52px minmax(0,2.1fr) minmax(0,2fr) minmax(0,1.3fr) 104px 132px}
      .ob-row{cursor:pointer;border-left:3px solid transparent}.ob-row:hover{background:#f8fafc}.ob-row.vencido{border-left-color:#d4453b}.ob-row.hoje{border-left-color:#ef8a12}
      .ob-cab{padding:4px 8px 6px;border-bottom:1px solid #e1e6ef;font-size:10.5px;letter-spacing:.05em;text-transform:uppercase;color:#7b8699;font-weight:700;cursor:default}
      .ob-row>div{min-width:0}.ob-c-ob b{display:block;font-size:13.5px;line-height:1.25;margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ob-c-ob small{display:block;font-size:11px;line-height:1.2;margin:0;padding:0;color:#7b8699}
      .ob-row{min-height:0}.ob-row>div{line-height:1.25}.ob-bt .cur{display:none}
      .ob-c-cli{font-size:13px;font-weight:600;color:#0A1630;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .ob-c-resp{display:flex;align-items:center;gap:6px;font-size:12.5px;color:#5a6478;white-space:nowrap;overflow:hidden}.ob-c-resp i{flex:0 0 24px;height:24px;border-radius:50%;background:#eef1f6;color:#0A1630;font-style:normal;font-size:10.5px;font-weight:700;display:flex;align-items:center;justify-content:center}.ob-c-resp span{overflow:hidden;text-overflow:ellipsis}
      .ob-c-dt b{font-family:'Space Grotesk',Inter,sans-serif;font-size:13.5px}.ob-row.vencido .ob-c-dt b{color:#c2362f}.ob-row.hoje .ob-c-dt b{color:#d96c00}
      .ob-c-sit .tag{display:inline-block;width:100%;text-align:center}.ob-c-ac{text-align:right}
      .ob-bt{width:100%;height:30px;border-radius:9px;font-size:12.5px;font-weight:700;cursor:pointer;background:#fff;white-space:nowrap;padding:0 8px}
      .ob-bt.ok{border:1.5px solid #13804a;color:#13804a}.ob-bt.ok:hover{background:#13804a;color:#fff}.ob-bt.rec{border:1.5px solid #0A1630;color:#0A1630}.ob-bt.rec:hover{background:#0A1630;color:#fff}
      .ob-feito{font-size:12px;color:#13804a;font-weight:700}
      .ob-grupo{display:flex;align-items:center;gap:8px;margin:12px 0 2px;padding:0 8px;font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.04em;color:#0A1630}.ob-grupo:first-of-type{margin-top:6px}
      .ob-grupo small{background:#eef1f6;border-radius:999px;padding:1px 8px;font-size:11px;color:#5a6478}.ob-grupo.b{color:#c2362f}.ob-grupo.b small{background:#fee2e2;color:#c2362f}.ob-grupo.w{color:#d96c00}.ob-grupo.w small{background:#fff1dc;color:#d96c00}
      @media(max-width:760px){.ob-cab{display:none}.ob-row,.ob-row.cd{grid-template-columns:minmax(0,1fr) 112px;grid-template-areas:'ob ac' 'cli sit';gap:2px 10px;padding:8px 6px}
        .ob-c-dt,.ob-c-resp{display:none}.ob-c-ob{grid-area:ob}.ob-c-cli{grid-area:cli;font-size:12px;font-weight:500;color:#5a6478}.ob-c-sit{grid-area:sit}.ob-c-ac{grid-area:ac}.ob-c-sit .tag{font-size:10.5px}.ob-bt{height:28px;font-size:12px}.ob-bt .lng{display:none}.ob-bt .cur{display:inline}}
      .ob-mok{color:#13804a;font-weight:700}.ob-msem{color:#b36200}.ob-bx>div{flex-wrap:wrap}.ob-bx small a{color:#c2362f}
      .obp{margin-bottom:10px}.obp-top{display:flex;align-items:flex-end;gap:10px;margin:0 0 8px}.obp-top>div:first-child{flex:1}.obp-top h3{margin:0;font-size:17px}.obp-top small{color:#5a6478;font-size:12.5px}
      .obp-g{display:grid;grid-template-columns:repeat(5,1fr);gap:10px}.obp-c{background:#fff;border:1px solid #e1e6ef;border-radius:16px;overflow:hidden;min-width:0;display:flex;flex-direction:column}
      .obp-h{text-align:center;padding:16px 8px 12px;border-bottom:1px solid #eef1f6}.obp-h span{display:block;font-weight:700;font-size:15px}.obp-h b{display:block;font-family:'Space Grotesk',Inter,sans-serif;font-size:52px;line-height:1.05;font-weight:700;margin:4px 0 2px}.obp-h small{font-size:11.5px;color:#5a6478}
      .obp-c.verde .obp-h{color:#13804a;background:linear-gradient(180deg,#eefbf2,#fff)}.obp-c.laranja .obp-h{color:#d96c00;background:linear-gradient(180deg,#fff5e8,#fff)}.obp-c.azul .obp-h{color:#1f6fd1;background:linear-gradient(180deg,#eef5ff,#fff)}
      .obp-c.roxo .obp-h{color:#6a4ce2;background:linear-gradient(180deg,#f3efff,#fff)}.obp-c.cinza .obp-h{color:#0A1630;background:linear-gradient(180deg,#f2f4f8,#fff)}
      .obp-l{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:7px 10px;border-bottom:1px solid #f1f3f7;font-size:12.5px;line-height:1.2}.obp-l:last-child{border:0}.ck{cursor:pointer}.obp-l.ck:hover{background:#f8fafc}.obp-h.ck:hover{filter:brightness(.98)}
      .obp-p{flex:0 0 auto;border-radius:999px;padding:2px 9px;font-weight:700;font-size:15px;color:#fff;font-family:'Space Grotesk',Inter,sans-serif;white-space:nowrap}.obp-p small{font-size:11px;font-weight:600;opacity:.9}
      .obp-p.az{background:#257de0}.obp-p.la{background:#ef8a12}.obp-p.vm{background:#d4453b}.obp-p.cz{background:#7b8699}
      .azt{color:#1f5fae}.lat{color:#b36200}.vmt{color:#c2362f}.czt{color:#5a6478}
      .ob-drop{display:flex!important;flex-direction:column;align-items:center;gap:4px;border:2px dashed #b9c3d6;border-radius:14px;padding:22px 12px;text-align:center;cursor:pointer;background:#f8fafc;margin:0;font-weight:500}
      .ob-drop b{font-size:16px}.ob-drop span{font-size:12.5px;color:#5a6478}.ob-drop.sobre{border-color:#13804a;background:#eefbf2}
      .ob-rl{display:flex;gap:10px;align-items:flex-start;padding:8px 4px;border-bottom:1px solid #eef1f6}.ob-rl>i{flex:0 0 26px;height:26px;border-radius:8px;display:flex;align-items:center;justify-content:center;font-style:normal;font-weight:800;background:#eef1f6}
      .ob-rl.g>i{background:#dcfce7;color:#13804a}.ob-rl.w>i{background:#fef3c7;color:#b07800}.ob-rl.b>i{background:#fee2e2;color:#c2362f}.ob-rl b{display:block;font-size:13.5px;word-break:break-all}.ob-rl span{font-size:12.5px;color:#5a6478}.ob-rl span b{display:inline;word-break:normal;color:#0A1630}
      .ob-bxr{display:flex;align-items:center;gap:10px;background:#f4f6fa;border-radius:12px;padding:8px 12px;margin:8px 0}.ob-bxr>div{flex:1}.ob-bxr b{display:block;font-size:14px}.ob-bxr span{font-size:12.5px;color:#5a6478}
      .ob-bx{max-height:52vh;overflow:auto;border:1px solid #e1e6ef;border-radius:12px;padding:4px 10px}.ob-bx>div{display:flex;align-items:center;gap:10px;padding:5px 0;border-bottom:1px solid #eef1f6}.ob-bx>div:last-child{border:0}
      .ob-bx span{flex:1;min-width:0}.ob-bx b{display:block;font-size:13.5px}.ob-bx small{font-size:11px;color:#5a6478}.ob-bx select{flex:0 0 175px;height:32px;padding:4px 8px;font-size:13px;min-height:0}
      @media(max-width:1100px){.obp-g{grid-template-columns:repeat(3,1fr)}}
      @media(max-width:760px){.obp-g{grid-template-columns:repeat(2,1fr);gap:8px}.obp-h b{font-size:40px}.obp-h{padding:10px 6px 8px}.obp-l{padding:6px 8px;font-size:12px}.ob-kpis,.ob-ficha{grid-template-columns:repeat(2,1fr)}.ob-oblist,.ob-grid{grid-template-columns:1fr}.ob-mes b{min-width:0;font-size:14px}.ob-tab>div{font-size:13px}}`;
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
    const zona = ev => ev.target && ev.target.closest && ev.target.closest('#obDrop');
    document.addEventListener('dragover', ev => { const z = zona(ev); if (!z || !ativo()) return; ev.preventDefault(); z.classList.add('sobre'); });
    document.addEventListener('dragleave', ev => { const z = zona(ev); if (z) z.classList.remove('sobre'); });
    document.addEventListener('drop', ev => { const z = zona(ev); if (!z || !ativo()) return; ev.preventDefault(); z.classList.remove('sobre'); processarRecibos((ev.dataTransfer || {}).files || []); });
    document.addEventListener('change', ev => {
      const t = ev.target; if (!ativo()) return;
      if (t.id === 'obResp'){ S.obResp = t.value; S.obLim = 40; render(); }
      else if (t.id === 'obTResp'){ S.obTResp = t.value; render(); }
      else if (['obcReg', 'obcFolha', 'obcRet'].includes(t.id)) atualizarListaOb();
      else if (t.id === 'obRecArq'){ const f = [...(t.files || [])]; t.value = ''; processarRecibos(f); }
      else if (t.id === 'obEntArq'){ const f = (t.files || [])[0], n = $('#obEntArqNome'); if (n) n.textContent = f ? '📎 ' + f.name : ''; }
      else if (t.id === 'obkCli'){ const c = cliDe(t.value), d = $('#obkDoc'); if (c && d && !d.value) d.value = fmtDoc(c.doc); }
    });
  }

  async function acoes(a, t, id){
    switch (a){
      case 'obMes': { const d = Number(t.dataset.d); S.obMes = d === 0 ? null : somaMes(mesSel(), d); S.obLim = 40; render(); return true; }
      case 'obFiltro': S.obFiltro = t.dataset.f; S.obBusca = ''; S.obLim = 40; render(); return true;
      case 'obIr': S.tab = 'ob_obrigacoes'; S.obFiltro = t.dataset.f; S.obMes = t.dataset.m && t.dataset.m !== hojeISO().slice(0, 7) ? t.dataset.m : null; S.obBusca = ''; render(); window.scrollTo(0, 0); return true;
      case 'obIrTar': S.tab = 'ob_tarefas_v'; S.obTFiltro = t.dataset.f; render(); window.scrollTo(0, 0); return true;
      case 'obPMes': { const d = Number(t.dataset.d), base = /^\d{4}-\d{2}$/.test(S.obPMes || '') ? S.obPMes : hojeISO().slice(0, 7); S.obPMes = d === 0 ? null : somaMes(base, d); render(); return true; }
      case 'obIrCert': S.tab = 'ob_certificados'; S.obCFiltro = 'atencao'; render(); window.scrollTo(0, 0); return true;
      case 'obLink': window.open(t.getAttribute('href'), '_blank', 'noopener'); return true;
      case 'obMais': S.obLim = (S.obLim || 40) + 40; render(); return true;
      case 'obVer': verOb(t); return true;
      case 'obEntregar': { const m = modeloDe(t.dataset.m); if (m && souFunc() && exigeRecibo(m)){ closeModal(); anexarRecibo(t); } else formEntrega(t, false); return true; }
      case 'obModeloRec': enviarModeloRecibo(id); return true;
      case 'obModeloTirar': await tirarModeloRecibo(id); return true;
      case 'obClique': await baixaClique(t); return true;
      case 'obAnexarRec': anexarRecibo(t); return true;
      case 'obRecEscolher': await recEscolher(id, t); return true;
      case 'obRecDesfazer': await recDesfazer(id); return true;
      case 'obRecTirar': S.obRecLote = (S.obRecLote || []).filter(x => x.id !== id); render(); return true;
      case 'obRecLimpar': S.obRecLote = []; render(); return true;
      case 'obRecExemplo': reciboExemplo(); return true;
      case 'obBaixaCfg': formBaixaCfg(); return true;
      case 'fecharModal': closeModal(); return true;
      case 'obBaixaSalvar': await salvarBaixaCfg(t); return true;
      case 'obDispensar': formEntrega(t, true); return true;
      case 'obSalvarEnt': await salvarEntrega(t); return true;
      case 'obVerAnexo': await verAnexo(id); return true;
      case 'obVerAnexoTar': await verAnexo(id, true); return true;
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
      case 'obCertLer': await lerCertificado(t); return true;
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
        if (confirm(m.padrao ? 'Voltar esta obrigação ao prazo padrão? (a forma de baixa volta ao padrão do escritório)' : 'Excluir esta obrigação? As baixas já registradas ficam guardadas.') && await safe(() => del('ob_modelos', id), m.padrao ? 'Prazo padrão de volta.' : 'Obrigação excluída.')) closeModal(); return true; }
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
    add('ob_modelos', { id:'p_iss', nome:'ISS próprio (prefeitura)', desc:'Guia do ISS dos prestadores de serviço', per:'mensal', k:1, dia:10, aj:'prox', quem:['presumido', 'real'], baixa:'recibo', chave:'ISSQN, ISS' });
    // forma de baixa do exemplo: padrão com um clique; DAS, DCTFWeb e EFD-Reinf só com o recibo
    add('ob_modelos', { id:'_cfg', baixa_padrao:'clique' }); ['das', 'dctfweb', 'reinf'].forEach(id => add('ob_modelos', { id, baixa:'recibo' }));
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
    // o funcionário não tem o Início do sistema: ganha o Início do módulo (painel de indicadores + quadro do recibo), que vira a primeira tela dele
    get abas(){ return [...(S.papel === 'operador' ? [['ob_inicio', 'Início', true]] : []), ['ob_obrigacoes', 'Obrigações', true], ['ob_tarefas_v', 'Tarefas', true], ['ob_certificados', 'Certificados', true], ['ob_clientes_v', 'Clientes', true]]; },
    // escritório não vende produtos: fica Início, as abas do módulo, Relatórios e Empresa
    esconder:['nfe', 'clientes', 'venda', 'notas', 'compras', 'produtos', 'caixa', 'financeiro'],
    views:{ ob_inicio:pg(inicioHtml), ob_obrigacoes:pg(vObrigacoes), ob_tarefas_v:pg(vTarefas), ob_certificados:pg(vCertificados), ob_clientes_v:pg(vClientes), relatorios:pg(vRelatorios) },
    icones:{ ob_inicio:'<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>', ob_obrigacoes:'<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M8 15l2 2 4-4"/>',
      ob_tarefas_v:'<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/>',
      ob_certificados:'<circle cx="12" cy="9" r="6"/><path d="M8.5 13.5L7 22l5-3 5 3-1.5-8.5"/>',
      ob_clientes_v:'<path d="M3 21h18M5 21V7l7-4 7 4v14"/><path d="M9 21v-6h6v6"/>' },
    // funcionário: dá baixa, cuida de tarefas, cadastra cliente e certificado; obrigações próprias e excluir: gerente/dono
    perm:{ obCliExcluir:'empresa', obCertExcluir:'empresa', obModNovo:'empresa', obModEditar:'empresa', obModSalvar:'empresa', obModExcluir:'empresa', obModPadrao:'empresa', obBaixaCfg:'empresa', obBaixaSalvar:'empresa', obModeloRec:'empresa', obModeloTirar:'empresa' },
    acoes, inicioHtml:pg(inicioHtml), empresaHtml, demoDados,
    equipeTextos:() => ({ titulo:'Equipe do escritório', um:'funcionário', Um:'Funcionário', varios:'funcionários', renomear:true,
      texto:'Cada funcionário entra com o nome e a senha dele (sem e-mail), vê as obrigações e tarefas do escritório (já filtradas pelas que são dele), dá baixa com o comprovante e cuida dos certificados. Ele não vê os dados da empresa.' }),
    _teste:{ OB_PADRAO, calcular, vencimentosNoMes, aplica, ajusta, ultimoUtil, nUtil, somaMes, certSit, tarSit, idEntrega, identificarRecibo, indicadores, palavrasModelo, compsDe, modoBaixa } // usado pelos testes automáticos
  };
});
