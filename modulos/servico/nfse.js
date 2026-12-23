/* =====================================================================
   NotaOne — MÓDULO SERVIÇO › EMISSOR DE NFS-e (pedido do Lucas, 02/12/2026)
   Para ESCRITÓRIO DE CONTABILIDADE: cadastra as empresas clientes (sem limite de empresas no plano de R$ 159,90)
   e emite a NFS-e do Padrão Nacional de cada uma, num lugar só.
   A emissão é feita pela API da Notaas (servidor: api/_nfse.js, rota /api/evento tipo 'nfse').
   Certificado: o do escritório (procuração eletrônica da Receita, serviço NFS-e — código 00233)
   vale para todas as empresas clientes; ou o certificado A1 da própria empresa cliente.
   Tudo o que é só deste módulo fica neste arquivo.
   Usa as funções do núcleo (index.html): S, put, del, esc, num, isoNow, dataBR, fld, sel, openModal,
   closeModal, mhead, toast, safe, val, $, dig, fmtDoc, pode, render, emp, api, brl, dKpi, dBarrasH,
   dBarrasV, dVazio, dUltMeses, cnpjOk, cpfOk, buscarCep, lerBase64, clone.
   Coleções (empresas/<id>/...): ns_empresas, ns_notas e ns_recebidas (só o servidor grava), ns_tomadores (a equipe grava).
   ===================================================================== */
(window.NOTAONE_MODULOS = window.NOTAONE_MODULOS || []).push(() => {
  const hojeISO = () => isoNow().slice(0, 10);
  const mesAtual = () => hojeISO().slice(0, 7);
  const r2 = v => Math.round((Number(v) || 0) * 100) / 100;
  const pct = v => String(r2(v)).replace('.', ',') + '%';
  const MES = ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
  const mesNome = m => m ? MES[+m.slice(5, 7) - 1] + '/' + m.slice(0, 4) : '';
  const fone = t => { const d = dig(t); return d.length >= 10 ? (d.startsWith('55') ? d : '55' + d) : ''; };
  const docOk = d => { d = dig(d); return d.length === 14 ? cnpjOk(d) : d.length === 11 ? cpfOk(d) : false; };
  // CST do PIS/COFINS (tabela da Receita) — para empresa do regime normal
  const CST_PIS = [['', '— não informar —'], ['01', '01 · Tributável (alíquota básica)'], ['02', '02 · Tributável (alíquota diferenciada)'], ['03', '03 · Tributável (por unidade)'], ['04', '04 · Monofásica (alíquota zero)'],
    ['05', '05 · Substituição tributária'], ['06', '06 · Alíquota zero'], ['07', '07 · Isenta'], ['08', '08 · Sem incidência'], ['09', '09 · Com suspensão'], ['49', '49 · Outras saídas'], ['99', '99 · Outras operações']];
  const fmtPct = v => v ? String(v).replace('.', ',') : '';
  // nota antiga/rejeitada: lê os tributos federais do que foi enviado
  const fedEnvio = n => { const v = (n.envio || {}).valores || {}, pc = v.pisCofins || {};
    const o = { pis_cst:pc.cst || '', aliq_pis:pc.aliquotaPis || 0, aliq_cofins:pc.aliquotaCofins || 0, ret_irrf:v.retencaoIrrf || 0, ret_cp:v.retencaoCp || 0, ret_csll:v.retencaoCsll || 0, ret_pis:v.retencaoPis || 0, ret_cofins:v.retencaoCofins || 0 };
    return Object.values(o).some(x => x) ? o : null; };
  // regime do prestador (revisão de 08/12/2026): guardado por nome; cadastros antigos usavam '1' = Simples/MEI, '2' = excesso, '3' = normal
  const REGIME = { simples:'Simples Nacional (ME/EPP)', mei:'MEI', excesso:'Simples — excesso de sublimite', normal:'Regime normal (Lucro Presumido/Real)' };
  const regimeDe = c => { const r = String((c || {}).regime || ''); return REGIME[r] ? r : ({ '1':'simples', '2':'excesso', '3':'normal' })[r] || ''; };
  const nomeRegime = c => REGIME[regimeDe(c)] || 'regime não informado';
  const ehSN = c => ['simples', 'excesso'].includes(regimeDe(c));
  // como o ISS é pago no Simples (regApTribSN) e regime especial de tributação do ISS (regEspTrib)
  const REG_ISS = [['1', 'No DAS (federais e ISS juntos)'], ['2', 'Federais no DAS e ISS fora (guia da prefeitura)'], ['3', 'Federais e ISS fora do DAS']];
  const REG_ESP = [['0', 'Nenhum'], ['1', 'Ato cooperado (cooperativa)'], ['2', 'Estimativa'], ['3', 'Microempresa municipal'], ['4', 'Notário ou registrador'], ['5', 'Profissional autônomo'], ['6', 'Sociedade de profissionais']];
  const tagRegime = c => { const r = regimeDe(c); return `<span class="tag ${r === 'normal' ? 'w' : r ? 'g' : 'b'}">${({ normal:'Regime normal', mei:'MEI', excesso:'Simples (sublimite)', simples:'Simples' })[r] || 'sem regime'}</span>`; };

  const clientes = () => (S.ns_empresas || []).slice().sort((a, b) => (a.fantasia || a.razao || '').localeCompare(b.fantasia || b.razao || ''));
  const ativos = () => clientes().filter(c => c.ativo !== false);
  const notas = () => (S.ns_notas || []).slice().sort((a, b) => String(b.criada_em || '').localeCompare(String(a.criada_em || '')));
  const tomadores = () => (S.ns_tomadores || []).slice().sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
  const ambiente = () => (emp() || {}).nfse_ambiente === 'homologacao' ? 'homologacao' : 'producao'; // produção por padrão (pedido do Lucas, 02/12/2026)
  const nomeCli = c => (c && (c.fantasia || c.razao)) || '';
  const cliDe = id => (S.ns_empresas || []).find(c => c.id === id);

  // situação da nota
  const SIT = { processando:['Enviando…','w'], autorizada:['Autorizada','g'], rejeitada:['Recusada','b'], erro_envio:['Erro no envio','b'], cancelando:['Cancelando…','w'], cancelada:['Cancelada',''] };
  const tagSit = n => { const s = SIT[n.status] || [n.status, '']; return `<span class="tag ${s[1]}">${s[0]}</span>`; };
  const valida = n => n.status === 'autorizada';
  const problema = n => ['rejeitada', 'erro_envio'].includes(n.status);
  const certTxt = c => { const k = (c.cert || {}).modo; if (!k) return ['sem certificado', 'b']; const d = (c.cert || {}).valido_ate;
    const dias = d ? Math.floor((Date.parse(d) - Date.now()) / 864e5) : null;
    if (dias !== null && dias < 0) return ['certificado vencido', 'b'];
    return [(k === 'procuracao' ? 'procuração' : 'certificado próprio') + (d ? ' até ' + dataBR(String(d).slice(0, 10)) : ''), dias !== null && dias <= 30 ? 'w' : 'g']; };

  // chamada ao servidor (no modo de teste do Painel tudo é simulado aqui mesmo)
  async function nfse(acao, dados = {}){
    if (S.demo) return demo(acao, dados);
    return api('evento', { tipo:'nfse', acao, empresa_id:S.empId, ...dados });
  }

  /* ---------------- Notas de serviço ---------------- */
  function vNotas(){
    estilo();
    const q = (S.nsBusca || '').trim().toLowerCase(), m = S.nsMes === undefined ? mesAtual() : S.nsMes, fc = S.nsCli || '', fs = S.nsSit || '';
    const L = notas();
    const meses = [...new Set([mesAtual(), ...L.map(n => (n.criada_em || '').slice(0, 7))].filter(Boolean))].sort().reverse();
    const doMes = L.filter(n => !m || (n.criada_em || '').slice(0, 7) === m);
    const lista = (q ? L : doMes).filter(n => !fc || n.cliente_id === fc)
      .filter(n => !fs || (fs === 'problema' ? problema(n) : n.status === fs))
      .filter(n => !q || [n.numero, n.cliente_nome, n.tomador && n.tomador.nome, n.tomador && n.tomador.doc, n.servico && n.servico.descricao, n.chave].some(x => String(x || '').toLowerCase().includes(q)) || (dig(q) && dig((n.tomador || {}).doc).includes(dig(q))));
    const aut = doMes.filter(valida), prob = L.filter(problema), lim = S.nsLim || 30;
    const semEmp = !ativos().length;
    return `<div class="row" style="align-items:center"><h2 style="flex:1">Notas emitidas</h2>${pode('emitir') && !semEmp ? '<button class="btn pri" data-act="nsNova" style="flex:0 0 auto">+ Nova NFS-e</button>' : ''}</div>
    ${faixaAmbiente()}
    ${semEmp ? `<div class="msg info">Comece cadastrando os <b>prestadores de serviços</b> (as empresas clientes do escritório). ${pode('empresa') ? '<button class="btn sm pri" data-act="nsEmpNova">+ Cadastrar prestador</button>' : ''}</div>` : ''}
    <div class="dsh-kpis">${dKpi('Notas autorizadas', aut.length, m ? 'em ' + mesNome(m) : 'em todos os meses', '#13804a')}${dKpi('Valor dos serviços', brl(aut.reduce((a, n) => a + num(n.valor), 0)), m ? mesNome(m) : 'total', '#257de0')}${dKpi('ISS das notas', brl(aut.reduce((a, n) => a + num(n.iss), 0)), 'retido ' + brl(aut.filter(n => n.iss_retido).reduce((a, n) => a + num(n.iss), 0)), '#6a4ce2')}${dKpi('Com problema', prob.length, prob.length ? 'toque para ver' : 'nenhuma 👏', prob.length ? '#c2362f' : '#0A1630')}</div>
    <div class="card"><div class="row" style="margin:0;flex-wrap:wrap"><input id="nsBusca" placeholder="Buscar por nº, tomador, CPF/CNPJ ou serviço…" value="${esc(S.nsBusca || '')}" autocomplete="off" style="flex:3;min-width:200px">
      <select id="nsMes" style="flex:1;min-width:120px"><option value="">Todos os meses</option>${meses.map(x => `<option value="${x}" ${m === x ? 'selected' : ''}>${mesNome(x)}</option>`).join('')}</select>
      <select id="nsCli" style="flex:1;min-width:150px"><option value="">Todas as empresas</option>${clientes().map(c => `<option value="${esc(c.id)}" ${fc === c.id ? 'selected' : ''}>${esc(nomeCli(c))}</option>`).join('')}</select></div>
      <div class="seg" style="margin-top:8px;flex-wrap:wrap">${[['', 'Todas'], ['autorizada', 'Autorizadas'], ['processando', 'Enviando'], ['problema', 'Com problema'], ['cancelada', 'Canceladas']].map(([k, l]) => `<button data-act="nsSit" data-s="${k}" class="${fs === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${q ? '<p class="small" style="margin:6px 0 0">Buscando em todos os meses.</p>' : ''}</div>
    <div class="card">${lista.length ? `<div class="fin-lista">${lista.slice(0, lim).map(n => `
      <div class="fin-l nt-l ${problema(n) ? 'vencido' : n.status === 'processando' ? 'hoje' : ''}" data-act="nsVer" data-id="${esc(n.id)}">
        <div class="fin-v">${(n.criada_em || '').slice(8, 10)}/${(n.criada_em || '').slice(5, 7)}<small>${String(n.criada_em || '').slice(11, 16)}</small></div>
        <div class="fin-d"><b>${n.numero ? 'NFS-e nº ' + esc(n.numero) + ' · ' : ''}${esc(n.cliente_nome)}</b><span>para ${esc((n.tomador || {}).nome || 'consumidor não identificado')} · ${esc(String((n.servico || {}).descricao || '').slice(0, 60))}</span></div>
        <div class="fin-r"><b style="white-space:nowrap">${brl(n.valor)}</b> ${tagSit(n)}</div></div>`).join('')}</div>
      ${lista.length > lim ? `<div class="actions"><button class="btn" data-act="nsMais">Mostrar mais (${lista.length - lim})</button></div>` : ''}`
      : `<p class="empty">${L.length ? 'Nenhuma nota neste filtro.' : semEmp ? 'Depois de cadastrar as empresas, as notas aparecem aqui.' : 'Nenhuma nota ainda. Toque em <b>+ Nova NFS-e</b>.'}</p>`}</div>`;
  }
  const faixaAmbiente = () => ambiente() === 'producao' ? '' : `<div class="msg warn" style="margin-bottom:10px"><b>Ambiente de teste (homologação):</b> as notas não têm valor fiscal. ${pode('empresa') ? 'Para emitir de verdade, mude em <b>Empresa → Emissor de NFS-e</b>.' : ''}</div>`;

  /* ---------------- Nova NFS-e ---------------- */
  function formNota(base){
    estilo();
    const A = ativos(); if (!A.length) return toast('Cadastre primeiro uma empresa cliente.');
    base = base || {};
    const c = cliDe(base.cliente_id || S.nsCli) || A[0], p = c.padrao || {}, t = base.tomador || {};
    S.nsForm = { cliente_id:c.id };
    const E = t.endereco || {}, S_ = base.servico || {};
    const aliq = regimeDe(c) === 'mei' ? '0' : base.aliquota !== undefined ? String(base.aliquota).replace('.', ',') : p.aliquota !== '' && p.aliquota !== undefined ? String(p.aliquota).replace('.', ',') : '';
    // formulário compacto (pedido do Lucas, 02/12/2026): 3 ou 4 campos por linha no computador
    openModal(`${mhead('Nova NFS-e')}<div class="ns-form">
      ${ambiente() !== 'producao' ? '<div class="msg warn">Ambiente de teste: a nota não tem valor fiscal.</div>' : ''}
      <h3>1. Quem presta o serviço</h3>
      <div><label for="nsfCliBusca">Empresa (prestador) * <span class="small" style="font-weight:400">· digite o nome ou o CNPJ</span></label>
        <div class="ncl-campo"><input id="nsfCliBusca" value="${esc(rotuloCli(c))}" autocomplete="off" placeholder="buscar empresa pelo nome ou CNPJ"><span class="ncl-seta">▾</span></div>
        <input type="hidden" id="nsfCli" value="${esc(c.id)}"></div>
      <div id="nsfCert">${avisoCert(c)}</div>
      <h3>2. Tomador (quem contratou)</h3>
      <div class="ns-r3"><div><label for="nsfTomBusca">Buscar tomador já usado</label><input id="nsfTomBusca" list="nsfTomLista" placeholder="nome ou CPF/CNPJ" autocomplete="off">
        <datalist id="nsfTomLista">${tomadores().map(x => `<option value="${esc(x.nome)} · ${esc(fmtDoc(x.doc))}">`).join('')}</datalist></div>
        ${fld('nsfTomDoc', 'CPF ou CNPJ', t.doc ? fmtDoc(t.doc) : '', 'inputmode="numeric" autocomplete="off" placeholder="vazio = não identificado"')}${fld('nsfTomNome', 'Nome / razão social', t.nome)}</div>
      <div class="ns-r3">${fld('nsfTomEmail', 'E-mail (recebe a nota)', t.email, 'type="email"')}${fld('nsfTomFone', 'WhatsApp', t.telefone, 'inputmode="tel"')}<div><label>&nbsp;</label><label class="chk"><input type="checkbox" id="nsfGuardar" checked> Guardar tomador</label></div></div>
      <details class="ns-det"><summary>Endereço do tomador (opcional)</summary>
        <div class="ns-r3">${fld('nsfTomCep', 'CEP', E.cep, 'inputmode="numeric"')}${fld('nsfTomLog', 'Rua', E.logradouro)}${fld('nsfTomNum', 'Número', E.numero)}</div>
        <div class="ns-r3">${fld('nsfTomBai', 'Bairro', E.bairro)}${fld('nsfTomCid', 'Cidade', E.cidade)}${fld('nsfTomUf', 'UF', E.uf, 'maxlength="2"')}</div></details>
      <h3>3. Serviço</h3>
      <div><label for="nsfDesc">Descrição do serviço *</label><textarea id="nsfDesc" rows="2" placeholder="ex.: Serviços de consultoria contábil referentes a novembro/2026">${esc(S_.descricao || p.descricao || '')}</textarea></div>
      <div class="ns-r3">${fld('nsfCod', 'Código do serviço (nacional)', S_.codigo || p.codigo || '', 'inputmode="numeric" maxlength="6" placeholder="6 dígitos"')}${fld('nsfComp', 'Competência', base.competencia || mesAtual(), 'type="month"')}${fld('nsfInfo', 'Informações complementares', S_.info || '', 'placeholder="opcional"')}</div>
      <h3>4. Valores</h3>
      <div class="ns-r4">${fld('nsfValor', 'Valor do serviço *', base.valor ? fmtRS(base.valor) : '', 'data-rs inputmode="decimal"')}${fld('nsfDescNt', 'Desconto', base.desconto ? fmtRS(base.desconto) : '', 'data-rs inputmode="decimal"')}${fld('nsfAliq', 'Alíquota ISS (%)', aliq, 'inputmode="decimal" placeholder="ex.: 2"')}<div><label>&nbsp;</label><label class="chk"><input type="checkbox" id="nsfRetido" ${base.iss_retido ? 'checked' : ''}> ISS retido</label></div></div>
      ${blocoTributos(c, base)}
      <div id="nsfResumo" class="ns-resumo"></div>
      <div id="errM"></div>
      <div class="actions"><button class="btn pri" data-act="nsEmitir">Emitir NFS-e</button></div></div>`);
    $('#mbox').classList.add('compacto');
    resumoForm();
  }
  // 5. Tributos federais e IBS/CBS (pedido do Lucas, 03/12/2026: o DANFSe tem esses quadros e a empresa do regime normal precisa preencher)
  function blocoTributos(c, base){
    const p = c.padrao || {}, F = base.federais || null, I = base.ibscbs || {};
    const temPadrao = p.pis_cst || p.aliq_pis || p.aliq_cofins || ['pr_irrf', 'pr_cp', 'pr_csll', 'pr_pis', 'pr_cofins'].some(k => p[k]);
    if (regimeDe(c) === 'mei') return `<div id="nsfTrib" class="small" style="margin:8px 0 0">MEI: a nota não leva tributos federais nem PIS/COFINS (tudo é pago no DAS).</div>`;
    const aberto = !!F || regimeDe(c) === 'normal' || temPadrao;
    const vR = k => F ? (F[k] ? fmtRS(F[k]) : '') : '';
    S.nsRetAuto = !F; // nota nova: as retenções acompanham o valor pelos % do padrão (enquanto ninguém mexer nelas)
    return `<details class="ns-det" id="nsfTrib" ${aberto ? 'open' : ''}><summary><b>5. Tributos federais e IBS/CBS</b> <span class="small">${regimeDe(c) === 'normal' ? '· empresa do regime normal: confira' : '· Simples: o PIS/COFINS próprio fica em branco; as retenções, só se o tomador reter'}</span></summary>
      <p class="small" style="margin:6px 0 2px"><b>PIS/COFINS — débito de apuração própria</b></p>
      <div class="ns-r4">${sp2(sel('nsfPisCst', 'CST PIS/COFINS', F ? F.pis_cst || '' : p.pis_cst || '', CST_PIS))}${fld('nsfAPis', 'Alíquota PIS (%)', fmtPct(F ? F.aliq_pis : p.aliq_pis), 'inputmode="decimal"')}${fld('nsfACof', 'Alíquota COFINS (%)', fmtPct(F ? F.aliq_cofins : p.aliq_cofins), 'inputmode="decimal"')}</div>
      <p class="small" style="margin:8px 0 2px"><b>Retenções na fonte</b> (R$) <label class="chk" style="display:inline-flex;margin:0 0 0 10px"><input type="checkbox" id="nsfRetFed" ${F ? (['ret_irrf', 'ret_cp', 'ret_csll', 'ret_pis', 'ret_cofins'].some(k => F[k]) ? 'checked' : '') : ['pr_irrf', 'pr_cp', 'pr_csll', 'pr_pis', 'pr_cofins'].some(k => p[k]) ? 'checked' : ''}> Tomador retém (calcula pelos % do prestador)</label></p>
      <div class="ns-r4 ns-r5">${fld('nsfRIr', 'IRRF', vR('ret_irrf'), 'data-rs data-ret inputmode="decimal"')}${fld('nsfRCp', 'INSS / CP', vR('ret_cp'), 'data-rs data-ret inputmode="decimal"')}${fld('nsfRCsll', 'CSLL', vR('ret_csll'), 'data-rs data-ret inputmode="decimal"')}${fld('nsfRPis', 'PIS retido', vR('ret_pis'), 'data-rs data-ret inputmode="decimal"')}${fld('nsfRCof', 'COFINS retida', vR('ret_cofins'), 'data-rs data-ret inputmode="decimal"')}</div>
      <p class="small" style="margin:8px 0 2px"><b>IBS/CBS</b> · vem do cadastro do prestador; mude só se esta nota for diferente</p>
      <div class="ns-r4">${fld('nsfCst', 'CST IBS/CBS', I.cst || p.cst_ibscbs || '', 'inputmode="numeric" maxlength="3" placeholder="padrão"')}${fld('nsfClass', 'cClassTrib', I.classificacaoTributaria || p.cclasstrib || '', 'inputmode="numeric" maxlength="6" placeholder="padrão"')}${fld('nsfIndOp', 'cIndOp', I.indicadorOperacao || p.indop || '', 'inputmode="numeric" maxlength="6" placeholder="padrão"')}<div></div></div>
      <p class="small" style="margin:4px 0 0">Os valores do IBS e da CBS (base, alíquotas e valor apurado) são calculados pelo Emissor Nacional a partir do CST e do cClassTrib.</p></details>`;
  }
  // retenções pelos % do prestador (só enquanto o usuário não mexeu nelas)
  function calcRetencoes(forcar){
    const c = cliDe(val('nsfCli')); if (!c || !$('#nsfRetFed')) return;
    const p = c.padrao || {}, on = $('#nsfRetFed').checked, base = Math.max(0, rs(val('nsfValor')) - rs(val('nsfDescNt')));
    if (!forcar && !S.nsRetAuto) return;
    [['nsfRIr', 'pr_irrf'], ['nsfRCp', 'pr_cp'], ['nsfRCsll', 'pr_csll'], ['nsfRPis', 'pr_pis'], ['nsfRCof', 'pr_cofins']].forEach(([id, k]) => {
      const el = $('#' + id); const v = on && num(p[k]) > 0 ? r2(base * num(p[k]) / 100) : 0; el.value = v > 0 ? fmtRS(v) : ''; });
  }
  function federaisForm(){
    if (!$('#nsfTrib')) return null;
    const o = { pis_cst:val('nsfPisCst'), aliq_pis:num(val('nsfAPis')), aliq_cofins:num(val('nsfACof')),
      ret_irrf:rs(val('nsfRIr')), ret_cp:rs(val('nsfRCp')), ret_csll:rs(val('nsfRCsll')), ret_pis:rs(val('nsfRPis')), ret_cofins:rs(val('nsfRCof')) };
    return Object.values(o).some(x => x) ? o : null;
  }
  // busca do prestador ao digitar (pedido do Lucas, 03/12/2026): nome ou CNPJ, com ou sem pontuação
  const rotuloCli = x => nomeCli(x) + ' · ' + fmtDoc(x.doc);
  function acharCli(txt){
    const t = String(txt || '').trim(); if (!t) return null;
    const A = ativos(), exato = A.find(x => rotuloCli(x) === t); if (exato) return exato;
    const sem = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const d = dig(t), q = sem(t);
    const ach = A.filter(x => (d.length >= 3 && dig(x.doc).includes(d)) || sem(nomeCli(x) + ' ' + (x.razao || '')).includes(q));
    return ach.length === 1 ? ach[0] : null;
  }
  // lista bonita das empresas (pedido do Lucas, 03/12/2026: no lugar da lista padrão do navegador)
  function filtrarCli(txt){
    const sem = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const q = sem(String(txt || '').trim()), d = dig(txt);
    if (!q) return ativos();
    return ativos().filter(x => (d.length >= 2 && dig(x.doc).includes(d)) || sem(nomeCli(x) + ' ' + (x.razao || '') + ' ' + (x.municipio || '')).includes(q));
  }
  const CORES_CLI = ['#2563eb', '#0d9488', '#7c3aed', '#db2777', '#ea580c', '#0891b2', '#65a30d', '#4f46e5'];
  function mostrarCliLista(t){
    let box = document.getElementById('nsCliLista');
    if (!box){ box = document.createElement('div'); box.id = 'nsCliLista'; document.body.appendChild(box); }
    const L = filtrarCli(t.value), atual = val('nsfCli');
    if (!(S.nsCliSel >= 0 && S.nsCliSel < L.length)) S.nsCliSel = Math.max(0, L.findIndex(x => x.id === atual));
    const r = t.getBoundingClientRect();
    Object.assign(box.style, { display:'block', left:r.left + 'px', top:(r.bottom + 6) + 'px', width:r.width + 'px', maxHeight:Math.max(180, innerHeight - r.bottom - 24) + 'px' });
    box.innerHTML = `<div class="ncl-h">${L.length} ${L.length === 1 ? 'empresa' : 'empresas'}${t.value.trim() ? ' encontrada' + (L.length === 1 ? '' : 's') : ''}</div>`
      + (L.length ? L.map((x, i) => { const [ct, ck] = certTxt(x), nm = nomeCli(x), ini = nm.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
        const cor = CORES_CLI[[...String(nm + x.doc)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 9973, 7) % CORES_CLI.length];
        return `<div class="ncl-o${i === S.nsCliSel ? ' sel' : ''}${x.id === atual ? ' atual' : ''}" data-id="${esc(x.id)}" data-i="${i}">
          <span class="ncl-av" style="background:${cor}">${esc(ini || '?')}</span>
          <span class="ncl-t"><b>${esc(nm)}</b><small title="${esc(x.municipio ? x.municipio + '/' + (x.uf || '') : '')}">${esc(fmtDoc(x.doc))}</small></span>
          <span class="ncl-tags">${tagRegime(x)}<span class="tag ${ck}">${esc(ct)}</span></span>
          ${x.id === atual ? '<span class="ncl-ok">✓</span>' : ''}</div>`; }).join('')
      : '<div class="ncl-vazio">Nenhuma empresa com esse nome ou CNPJ.</div>');
    const s = box.querySelector('.ncl-o.sel'); if (s) s.scrollIntoView({ block:'nearest' });
  }
  function esconderCliLista(){ const b = document.getElementById('nsCliLista'); if (b) b.style.display = 'none'; S.nsCliSel = -1; }
  function escolherCliLista(id){
    const c = cliDe(id), t = $('#nsfCliBusca'); if (!c || !t) return;
    t.value = rotuloCli(c); t.dataset.antes = t.value; if (c.id !== val('nsfCli')) trocarCli(c);
    esconderCliLista(); t.blur();
  }
  function trocarCli(c){
    const p = (c || {}).padrao || {};
    $('#nsfCli').value = c ? c.id : '';
    $('#nsfCert').innerHTML = c ? avisoCert(c) : '<p class="small" style="margin:2px 0 0;color:#b45309">Escolha a empresa na lista.</p>';
    if (!c) return;
    if (p.codigo) $('#nsfCod').value = p.codigo; if (p.aliquota !== '' && p.aliquota !== undefined) $('#nsfAliq').value = String(p.aliquota).replace('.', ',');
    if (regimeDe(c) === 'mei') $('#nsfAliq').value = '0';
    if (p.descricao && !val('nsfDesc')) $('#nsfDesc').value = p.descricao;
    const tb = $('#nsfTrib'); if (tb){ const aberto = tb.open; tb.outerHTML = blocoTributos(c, {}); if (aberto) $('#nsfTrib').open = true; calcRetencoes(true); }
    resumoForm();
  }
  function avisoCert(c){
    if (!c) return '';
    const [t, k] = certTxt(c);
    if (k === 'b' && !S.demo) return `<div class="msg ${t === 'sem certificado' ? 'warn' : 'err'}">${esc(nomeCli(c))}: <b>${t}</b>. ${t === 'sem certificado' ? 'Sem certificado a prefeitura recusa a nota.' : ''} ${pode('empresa') ? 'Envie em <b>Empresa → Emissor de NFS-e</b> (certificado do escritório) ou na ficha da empresa (certificado próprio).' : 'Peça ao gerente para enviar o certificado.'}</div>`;
    if (!regimeDe(c)) return `<div class="msg warn">${esc(nomeCli(c))}: <b>regime tributário não informado</b>. ${pode('empresa') ? 'Abra <b>Prestadores de serviços</b> → a empresa → <b>Editar</b> e escolha o regime.' : 'Peça ao gerente para informar o regime da empresa.'}</div>`;
    return `<p class="small" style="margin:2px 0 0">${esc(nomeRegime(c))}${regimeDe(c) === 'mei' ? ' (ISS no DAS)' : ehSN(c) && Number(c.regime_iss) > 1 ? ' · ISS fora do DAS' : ''}${Number(c.regime_especial) ? ' · ' + esc((REG_ESP.find(x => x[0] === String(c.regime_especial)) || [])[1] || '') : ''} · ${esc(c.municipio || '')}/${esc(c.uf || '')} · <span class="tag ${k}">${t}</span></p>`;
  }
  function resumoForm(){
    const el = $('#nsfResumo'); if (!el) return;
    const v = rs(val('nsfValor')), d = rs(val('nsfDescNt')), a = num(val('nsfAliq')), base = Math.max(0, v - d), iss = r2(base * a / 100), ret = $('#nsfRetido') && $('#nsfRetido').checked;
    const f = federaisForm() || {}, retFed = r2(['ret_irrf', 'ret_cp', 'ret_csll', 'ret_pis', 'ret_cofins'].reduce((x, k) => x + (f[k] || 0), 0));
    const pisCof = r2(base * (f.aliq_pis || 0) / 100 + base * (f.aliq_cofins || 0) / 100);
    el.innerHTML = v > 0 ? `<div><span>Base de cálculo</span><b>${brl(base)}</b></div><div><span>ISS (${pct(a)})</span><b>${brl(iss)}</b></div>${pisCof ? `<div><span>PIS/COFINS próprios</span><b>${brl(pisCof)}</b></div>` : ''}${retFed ? `<div><span>Retenções federais</span><b>${brl(retFed)}</b></div>` : ''}<div><span>${ret || retFed ? 'Valor líquido (com retenções)' : 'Valor líquido'}</span><b>${brl(base - (ret ? iss : 0) - retFed)}</b></div>` : '';
  }
  // campos em reais (data-rs): o núcleo formata "R$ 1.250,00"; numRS do núcleo lê de volta (vazio = 0)
  const rs = v => { const n = numRS(v); return isNaN(n) ? 0 : r2(n); };
  function dadosForm(){
    const c = cliDe(val('nsfCli'));
    return { cliente_id:c ? c.id : '',
      tomador:{ doc:dig(val('nsfTomDoc')), nome:val('nsfTomNome'), email:val('nsfTomEmail'), telefone:val('nsfTomFone'),
        endereco:{ cep:dig(val('nsfTomCep')), logradouro:val('nsfTomLog'), numero:val('nsfTomNum'), bairro:val('nsfTomBai'), cidade:val('nsfTomCid'), uf:val('nsfTomUf').toUpperCase() } },
      servico:{ descricao:val('nsfDesc'), codigo:dig(val('nsfCod')), info:val('nsfInfo') },
      valores:{ total:rs(val('nsfValor')), desconto:rs(val('nsfDescNt')), aliquota:num(val('nsfAliq')), iss_retido:$('#nsfRetido').checked,
        federais:federaisForm(), ibscbs:$('#nsfCst') ? { cst:dig(val('nsfCst')), cclasstrib:dig(val('nsfClass')), indop:dig(val('nsfIndOp')) } : null },
      competencia:val('nsfComp') };
  }
  function conferir(d){
    const e = [], c = cliDe(d.cliente_id);
    if (!c) e.push('Escolha a empresa que presta o serviço.');
    else if (!regimeDe(c)) e.push('Informe o regime tributário do prestador (Prestadores de serviços → Editar).');
    if (d.servico.descricao.length < 5) e.push('Descreva o serviço prestado.');
    if (!(d.valores.total > 0)) e.push('Informe o valor do serviço.');
    if (!(d.valores.aliquota >= 0 && d.valores.aliquota <= 5) || val('nsfAliq') === '') e.push('Informe a alíquota do ISS (de 0% a 5%).');
    if (d.valores.desconto > 0 && d.valores.desconto >= d.valores.total) e.push('O desconto não pode ser maior que o valor.');
    if (d.tomador.doc && !docOk(d.tomador.doc)) e.push('CPF/CNPJ do tomador inválido.');
    if (d.tomador.doc.length === 14 && d.tomador.nome.length < 2) e.push('Informe a razão social do tomador.');
    if (d.servico.codigo && d.servico.codigo.length !== 6) e.push('O código do serviço tem 6 dígitos.');
    const I = d.valores.ibscbs || {};
    if (I.cst && I.cst.length !== 3) e.push('O CST do IBS/CBS tem 3 dígitos (ex.: 000).');
    if (I.cclasstrib && I.cclasstrib.length !== 6) e.push('O cClassTrib tem 6 dígitos (ex.: 000001).');
    if (I.indop && I.indop.length !== 6) e.push('O cIndOp tem 6 dígitos.');
    const f = d.valores.federais || {}, retFed = ['ret_irrf', 'ret_cp', 'ret_csll', 'ret_pis', 'ret_cofins'].reduce((x, k) => x + (f[k] || 0), 0);
    if (retFed > 0 && retFed >= d.valores.total - d.valores.desconto) e.push('As retenções federais não podem passar do valor do serviço.');
    return e;
  }
  async function emitir(t){
    const d = dadosForm(), e = conferir(d);
    if (e.length) return $('#errM').innerHTML = `<div class="msg err">${e.join('<br>')}</div>`;
    d.id = 'ns' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    t.disabled = true; $('#errM').innerHTML = '<div class="msg info">Enviando para a prefeitura…</div>';
    try {
      const r = await nfse('emitir', { nota:d, guardar_tomador:$('#nsfGuardar').checked });
      verNota(r.nota.id, r.nota);
      if (r.nota.status === 'processando') acompanhar(r.nota.id);
    } catch(err){ t.disabled = false; $('#errM').innerHTML = `<div class="msg err">${esc(err.message || 'Não foi possível emitir.')}</div>`; }
  }
  // a emissão é assíncrona: consulta a cada 3 s por até 1 min (o webhook também atualiza)
  async function acompanhar(id){
    for (let i = 0; i < 20; i++){
      await new Promise(ok => setTimeout(ok, 3000));
      const n = notas().find(x => x.id === id);
      if (n && n.status !== 'processando' && n.status !== 'cancelando') break;
      try { const r = await nfse('status', { nota_id:id }); if (S.nsAberta === id && $('#modal').classList.contains('on')) verNota(id, r.nota);
        if (!['processando', 'cancelando'].includes(r.nota.status)){ toast(r.nota.status === 'autorizada' ? '✅ NFS-e nº ' + (r.nota.numero || '') + ' autorizada.' : r.nota.status === 'cancelada' ? 'Nota cancelada.' : '⚠ A prefeitura recusou a nota. Veja o motivo.'); return; } }
      catch(_){ /* tenta de novo */ }
    }
  }

  /* ---------------- Ver nota ---------------- */
  function verNota(id, nNova){
    estilo();
    const n = nNova || notas().find(x => x.id === id); if (!n) return;
    S.nsAberta = n.id;
    const tom = n.tomador || {}, tel = fone(tom.telefone), c = cliDe(n.cliente_id) || {};
    const err = n.erro || {};
    openModal(`${mhead(n.numero ? 'NFS-e nº ' + esc(n.numero) : 'NFS-e')}
      <div class="ns-cab"><div><small>${esc(nomeCli(c) || n.cliente_nome)}</small><b>${brl(n.valor)}</b><span>${n.numero ? 'NFS-e nº ' + esc(n.numero) : 'aguardando número'} · competência ${mesNome(n.competencia)}</span></div><div style="text-align:right">${tagSit(n)}${n.ambiente !== 'producao' ? '<div><span class="tag w" style="margin-top:4px">teste</span></div>' : ''}</div></div>
      ${n.status === 'processando' ? '<div class="msg info">A prefeitura está processando a nota. Isso leva alguns segundos — esta tela se atualiza sozinha.</div>' : ''}
      ${n.status === 'cancelando' ? '<div class="msg info">Pedido de cancelamento enviado. Aguardando a resposta da prefeitura.</div>' : ''}
      ${problema(n) ? `<div class="msg err"><b>${n.status === 'erro_envio' ? 'A nota não chegou à prefeitura.' : 'A prefeitura recusou a nota.'}</b><br>${esc(err.mensagem || '')}${(err.detalhes || []).length ? '<ul style="margin:6px 0 0 18px;padding:0">' + err.detalhes.map(x => `<li>${esc(x)}</li>`).join('') + '</ul>' : ''}<br><span class="small">Corrija e emita de novo pelo botão <b>Corrigir e emitir de novo</b>.</span></div>` : ''}
      ${(n.cancel || {}).recusado && n.status === 'autorizada' ? '<div class="msg warn">A prefeitura não aceitou o cancelamento (prazo ou análise). A nota continua válida.</div>' : ''}
      <div class="ns-g"><div><small>Prestador</small><b>${esc(nomeCli(c) || n.cliente_nome)}</b><span>${fmtDoc(n.cliente_doc || c.doc || '')}</span></div>
        <div><small>Tomador</small><b>${esc(tom.nome || 'Não identificado')}</b><span>${tom.doc ? fmtDoc(tom.doc) : ''}${tom.email ? ' · ' + esc(tom.email) : ''}</span></div></div>
      <p><b>Serviço:</b> ${esc((n.servico || {}).descricao || '')}${(n.servico || {}).codigo ? `<br><span class="small">Código ${esc(n.servico.codigo)}</span>` : ''}</p>
      <div class="ns-resumo"><div><span>Valor</span><b>${brl(n.valor)}</b></div>${num(n.desconto) ? `<div><span>Desconto</span><b>${brl(n.desconto)}</b></div>` : ''}<div><span>ISS (${pct(n.aliquota)})${n.iss_retido ? ' retido' : ''}</span><b>${brl(n.iss)}</b></div>${fedResumo(n)}</div>
      ${n.chave ? `<p class="small" style="word-break:break-all">Chave de acesso: ${esc(n.chave)}</p>` : ''}
      <p class="small">Emitida em ${dataBR(n.criada_em)} às ${String(n.criada_em || '').slice(11, 16)}${n.cancelada_em ? ' · cancelada em ' + dataBR(String(n.cancelada_em).slice(0, 10)) : ''}${(n.cancel || {}).motivo ? ' · motivo: ' + esc(n.cancel.motivo) : ''}</p>
      <div class="actions ns-acoes" style="justify-content:flex-start;flex-wrap:wrap">
        ${valida(n) || n.status === 'cancelada' ? `<button class="btn pri" data-act="nsPdf" data-id="${esc(n.id)}">PDF da nota</button><button class="btn" data-act="nsXml" data-id="${esc(n.id)}">XML</button>` : ''}
        ${valida(n) && tel ? `<button class="btn" data-act="nsZap" data-id="${esc(n.id)}">Enviar no WhatsApp</button>` : ''}
        ${valida(n) && tom.email ? `<button class="btn" data-act="nsEmail" data-id="${esc(n.id)}">Enviar por e-mail</button>` : ''}
        ${['processando', 'cancelando'].includes(n.status) ? `<button class="btn" data-act="nsAtualizar" data-id="${esc(n.id)}">Atualizar situação</button>` : ''}
        ${problema(n) && pode('emitir') ? `<button class="btn pri" data-act="nsCorrigir" data-id="${esc(n.id)}">Corrigir e emitir de novo</button>` : ''}
        ${valida(n) && pode('emitir') ? `<button class="btn" data-act="nsCopiar" data-id="${esc(n.id)}">Duplicar nota</button>` : ''}
        ${valida(n) && pode('empresa') ? `<button class="btn bad" data-act="nsCancelar" data-id="${esc(n.id)}">Cancelar nota</button>` : ''}</div>`);
  }
  function fedResumo(n){
    const f = n.federais || fedEnvio(n); if (!f) return '';
    const ret = [['ret_irrf', 'IRRF'], ['ret_cp', 'INSS'], ['ret_csll', 'CSLL'], ['ret_pis', 'PIS ret.'], ['ret_cofins', 'COFINS ret.']].filter(([k]) => f[k] > 0);
    const base = r2(num(n.valor) - num(n.desconto)), pis = f.valor_pis || r2(base * (f.aliq_pis || 0) / 100), cof = f.valor_cofins || r2(base * (f.aliq_cofins || 0) / 100);
    return (pis ? `<div><span>PIS (${pct(f.aliq_pis)})</span><b>${brl(pis)}</b></div>` : '') + (cof ? `<div><span>COFINS (${pct(f.aliq_cofins)})</span><b>${brl(cof)}</b></div>` : '')
      + ret.map(([k, t]) => `<div><span>${t} retido</span><b>${brl(f[k])}</b></div>`).join('');
  }
  async function abrirDoc(id, tipo){
    const n = notas().find(x => x.id === id); if (!n) return;
    const ja = tipo === 'pdf' ? n.pdf_url : n.xml_url;
    // abre a janela antes (o navegador bloqueia janela aberta depois de esperar o servidor)
    const w = ja ? null : window.open('', '_blank');
    try {
      const r = ja ? { url:ja } : await nfse(tipo, { nota_id:id });
      if (r.url){ if (w) w.location = r.url; else window.open(r.url, '_blank'); return; }
      if (r.xml){ const b = new Blob([r.xml], { type:'application/xml' }), u = URL.createObjectURL(b); if (w) w.location = u; else window.open(u, '_blank'); return; }
      if (w) w.close();
    } catch(err){ if (w) w.close(); toast(err.message || 'Documento indisponível agora.'); }
  }
  function msgNota(n){
    const c = cliDe(n.cliente_id) || {}, nome = String((n.tomador || {}).nome || '').split(' ')[0];
    return `Olá${nome ? ' ' + nome : ''}! Segue a nota fiscal de serviço${n.numero ? ' nº ' + n.numero : ''} de ${nomeCli(c) || n.cliente_nome}, no valor de ${brl(n.valor)}.${n.pdf_url ? '\n\nPDF da nota: ' + n.pdf_url : ''}${n.chave ? '\nChave de acesso: ' + n.chave : ''}`;
  }
  function formCancelar(id){
    const n = notas().find(x => x.id === id); if (!n) return;
    openModal(`${mhead('Cancelar NFS-e' + (n.numero ? ' nº ' + esc(n.numero) : ''))}
      <p><b>${esc(n.cliente_nome)}</b> → ${esc((n.tomador || {}).nome || 'não identificado')} · ${brl(n.valor)}</p>
      ${sel('nsCanCod', 'Motivo', '1', [['1', 'Erro na emissão'], ['2', 'Serviço não prestado'], ['9', 'Outros']])}
      <div><label for="nsCanTxt">Explique (pelo menos 15 letras)</label><textarea id="nsCanTxt" rows="2" placeholder="ex.: valor do serviço informado errado"></textarea></div>
      <p class="small">A prefeitura confere o prazo de cancelamento. Se passou do prazo, ela pode recusar ou analisar o pedido.</p>
      <div id="errM"></div><div class="actions"><button class="btn bad" data-act="nsCancelarOk" data-id="${esc(n.id)}">Pedir cancelamento</button></div>`);
  }
  async function cancelar(id, t){
    const motivo = val('nsCanTxt').trim();
    if (motivo.length < 15) return $('#errM').innerHTML = '<div class="msg err">Escreva o motivo com pelo menos 15 letras.</div>';
    t.disabled = true;
    try { const r = await nfse('cancelar', { nota_id:id, motivo, codigo:val('nsCanCod') }); verNota(id, r.nota); toast('Pedido de cancelamento enviado.'); acompanhar(id); }
    catch(err){ t.disabled = false; $('#errM').innerHTML = `<div class="msg err">${esc(err.message)}</div>`; }
  }

  /* ---------------- Empresas clientes ---------------- */
  function vEmpresas(){
    estilo();
    const C = clientes(), at = ativos().length, mes = mesAtual();
    return `<div class="row" style="align-items:center"><h2 style="flex:1">Prestadores de serviços</h2>${pode('empresa') ? `<button class="btn" data-act="nsEmpImportar" style="flex:0 0 auto">⤒ Importar planilha</button><button class="btn pri" data-act="nsEmpNova" style="flex:0 0 auto">+ Novo prestador</button>` : ''}</div>
    <p class="small" style="margin:-4px 0 10px"><b>${at}</b> empresa(s) ativa(s). Cada empresa emite a própria NFS-e pelo Emissor Nacional.</p>
    ${C.length ? `<div class="card"><div class="fin-lista">${C.map(c => { const [ct, ck] = certTxt(c), nm = notas().filter(n => n.cliente_id === c.id && valida(n) && (n.criada_em || '').slice(0, 7) === mes);
      return `<div class="fin-l nt-l ${c.ativo === false ? 'ns-off' : ''}" data-act="nsEmpVer" data-id="${esc(c.id)}">
        <div class="fin-d"><b>${esc(nomeCli(c))}${c.ativo === false ? ' <span class="tag">desativada</span>' : ''}</b><span>${fmtDoc(c.doc)} · ${esc(c.municipio || '')}/${esc(c.uf || '')} · ${esc(nomeRegime(c))}</span></div>
        <div class="fin-r" style="text-align:right"><span class="tag ${ck}">${ct}</span><div class="small">${nm.length} nota(s) no mês · ${brl(nm.reduce((a, n) => a + num(n.valor), 0))}</div></div></div>`; }).join('')}</div></div>`
      : `<div class="card empty">Nenhum prestador de serviços ainda.${pode('empresa') ? '<br><br><button class="btn pri" data-act="nsEmpNova">+ Cadastrar o primeiro</button>' : ''}</div>`}
    <div class="card"><h3 style="margin-top:0">Como autorizar o escritório a emitir (procuração)</h3>
      <ol class="small" style="margin:0;padding-left:18px;line-height:1.6"><li>O cliente (ou o escritório, com o certificado do cliente) entra no <b>e-CAC / Portal de Serviços da Receita Federal</b>.</li>
      <li>Abre <b>Procuração eletrônica</b> → cadastrar procuração para o CNPJ do escritório.</li>
      <li>Marca o serviço <b>NFS-e (código 00233)</b> e a validade (até 5 anos).</li>
      <li>Aqui no sistema, envie o <b>certificado A1 do escritório</b> em <b>Empresa → Emissor de NFS-e</b>. Ele vale para todas as empresas clientes.</li></ol>
      <p class="small">Sem procuração, envie o <b>certificado A1 da própria empresa</b> na ficha dela.</p></div>`;
  }
  function verEmpresa(id){
    const c = cliDe(id); if (!c) return;
    const p = c.padrao || {}, [ct, ck] = certTxt(c), N = notas().filter(n => n.cliente_id === c.id);
    openModal(`${mhead(esc(nomeCli(c)))}
      <p><b>${esc(c.razao)}</b><br>${fmtDoc(c.doc)}${c.im ? ' · IM ' + esc(c.im) : ''} · ${esc(nomeRegime(c))}${ehSN(c) ? ' · ISS: ' + esc((REG_ISS.find(x => x[0] === String(c.regime_iss || (regimeDe(c) === 'excesso' ? 2 : 1))) || [])[1] || '') + (num(c.aliquota_simples) ? ' · alíquota do Simples ' + pct(c.aliquota_simples) : '') : ''}${Number(c.regime_especial) ? ' · regime especial: ' + esc((REG_ESP.find(x => x[0] === String(c.regime_especial)) || [])[1] || '') : ''}<br>${esc(c.logradouro || '')}${c.numero ? ', ' + esc(c.numero) : ''}${c.bairro ? ' — ' + esc(c.bairro) : ''} · ${esc(c.municipio || '')}/${esc(c.uf || '')}</p>
      <p><span class="tag ${ck}">${ct}</span> ${c.ativo === false ? '<span class="tag">desativada</span>' : ''} <span class="tag ${(c.notaas || {}).ambiente === 'producao' ? 'g' : 'w'}">${(c.notaas || {}).ambiente === 'producao' ? 'produção' : 'teste'}</span></p>
      <p class="small">Padrão das notas: ${p.codigo ? 'código ' + esc(p.codigo) : 'sem código'} · ISS ${p.aliquota !== '' && p.aliquota !== undefined ? pct(p.aliquota) : '—'}${p.descricao ? ' · "' + esc(p.descricao.slice(0, 80)) + '"' : ''}<br>IBS/CBS: CST ${esc(p.cst_ibscbs || '—')} · cClassTrib ${esc(p.cclasstrib || '—')} · cIndOp ${esc(p.indop || '—')} · NBS ${esc(p.nbs || '—')}</p>
      <p class="small">${N.filter(valida).length} nota(s) autorizada(s) · ${brl(N.filter(valida).reduce((a, n) => a + num(n.valor), 0))} no total</p>
      <div class="actions ns-acoes" style="justify-content:flex-start;flex-wrap:wrap">
        ${c.ativo !== false && pode('emitir') ? `<button class="btn pri" data-act="nsNovaDe" data-id="${esc(c.id)}">+ Nova NFS-e desta empresa</button>` : ''}
        ${pode('empresa') ? `<button class="btn" data-act="nsEmpEditar" data-id="${esc(c.id)}">Editar dados</button>
        <button class="btn" data-act="nsCertProprio" data-id="${esc(c.id)}">Enviar certificado próprio</button>
        <button class="btn" data-act="nsEmpAtivar" data-id="${esc(c.id)}">${c.ativo === false ? 'Reativar' : 'Desativar'}</button>` : ''}
        <button class="btn" data-act="nsVerNotasDe" data-id="${esc(c.id)}">Ver notas</button></div>`);
  }
  function formEmpresa(c){
    const novo = !c; c = c || { regime:'simples', padrao:{} }; const p = c.padrao || {}, reg = regimeDe(c);
    const al = p.aliquota !== '' && p.aliquota !== undefined ? String(p.aliquota).replace('.', ',') : '';
    // formulário compacto (pedido do Lucas, 02/12/2026): 3 ou 4 campos por linha no computador
    openModal(`${mhead(novo ? 'Nova empresa cliente' : 'Editar · ' + esc(nomeCli(c)))}<div class="ns-form">
      <div class="ns-r3 ns-rdoc">${fld('nseDoc', 'CNPJ (ou CPF) *', c.doc ? fmtDoc(c.doc) : '', `inputmode="numeric" autocomplete="off" ${novo ? '' : 'disabled'}`)}${fld('nseIm', 'Inscrição municipal', c.im)}${sel('nseReg', 'Regime tributário *', reg, [...(reg ? [] : [['', '— escolha —']]), ...Object.entries(REGIME)])}</div>
      <div id="nseInfo" class="small"></div>
      <div class="ns-r4">${sp2(`<div id="nseSnIss" ${['simples', 'excesso'].includes(reg) ? '' : 'hidden'}>${sel('nseRegIss', 'Como paga o ISS no Simples', String(c.regime_iss || (reg === 'excesso' ? 2 : 1)), REG_ISS)}</div>`)}<div id="nseSnAliq" ${['simples', 'excesso'].includes(reg) ? '' : 'hidden'}>${fld('nseAliqSn', 'Alíquota do Simples (%)', num(c.aliquota_simples) ? String(c.aliquota_simples).replace('.', ',') : '', 'inputmode="decimal" placeholder="ex.: 6"')}</div>${sel('nseRegEsp', 'Regime especial do ISS', String(c.regime_especial || 0), REG_ESP)}</div>
      <p class="small" id="nseRegDica" style="margin:2px 0 0">${dicaRegime(reg)}</p>
      <div class="ns-r4">${sp2(fld('nseRazao', 'Razão social *', c.razao))}${sp2(fld('nseFant', 'Nome fantasia', c.fantasia))}</div>
      <div class="ns-r4">${fld('nseCep', 'CEP', c.cep, 'inputmode="numeric" placeholder="preenche o endereço"')}${sp2(fld('nseLog', 'Rua', c.logradouro))}${fld('nseNum', 'Número', c.numero)}</div>
      <div class="ns-r4">${fld('nseBai', 'Bairro', c.bairro)}${fld('nseMun', 'Município', c.municipio)}${fld('nseUf', 'UF', c.uf, 'maxlength="2"')}${fld('nseIbge', 'Código IBGE *', c.ibge, 'inputmode="numeric" maxlength="7" placeholder="vem pelo CEP"')}</div>
      <div class="ns-r4">${sp2(fld('nseEmail', 'E-mail', c.email, 'type="email"'))}${fld('nseFone', 'Telefone', c.telefone)}<div></div></div>
      <h3>Padrão das notas desta empresa <span class="small" style="font-weight:400">· já vem em cada nota nova</span></h3>
      <div class="ns-r4">${fld('nsePCod', 'Código do serviço', p.codigo, 'autocomplete="off" placeholder="código ou nome do serviço"')}${fld('nsePAliq', 'Alíquota ISS (%)', al, 'inputmode="decimal" placeholder="ex.: 2"')}${sp2(fld('nsePDesc', 'Descrição padrão do serviço', p.descricao))}</div>
      <h3>IBS/CBS <span class="small" style="font-weight:400">· vão em todas as notas desta empresa</span></h3>
      <div class="ns-r4">${fld('nsePCst', 'CST IBS/CBS', p.cst_ibscbs || '000', 'inputmode="numeric" maxlength="3"')}${fld('nsePClass', 'cClassTrib', p.cclasstrib || '000001', 'autocomplete="off" placeholder="código ou nome"')}${fld('nsePIndOp', 'cIndOp', p.indop, 'autocomplete="off" placeholder="código ou nome"')}${fld('nsePNbs', 'NBS', p.nbs ? fmtNbs(p.nbs) : '', 'autocomplete="off" placeholder="código ou nome"')}</div>
      <p class="small" style="margin:4px 0 0">💡 Comece a digitar o código ou o nome: o sistema mostra as opções da tabela oficial (Anexo VIII). Escolhendo o código do serviço e a NBS, o cIndOp e o cClassTrib vêm sozinhos.</p>
      <div id="nseFed" ${reg === 'mei' ? 'hidden' : ''}>
      <h3>Tributos federais <span class="small" style="font-weight:400">· PIS/COFINS só para o regime normal (Lucro Presumido/Real). No Simples, deixe em branco; as retenções valem para todos (menos MEI)</span></h3>
      <div class="ns-r4">${sp2(sel('nsePPisCst', 'CST PIS/COFINS', p.pis_cst || '', CST_PIS))}${fld('nsePAPis', 'Alíquota PIS (%)', fmtPct(p.aliq_pis), 'inputmode="decimal" placeholder="ex.: 0,65"')}${fld('nsePACof', 'Alíquota COFINS (%)', fmtPct(p.aliq_cofins), 'inputmode="decimal" placeholder="ex.: 3"')}</div>
      <div class="actions" style="justify-content:flex-start;margin:4px 0 0"><button class="btn sm" style="flex:0 0 auto" data-act="nsPisPadrao" data-id="presumido">Lucro Presumido (0,65% e 3%)</button><button class="btn sm" style="flex:0 0 auto" data-act="nsPisPadrao" data-id="real">Lucro Real (1,65% e 7,6%)</button></div>
      <p class="small" style="margin:8px 0 2px"><b>Retenções na fonte</b> quando o tomador é empresa (%). Na nota elas vêm calculadas e dá para mudar ou tirar.</p>
      <div class="ns-r4 ns-r5">${fld('nsePRIr', 'IRRF (%)', fmtPct(p.pr_irrf), 'inputmode="decimal" placeholder="ex.: 1,5"')}${fld('nsePRCp', 'INSS / CP (%)', fmtPct(p.pr_cp), 'inputmode="decimal" placeholder="ex.: 11"')}${fld('nsePRCsll', 'CSLL (%)', fmtPct(p.pr_csll), 'inputmode="decimal" placeholder="ex.: 1"')}${fld('nsePRPis', 'PIS retido (%)', fmtPct(p.pr_pis), 'inputmode="decimal" placeholder="ex.: 0,65"')}${fld('nsePRCof', 'COFINS retida (%)', fmtPct(p.pr_cofins), 'inputmode="decimal" placeholder="ex.: 3"')}</div>
      </div>
      <div id="errM"></div>
      <div class="actions"><button class="btn pri" data-act="nsEmpSalvar" data-id="${esc(c.id || '')}">${novo ? 'Cadastrar empresa' : 'Salvar'}</button></div></div>`);
    $('#mbox').classList.add('compacto');
    tabelas(); // já carrega as tabelas das sugestões
  }
  const sp2 = h => h.replace(/^<div(?= |>)/, '<div style="grid-column:span 2"'); // campo que ocupa duas colunas
  function dicaRegime(r){
    return ({ simples:'Simples ME/EPP: o ISS normalmente vai no DAS. Se a prefeitura cobra o ISS por fora (ex.: ISS fixo), escolha "ISS fora". A alíquota do Simples (do Anexo, pela faixa) aparece na nota como tributos aproximados.',
      excesso:'Excesso de sublimite: o ISS (e o ICMS) saem do DAS e são pagos à parte, com a alíquota normal do município.',
      mei:'MEI: o ISS e os federais são pagos no DAS fixo. A nota sai sem destaque de ISS (alíquota 0) e sem tributos federais.',
      normal:'Regime normal (Lucro Presumido ou Real): ISS pela alíquota do município e PIS/COFINS próprios (preencha abaixo).' })[r] || 'Escolha o regime da empresa na Receita (o CNPJ preenche sozinho).';
  }
  function trocarRegimeForm(){
    const r = val('nseReg'), sn = ['simples', 'excesso'].includes(r);
    $('#nseSnIss').hidden = !sn; $('#nseSnAliq').hidden = !sn; $('#nseFed').hidden = r === 'mei';
    if (r === 'excesso' && val('nseRegIss') === '1') $('#nseRegIss').value = '2';
    if (r === 'mei'){ const a = $('#nsePAliq'); if (a) a.value = '0'; }
    $('#nseRegDica').textContent = dicaRegime(r);
  }
  async function salvarEmpresa(id, t){
    const antigo = id ? cliDe(id) : null;
    const c = { doc:antigo ? antigo.doc : dig(val('nseDoc')), im:val('nseIm'), razao:val('nseRazao'), fantasia:val('nseFant'), regime:val('nseReg'), regime_iss:Number(val('nseRegIss')) || 1, regime_especial:Number(val('nseRegEsp')) || 0, aliquota_simples:num(val('nseAliqSn')), email:val('nseEmail'),
      cep:dig(val('nseCep')), logradouro:val('nseLog'), numero:val('nseNum'), bairro:val('nseBai'), municipio:val('nseMun'), uf:val('nseUf').toUpperCase(), ibge:dig(val('nseIbge')), telefone:val('nseFone'),
      padrao:{ codigo:dig(val('nsePCod')), aliquota:val('nsePAliq') === '' ? '' : num(val('nsePAliq')), descricao:val('nsePDesc'),
        cst_ibscbs:dig(val('nsePCst')), cclasstrib:dig(val('nsePClass')), indop:dig(val('nsePIndOp')), nbs:dig(val('nsePNbs')),
        pis_cst:val('nsePPisCst'), aliq_pis:num(val('nsePAPis')), aliq_cofins:num(val('nsePACof')),
        pr_irrf:num(val('nsePRIr')), pr_cp:num(val('nsePRCp')), pr_csll:num(val('nsePRCsll')), pr_pis:num(val('nsePRPis')), pr_cofins:num(val('nsePRCof')) } };
    const e = [];
    if (!docOk(c.doc)) e.push('CNPJ/CPF inválido.');
    if (c.razao.length < 3) e.push('Informe a razão social.');
    if (!REGIME[c.regime]) e.push('Escolha o regime tributário.');
    if (c.regime === 'excesso' && c.regime_iss === 1) e.push('No excesso de sublimite o ISS é pago fora do DAS.');
    if (c.aliquota_simples < 0 || c.aliquota_simples > 33) e.push('A alíquota do Simples vai de 0% a 33%.');
    if (c.ibge.length !== 7) e.push('Informe o código IBGE do município (o CEP preenche sozinho).');
    if (c.padrao.codigo && c.padrao.codigo.length !== 6) e.push('O código do serviço tem 6 dígitos.');
    if (c.padrao.cst_ibscbs && c.padrao.cst_ibscbs.length !== 3) e.push('O CST do IBS/CBS tem 3 dígitos (ex.: 000).');
    if (c.padrao.cclasstrib && c.padrao.cclasstrib.length !== 6) e.push('O cClassTrib tem 6 dígitos (ex.: 000001).');
    if (c.padrao.indop && c.padrao.indop.length !== 6) e.push('O indicador da operação (cIndOp) tem 6 dígitos.');
    if (c.padrao.nbs && c.padrao.nbs.length !== 9) e.push('O NBS tem 9 dígitos.');
    if (!antigo && clientes().some(x => x.id === c.doc)) e.push('Esta empresa já está cadastrada.');
    if (e.length) return $('#errM').innerHTML = `<div class="msg err">${e.join('<br>')}</div>`;
    t.disabled = true; $('#errM').innerHTML = '<div class="msg info">Salvando e ligando a empresa ao emissor…</div>';
    try { const r = await nfse('empresa_salvar', { cliente:c }); toast(antigo ? 'Empresa salva.' : 'Empresa cadastrada.' + (r.cliente.cert ? '' : ' Agora envie o certificado.')); verEmpresa(r.cliente.id); }
    catch(err){ t.disabled = false; $('#errM').innerHTML = `<div class="msg err">${esc(err.message)}</div>`; }
  }
  // CNPJ → dados da Receita (BrasilAPI) e CEP → endereço com código IBGE (ViaCEP)
  async function autoEmpresa(t){
    const d = dig(t.value), info = $('#nseInfo');
    if (t.id === 'nseDoc' && d.length === 14 && S.nsUltDoc !== d){
      S.nsUltDoc = d;
      if (!cnpjOk(d)){ info.innerHTML = '<span style="color:var(--bad)">✕ CNPJ inválido.</span>'; return; }
      info.textContent = 'Buscando na Receita…';
      try { const j = await consultaCnpj(d, t => { info.textContent = t; }), set = (id, v) => { const el = $('#' + id); if (el && v && !el.value) el.value = v; };
        set('nseRazao', (j.razao_social || '').toUpperCase()); set('nseFant', j.nome_fantasia); set('nseCep', dig(j.cep)); set('nseLog', [j.descricao_tipo_de_logradouro, j.logradouro].filter(Boolean).join(' '));
        set('nseNum', j.numero); set('nseBai', j.bairro); set('nseMun', j.municipio); set('nseUf', j.uf); set('nseIbge', j.codigo_municipio_ibge ? String(j.codigo_municipio_ibge) : ''); set('nseEmail', (j.email || '').toLowerCase()); set('nseFone', j.ddd_telefone_1);
        if (j.opcao_pelo_mei === true) $('#nseReg').value = 'mei'; else if (j.opcao_pelo_simples === true) $('#nseReg').value = 'simples'; else if (j.opcao_pelo_simples === false) $('#nseReg').value = 'normal';
        trocarRegimeForm();
        if (!val('nseIbge') && dig(j.cep).length === 8) await cepEmpresa(dig(j.cep));
        info.innerHTML = '<span style="color:var(--ok)">✓ Dados da Receita preenchidos. Confira e informe a inscrição municipal.</span>';
      } catch(_){ info.innerHTML = 'Não foi possível consultar agora: preencha à mão.'; }
    }
    if (t.id === 'nseCep' && d.length === 8) await cepEmpresa(d);
  }
  async function cepEmpresa(cep){
    try { const j = await buscarCep(cep), set = (id, v) => { const el = $('#' + id); if (el && v) el.value = v; };
      set('nseLog', j.logradouro); set('nseBai', j.bairro); set('nseMun', j.localidade); set('nseUf', j.uf); set('nseIbge', j.ibge); } catch(_){}
  }

  /* ---------------- Sugestões das tabelas oficiais (pedido do Lucas, 02/12/2026) ----------------
     Código do serviço (cTribNac), NBS, cIndOp e cClassTrib mostram opções enquanto o escritório digita
     (a descrição padrão do serviço não — pedido do Lucas). As tabelas ficam em nfse-tabelas.js, carregado só quando precisa.
     Escolhendo código + NBS, o cIndOp e o cClassTrib (e o CST, que são os 3 primeiros dígitos do cClassTrib) vêm sozinhos. */
  let TAB = null, carregando = null;
  function tabelas(){
    if (TAB || typeof window === 'undefined') return Promise.resolve(TAB);
    if (window.NFSE_TABELAS){ TAB = window.NFSE_TABELAS; return Promise.resolve(TAB); }
    if (!carregando && typeof document !== 'undefined') carregando = new Promise(ok => { const sc = document.createElement('script'); sc.src = 'modulos/servico/nfse-tabelas.js';
      sc.onload = () => { TAB = window.NFSE_TABELAS || null; ok(TAB); }; sc.onerror = () => { carregando = null; ok(null); }; document.head.appendChild(sc); });
    return carregando || Promise.resolve(null);
  }
  const semAcento = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const fmtNbs = n => { n = dig(n); return n.length === 9 ? `${n[0]}.${n.slice(1, 5)}.${n.slice(5, 7)}.${n.slice(7)}` : n; };
  const itemDe = cod => { cod = dig(cod); return cod.length >= 4 ? cod.slice(0, 2) + '.' + cod.slice(2, 4) : ''; };
  // filtra uma lista [código, descrição] pelo que foi digitado (código ou palavras do nome)
  function filtrar(lista, q, max = 12){
    const d = dig(q), pal = semAcento(q).split(/\s+/).filter(w => w.length > 1 && !/^\d+$/.test(w));
    if (!d && !pal.length) return lista.slice(0, max);
    return lista.filter(([c, t]) => (d && dig(c).startsWith(d)) || (pal.length && pal.every(w => semAcento(t).includes(w)))).slice(0, max);
  }
  // opções de cada campo, levando em conta o que já foi escolhido nos outros
  function opcoes(id, q){
    if (!TAB) return [];
    // linhas do Anexo VIII: [item LC 116 (ex.: 01.01 ou 99.02.01), NBS, cIndOp, cClassTrib]; o item é o começo do código do serviço
    const cod = dig(val('nsePCod')), item = cod.length === 6 ? cod : '', nbs = fmtNbs(val('nsePNbs'));
    const a8 = TAB.a8.filter(r => (!item || item.startsWith(dig(r[0]))) && (!(id !== 'nsePNbs' && dig(nbs).length === 9) || r[1] === nbs));
    const uniq = (arr, nome) => [...new Set(arr)].map(c => [c, nome(c)]);
    const nomeInd = c => ((TAB.indop.find(x => x[0] === c) || [])[1]) || '', nomeCl = c => ((TAB.cclass.find(x => x[0] === c) || [])[1]) || '';
    if (id === 'nsePCod') return filtrar(TAB.ctn, q);
    if (id === 'nsePNbs') return filtrar(item ? uniq(a8.map(r => r[1]), n => TAB.nbs[n] || '') : Object.entries(TAB.nbs), q);
    if (id === 'nsePIndOp') return filtrar(item || dig(nbs).length === 9 ? uniq(a8.map(r => r[2]), nomeInd) : TAB.indop, q);
    if (id === 'nsePClass') return filtrar(item || dig(nbs).length === 9 ? uniq(a8.map(r => r[3]), nomeCl) : TAB.cclass, q);
    return [];
  }
  const CAMPOS_SUG = ['nsePCod', 'nsePNbs', 'nsePIndOp', 'nsePClass'];
  async function mostrarSug(t){
    await tabelas(); if (document.activeElement !== t) return;
    const L = opcoes(t.id, t.value); let box = document.getElementById('nsSug');
    if (!box){ box = document.createElement('div'); box.id = 'nsSug'; document.body.appendChild(box); }
    if (!L.length){ box.style.display = 'none'; return; }
    const r = t.getBoundingClientRect(), larg = Math.max(r.width, 340);
    Object.assign(box.style, { display:'block', left:Math.min(r.left, innerWidth - larg - 8) + 'px', top:(r.bottom + 2) + 'px', width:larg + 'px' });
    box.dataset.campo = t.id;
    box.innerHTML = L.map(([c, d]) => `<div class="o" data-c="${esc(c)}"><b>${esc(t.id === 'nsePCod' ? c.replace(/(\d{2})(\d{2})(\d{2})/, '$1.$2.$3') : c)}</b><span>${esc(d)}</span></div>`).join('')
      + (TAB ? `<div class="f">Tabela oficial · ${esc(TAB.versao)}</div>` : '');
  }
  function esconderSug(fora){ const b = document.getElementById('nsSug'); if (!b) return; if (fora && CAMPOS_SUG.includes((document.activeElement || {}).id)) return; b.style.display = 'none'; }
  function escolherSug(campo, codigo){
    const el = $('#' + campo); if (!el) return;
    el.value = campo === 'nsePNbs' ? fmtNbs(codigo) : codigo;
    // preenche sozinho o que só tem uma opção possível
    const unica = id => { const L = opcoes(id, ''); return L.length === 1 ? L[0][0] : ''; };
    if (campo === 'nsePCod' || campo === 'nsePNbs'){
      if (campo === 'nsePCod'){ const n = $('#nsePNbs'); if (n && n.value && !opcoes('nsePNbs', '').some(x => x[0] === fmtNbs(n.value))) n.value = ''; const u = unica('nsePNbs'); if (u && n && !n.value) n.value = u; }
      const i = unica('nsePIndOp'); if (i) $('#nsePIndOp').value = i;
      const c = unica('nsePClass'); if (c){ $('#nsePClass').value = c; $('#nsePCst').value = c.slice(0, 3); }
    }
    if (campo === 'nsePClass') $('#nsePCst').value = codigo.slice(0, 3);
    esconderSug();
  }

  /* ---------------- Certificados ---------------- */
  function formCert(clienteId){
    const c = clienteId ? cliDe(clienteId) : null;
    openModal(`${mhead(c ? 'Certificado próprio · ' + esc(nomeCli(c)) : 'Certificado do escritório (procuração)')}
      ${c ? `<p class="small">Use o certificado A1 (.pfx) <b>da própria empresa ${esc(nomeCli(c))}</b>. Ele vale só para ela.</p>`
        : `<p class="small">Envie o certificado A1 (.pfx) <b>do escritório</b>. Ele é enviado para todas as ${ativos().length} empresas clientes ativas. Cada cliente precisa ter dado a <b>procuração eletrônica da Receita (serviço NFS-e, código 00233)</b> para o CNPJ do escritório.</p>`}
      <div><label for="nsCertArq">Arquivo do certificado (.pfx ou .p12)</label><input type="file" id="nsCertArq" accept=".pfx,.p12"></div>
      ${fld('nsCertSenha', 'Senha do certificado', '', 'type="password" autocomplete="new-password"')}
      <p class="small">🔒 O arquivo e a senha vão direto para o emissor e <b>não ficam guardados</b> no NotaOne.</p>
      <div id="errM"></div><div class="actions"><button class="btn pri" data-act="nsCertEnviar" data-id="${esc(clienteId || '')}">Enviar certificado</button></div>`);
  }
  async function enviarCert(clienteId, t){
    const f = ($('#nsCertArq').files || [])[0], senha = val('nsCertSenha');
    if (!f) return $('#errM').innerHTML = '<div class="msg err">Escolha o arquivo do certificado.</div>';
    if (!senha) return $('#errM').innerHTML = '<div class="msg err">Digite a senha do certificado.</div>';
    t.disabled = true; $('#errM').innerHTML = '<div class="msg info">Enviando…</div>';
    try {
      const r = await nfse('certificado', { modo:clienteId ? 'proprio' : 'escritorio', cliente_id:clienteId || undefined, pfx:await lerBase64(f), senha });
      const falhas = (r.resultado || []).filter(x => !x.ok);
      if (falhas.length){ t.disabled = false; $('#errM').innerHTML = `<div class="msg warn">Enviado para ${(r.resultado || []).length - falhas.length} empresa(s). Não foi em:<br>${falhas.map(x => '• ' + esc(nomeCli(cliDe(x.id))) + ': ' + esc(x.erro)).join('<br>')}</div>`; return; }
      closeModal(); toast('Certificado enviado' + (r.certificado && r.certificado.valido_ate ? ', válido até ' + dataBR(String(r.certificado.valido_ate).slice(0, 10)) : '') + '.');
    } catch(err){ t.disabled = false; $('#errM').innerHTML = `<div class="msg err">${esc(err.message)}</div>`; }
  }

  /* ---------------- Tomadores ---------------- */
  function vTomadores(){
    const q = (S.nsTomBusca || '').trim().toLowerCase();
    const L = tomadores().filter(x => !q || [x.nome, x.doc, x.email].some(v => String(v || '').toLowerCase().includes(q)) || (dig(q) && dig(x.doc).includes(dig(q))));
    return `<div class="row" style="align-items:center"><h2 style="flex:1">Tomadores de serviços</h2><button class="btn" data-act="nsTomImportar" style="flex:0 0 auto">⤒ Importar planilha</button><button class="btn pri" data-act="nsTomNovo" style="flex:0 0 auto">+ Novo tomador</button></div>
    <p class="small" style="margin:-4px 0 10px">Quem contrata os serviços das empresas clientes. O tomador também é guardado sozinho ao emitir a nota.</p>
    <div class="card"><input id="nsTomBusca" placeholder="Buscar por nome, CPF/CNPJ ou e-mail…" value="${esc(S.nsTomBusca || '')}" autocomplete="off"></div>
    <div class="card">${L.length ? `<div class="fin-lista">${L.slice(0, 100).map(x => `<div class="fin-l nt-l" data-act="nsTomEditar" data-id="${esc(x.id)}"><div class="fin-d"><b>${esc(x.nome || '(sem nome)')}</b><span>${fmtDoc(x.doc)}${x.email ? ' · ' + esc(x.email) : ''}${x.telefone ? ' · ' + esc(x.telefone) : ''}</span></div><div class="fin-r"><span class="small">${notas().filter(n => (n.tomador || {}).doc === x.doc && valida(n)).length} nota(s)</span></div></div>`).join('')}</div>` : '<p class="empty">Nenhum tomador ainda.</p>'}</div>`;
  }
  function formTomador(x){
    const novo = !x; x = x || {}; const e = x.endereco || {};
    openModal(`${mhead(novo ? 'Novo tomador' : 'Editar tomador')}<div class="ns-form">
      <div class="ns-r3 ns-rtom">${fld('ntDoc', 'CPF ou CNPJ *', x.doc ? fmtDoc(x.doc) : '', `inputmode="numeric" ${novo ? '' : 'disabled'}`)}${fld('ntNome', 'Nome / razão social *', x.nome)}${fld('ntIm', 'Inscrição municipal', x.im)}</div>
      <div class="ns-r4">${sp2(fld('ntEmail', 'E-mail', x.email, 'type="email"'))}${fld('ntFone', 'WhatsApp', x.telefone, 'inputmode="tel"')}${fld('ntCep', 'CEP', e.cep, 'inputmode="numeric"')}</div>
      <div class="ns-r4">${sp2(fld('ntLog', 'Rua', e.logradouro))}${fld('ntNum', 'Número', e.numero)}${fld('ntBai', 'Bairro', e.bairro)}</div>
      <div class="ns-r4">${sp2(fld('ntCid', 'Cidade', e.cidade))}${fld('ntUf', 'UF', e.uf, 'maxlength="2"')}<div></div></div>
      <div id="errM"></div>
      <div class="actions">${!novo && pode('empresa') ? `<button class="btn bad" data-act="nsTomExcluir" data-id="${esc(x.id)}">Excluir</button>` : ''}<button class="btn pri" data-act="nsTomSalvar" data-id="${esc(x.id || '')}">Salvar</button></div></div>`);
    $('#mbox').classList.add('compacto');
  }
  async function salvarTomador(id, t){
    const antigo = id ? tomadores().find(x => x.id === id) : null, d = antigo ? antigo.doc : dig(val('ntDoc'));
    const e = [];
    if (!docOk(d)) e.push('CPF/CNPJ inválido.');
    if (val('ntNome').length < 2) e.push('Informe o nome.');
    if (e.length) return $('#errM').innerHTML = `<div class="msg err">${e.join('<br>')}</div>`;
    const x = { ...(antigo || {}), id:d, doc:d, nome:val('ntNome'), email:val('ntEmail'), telefone:val('ntFone'), im:val('ntIm'),
      endereco:{ cep:dig(val('ntCep')), logradouro:val('ntLog'), numero:val('ntNum'), bairro:val('ntBai'), cidade:val('ntCid'), uf:val('ntUf').toUpperCase() }, atualizado_em:isoNow() };
    t.disabled = true;
    if (await safe(() => put('ns_tomadores', x), 'Tomador salvo.')) closeModal(); else t.disabled = false;
  }
  /* importação de tomadores em lote por planilha (pedido do Lucas, 23/12/2026) */
  const MODELO_TOM = '/modelos/importar-tomadores-nfse.xlsx';
  const semAc = t => String(t == null ? '' : t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  // cabeçalho da planilha → campo (aceita variações comuns)
  const COLS_TOM = [['doc', ['cpf ou cnpj', 'cpf cnpj', 'cnpj cpf', 'cnpj', 'cpf', 'documento']], ['nome', ['nome razao social', 'razao social', 'nome', 'cliente', 'tomador']],
    ['im', ['inscricao municipal', 'im']], ['email', ['e mail', 'email']], ['telefone', ['whatsapp', 'telefone', 'celular', 'fone']], ['cep', ['cep']],
    ['logradouro', ['rua', 'logradouro', 'endereco']], ['numero', ['numero', 'n', 'nro']], ['bairro', ['bairro']], ['cidade', ['cidade', 'municipio']], ['uf', ['uf', 'estado']]];
  const campoTom = h => { h = semAc(h).replace(/ obrigatorio$/, ''); const c = COLS_TOM.find(([, v]) => v.includes(h)); return c ? c[0] : null; };
  const txtCel = v => v == null ? '' : typeof v === 'number' ? String(Math.round(v)) : String(v).trim();
  // linhas = matriz da planilha (1ª linha com "CPF ou CNPJ" e "Nome" é o cabeçalho); devolve o que entra, o que atualiza e os erros
  function lerPlanilhaTom(linhas, existentes){
    const L = (linhas || []).map(r => (r || []).map(txtCel));
    const iCab = L.findIndex(r => { const c = r.map(campoTom); return c.includes('doc') && c.includes('nome'); });
    if (iCab < 0) return { erro:'Não achei o cabeçalho da planilha. Use o modelo do NotaOne (colunas "CPF ou CNPJ" e "Nome / razão social").' };
    const mapa = L[iCab].map(campoTom), ja = new Map((existentes || []).map(x => [x.doc, x])), vistos = new Set();
    const itens = [], erros = []; let novos = 0, atualiza = 0;
    L.slice(iCab + 1).forEach((r, k) => {
      const o = {}; mapa.forEach((c, i) => { if (c && o[c] == null) o[c] = r[i] || ''; });
      if (!Object.values(o).some(v => v)) return; // linha vazia
      const linha = iCab + k + 2; let d = dig(o.doc);
      if (d.length && d.length < 11) d = d.padStart(11, '0'); // CPF que o Excel guardou como número (perde o zero da frente)
      if (d.length > 11 && d.length < 14) d = d.padStart(14, '0');
      if (!docOk(d)) return erros.push({ linha, msg:`CPF/CNPJ inválido (${o.doc || 'vazio'})` });
      if ((o.nome || '').length < 2) return erros.push({ linha, msg:'falta o nome' });
      if (vistos.has(d)) return erros.push({ linha, msg:`${fmtDoc(d)} repetido na planilha` });
      vistos.add(d);
      const uf = (o.uf || '').toUpperCase();
      if (uf && !/^[A-Z]{2}$/.test(uf)) return erros.push({ linha, msg:`UF inválida (${o.uf})` });
      const antigo = ja.get(d), ea = (antigo || {}).endereco || {}, pega = (v, a) => v || a || '';
      const x = { ...(antigo || {}), id:d, doc:d, nome:o.nome, im:pega(o.im, (antigo || {}).im), email:pega((o.email || '').toLowerCase(), (antigo || {}).email), telefone:pega(o.telefone, (antigo || {}).telefone),
        endereco:{ cep:pega(dig(o.cep).padStart(dig(o.cep) ? 8 : 0, '0'), ea.cep), logradouro:pega(o.logradouro, ea.logradouro), numero:pega(o.numero, ea.numero), bairro:pega(o.bairro, ea.bairro), cidade:pega(o.cidade, ea.cidade), uf:pega(uf, ea.uf) } };
      if (antigo) atualiza++; else novos++;
      itens.push(x);
    });
    return { itens, erros, novos, atualiza };
  }
  function formImportarTom(){
    S.nsImp = null;
    openModal(`${mhead('Importar tomadores por planilha')}
      <ol class="small" style="margin:0 0 10px;padding-left:18px;line-height:1.6">
        <li><a href="${MODELO_TOM}" download>⤓ Baixe a planilha modelo</a> e preencha uma linha por cliente (só <b>CPF ou CNPJ</b> e <b>Nome</b> são obrigatórios).</li>
        <li>Salve e escolha o arquivo abaixo (.xlsx, .xls ou .csv).</li>
        <li>Confira o resumo e clique em <b>Importar</b>. Quem já está cadastrado é atualizado (campo vazio na planilha não apaga o que já existe).</li></ol>
      <input type="file" id="nsImpArq" accept=".xlsx,.xls,.csv">
      <div id="nsImpPrev"></div><div id="errM"></div>`);
    $('#mbox').classList.add('compacto');
    $('#nsImpArq').onchange = () => lerArquivoTom($('#nsImpArq').files[0]);
  }
  async function lerArquivoTom(f){
    const box = $('#nsImpPrev'); if (!f || !box) return;
    box.innerHTML = '<div class="msg info">Lendo a planilha…</div>';
    try {
      const X = await loadXlsx(), wb = X.read(await f.arrayBuffer(), { type:'array', raw:false });
      const nomeAba = wb.SheetNames.find(n => semAc(n) === 'tomadores') || wb.SheetNames[0];
      const r = lerPlanilhaTom(X.utils.sheet_to_json(wb.Sheets[nomeAba], { header:1, raw:true, defval:'' }), tomadores());
      if (r.erro){ S.nsImp = null; return box.innerHTML = `<div class="msg err">${esc(r.erro)}</div>`; }
      S.nsImp = r;
      box.innerHTML = `<div class="msg ${r.itens.length ? 'ok' : 'warn'}" style="margin-top:10px"><b>${r.itens.length}</b> tomador(es) prontos para importar: ${r.novos} novo(s) e ${r.atualiza} já cadastrado(s) que serão atualizados.</div>
        ${r.erros.length ? `<div class="msg warn"><b>${r.erros.length} linha(s) não vão entrar</b> (corrija na planilha e importe de novo):<br>${r.erros.slice(0, 15).map(e => `• linha ${e.linha}: ${esc(e.msg)}`).join('<br>')}${r.erros.length > 15 ? `<br>… e mais ${r.erros.length - 15}` : ''}</div>` : ''}
        ${r.itens.length ? `<div class="fin-lista" style="max-height:180px;overflow:auto;margin:8px 0">${r.itens.slice(0, 50).map(x => `<div class="fin-l nt-l"><div class="fin-d"><b>${esc(x.nome)}</b><span>${fmtDoc(x.doc)}${x.endereco.cidade ? ' · ' + esc(x.endereco.cidade) + '/' + esc(x.endereco.uf) : ''}</span></div></div>`).join('')}</div>
        <div class="actions"><button class="btn pri" data-act="nsTomImpOk">Importar ${r.itens.length} tomador(es)</button></div>` : ''}`;
    } catch(err){ S.nsImp = null; box.innerHTML = `<div class="msg err">Não consegui ler o arquivo: ${esc(err.message)}</div>`; }
  }
  async function importarTom(t){
    const r = S.nsImp; if (!r || !r.itens.length) return;
    t.disabled = true; let ok = 0; const falhas = [];
    for (const x of r.itens){
      t.textContent = `Importando… ${ok + falhas.length + 1} de ${r.itens.length}`;
      try { await put('ns_tomadores', { ...x, atualizado_em:isoNow(), importado_em:isoNow() }); ok++; } catch(err){ falhas.push(x.nome + ': ' + err.message); }
    }
    S.nsImp = null;
    if (falhas.length){ $('#errM').innerHTML = `<div class="msg warn">${ok} importado(s). Não entraram:<br>${falhas.slice(0, 10).map(esc).join('<br>')}</div>`; t.remove(); render(); return; }
    closeModal(); toast(`${ok} tomador(es) importado(s).`); render();
  }
  /* importação de prestadores (empresas clientes do escritório) em lote por planilha (pedido do Lucas, 23/12/2026) */
  const MODELO_PREST = '/modelos/importar-prestadores-nfse.xlsx';
  const COLS_PREST = [['doc', ['cnpj ou cpf', 'cpf ou cnpj', 'cnpj', 'cpf', 'documento']], ['razao', ['razao social', 'nome razao social', 'nome']], ['fantasia', ['nome fantasia', 'fantasia']],
    ['im', ['inscricao municipal', 'im']], ['regime', ['regime tributario', 'regime']], ['regime_iss', ['iss no simples', 'como paga o iss no simples', 'iss simples']], ['aliquota_simples', ['aliquota do simples', 'aliquota do simples %', 'aliquota simples']],
    ['regime_especial', ['regime especial do iss', 'regime especial']], ['email', ['e mail', 'email']], ['telefone', ['telefone', 'whatsapp', 'celular', 'fone']], ['cep', ['cep']],
    ['logradouro', ['rua', 'logradouro', 'endereco']], ['numero', ['numero', 'n', 'nro']], ['bairro', ['bairro']], ['municipio', ['cidade', 'municipio']], ['uf', ['uf', 'estado']], ['ibge', ['codigo ibge', 'ibge', 'codigo ibge do municipio']],
    ['codigo', ['codigo do servico', 'codigo do servico 6 digitos', 'ctribnac', 'item da lista']], ['aliquota', ['aliquota do iss', 'aliquota do iss %', 'aliquota iss']], ['descricao', ['descricao padrao do servico', 'descricao do servico', 'descricao padrao', 'descricao']],
    ['nbs', ['nbs']], ['cst_ibscbs', ['cst ibs cbs', 'cst do ibs cbs']], ['cclasstrib', ['cclasstrib']], ['indop', ['cindop', 'indicador da operacao']]];
  const campoPrest = h => { h = semAc(h).replace(/ obrigatorio$/, ''); const c = COLS_PREST.find(([, v]) => v.includes(h)); return c ? c[0] : null; };
  // texto da planilha → código do sistema
  const regimeTxt = t => { t = semAc(t); if (!t) return ''; if (/mei|microempreendedor/.test(t)) return 'mei'; if (/excesso|sublimite/.test(t)) return 'excesso';
    if (/presumido/.test(t)) return 'presumido'; if (/real/.test(t)) return 'real'; if (/normal/.test(t)) return 'normal'; if (/simples/.test(t)) return 'simples'; return '?'; };
  const regIssTxt = t => { t = semAc(t); if (!t) return 0; if (/^[123]$/.test(t)) return +t; if (/federais e iss fora|tudo fora/.test(t)) return 3; if (/fora|prefeitura/.test(t)) return 2; if (/das/.test(t)) return 1; return -1; };
  const regEspTxt = t => { t = semAc(t); if (!t || /nenhum/.test(t)) return 0; if (/^[0-6]$/.test(t)) return +t;
    const k = [['coopera', 1], ['estimativa', 2], ['microempresa municipal', 3], ['notario|registrador|cartorio', 4], ['autonomo', 5], ['sociedade de profissionais', 6]].find(([r]) => new RegExp(r).test(t)); return k ? k[1] : -1; };
  const pctTxt = v => { if (v === '' || v == null) return ''; if (typeof v === 'number') return v > 0 && v < 1 ? r2(v * 100) : r2(v); const n = num(String(v).replace('%', '').replace(/\s/g, '')); return isNaN(n) ? NaN : n; };
  // linhas = matriz da planilha; devolve as empresas a cadastrar (ainda sem os dados da Receita/CEP), as que já existem e os erros por linha
  function lerPlanilhaPrest(linhas, existentes){
    const L = (linhas || []).map(r => (r || []).map(v => typeof v === 'number' ? v : txtCel(v)));
    const iCab = L.findIndex(r => { const c = r.map(campoPrest); return c.includes('doc') && c.includes('razao'); });
    if (iCab < 0) return { erro:'Não achei o cabeçalho da planilha. Use o modelo do NotaOne (colunas "CNPJ ou CPF" e "Razão social").' };
    const mapa = L[iCab].map(campoPrest), ja = new Set((existentes || []).map(x => x.doc)), vistos = new Set();
    const itens = [], erros = [], jaCad = [];
    L.slice(iCab + 1).forEach((r, k) => {
      const o = {}; mapa.forEach((c, i) => { if (c && o[c] == null) o[c] = r[i] == null ? '' : r[i]; });
      const t = c => txtCel(o[c]);
      if (!mapa.some((c, i) => c && txtCel(r[i]))) return; // linha vazia
      const linha = iCab + k + 2, err = m => erros.push({ linha, msg:m });
      let d = dig(t('doc')); if (d.length > 11 && d.length < 14) d = d.padStart(14, '0'); else if (d.length && d.length < 11) d = d.padStart(11, '0');
      if (!docOk(d)) return err(`CNPJ/CPF inválido (${t('doc') || 'vazio'})`);
      if (vistos.has(d)) return err(`${fmtDoc(d)} repetido na planilha`);
      vistos.add(d);
      if (ja.has(d)) return jaCad.push({ linha, doc:d, nome:t('fantasia') || t('razao') });
      let reg = regimeTxt(t('regime')); if (reg === '?') return err(`regime não reconhecido (${t('regime')}). Use: Simples Nacional, MEI, Simples - excesso de sublimite, Lucro Presumido ou Lucro Real`);
      const ri = regIssTxt(t('regime_iss')); if (ri < 0) return err(`"ISS no Simples" não reconhecido (${t('regime_iss')})`);
      const re = regEspTxt(t('regime_especial')); if (re < 0) return err(`regime especial do ISS não reconhecido (${t('regime_especial')})`);
      const asn = pctTxt(o.aliquota_simples), aiss = pctTxt(o.aliquota); if (Number.isNaN(asn) || Number.isNaN(aiss)) return err('alíquota em formato errado (use números, ex.: 6 ou 6,5)');
      const pad = { codigo:dig(t('codigo')).padStart(dig(t('codigo')) ? 6 : 0, '0'), aliquota:aiss, descricao:t('descricao'), nbs:dig(t('nbs')), cst_ibscbs:dig(t('cst_ibscbs')).padStart(dig(t('cst_ibscbs')) ? 3 : 0, '0'),
        cclasstrib:dig(t('cclasstrib')).padStart(dig(t('cclasstrib')) ? 6 : 0, '0'), indop:dig(t('indop')).padStart(dig(t('indop')) ? 6 : 0, '0') };
      if (pad.codigo && pad.codigo.length !== 6) return err('o código do serviço tem 6 dígitos');
      if (pad.nbs && pad.nbs.length !== 9) return err('o NBS tem 9 dígitos');
      if (pad.cclasstrib.length > 6 || pad.indop.length > 6 || pad.cst_ibscbs.length > 3) return err('CST, cClassTrib ou cIndOp com dígitos a mais');
      if (['presumido', 'real'].includes(reg)) Object.assign(pad, { pis_cst:'01', aliq_pis:reg === 'real' ? 1.65 : 0.65, aliq_cofins:reg === 'real' ? 7.6 : 3 });
      if (['presumido', 'real'].includes(reg)) reg = 'normal';
      const uf = t('uf').toUpperCase(); if (uf && !/^[A-Z]{2}$/.test(uf)) return err(`UF inválida (${t('uf')})`);
      itens.push({ linha, c:{ doc:d, razao:t('razao'), fantasia:t('fantasia'), im:t('im'), regime:reg, regime_iss:reg === 'excesso' && (ri || 1) === 1 ? 2 : (ri || 1), regime_especial:re,
        aliquota_simples:asn === '' ? 0 : asn, email:t('email').toLowerCase(), telefone:t('telefone'), cep:dig(t('cep')).padStart(dig(t('cep')) ? 8 : 0, '0'), logradouro:t('logradouro'), numero:t('numero'),
        bairro:t('bairro'), municipio:t('municipio'), uf, ibge:dig(t('ibge')), padrao:pad } });
    });
    return { itens, erros, jaCad };
  }
  // o que ainda impede o cadastro (depois de buscar Receita/CEP)
  const faltaPrest = c => [c.razao.length < 3 && 'razão social', !REGIME[c.regime] && 'regime tributário', c.ibge.length !== 7 && 'código IBGE da cidade (informe o CEP)'].filter(Boolean);
  async function completarPrest(c){
    if (dig(c.doc).length === 14 && (!c.razao || !c.regime || !c.cep || !c.municipio)){
      try { const j = await consultaCnpj(c.doc), p = (k, v) => { if (!c[k] && v) c[k] = v; };
        p('razao', (j.razao_social || '').toUpperCase()); p('fantasia', j.nome_fantasia); p('cep', dig(j.cep)); p('logradouro', [j.descricao_tipo_de_logradouro, j.logradouro].filter(Boolean).join(' '));
        p('numero', j.numero); p('bairro', j.bairro); p('municipio', j.municipio); p('uf', j.uf); p('ibge', j.codigo_municipio_ibge ? String(j.codigo_municipio_ibge) : ''); p('email', (j.email || '').toLowerCase()); p('telefone', j.ddd_telefone_1);
        if (!c.regime) c.regime = j.opcao_pelo_mei === true ? 'mei' : j.opcao_pelo_simples === true ? 'simples' : j.opcao_pelo_simples === false ? 'normal' : '';
        if (c.regime === 'normal' && !c.padrao.pis_cst) Object.assign(c.padrao, { pis_cst:'01', aliq_pis:0.65, aliq_cofins:3 });
        c.da_receita = true;
      } catch(_){}
    }
    if (c.ibge.length !== 7 && dig(c.cep).length === 8){
      try { const j = await buscarCep(dig(c.cep)), p = (k, v) => { if (!c[k] && v) c[k] = v; }; p('logradouro', j.logradouro); p('bairro', j.bairro); p('municipio', j.localidade); p('uf', j.uf); c.ibge = dig(j.ibge) || c.ibge; } catch(_){}
    }
    if (c.regime === 'mei') c.aliquota_simples = 0;
    return c;
  }
  function formImportarPrest(){
    S.nsImpP = null;
    openModal(`${mhead('Importar prestadores por planilha')}
      <ol class="small" style="margin:0 0 10px;padding-left:18px;line-height:1.6">
        <li><a href="${MODELO_PREST}" download>⤓ Baixe a planilha modelo</a> e preencha uma linha por empresa. Basta o <b>CNPJ</b>: o NotaOne busca na Receita a razão social, o endereço e o regime. Para CPF, preencha também nome, regime e CEP.</li>
        <li>Salve e escolha o arquivo abaixo (.xlsx, .xls ou .csv).</li>
        <li>Confira o resumo e clique em <b>Cadastrar</b>. Empresas que já estão no sistema não são alteradas. Depois envie o certificado (do escritório ou de cada empresa).</li></ol>
      <input type="file" id="nsImpPArq" accept=".xlsx,.xls,.csv">
      <div id="nsImpPPrev"></div><div id="errM"></div>`);
    $('#mbox').classList.add('compacto');
    $('#nsImpPArq').onchange = () => lerArquivoPrest($('#nsImpPArq').files[0]);
  }
  async function lerArquivoPrest(f){
    const box = $('#nsImpPPrev'); if (!f || !box) return;
    box.innerHTML = '<div class="msg info">Lendo a planilha…</div>';
    try {
      const X = await loadXlsx(), wb = X.read(await f.arrayBuffer(), { type:'array', raw:false });
      const aba = wb.SheetNames.find(n => semAc(n) === 'prestadores') || wb.SheetNames[0];
      const r = lerPlanilhaPrest(X.utils.sheet_to_json(wb.Sheets[aba], { header:1, raw:true, defval:'' }), clientes());
      if (r.erro){ S.nsImpP = null; return box.innerHTML = `<div class="msg err">${esc(r.erro)}</div>`; }
      for (let i = 0; i < r.itens.length; i++){
        box.innerHTML = `<div class="msg info">Conferindo na Receita e no CEP… ${i + 1} de ${r.itens.length}</div>`;
        const it = r.itens[i]; await completarPrest(it.c);
        const f2 = faltaPrest(it.c); if (f2.length) r.erros.push({ linha:it.linha, msg:'falta ' + f2.join(', ') });
      }
      r.itens = r.itens.filter(it => !faltaPrest(it.c).length); r.erros.sort((a, b) => a.linha - b.linha);
      S.nsImpP = r;
      box.innerHTML = `<div class="msg ${r.itens.length ? 'ok' : 'warn'}" style="margin-top:10px"><b>${r.itens.length}</b> empresa(s) prontas para cadastrar.</div>
        ${r.jaCad.length ? `<div class="msg info">${r.jaCad.length} já cadastrada(s), não vou mexer: ${r.jaCad.slice(0, 8).map(x => esc(x.nome || fmtDoc(x.doc))).join(', ')}${r.jaCad.length > 8 ? '…' : ''}</div>` : ''}
        ${r.erros.length ? `<div class="msg warn"><b>${r.erros.length} linha(s) não vão entrar</b> (corrija na planilha e importe de novo):<br>${r.erros.slice(0, 15).map(e => `• linha ${e.linha}: ${esc(e.msg)}`).join('<br>')}${r.erros.length > 15 ? `<br>… e mais ${r.erros.length - 15}` : ''}</div>` : ''}
        ${r.itens.length ? `<div class="fin-lista" style="max-height:200px;overflow:auto;margin:8px 0">${r.itens.slice(0, 60).map(({ c }) => `<div class="fin-l nt-l"><div class="fin-d"><b>${esc(c.fantasia || c.razao)}</b><span>${fmtDoc(c.doc)} · ${esc(c.municipio)}/${esc(c.uf)}${c.im ? '' : ' · <span style="color:var(--warn)">sem inscrição municipal</span>'}</span></div><div class="fin-r">${tagRegime(c)}</div></div>`).join('')}</div>
        <div class="actions"><button class="btn pri" data-act="nsEmpImpOk">Cadastrar ${r.itens.length} empresa(s)</button></div>` : ''}`;
    } catch(err){ S.nsImpP = null; box.innerHTML = `<div class="msg err">Não consegui ler o arquivo: ${esc(err.message)}</div>`; }
  }
  async function importarPrest(t){
    const r = S.nsImpP; if (!r || !r.itens.length) return;
    t.disabled = true; let ok = 0; const falhas = [];
    for (const { c, linha } of r.itens){
      t.textContent = `Cadastrando e ligando ao emissor… ${ok + falhas.length + 1} de ${r.itens.length}`;
      const { da_receita, ...envio } = c;
      try { await nfse('empresa_salvar', { cliente:envio }); ok++; } catch(err){ falhas.push(`linha ${linha} (${c.fantasia || c.razao}): ${err.message}`); }
    }
    S.nsImpP = null; render();
    if (falhas.length){ $('#errM').innerHTML = `<div class="msg warn">${ok} empresa(s) cadastrada(s). Não entraram:<br>${falhas.slice(0, 10).map(esc).join('<br>')}</div>`; t.remove(); return; }
    closeModal(); toast(`${ok} empresa(s) cadastrada(s). Agora envie o certificado em Empresa → Emissor de NFS-e.`);
  }
  // tomador escolhido na busca do formulário da nota
  function usarTomador(txtBusca){
    const d = dig(String(txtBusca).split('·').pop()), x = tomadores().find(y => y.doc === d) || tomadores().find(y => (y.nome || '').toLowerCase() === String(txtBusca).toLowerCase());
    if (!x) return;
    const set = (id, v) => { const el = $('#' + id); if (el) el.value = v || ''; }, e = x.endereco || {};
    set('nsfTomDoc', fmtDoc(x.doc)); set('nsfTomNome', x.nome); set('nsfTomEmail', x.email); set('nsfTomFone', x.telefone);
    set('nsfTomCep', e.cep); set('nsfTomLog', e.logradouro); set('nsfTomNum', e.numero); set('nsfTomBai', e.bairro); set('nsfTomCid', e.cidade); set('nsfTomUf', e.uf);
    set('nsfTomBusca', '');
  }

  /* ---------------- Início ---------------- */
  function inicioHtml(){ // visual novo (pedido do Lucas, 23/12/2026): faixa de destaque, cartões e listas do Início moderno do núcleo
    estilo();
    const mes = mesAtual(), hoje = hojeISO(), L = notas(), aut = L.filter(n => valida(n) && (n.criada_em || '').slice(0, 7) === mes), prob = L.filter(problema), proc = L.filter(n => n.status === 'processando');
    const semCert = ativos().filter(c => certTxt(c)[1] === 'b'), venc = ativos().filter(c => certTxt(c)[1] === 'w');
    const porEmp = ativos().map(c => ({ nome:nomeCli(c), v:aut.filter(n => n.cliente_id === c.id).reduce((a, n) => a + num(n.valor), 0) })).filter(x => x.v > 0).sort((a, b) => b.v - a.v);
    const hojeN = L.filter(n => valida(n) && (n.criada_em || '').slice(0, 10) === hoje), totMes = aut.reduce((a, n) => a + num(n.valor), 0), totHoje = hojeN.reduce((a, n) => a + num(n.valor), 0);
    const mesAnt = (() => { const [y, m] = mes.split('-').map(Number); return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7); })(), dia = hoje.slice(8, 10);
    const totAnt = L.filter(n => valida(n) && (n.criada_em || '').slice(0, 7) === mesAnt && (n.criada_em || '').slice(8, 10) <= dia).reduce((a, n) => a + num(n.valor), 0);
    const dias7 = Array.from({ length:7 }, (_, k) => { const d = diaMais(hoje, k - 6); return { d, v:L.filter(n => valida(n) && (n.criada_em || '').slice(0, 10) === d).length }; });
    const bts = (pode('emitir') && ativos().length ? '<button class="hx-bt lime" data-act="nsNova">＋ Nova NFS-e</button>' : '') + '<button class="hx-bt" data-tab="ns_notas">Notas emitidas</button>' + (pode('empresa') ? '<button class="hx-bt" data-tab="ns_empresas">Prestadores</button>' : '');
    const avisos = [...semCert.map(c => `<div class="hx-li" data-tab="empresa"><span class="hx-dot bad">!</span><div class="hx-lt"><b>${esc(nomeCli(c))}</b><span>sem certificado válido — a prefeitura recusa a nota</span></div><span class="small">${pode('empresa') ? 'enviar ›' : ''}</span></div>`),
      ...venc.map(c => `<div class="hx-li" data-tab="empresa"><span class="hx-dot warn">▲</span><div class="hx-lt"><b>${esc(nomeCli(c))}</b><span>certificado vence em até 30 dias</span></div></div>`),
      ...prob.slice(0, 6).map(n => `<div class="hx-li" data-act="nsVer" data-id="${esc(n.id)}"><span class="hx-dot bad">✕</span><div class="hx-lt"><b>${esc(n.cliente_nome)} → ${esc((n.tomador || {}).nome || 'não identificado')}</b><span>${esc(((n.erro || {}).mensagem || '').slice(0, 90))}</span></div><b class="num" style="font-size:13px">${brl(n.valor)}</b></div>`)];
    return `<div class="hx">
      ${ambiente() !== 'producao' ? '<div class="msg warn" style="margin:0">Ambiente de teste: as notas ainda não têm valor fiscal.</div>' : ''}
      ${iniHero({ tag:'EMISSOR DE NFS-E', titulo:`<em>${brl(totMes)}</em> em serviços no mês${totAnt || totMes ? `<span class="hx-var">${iniVar(totMes, totAnt)} vs. mesmo período</span>` : ''}`,
        sub:`${hojeN.length} nota${hojeN.length === 1 ? '' : 's'} hoje (${brl(totHoje)}) · ${aut.length} no mês · ${ativos().length} empresa${ativos().length === 1 ? '' : 's'} cliente${ativos().length === 1 ? '' : 's'}${proc.length ? ` · ⏳ ${proc.length} em processamento` : ''}`, botoes:bts })}
      ${!ativos().length && pode('empresa') ? '<div class="msg info" style="margin:0">Primeiro passo: cadastre as empresas clientes do escritório. <button class="btn sm pri" data-act="nsEmpNova">+ Cadastrar empresa</button></div>' : ''}
      <div class="hx-ks">
        ${iniKpi('🧾', 'az', hojeN.length, 'notas hoje', brl(totHoje), 'data-act="nsIr" data-s="autorizada"')}
        ${iniKpi('📅', 'lm', aut.length, 'notas no mês', `ticket médio ${brl(aut.length ? totMes / aut.length : 0)}`, 'data-act="nsIr" data-s="autorizada"')}
        ${iniKpi(prob.length ? '✕' : '✅', prob.length ? 'vm' : 'vd', prob.length, 'com problema', prob.length ? 'toque para corrigir' : 'nenhuma recusada', 'data-act="nsIr" data-s="problema"')}
        ${iniKpi('🏢', semCert.length ? 'am' : 'vd', ativos().length, 'empresas clientes', semCert.length ? `${semCert.length} sem certificado` : 'todas com certificado', 'data-act="nsIrEmp"')}
      </div>
      <div class="hx-g"><div>
        <div class="card"><div class="hx-ch"><h3>Notas emitidas nos últimos 7 dias</h3><span class="small">${dias7.reduce((a, x) => a + x.v, 0)} no total</span></div>${iniBarras(dias7)}</div>
        <div class="card"><div class="hx-ch"><h3>Valor emitido no mês por empresa</h3>${porEmp.length > 8 ? `<span class="small">8 de ${porEmp.length}</span>` : ''}</div>${porEmp.length ? iniPl(porEmp.slice(0, 8), brl) : '<p class="hx-vz">Nenhuma nota emitida neste mês ainda.</p>'}</div>
      </div><div>
        <div class="card"><div class="hx-ch"><h3>Precisa de atenção</h3>${avisos.length ? `<span class="tag ${semCert.length || prob.length ? 'b' : 'w'}">${avisos.length}</span>` : ''}</div>${avisos.length ? `<div class="hx-list">${avisos.join('')}</div>` : '<p class="hx-vz">Tudo em ordem: certificados válidos e nenhuma nota recusada. ✓</p>'}</div>
        ${aut.length ? `<div class="card"><div class="hx-ch"><h3>Últimas notas emitidas</h3><button class="btn sm" data-tab="ns_notas">Ver todas</button></div><div class="hx-list">${aut.slice(0, 5).map(n => `<div class="hx-li" data-act="nsVer" data-id="${esc(n.id)}">${iniAv(n.cliente_nome)}<div class="hx-lt"><b>${esc(n.cliente_nome)} → ${esc((n.tomador || {}).nome || 'não identificado')}</b><span>${n.numero ? 'nº ' + esc(n.numero) + ' · ' : ''}${dataBR((n.criada_em || '').slice(0, 10))}</span></div><b class="num" style="font-size:13px">${brl(n.valor)}</b></div>`).join('')}</div></div>` : ''}
      </div></div>
    </div>`;
  }


  /* ---------------- NFS-e recebidas (pedido do Lucas, 08/12/2026) ----------------
     Notas de serviço em que as empresas clientes aparecem (principalmente serviços TOMADOS), buscadas pela Notaas
     no Ambiente de Dados Nacional com o certificado do escritório (procuração) ou o da própria empresa.
     O servidor grava em ns_recebidas; XML pela Notaas; o DANFSe (PDF) é montado aqui a partir do XML oficial. */
  const recebidas = () => (S.ns_recebidas || []).slice().sort((a, b) => String(b.emissao || '').localeCompare(String(a.emissao || '')));
  const PAPEL = { tomador:['Tomada', 'g'], prestador:['Emitida pela empresa', ''], intermediario:['Intermediário', 'w'] };
  const tagPapel = r => { const p = PAPEL[r.papel] || [r.papel || 'recebida', '']; return `<span class="tag ${p[1]}">${esc(p[0])}</span>`; };
  const ultimaBusca = () => clientes().map(c => (c.notaas || {}).rec_sinc_em).filter(Boolean).sort().pop() || '';
  const errosBusca = () => ativos().filter(c => (c.notaas || {}).rec_erro);
  /* Captura NFS-e (pedido do Lucas, 09/12/2026): separada por empresa; dentro dela, abas Notas tomadas e Notas prestadas,
     com download de todos os XMLs (ZIP) e de todos os PDFs (DANFSe num arquivo só) */
  const prestada = r => r.papel === 'prestador';
  const mesCap = () => S.nsrMes === undefined ? mesAtual() : S.nsrMes;
  const doMesCap = (L, m) => L.filter(r => !m || String(r.emissao || '').slice(0, 7) === m);
  function selMesCap(L){
    const m = mesCap(), meses = [...new Set([mesAtual(), ...L.map(r => String(r.emissao || '').slice(0, 7))].filter(Boolean))].sort().reverse();
    return `<select id="nsrMes" style="flex:1;min-width:130px;max-width:200px"><option value="">Todos os meses</option>${meses.map(x => `<option value="${x}" ${m === x ? 'selected' : ''}>${mesNome(x)}</option>`).join('')}</select>`;
  }
  function vRecebidas(){
    estilo();
    if (!S.adminPlat) return '<p class="empty">Esta tela ainda está em teste.</p>';
    const ult = ultimaBusca();
    if (!S.demo && !S.nsrAuto && ativos().length && (!ult || Date.now() - Date.parse(ult) > 30 * 60e3)){ S.nsrAuto = true; setTimeout(() => buscarRec(null, true), 300); }
    const c = S.nscEmp && cliDe(S.nscEmp);
    return `<div class="msg info" style="margin-bottom:10px"><b>Em teste — só o administrador do NotaOne vê esta aba.</b> Os clientes ainda não têm acesso.</div>` + (c ? vCapEmpresa(c) : vCapLista());
  }
  function vCapLista(){
    const m = mesCap(), L = recebidas(), q = (S.nscBusca || '').trim().toLowerCase(), qd = dig(q), ult = ultimaBusca();
    const emps = ativos().filter(c => !q || nomeCli(c).toLowerCase().includes(q) || (c.razao || '').toLowerCase().includes(q) || (qd && dig(c.doc).includes(qd)));
    const doMes = doMesCap(L, m);
    return `<div class="row" style="align-items:center;flex-wrap:wrap"><h2 style="flex:1">Captura NFS-e</h2>
      <button class="btn pri" data-act="nsrBuscar" data-id="todas" style="flex:0 0 auto">↻ Buscar notas de todas as empresas</button></div>
    <p class="small" style="margin:-2px 0 10px">Notas de serviço de cada empresa cliente buscadas no Ambiente Nacional da NFS-e com o certificado do escritório (procuração) ou o da própria empresa. Toque numa empresa para ver as <b>notas tomadas</b> e as <b>prestadas</b> e baixar XML e PDF. ${ult ? 'Última busca: ' + dataBR(ult.slice(0, 10)) + ' às ' + ult.slice(11, 16) + '.' : 'Ainda não buscamos.'}</p>
    <div class="dsh-kpis">${dKpi('Empresas', ativos().length, 'com captura', '#0A1630')}${dKpi('Notas tomadas', doMes.filter(r => !prestada(r)).length, m ? mesNome(m) : 'todos os meses', '#6a4ce2')}${dKpi('Notas prestadas', doMes.filter(prestada).length, m ? mesNome(m) : 'todos os meses', '#257de0')}${dKpi('Valor capturado', brl(doMes.filter(r => !r.cancelada).reduce((a, r) => a + num(r.valor), 0)), 'sem as canceladas', '#13804a')}</div>
    <div class="card"><div class="row" style="margin:0;flex-wrap:wrap"><input id="nscBusca" placeholder="Buscar empresa por nome ou CNPJ…" value="${esc(S.nscBusca || '')}" autocomplete="off" style="flex:3;min-width:200px">${selMesCap(L)}</div></div>
    <div class="card">${emps.length ? `<div class="fin-lista">${emps.map(c => { const x = doMes.filter(r => r.cliente_id === c.id), t = x.filter(r => !prestada(r)), p = x.filter(prestada), n = c.notaas || {};
      return `<div class="fin-l nt-l ${n.rec_erro ? 'vencido' : ''}" data-act="nsrEmp" data-id="${esc(c.id)}">
        <div class="fin-d"><b>${esc(nomeCli(c))}</b><span>${fmtDoc(c.doc)} · ${n.rec_sinc_em ? 'buscado em ' + dataBR(n.rec_sinc_em.slice(0, 10)) + ' ' + n.rec_sinc_em.slice(11, 16) : 'ainda não buscado'}${n.rec_erro ? ' · <b style="color:#c2362f">' + esc(String(n.rec_erro).slice(0, 80)) + '</b>' : ''}</span></div>
        <div class="fin-r" style="gap:6px;flex-wrap:wrap;justify-content:flex-end"><span class="tag g">${t.length} tomada${t.length === 1 ? '' : 's'}</span><span class="tag">${p.length} prestada${p.length === 1 ? '' : 's'}</span><b style="white-space:nowrap">${brl(x.filter(r => !r.cancelada).reduce((a, r) => a + num(r.valor), 0))}</b> ›</div></div>`; }).join('')}</div>`
      : `<p class="empty">${ativos().length ? 'Nenhuma empresa nesta busca.' : 'Cadastre os prestadores de serviços (as empresas clientes) para capturar as notas deles.'}</p>`}</div>`;
  }
  function vCapEmpresa(c){
    const ab = S.nscAba === 'prestadas' ? 'prestadas' : 'tomadas', m = mesCap(), q = (S.nsrBusca || '').trim().toLowerCase(), qd = dig(q), n = c.notaas || {};
    const doCli = recebidas().filter(r => r.cliente_id === c.id), doMes = doMesCap(doCli, m);
    const tom = doMes.filter(r => !prestada(r)), pre = doMes.filter(prestada), daAba = ab === 'prestadas' ? prestada : r => !prestada(r);
    const lista = (q ? doCli : doMes).filter(daAba).filter(r => !q || [r.numero, (r.emitente || {}).nome, r.chave].some(x => String(x || '').toLowerCase().includes(q)) || (qd.length >= 4 && [(r.emitente || {}).doc, r.chave].some(x => dig(x).includes(qd))));
    const val = (q ? lista : (ab === 'prestadas' ? pre : tom)).filter(r => !r.cancelada), lim = S.nsrLim || 30;
    return `<div class="actions" style="justify-content:flex-start;margin:0 0 6px"><button class="btn sm" data-act="nsrVoltar" style="flex:0 0 auto">← Todas as empresas</button></div>
    <div class="row" style="align-items:center;flex-wrap:wrap"><div style="flex:1;min-width:200px"><h2 style="margin:0">${esc(nomeCli(c))}</h2><p class="small" style="margin:2px 0 0">${fmtDoc(c.doc)} · ${n.rec_sinc_em ? 'última busca em ' + dataBR(n.rec_sinc_em.slice(0, 10)) + ' às ' + n.rec_sinc_em.slice(11, 16) : 'ainda não buscado'}</p></div>
      <button class="btn" data-act="nsrBuscar" data-id="${esc(c.id)}" style="flex:0 0 auto">↻ Buscar notas desta empresa</button></div>
    ${n.rec_erro ? `<div class="msg warn" style="margin-top:10px">Não deu para buscar: ${esc(n.rec_erro)}</div>` : ''}
    <div class="seg" style="margin:12px 0 10px"><button data-act="nsrAba" data-s="tomadas" class="${ab === 'tomadas' ? 'on' : ''}">Notas tomadas (${tom.length})</button><button data-act="nsrAba" data-s="prestadas" class="${ab === 'prestadas' ? 'on' : ''}">Notas prestadas (${pre.length})</button></div>
    <p class="small" style="margin:-4px 0 10px">${ab === 'tomadas' ? 'Serviços que a empresa <b>contratou</b> (ela é a tomadora).' : 'Serviços que a empresa <b>prestou</b> (notas que ela emitiu, inclusive fora do NotaOne, quando o Ambiente Nacional as devolve).'}</p>
    <div class="dsh-kpis">${dKpi('Notas', val.length, m && !q ? mesNome(m) : 'no filtro', ab === 'tomadas' ? '#6a4ce2' : '#257de0')}${dKpi('Valor', brl(val.reduce((a, r) => a + num(r.valor), 0)), 'sem as canceladas', '#13804a')}${dKpi('Canceladas', lista.filter(r => r.cancelada).length, 'no filtro', '#c2362f')}</div>
    <div class="card"><div class="row" style="margin:0;flex-wrap:wrap"><input id="nsrBusca" placeholder="Buscar por nº, ${ab === 'tomadas' ? 'prestador' : 'nota'}, CNPJ ou chave…" value="${esc(S.nsrBusca || '')}" autocomplete="off" style="flex:3;min-width:200px">${selMesCap(doCli)}</div>
      ${q ? '<p class="small" style="margin:6px 0 0">Buscando em todos os meses.</p>' : ''}
      <div class="actions ns-acoes" style="justify-content:flex-start;flex-wrap:wrap;margin-top:10px">
        <button class="btn pri" data-act="nsrZip" data-id="${esc(c.id)}" ${lista.length ? '' : 'disabled'}>⤓ Baixar todos os XMLs (ZIP)</button>
        <button class="btn" data-act="nsrPdfs" data-id="${esc(c.id)}" ${lista.length ? '' : 'disabled'}>⤓ Baixar todos os PDFs</button></div>
      ${!m && !q ? '<p class="small" style="margin:4px 0 0">Para baixar tudo, escolha um mês.</p>' : ''}</div>
    <div class="card">${lista.length ? `<div class="fin-lista">${lista.slice(0, lim).map(r => `
      <div class="fin-l nt-l ${r.cancelada ? 'vencido' : ''}" data-act="nsrVer" data-id="${esc(r.id)}">
        <div class="fin-v">${String(r.emissao || '').slice(8, 10)}/${String(r.emissao || '').slice(5, 7)}<small>${String(r.emissao || '').slice(0, 4)}</small></div>
        <div class="fin-d"><b>${r.numero ? 'NFS-e nº ' + esc(r.numero) : 'NFS-e'}${ab === 'tomadas' ? ' · ' + esc((r.emitente || {}).nome || fmtDoc((r.emitente || {}).doc || '')) : ''}</b><span>${ab === 'tomadas' ? 'prestador ' + fmtDoc((r.emitente || {}).doc || '') : 'emitida por ' + esc(nomeCli(c))}${r.cancelada ? ' · <b style="color:#c2362f">cancelada</b>' : ''}</span></div>
        <div class="fin-r" style="gap:6px"><b style="white-space:nowrap">${brl(r.valor)}</b><button class="btn sm" data-act="nsrXml" data-id="${esc(r.id)}" title="Baixar o XML">XML</button><button class="btn sm" data-act="nsrDanfse" data-id="${esc(r.id)}" title="Ver o DANFSe (PDF)">PDF</button></div></div>`).join('')}</div>
      ${lista.length > lim ? `<div class="actions"><button class="btn" data-act="nsrMais">Mostrar mais (${lista.length - lim})</button></div>` : ''}`
      : `<p class="empty">${doCli.length ? 'Nenhuma nota neste filtro.' : 'Nenhuma nota capturada ainda para esta empresa. Toque em <b>↻ Buscar notas desta empresa</b>.'}</p>`}</div>`;
  }
  // todos os DANFSe do filtro num documento só (um por página) → Imprimir / salvar PDF
  async function pdfsRec(id, t){
    const c = cliDe(id); if (!c) return;
    const ab = S.nscAba === 'prestadas' ? 'prestador' : 'tomador', m = mesCap();
    const L = doMesCap(recebidas().filter(r => r.cliente_id === id), m).filter(r => (ab === 'prestador') === prestada(r));
    if (!L.length) return toast('Nenhuma nota neste filtro.');
    if (L.length > 60) return toast(`São ${L.length} notas. Escolha um mês para gerar os PDFs (até 60 por vez).`);
    const w = window.open('', '_blank'); if (w) w.document.write('<p style="font-family:sans-serif;padding:20px">Montando os PDFs…</p>');
    const txt = t.textContent; t.disabled = true; t.textContent = 'Montando…';
    try {
      let notas, falhas = [];
      if (S.demo) notas = L.map(r => ({ id:r.id, xml:xmlDemo(r) }));
      else ({ notas, falhas } = await nfse('recebidas_xmls', { cliente_id:id, mes:m, papel:ab }));
      const pags = notas.map(x => { const r = recebidas().find(y => y.id === x.id); S.nsrXml = S.nsrXml || {}; S.nsrXml[x.id] = x.xml; return danfsePagina(lerNfseXml(x.xml), r); });
      const html = danfseDoc(pags, `NFS-e ${ab === 'prestador' ? 'prestadas' : 'tomadas'} - ${nomeCli(c)}${m ? ' - ' + mesNome(m) : ''}`);
      if (w){ w.document.open(); w.document.write(html); w.document.close(); } else toast('Libere as janelas (pop-ups) do navegador para ver os PDFs.');
      toast(`${pags.length} DANFSe prontos. Use "Imprimir / salvar PDF".` + ((falhas || []).length ? ` ${falhas.length} não vieram agora.` : ''));
    } catch(err){ if (w) w.close(); toast(err.message); }
    t.disabled = false; t.textContent = txt;
  }
  async function buscarRec(t, quieto, cliId){
    if (S.demo){ if (!quieto) toast('Modo de teste: as notas recebidas são de exemplo.'); return; }
    const txt = t && t.textContent; if (t){ t.disabled = true; t.textContent = 'Buscando…'; }
    try {
      const r = await nfse('recebidas_buscar', { cliente_id:cliId || 'todas' });
      if (!quieto || r.novas) toast(r.novas ? `${r.novas} nota(s) nova(s) encontrada(s).` : 'Busca feita: nenhuma nota nova.');
      const f = (r.resultado || []).filter(x => x.erro); if (f.length && !quieto) toast(`Em ${f.length} empresa(s) não deu para buscar — veja o aviso na tela.`);
    } catch(err){ if (!quieto) toast(err.message); }
    if (t){ t.disabled = false; t.textContent = txt; }
    render();
  }
  function verRecebida(id){
    estilo();
    const r = recebidas().find(x => x.id === id); if (!r) return;
    const em = r.emitente || {};
    openModal(`${mhead(r.numero ? 'NFS-e nº ' + esc(r.numero) : 'NFS-e recebida')}
      <div class="ns-cab"><div><small>${esc(em.nome || '')}</small><b>${brl(r.valor)}</b><span>${r.numero ? 'NFS-e nº ' + esc(r.numero) : ''}${r.emissao ? ' · emitida em ' + dataBR(String(r.emissao).slice(0, 10)) : ''}</span></div><div style="text-align:right">${r.cancelada ? '<span class="tag b">Cancelada</span>' : tagPapel(r)}</div></div>
      ${r.cancelada ? '<div class="msg err">Esta nota foi <b>cancelada</b> pelo prestador.</div>' : ''}
      <div class="ns-g"><div><small>Prestador (quem emitiu)</small><b>${esc(em.nome || '—')}</b><span>${em.doc ? fmtDoc(em.doc) : ''}</span></div>
        <div><small>Empresa do escritório</small><b>${esc(r.cliente_nome)}</b><span>${fmtDoc(r.cliente_doc || '')} · ${esc((PAPEL[r.papel] || [r.papel])[0])}</span></div></div>
      <div class="ns-resumo"><div><span>Valor do serviço</span><b>${brl(r.valor)}</b></div>${num(r.valor_liquido) && r.valor_liquido !== r.valor ? `<div><span>Valor líquido</span><b>${brl(r.valor_liquido)}</b></div>` : ''}</div>
      <p class="small" style="word-break:break-all">Chave de acesso: ${esc(r.chave)}<br>Encontrada pelo NotaOne em ${dataBR(String(r.chegou_em || '').slice(0, 10))}</p>
      <div class="actions ns-acoes" style="justify-content:flex-start;flex-wrap:wrap">
        <button class="btn pri" data-act="nsrDanfse" data-id="${esc(r.id)}">Ver DANFSe (PDF)</button>
        <button class="btn" data-act="nsrXml" data-id="${esc(r.id)}">Baixar XML</button></div>
      <p class="small">O DANFSe é montado pelo NotaOne a partir do XML oficial. A autenticidade pode ser conferida em nfse.gov.br (Consulta Pública) com a chave de acesso.</p>`);
  }
  async function xmlDe(r){
    if (S.demo) return xmlDemo(r);
    S.nsrXml = S.nsrXml || {};
    if (!S.nsrXml[r.id]) S.nsrXml[r.id] = (await nfse('recebida_xml', { id:r.id })).xml;
    return S.nsrXml[r.id];
  }
  async function baixarXmlRec(id, t){
    const r = recebidas().find(x => x.id === id); if (!r) return;
    t.disabled = true;
    try { if (await salvarArquivo(`NFSe-${r.numero || r.chave}.xml`, new Blob([await xmlDe(r)], { type:'application/xml' }))) toast('XML baixado.'); }
    catch(err){ toast(err.message); }
    t.disabled = false;
  }
  async function abrirDanfse(id, t){
    const r = recebidas().find(x => x.id === id); if (!r) return;
    const w = window.open('', '_blank'); // abre antes de esperar o servidor (o navegador bloqueia janela aberta depois)
    if (w) w.document.write('<p style="font-family:sans-serif;padding:20px">Montando o DANFSe…</p>');
    t.disabled = true;
    try {
      const html = danfseHtml(lerNfseXml(await xmlDe(r)), r);
      if (w){ w.document.open(); w.document.write(html); w.document.close(); } else toast('Libere as janelas (pop-ups) do navegador para ver o DANFSe.');
    } catch(err){ if (w) w.close(); toast(err.message); }
    t.disabled = false;
  }
  async function zipRec(id, t){
    const m = mesCap();
    if (!m) return toast('Escolha um mês para baixar os XMLs.');
    if (S.demo) return toast('No modo de teste as notas são de exemplo e não têm XML de verdade.');
    const txt = t.textContent; t.disabled = true; t.textContent = 'Juntando…';
    toast('Juntando os XMLs de ' + mesNome(m) + '… pode levar alguns segundos.');
    try {
      const r = await nfse('recebidas_zip', { cliente_id:id, mes:m, papel:S.nscAba === 'prestadas' ? 'prestador' : 'tomador' });
      const bin = atob(r.arquivo), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      if (await salvarArquivo(r.nome, new Blob([u8], { type:'application/zip' }))) toast(`${r.total} XML(s) baixados.` + (r.falhas ? ` ${r.falhas} não vieram agora (veja o LEIA-ME no ZIP).` : ''));
    } catch(err){ toast(err.message); }
    t.disabled = false; t.textContent = txt;
  }
  // lê o XML da NFS-e do Padrão Nacional (NFSe › infNFSe › emit, valores, DPS › infDPS › prest/toma/serv/valores)
  function lerNfseXml(xml){
    const d = new DOMParser().parseFromString(String(xml || ''), 'application/xml');
    if (d.getElementsByTagName('parsererror').length) throw new Error('O XML desta nota veio com defeito.');
    const um = (n, nome) => { if (!n) return null; const L = n.getElementsByTagNameNS('*', nome); return L.length ? L[0] : null; };
    const t = (n, ...c) => { let x = n; for (const k of c){ x = um(x, k); if (!x) return ''; } return (x.textContent || '').trim(); };
    const inf = um(d, 'infNFSe'); if (!inf) throw new Error('Este XML não é de uma NFS-e do Padrão Nacional.');
    const dps = um(inf, 'infDPS'), emit = um(inf, 'emit'), toma = um(dps, 'toma'), inter = um(dps, 'interm'), serv = um(dps, 'serv'), vd = um(dps, 'valores');
    const pessoa = p => p ? { doc:t(p, 'CNPJ') || t(p, 'CPF') || t(p, 'NIF'), im:t(p, 'IM'), nome:t(p, 'xNome'), fone:t(p, 'fone'), email:t(p, 'email'),
      end:[t(p, 'xLgr'), t(p, 'nro'), t(p, 'xCpl'), t(p, 'xBairro')].filter(Boolean).join(', '), cep:t(p, 'CEP'), uf:t(p, 'UF') } : null;
    return { chave:(inf.getAttribute('Id') || '').replace(/\D/g, ''), numero:t(inf, 'nNFSe'), dhProc:t(inf, 'dhProc'), locEmi:t(inf, 'xLocEmi'), locPrest:t(inf, 'xLocPrestacao'), locIncid:t(inf, 'xLocIncid'),
      tribNac:t(inf, 'xTribNac'), tribMun:t(inf, 'xTribMun'), nbs:t(inf, 'xNBS'), amb:t(inf, 'ambGer') || t(dps, 'tpAmb'),
      dhEmi:t(dps, 'dhEmi'), compet:t(dps, 'dCompet'), serie:t(dps, 'serie'), nDps:t(dps, 'nDPS'),
      emit:pessoa(emit), toma:pessoa(toma), inter:pessoa(inter),
      cTribNac:t(serv, 'cTribNac'), cTribMun:t(serv, 'cTribMun'), cNbs:t(serv, 'cNBS'), desc:t(serv, 'xDescServ'), info:t(dps, 'xInfComp') || t(inf, 'xOutInf'),
      vServ:num(t(vd, 'vServ')), vDescInc:num(t(vd, 'vDescIncond')), vDescCond:num(t(vd, 'vDescCond')), vDed:num(t(vd, 'vDR')),
      pAliq:num(t(vd, 'pAliq')) || num(t(inf, 'pAliqAplic')), tpRet:t(vd, 'tpRetISSQN'), vRetCp:num(t(vd, 'vRetCP')), vRetIr:num(t(vd, 'vRetIRRF')), vRetCsll:num(t(vd, 'vRetCSLL')),
      vPis:num(t(vd, 'vPis')), vCofins:num(t(vd, 'vCofins')), vBC:num(t(inf, 'vBC')), vIss:num(t(inf, 'vISSQN')), vRet:num(t(inf, 'vTotalRet')), vLiq:num(t(inf, 'vLiq')) };
  }
  // DANFSe (documento auxiliar) montado a partir do XML — pronto para imprimir ou salvar em PDF
  // conteúdo de um DANFSe (uma página)
  function danfsePagina(x, r){
    const dt = s => s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) + (s.length > 10 ? ' ' + s.slice(11, 16) : '') : '';
    const cmp = s => s ? s.slice(5, 7) + '/' + s.slice(0, 4) : '';
    const doc = d => d ? fmtDoc(d) : '';
    const c = (rot, v, cls = '') => `<div class="c ${cls}"><small>${rot}</small><b>${v || '—'}</b></div>`;
    const blocoPessoa = (tit, p) => p ? `<div class="sec">${tit}</div><div class="g g4">${c('CNPJ / CPF', esc(doc(p.doc)))}${c('Inscrição municipal', esc(p.im))}${c('Telefone', esc(p.fone))}${c('E-mail', esc(p.email))}</div>
      <div class="g g2">${c('Nome / Razão social', esc(p.nome), 'w')}${c('Endereço', esc([p.end, p.cep ? 'CEP ' + p.cep : '', p.uf].filter(Boolean).join(' · ')))}</div>` : `<div class="sec">${tit}</div><div class="g"><div class="c"><b>Não identificado na NFS-e</b></div></div>`;
    const ret = x.tpRet === '2' || x.tpRet === '3';
    return `      ${x.amb === '2' ? '<div class="homolog">NFS-e EMITIDA EM AMBIENTE DE HOMOLOGAÇÃO — SEM VALOR FISCAL</div>' : ''}
      ${r && r.cancelada ? '<div class="homolog">NFS-e CANCELADA</div>' : ''}
      <div class="top"><div class="t"><h1>DANFSe — Documento Auxiliar da NFS-e</h1><div>Nota Fiscal de Serviço Eletrônica — Padrão Nacional</div><div style="margin-top:4px">Chave de acesso: <b style="word-break:break-all">${esc(x.chave)}</b></div></div>
        <div class="n"><div>Número da NFS-e: <b style="font-size:14px">${esc(x.numero)}</b></div><div>Competência: <b>${cmp(x.compet)}</b></div><div>Emissão: <b>${dt(x.dhEmi || x.dhProc)}</b></div>${x.serie || x.nDps ? `<div>DPS: <b>${esc(x.serie)}/${esc(x.nDps)}</b></div>` : ''}</div></div>
      <div class="g g3">${c('Município emissor', esc(x.locEmi))}${c('Local da prestação', esc(x.locPrest))}${c('Município de incidência do ISS', esc(x.locIncid))}</div>
      ${blocoPessoa('Prestador do serviço', x.emit)}${blocoPessoa('Tomador do serviço', x.toma)}${x.inter ? blocoPessoa('Intermediário do serviço', x.inter) : ''}
      <div class="sec">Serviço prestado</div><div class="g g3">${c('Código de tributação nacional', esc([x.cTribNac, x.tribNac].filter(Boolean).join(' — ')))}${c('Código municipal', esc([x.cTribMun, x.tribMun].filter(Boolean).join(' — ')))}${c('NBS', esc([x.cNbs, x.nbs].filter(Boolean).join(' — ')))}</div>
      <div class="desc">${esc(x.desc)}</div>
      <div class="sec">Valores e impostos</div><div class="g g4">${c('Valor do serviço', brl(x.vServ))}${c('Desconto incondicionado', brl(x.vDescInc))}${c('Deduções / reduções', brl(x.vDed))}${c('Base de cálculo do ISS', brl(x.vBC))}</div>
      <div class="g g4">${c('Alíquota do ISS', String(r2(x.pAliq)).replace('.', ',') + '%')}${c('ISS' + (ret ? ' (retido pelo tomador)' : ''), brl(x.vIss))}${c('Desconto condicionado', brl(x.vDescCond))}${c('PIS / COFINS', brl(x.vPis) + ' / ' + brl(x.vCofins))}</div>
      <div class="g g4">${c('IRRF retido', brl(x.vRetIr))}${c('INSS retido', brl(x.vRetCp))}${c('CSLL retida', brl(x.vRetCsll))}${c('Total de retenções', brl(x.vRet))}</div>
      <div class="g g2 tot">${c('Valor líquido da NFS-e', brl(x.vLiq || x.vServ), 'w')}${c('Autorizada em', dt(x.dhProc))}</div>
      ${x.info ? `<div class="sec">Informações complementares</div><div class="desc" style="min-height:0">${esc(x.info)}</div>` : ''}
      <div class="aviso">Documento auxiliar montado pelo NotaOne a partir do XML oficial da NFS-e. Confira a autenticidade em www.nfse.gov.br (Consulta Pública) com a chave de acesso.</div>
`;
  }
  // documento com um ou vários DANFSe (um por página) — pronto para imprimir ou salvar em PDF
  function danfseDoc(paginas, titulo){
    return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>
      @page{size:A4;margin:10mm}*{box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:0;padding:14px;font-size:11px}
      .top{display:flex;gap:10px;align-items:stretch;border:1px solid #333}.top .t{flex:1;padding:8px 10px}.top h1{font-size:15px;margin:0 0 2px}.top .n{border-left:1px solid #333;padding:8px 12px;min-width:200px}
      .sec{background:#eef1f5;border:1px solid #333;border-top:0;font-weight:700;font-size:10px;padding:3px 8px;text-transform:uppercase;letter-spacing:.3px}
      .g{display:grid;border:1px solid #333;border-top:0}.g2{grid-template-columns:1fr 1fr}.g3{grid-template-columns:repeat(3,1fr)}.g4{grid-template-columns:repeat(4,1fr)}
      .c{padding:4px 8px;border-right:1px solid #ccc;min-height:30px}.c:last-child{border-right:0}.c small{display:block;font-size:8.5px;color:#444;text-transform:uppercase}.c b{font-size:11px;font-weight:600;word-break:break-word}
      .desc{border:1px solid #333;border-top:0;padding:8px;white-space:pre-wrap;min-height:60px}.tot b{font-size:13px}.aviso{border:1px solid #333;border-top:0;padding:6px 8px;font-size:9.5px;color:#333}
      .homolog{color:#b00;font-weight:700;text-align:center;font-size:13px;margin:6px 0}.bar{margin:0 0 10px;display:flex;gap:8px}.bar button{padding:8px 14px;font-size:13px;cursor:pointer}
      @media print{.bar{display:none}body{padding:0}.pb{page-break-after:always;break-after:page}}.pb{height:24px}</style></head><body>
      <div class="bar"><button onclick="print()">Imprimir / salvar PDF</button><button onclick="close()">Fechar</button></div>
      ${paginas.join('<div class="pb"></div>')}
      </body></html>`;
  }
  const danfseHtml = (x, r) => danfseDoc([danfsePagina(x, r)], 'DANFSe ' + (x.numero || ''));
  // modo de teste: um XML de exemplo com os dados da nota
  function xmlDemo(r){
    const em = r.emitente || {}, cli = cliDe(r.cliente_id) || {}, d = String(r.emissao || isoNow()).slice(0, 19);
    return `<?xml version="1.0" encoding="UTF-8"?><NFSe xmlns="http://www.sped.fazenda.gov.br/nfse"><infNFSe Id="NFS${r.chave}"><xLocEmi>Rio de Janeiro</xLocEmi><xLocPrestacao>Rio de Janeiro</xLocPrestacao><nNFSe>${r.numero}</nNFSe><xLocIncid>Rio de Janeiro</xLocIncid><xTribNac>Serviço de exemplo</xTribNac><ambGer>2</ambGer><dhProc>${d}-03:00</dhProc>
      <emit><CNPJ>${em.doc}</CNPJ><xNome>${esc(em.nome)}</xNome><enderNac><xLgr>Rua de Exemplo</xLgr><nro>100</nro><xBairro>Centro</xBairro><UF>RJ</UF><CEP>20040002</CEP></enderNac></emit>
      <valores><vBC>${r.valor}</vBC><pAliqAplic>2</pAliqAplic><vISSQN>${r2(r.valor * 0.02)}</vISSQN><vLiq>${r.valor_liquido || r.valor}</vLiq></valores>
      <DPS><infDPS><tpAmb>2</tpAmb><dhEmi>${d}-03:00</dhEmi><serie>1</serie><nDPS>${r.numero}</nDPS><dCompet>${d.slice(0, 10)}</dCompet>
      <toma><CNPJ>${cli.doc || r.cliente_doc}</CNPJ><xNome>${esc(cli.razao || r.cliente_nome)}</xNome></toma>
      <serv><cServ><cTribNac>170101</cTribNac><xDescServ>Serviço de exemplo do modo de teste</xDescServ></cServ></serv>
      <valores><vServPrest><vServ>${r.valor}</vServ></vServPrest><trib><tribMun><tribISSQN>1</tribISSQN><tpRetISSQN>1</tpRetISSQN><pAliq>2</pAliq></tribMun></trib></valores></infDPS></DPS></infNFSe></NFSe>`;
  }

  /* ---------------- Empresa (aba do escritório) ---------------- */
  function empresaHtml(){
    if (!pode('empresa')) return '';
    const e = emp() || {}, ce = e.nfse_cert || {}, amb = ambiente(), dono = S.papelEmp === 'dono' || S.isAdmin;
    return `<div class="card"><h3 style="margin-top:0">Emissor de NFS-e</h3>
      <p class="small">Empresas clientes sem limite (${ativos().length} ativas agora).</p>
      <h3 style="font-size:15px;margin:12px 0 4px">Certificado do escritório (procuração)</h3>
      ${ce.valido_ate ? `<p><span class="tag ${Date.parse(ce.valido_ate) < Date.now() ? 'b' : 'g'}">válido até ${dataBR(String(ce.valido_ate).slice(0, 10))}</span> <span class="small">${ce.titular ? fmtDoc(ce.titular) + ' · ' : ''}enviado em ${dataBR(String(ce.enviado_em || '').slice(0, 10))} para ${num(ce.empresas)} empresa(s)</span></p>` : '<p class="small">Nenhum certificado do escritório enviado ainda.</p>'}
      <p class="small">O certificado A1 do escritório emite a nota de todos os clientes que deram a <b>procuração eletrônica</b> (Receita Federal, serviço NFS-e — código 00233). Ao cadastrar uma empresa nova, envie o certificado de novo para ela entrar também.</p>
      <div class="actions ns-acoes" style="justify-content:flex-start"><button class="btn pri" data-act="nsCertEsc" ${ativos().length ? '' : 'disabled title="Cadastre primeiro as empresas clientes"'}>${ce.valido_ate ? 'Enviar de novo / trocar certificado' : 'Enviar certificado do escritório'}</button></div>
      <h3 style="font-size:15px;margin:14px 0 4px">Ambiente de emissão</h3>
      <p><span class="tag ${amb === 'producao' ? 'g' : 'w'}">${amb === 'producao' ? 'Produção — notas com valor fiscal' : 'Homologação — teste, sem valor fiscal'}</span></p>
      ${dono ? `<div class="actions ns-acoes" style="justify-content:flex-start"><button class="btn" data-act="nsAmbiente" data-a="${amb === 'producao' ? 'homologacao' : 'producao'}">${amb === 'producao' ? 'Voltar para teste (homologação)' : 'Passar para produção'}</button></div>` : '<p class="small">Só o dono muda o ambiente.</p>'}</div>`;
  }
  async function trocarAmbiente(novo, t){
    if (novo === 'producao' && !confirm('Passar para PRODUÇÃO? A partir daí as notas têm valor fiscal e o ISS é devido. Confira antes se as empresas estão com certificado.')) return;
    if (novo === 'homologacao' && !confirm('Voltar para o ambiente de TESTE? As notas emitidas depois disso não têm valor fiscal.')) return;
    t.disabled = true;
    try { await nfse('ambiente', { ambiente:novo }); toast(novo === 'producao' ? 'Pronto: emissão em produção.' : 'Ambiente de teste ligado.'); }
    catch(err){ t.disabled = false; toast(err.message); }
  }

  /* ---------------- Relatórios ---------------- */
  function vRelNfse(){
    estilo();
    const meses = dUltMeses(m => 0, 12).map(x => x.dica).map(d => d.slice(3) + '-' + d.slice(0, 2));
    const m = S.nsRelMes || mesAtual(), L = notas().filter(n => valida(n) && (n.competencia || (n.criada_em || '').slice(0, 7)) === m);
    const porEmp = clientes().map(c => { const x = L.filter(n => n.cliente_id === c.id); return { c, q:x.length, v:x.reduce((a, n) => a + num(n.valor), 0), iss:x.reduce((a, n) => a + num(n.iss), 0), ret:x.filter(n => n.iss_retido).reduce((a, n) => a + num(n.iss), 0) }; }).filter(x => x.q);
    const tot = porEmp.reduce((a, x) => ({ q:a.q + x.q, v:a.v + x.v, iss:a.iss + x.iss, ret:a.ret + x.ret }), { q:0, v:0, iss:0, ret:0 });
    const serie = dUltMeses(mm => notas().filter(n => valida(n) && (n.competencia || (n.criada_em || '').slice(0, 7)) === mm).reduce((a, n) => a + num(n.valor), 0), 6);
    return `<h2>Relatório das NFS-e</h2>
    <div class="actions ns-acoes" style="justify-content:flex-start;align-items:center;margin:0 0 6px"><label for="nsRelMes" class="small" style="margin:0">Competência</label><select id="nsRelMes" style="width:auto;min-width:150px">${[...new Set([mesAtual(), ...meses])].sort().reverse().map(x => `<option value="${x}" ${x === m ? 'selected' : ''}>${mesNome(x)}</option>`).join('')}</select><button class="btn" data-act="nsRelPlanilha">Baixar planilha</button>${porEmp.length ? '<button class="btn" data-act="nsXmlZip" data-id="todas">⤓ Baixar XMLs de todas as empresas</button>' : ''}</div>
    <p class="small" style="margin:-4px 0 10px">Notas autorizadas pela competência. Use para conferir o ISS de cada empresa no fechamento do mês.</p>
    <div class="dsh-kpis">${dKpi('Notas autorizadas', tot.q, mesNome(m), '#13804a')}${dKpi('Valor dos serviços', brl(tot.v), 'todas as empresas', '#257de0')}${dKpi('ISS das notas', brl(tot.iss), 'a recolher ' + brl(tot.iss - tot.ret), '#6a4ce2')}${dKpi('ISS retido', brl(tot.ret), 'pelo tomador', '#b07800')}</div>
    <div class="card"><h3 style="margin-top:0">Por empresa</h3>${porEmp.length ? `<div class="ns-tab"><div class="h"><span>Empresa</span><span>Notas</span><span>Valor</span><span>ISS</span><span>ISS retido</span><span>XML</span></div>${porEmp.sort((a, b) => b.v - a.v).map(x => `<div><span><b>${esc(nomeCli(x.c))}</b><small>${fmtDoc(x.c.doc)}</small></span><span>${x.q}</span><span>${brl(x.v)}</span><span>${brl(x.iss)}</span><span>${brl(x.ret)}</span><span><button class="btn sm" data-act="nsXmlZip" data-id="${esc(x.c.id)}" title="Baixar num arquivo ZIP todos os XMLs desta empresa na competência">⤓ XMLs</button></span></div>`).join('')}<div class="t"><span>Total</span><span>${tot.q}</span><span>${brl(tot.v)}</span><span>${brl(tot.iss)}</span><span>${brl(tot.ret)}</span><span></span></div></div>
      <p class="small" style="margin:8px 0 0">⤓ XMLs baixa num arquivo ZIP os XMLs das notas autorizadas da empresa nessa competência (e, das canceladas, também o XML do cancelamento).</p>` : dVazio('Nenhuma nota autorizada nesta competência.')}</div>
    <div class="card"><h3 style="margin-top:0">Valor emitido nos últimos 6 meses</h3>${dBarrasV(serie)}</div>`;
  }
  // XMLs da competência num ZIP (por empresa ou de todas) — pedido do Lucas, 03/12/2026
  async function baixarXmlZip(id, t){
    const m = S.nsRelMes || mesAtual();
    if (S.demo) return toast('No modo de teste as notas são de exemplo e não têm XML de verdade.');
    const txt = t.textContent; t.disabled = true; t.textContent = 'Juntando…';
    toast('Juntando os XMLs de ' + mesNome(m) + '… pode levar alguns segundos.');
    try {
      const r = await nfse('xml_zip', { cliente_id:id, mes:m });
      const bin = atob(r.arquivo), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      if (await salvarArquivo(r.nome, new Blob([u8], { type:'application/zip' }))) toast(`${r.total} XML(s) baixados.` + (r.falhas ? ` ${r.falhas} não vieram agora (veja o LEIA-ME no ZIP).` : ''));
    } catch(err){ toast(err.message); }
    t.disabled = false; t.textContent = txt;
  }
  function relPlanilha(){
    const m = S.nsRelMes || mesAtual(), L = notas().filter(n => valida(n) && (n.competencia || (n.criada_em || '').slice(0, 7)) === m);
    const lin = [['Empresa', 'CNPJ/CPF', 'NFS-e nº', 'Data', 'Tomador', 'CPF/CNPJ tomador', 'Serviço', 'Valor', 'Desconto', 'Alíquota ISS', 'ISS', 'ISS retido', 'Chave']]
      .concat(L.map(n => [n.cliente_nome, n.cliente_doc, n.numero || '', dataBR(n.criada_em), (n.tomador || {}).nome || '', (n.tomador || {}).doc || '', (n.servico || {}).descricao || '', String(r2(n.valor)).replace('.', ','), String(r2(n.desconto)).replace('.', ','), String(r2(n.aliquota)).replace('.', ','), String(r2(n.iss)).replace('.', ','), n.iss_retido ? 'sim' : 'não', n.chave || '']));
    const csv = '﻿' + lin.map(l => l.map(v => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(';')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type:'text/csv;charset=utf-8' })); a.download = `NFS-e-${m}.csv`; a.click();
  }

  /* ---------------- modo de teste do Painel (tudo na memória) ---------------- */
  function demoDados(add, dh){
    const C = [['11222333000181','PADARIA BOM PÃO LTDA','Padaria Bom Pão','simples','171901','2','Serviços de assessoria contábil e fiscal'],
      ['22333444000172','CLÍNICA SAÚDE MAIS LTDA','Clínica Saúde Mais','normal','040301','2','Consulta médica'],
      ['33444555000163','JOÃO SILVA CONSULTORIA ME','JS Consultoria','simples','170101','5','Consultoria empresarial']];
    C.forEach(([doc, razao, fantasia, regime, codigo, aliq, desc], i) => add('ns_empresas', { id:doc, doc, razao, fantasia, regime, im:'00' + (1234 + i), municipio:'Rio de Janeiro', uf:'RJ', ibge:'3304557', cep:'20040002', logradouro:'Av. Rio Branco', numero:String(100 + i), bairro:'Centro', ativo:true,
      padrao:{ codigo, aliquota:Number(aliq), descricao:desc }, notaas:{ project_id:'demo-' + i, ambiente:'homologacao' }, cert:i < 2 ? { modo:'procuracao', valido_ate:'2027-08-15T23:59:59Z' } : null }));
    const T = [['52998224725','Maria Oliveira','maria@exemplo.com','(21) 99888-1122'],['11444777000161','Mercado Central Ltda','compras@mercadocentral.com','(21) 3222-1100'],['11144477735','Carlos Andrade','carlos@exemplo.com','(21) 99777-3344']];
    T.forEach(([doc, nome, email, telefone]) => add('ns_tomadores', { id:doc, doc, nome, email, telefone }));
    const N = [[-9,0,1,850,'autorizada'],[-7,1,0,350,'autorizada'],[-6,2,1,4200,'autorizada'],[-4,0,1,850,'autorizada'],[-3,1,2,220,'autorizada'],[-1,2,1,1500,'rejeitada'],[0,0,2,640,'autorizada']];
    // NFS-e recebidas de exemplo (serviços contratados pelas empresas clientes)
    [[-8,0,'44555666000154','LIMPA TUDO SERVIÇOS LTDA',1200],[-5,1,'55666777000145','TI SOLUÇÕES EM SISTEMAS LTDA',3450],[-2,0,'66777888000136','CONTROLE DE PRAGAS RIO ME',380],[-1,2,'77888999000127','ESCRITÓRIO JURÍDICO SOUZA',2500]].forEach(([d, ci, doc, nome, valor], i) => {
      const c = C[ci], ch = '3304557' + '2' + doc + '000000000' + String(500 + i).padStart(13, '0') + '1' + '0';
      add('ns_recebidas', { id:c[0] + '_' + ch, cliente_id:c[0], cliente_nome:c[2], cliente_doc:c[0], chave:ch, papel:'tomador', emitente:{ doc, nome }, numero:String(500 + i), emissao:dh(d, '10:15'), valor, valor_liquido:valor, cancelada:false, eventos:[], chegou_em:dh(d, '11:00') }); });
    // notas prestadas capturadas (emitidas pela própria empresa cliente)
    [[-6,0,980],[-3,0,450],[-2,1,2300]].forEach(([d, ci, valor], i) => { const c = C[ci], ch = '3304557' + '2' + c[0] + '000000000' + String(800 + i).padStart(13, '0') + '1' + '0';
      add('ns_recebidas', { id:c[0] + '_' + ch, cliente_id:c[0], cliente_nome:c[2], cliente_doc:c[0], chave:ch, papel:'prestador', emitente:{ doc:c[0], nome:c[1] }, numero:String(800 + i), emissao:dh(d, '14:30'), valor, valor_liquido:valor, cancelada:false, eventos:[], chegou_em:dh(d, '15:00') }); });
    N.forEach(([d, ci, ti, valor, status], i) => { const c = C[ci], t = T[ti], al = Number(c[5]);
      add('ns_notas', { id:'dn' + i, cliente_id:c[0], cliente_nome:c[2], cliente_doc:c[0], ambiente:'homologacao', tomador:{ doc:t[0], nome:t[1], email:t[2], telefone:t[3] }, servico:{ descricao:c[6], codigo:c[4] },
        valor, desconto:0, aliquota:al, iss:r2(valor * al / 100), iss_retido:ti === 1, competencia:dh(d).slice(0, 7), criada_em:dh(d, (9 + i) + ':20'), status, ...(status === 'autorizada' ? { numero:String(i + 1), chave:'33045572' + '1' + c[0] + '0000000000000' + String(i + 1).padStart(13, '0') + '00' } : { erro:{ mensagem:'E0310 — Código de tributação nacional não permitido para o município do prestador.', detalhes:[] } }) }); });
  }
  async function demo(acao, d){
    const agora = isoNow();
    if (acao === 'emitir'){
      const c = cliDe(d.nota.cliente_id), v = d.nota.valores, n = { id:d.nota.id, cliente_id:c.id, cliente_nome:nomeCli(c), cliente_doc:c.doc, ambiente:'homologacao', tomador:d.nota.tomador, servico:d.nota.servico,
        valor:v.total, desconto:v.desconto, aliquota:v.aliquota, iss:r2((v.total - v.desconto) * v.aliquota / 100), iss_retido:v.iss_retido, competencia:d.nota.competencia, criada_em:agora, status:'autorizada',
        numero:String(notas().filter(valida).length + 1), chave:'DEMO' + Date.now(), demo:true };
      await put('ns_notas', n);
      if (d.guardar_tomador && n.tomador.doc) await put('ns_tomadores', { id:n.tomador.doc, ...n.tomador });
      toast('Modo de teste: nota simulada como autorizada (não foi para a prefeitura).');
      return { nota:n };
    }
    if (acao === 'empresa_salvar'){ const c = { ...(cliDe(d.cliente.doc) || { ativo:true }), ...d.cliente, id:d.cliente.doc, razao:String(d.cliente.razao).toUpperCase(), notaas:{ project_id:'demo', ambiente:'homologacao' } }; await put('ns_empresas', c); return { cliente:c }; }
    if (acao === 'empresa_ativar'){ const c = { ...cliDe(d.cliente_id), ativo:!!d.ativo }; await put('ns_empresas', c); return { cliente:c }; }
    if (acao === 'cancelar'){ const n = { ...notas().find(x => x.id === d.nota_id), status:'cancelada', cancelada_em:agora, cancel:{ motivo:d.motivo } }; await put('ns_notas', n); return { nota:n }; }
    if (acao === 'status') return { nota:notas().find(x => x.id === d.nota_id) };
    if (acao === 'recebidas_buscar') return { ok:true, novas:0, resultado:[] };
    throw new Error('Modo de teste: isto não é enviado ao emissor (certificado, PDF, ambiente). Na empresa de verdade funciona normalmente.');
  }

  // CSS próprio (uma vez)
  function estilo(){
    if (typeof document === 'undefined' || document.getElementById('nsEstilo')) return;
    const s = document.createElement('style'); s.id = 'nsEstilo';
    s.textContent = `.ns-cab{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;background:#0A1630;color:#fff;border-radius:14px;padding:12px 14px;margin-bottom:10px}
      .ns-cab small{display:block;opacity:.75;font-size:12px}.ns-cab b{display:block;font-family:'Space Grotesk',Inter,sans-serif;font-size:26px;color:#C6F432}.ns-cab span{font-size:12px;color:#B8C2D9}
      .ns-g{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:6px 0 10px}.ns-g>div{background:#f4f6fa;border-radius:12px;padding:9px 11px;min-width:0}.ns-g small{display:block;font-size:11px;color:#5a6478;text-transform:uppercase}.ns-g b{display:block;overflow:hidden;text-overflow:ellipsis}.ns-g span{font-size:12px;color:#5a6478}
      .ns-resumo{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0}.ns-resumo>div{flex:1;min-width:120px;background:#f4f6fa;border-radius:12px;padding:8px 11px}.ns-resumo span{display:block;font-size:12px;color:#5a6478}.ns-resumo b{font-family:'Space Grotesk',Inter,sans-serif;font-size:17px}
      .ns-stats{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-top:10px}.ns-stats>div{background:#f4f6fa;border-radius:12px;padding:10px;cursor:pointer;min-width:0}
      .ns-stats b{display:block;font-family:'Space Grotesk',Inter,sans-serif;font-size:24px;white-space:nowrap}.ns-stats span{font-size:12px;color:#5a6478}.ns-stats .bad b{color:var(--bad,#c2362f)}
      .ns-det{margin:6px 0}.ns-form h3{margin:12px 0 2px;font-size:15px}.ns-form .msg{margin:6px 0}.ns-form label.chk{margin:9px 0 0;white-space:nowrap}.ns-form textarea{min-height:0}.ns-form .ns-resumo>div{padding:6px 10px}.ns-form .ns-resumo b{font-size:15px}
      .ns-r3,.ns-r4{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0 10px}.ns-r4{grid-template-columns:repeat(4,minmax(0,1fr))}.ns-rdoc{grid-template-columns:1.3fr 1fr 1.7fr}.ns-rtom{grid-template-columns:1.3fr 2.2fr 1fr}#mbox.compacto .ns-form .ns-det summary{margin:6px 0 2px}.ns-det summary{cursor:pointer;font-size:13px;color:#257de0;margin-bottom:6px}
      .ns-off{opacity:.55}#nsSug{position:fixed;z-index:9999;max-height:320px;overflow:auto;background:#fff;border:1px solid #d9dfea;border-radius:12px;box-shadow:0 14px 34px rgba(10,22,48,.18);display:none}
      #nsSug .o{display:flex;gap:10px;padding:7px 11px;cursor:pointer;font-size:13px;border-bottom:1px solid #f0f2f6}#nsSug .o:hover{background:#f4f6fa}#nsSug .o b{flex:0 0 auto;font-family:'Space Grotesk',Inter,sans-serif;color:#0A1630}#nsSug .o span{color:#37425a}
      #nsCliLista{position:fixed;z-index:9999;overflow:auto;background:#fff;border:1px solid #d9dfea;border-radius:12px;box-shadow:0 14px 32px rgba(10,22,48,.18);display:none;padding:4px}
      #nsCliLista .ncl-h{font-size:10px;color:#8a93a6;text-transform:uppercase;letter-spacing:.04em;padding:3px 8px 3px}
      #nsCliLista .ncl-o{display:flex;align-items:center;gap:8px;padding:5px 8px;border-radius:8px;cursor:pointer}
      #nsCliLista .ncl-o:hover,#nsCliLista .ncl-o.sel{background:#f1f5fb}#nsCliLista .ncl-o.atual{background:#eefbd6}#nsCliLista .ncl-o.atual.sel{background:#e3f6c0}
      .ncl-av{flex:0 0 26px;height:26px;border-radius:7px;color:#fff;display:flex;align-items:center;justify-content:center;font:700 10.5px 'Space Grotesk',Inter,sans-serif}
      .ncl-t{flex:1;min-width:0;display:flex;align-items:baseline;gap:8px;white-space:nowrap;overflow:hidden}.ncl-t b{flex:0 0 auto;max-width:100%;font:600 13px 'Space Grotesk',Inter,sans-serif;color:#0A1630;overflow:hidden;text-overflow:ellipsis}.ncl-t small{flex:0 100 auto;min-width:0}.ncl-t small{font-size:11.5px;color:#6b7489;overflow:hidden;text-overflow:ellipsis}
      .ncl-tags{display:flex;gap:4px;flex-wrap:nowrap;justify-content:flex-end}.ncl-tags .tag{font-size:10px;padding:1px 6px;line-height:1.5}
      .ncl-ok{color:#0A1630;font-weight:700;width:16px;text-align:center}.ncl-vazio{padding:10px;text-align:center;color:#6b7489;font-size:13px}
      .ncl-campo{position:relative}.ncl-campo input{padding-right:32px}.ncl-seta{position:absolute;right:12px;top:50%;transform:translateY(-50%);color:#6b7489;cursor:pointer;font-size:13px}
      @media(max-width:600px){.ncl-tags{display:none}}
      #nsSug .f{padding:6px 11px;font-size:11px;color:#8a93a6}.ns-acoes .btn{flex:0 0 auto;padding:9px 14px}
      .ns-tab>div{display:grid;grid-template-columns:2.2fr .7fr 1fr 1fr 1fr 92px;gap:8px;padding:8px 2px;border-bottom:1px solid #eef1f6;font-size:14px;align-items:center}.ns-tab small{display:block;font-size:11px;color:#5a6478}
      .ns-tab .h{font-size:11px;color:#5a6478;text-transform:uppercase}.ns-tab .t{font-weight:700;border-bottom:0;background:#f4f6fa;border-radius:10px;padding:8px 6px}
      .ns-r5{grid-template-columns:repeat(5,minmax(0,1fr))}#nsfTrib summary b{font-family:'Space Grotesk',sans-serif}
      @media(max-width:760px){.ns-r3,.ns-r4,.ns-r5{grid-template-columns:repeat(2,minmax(0,1fr))}.ns-stats{grid-template-columns:repeat(2,1fr)}.ns-g{grid-template-columns:1fr}.ns-tab>div{grid-template-columns:2fr .6fr 1.2fr 84px;font-size:13px}.ns-tab>div>span:nth-child(n+4):not(:last-child){display:none}}`;
    document.head.appendChild(s);
  }

  // campos digitados
  const meu = () => modServ() && modServ().id === 'nfse';
  if (typeof document !== 'undefined'){
    document.addEventListener('input', ev => {
      const t = ev.target; if (!meu()) return;
      if (t.id === 'nsBusca'){ S.nsBusca = t.value; S.nsLim = 30; render(); const c = $('#nsBusca'); if (c){ c.focus(); c.setSelectionRange(c.value.length, c.value.length); } }
      else if (t.id === 'nscBusca'){ S.nscBusca = t.value; render(); const c = $('#nscBusca'); if (c){ c.focus(); c.setSelectionRange(c.value.length, c.value.length); } }
      else if (t.id === 'nsrBusca'){ S.nsrBusca = t.value; S.nsrLim = 30; render(); const c = $('#nsrBusca'); if (c){ c.focus(); c.setSelectionRange(c.value.length, c.value.length); } }
      else if (t.id === 'nsTomBusca'){ S.nsTomBusca = t.value; render(); const c = $('#nsTomBusca'); if (c){ c.focus(); c.setSelectionRange(c.value.length, c.value.length); } }
      else if (t.id === 'nsfCliBusca'){ S.nsCliSel = 0; mostrarCliLista(t); }
      else if (['nsfValor', 'nsfDescNt'].includes(t.id)){ calcRetencoes(); resumoForm(); }
      else if (['nsfAliq', 'nsfAPis', 'nsfACof'].includes(t.id)) resumoForm();
      else if (t.dataset && t.dataset.ret !== undefined){ S.nsRetAuto = false; resumoForm(); }
      else if (t.id === 'nseDoc' || t.id === 'nseCep') autoEmpresa(t);
      else if (CAMPOS_SUG.includes(t.id)) mostrarSug(t);
    });
    // ao clicar no campo da empresa, limpa para a lista toda aparecer; saiu sem escolher, volta a empresa de antes
    document.addEventListener('focusin', ev => { const t = ev.target; if (t.id === 'nsfCliBusca'){ t.dataset.antes = t.value; t.value = ''; S.nsCliSel = -1; mostrarCliLista(t); } });
    document.addEventListener('focusout', ev => { const t = ev.target; if (t.id !== 'nsfCliBusca') return;
      setTimeout(() => { if (document.activeElement === t) return; esconderCliLista();
        const c = acharCli(t.value) || cliDe(val('nsfCli')); // não achou uma só: fica a empresa que já estava escolhida
        if (c){ t.value = rotuloCli(c); if (c.id !== val('nsfCli')) trocarCli(c); } }, 120); });
    document.addEventListener('keydown', ev => { const t = ev.target; if (t.id !== 'nsfCliBusca') return;
      const L = filtrarCli(t.value);
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp'){ ev.preventDefault(); if (!L.length) return; S.nsCliSel = ((S.nsCliSel >= 0 ? S.nsCliSel : -1) + (ev.key === 'ArrowDown' ? 1 : L.length - 1)) % L.length; mostrarCliLista(t); }
      else if (ev.key === 'Enter'){ ev.preventDefault(); const c = L[S.nsCliSel >= 0 ? S.nsCliSel : 0]; if (c) escolherCliLista(c.id); }
      else if (ev.key === 'Escape'){ ev.preventDefault(); ev.stopPropagation(); t.value = t.dataset.antes || ''; esconderCliLista(); t.blur(); } }, true);
    document.addEventListener('mousedown', ev => { const o = ev.target.closest && ev.target.closest('#nsCliLista .ncl-o'); if (o){ ev.preventDefault(); escolherCliLista(o.dataset.id); return; }
      if (ev.target.closest && ev.target.closest('#nsCliLista')) ev.preventDefault(); });
    document.addEventListener('click', ev => { if (ev.target.classList && ev.target.classList.contains('ncl-seta')) $('#nsfCliBusca').focus(); });
    addEventListener('scroll', ev => { if (ev.target && ev.target.id === 'nsCliLista') return; const t = $('#nsfCliBusca'); if (t && document.activeElement === t) mostrarCliLista(t); }, true);
    document.addEventListener('focusin', ev => { if (meu() && CAMPOS_SUG.includes(ev.target.id)) mostrarSug(ev.target); });
    document.addEventListener('focusout', ev => { if (CAMPOS_SUG.includes(ev.target.id)) setTimeout(() => esconderSug(true), 150); });
    // mousedown (e não click) para escolher antes do campo perder o foco
    document.addEventListener('mousedown', ev => { const o = ev.target.closest && ev.target.closest('#nsSug .o'); if (!o) return; ev.preventDefault(); escolherSug(document.getElementById('nsSug').dataset.campo, o.dataset.c); });
    document.addEventListener('change', ev => {
      const t = ev.target; if (!meu()) return;
      if (t.id === 'nsMes'){ S.nsMes = t.value; S.nsLim = 30; render(); }
      else if (t.id === 'nsCli'){ S.nsCli = t.value; S.nsLim = 30; render(); }
      else if (t.id === 'nsRelMes'){ S.nsRelMes = t.value; render(); }
      else if (t.id === 'nsrMes'){ S.nsrMes = t.value; S.nsrLim = 30; render(); }
      else if (t.id === 'nsrCli'){ S.nsrCli = t.value; S.nsrLim = 30; render(); }
      else if (t.id === 'nsfRetFed'){ S.nsRetAuto = true; calcRetencoes(true); resumoForm(); }
      else if (t.dataset && t.dataset.ret !== undefined) resumoForm();
      else if (t.id === 'nsfRetido' || t.id === 'nsfValor' || t.id === 'nsfDescNt'){ if (t.id !== 'nsfRetido') calcRetencoes(); resumoForm(); }
      else if (t.id === 'nsfTomBusca') usarTomador(t.value);
      else if (t.id === 'nseReg') trocarRegimeForm();
      else if (t.id === 'nsfCliBusca'){ const c = acharCli(t.value); if (c){ t.value = rotuloCli(c); if (c.id !== val('nsfCli')) trocarCli(c); } }
    });
  }

  async function acoes(a, t, id){
    switch (a){
      case 'nsNova': formNota(); return true;
      case 'nsNovaDe': formNota({ cliente_id:id }); return true;
      case 'nsEmitir': await emitir(t); return true;
      case 'nsVer': verNota(id); return true;
      case 'nsAtualizar': { t.disabled = true; try { const r = await nfse('status', { nota_id:id }); verNota(id, r.nota); } catch(err){ t.disabled = false; toast(err.message); } return true; }
      case 'nsPdf': await abrirDoc(id, 'pdf'); return true;
      case 'nsXml': await abrirDoc(id, 'xml'); return true;
      case 'nsZap': { const n = notas().find(x => x.id === id); if (n) window.open(`https://wa.me/${fone((n.tomador || {}).telefone)}?text=${encodeURIComponent(msgNota(n))}`, '_blank'); return true; }
      case 'nsEmail': { const n = notas().find(x => x.id === id); if (n) location.href = `mailto:${encodeURIComponent((n.tomador || {}).email || '')}?subject=${encodeURIComponent('Nota fiscal de serviço' + (n.numero ? ' nº ' + n.numero : ''))}&body=${encodeURIComponent(msgNota(n))}`; return true; }
      case 'nsCorrigir': case 'nsCopiar': { const n = notas().find(x => x.id === id); if (n) formNota({ ...n, servico:{ ...(n.servico || {}) }, federais:n.federais || fedEnvio(n), ibscbs:n.ibscbs || ((n.envio || {}).valores || {}).ibscbs || null }); return true; }
      case 'nsPisPadrao': { const [pp, cc] = id === 'real' ? ['1,65', '7,6'] : ['0,65', '3']; $('#nsePAPis').value = pp; $('#nsePACof').value = cc; if (!val('nsePPisCst')) $('#nsePPisCst').value = '01'; return true; }
      case 'nsCancelar': formCancelar(id); return true;
      case 'nsCancelarOk': await cancelar(id, t); return true;
      case 'nsSit': S.nsSit = t.dataset.s; S.nsLim = 30; render(); return true;
      case 'nsMais': S.nsLim = (S.nsLim || 30) + 30; render(); return true;
      case 'nsIr': S.nsSit = t.dataset.s === 'autorizada' ? 'autorizada' : 'problema'; S.nsMes = t.dataset.s === 'problema' ? '' : mesAtual(); S.tab = 'ns_notas'; render(); return true;
      case 'nsIrEmp': S.tab = 'ns_empresas'; render(); return true;
      case 'nsVerNotasDe': S.nsCli = id; S.nsMes = ''; S.nsSit = ''; S.tab = 'ns_notas'; closeModal(); render(); return true;
      case 'nsEmpNova': formEmpresa(); return true;
      case 'nsEmpVer': verEmpresa(id); return true;
      case 'nsEmpEditar': formEmpresa(clone(cliDe(id))); return true;
      case 'nsEmpSalvar': await salvarEmpresa(id, t); return true;
      case 'nsEmpAtivar': { const c = cliDe(id); if (!c) return true; const at = c.ativo === false;
        if (!at && !confirm(`Desativar ${nomeCli(c)}? Ela some da emissão e libera uma vaga do plano. As notas já emitidas continuam aqui.`)) return true;
        try { await nfse('empresa_ativar', { cliente_id:id, ativo:at }); toast(at ? 'Empresa reativada.' : 'Empresa desativada.'); closeModal(); } catch(err){ toast(err.message); } return true; }
      case 'nsCertEsc': formCert(); return true;
      case 'nsCertProprio': formCert(id); return true;
      case 'nsCertEnviar': await enviarCert(id, t); return true;
      case 'nsAmbiente': await trocarAmbiente(t.dataset.a, t); return true;
      case 'nsTomNovo': formTomador(); return true;
      case 'nsTomImportar': formImportarTom(); return true;
      case 'nsEmpImportar': formImportarPrest(); return true;
      case 'nsEmpImpOk': await importarPrest(t); return true;
      case 'nsTomImpOk': await importarTom(t); return true;
      case 'nsTomEditar': formTomador(clone(tomadores().find(x => x.id === id))); return true;
      case 'nsTomSalvar': await salvarTomador(id, t); return true;
      case 'nsTomExcluir': if (confirm('Excluir este tomador da lista? As notas já emitidas não mudam.') && await safe(() => del('ns_tomadores', id), 'Tomador excluído.')) closeModal(); return true;
      case 'nsRelPlanilha': relPlanilha(); return true;
      case 'nsXmlZip': await baixarXmlZip(id, t); return true;
      case 'nsrBuscar': case 'nsrVer': case 'nsrXml': case 'nsrDanfse': case 'nsrZip': case 'nsrPdfs': case 'nsrEmp': if (!S.adminPlat){ toast('Só o administrador do NotaOne.'); return true; } break;
    }
    switch (a){
      case 'nsrBuscar': await buscarRec(t, false, id); return true;
      case 'nsrEmp': S.nscEmp = id; S.nscAba = 'tomadas'; S.nsrBusca = ''; S.nsrLim = 30; render(); scrollTo(0, 0); return true;
      case 'nsrVoltar': S.nscEmp = null; S.nsrBusca = ''; render(); return true;
      case 'nsrAba': S.nscAba = t.dataset.s; S.nsrLim = 30; render(); return true;
      case 'nsrPdfs': await pdfsRec(id, t); return true;
      case 'nsrVer': verRecebida(id); return true;
      case 'nsrXml': await baixarXmlRec(id, t); return true;
      case 'nsrDanfse': await abrirDanfse(id, t); return true;
      case 'nsrZip': await zipRec(id, t); return true;
      case 'nsrPapel': S.nsrPapel = t.dataset.s; S.nsrLim = 30; render(); return true;
      case 'nsrMais': S.nsrLim = (S.nsrLim || 30) + 30; render(); return true;
    }
    return false;
  }

  return {
    id:'nfse', nome:'Emissor de NFS-e',
    cols:['ns_empresas', 'ns_notas', 'ns_tomadores', 'ns_recebidas'],
    // [chave, rótulo, funcionário vê?]
    // NFS-e recebidas: por enquanto só o administrador do NotaOne vê (modo suporte ou modo de teste do Painel; pedido do Lucas, 09/12/2026)
    // Captura NFS-e: seção própria no fim do menu (4º item), pedido do Lucas, 09/12/2026
    get abas(){ return [['ns_notas', 'Notas emitidas', true], ['ns_empresas', 'Prestadores de serviços', true], ['ns_tomadores', 'Tomadores de serviços', true], ...(S.adminPlat ? [['ns_recebidas', 'Captura NFS-e', false, 'Captura']] : [])]; },
    // escritório que só emite NFS-e: fica Início, Notas emitidas, Prestadores de serviços, Tomadores de serviços, Relatórios e Empresa
    esconder:['nfe', 'clientes', 'venda', 'notas', 'compras', 'produtos', 'caixa', 'financeiro'], // sem Financeiro (pedido do Lucas, 03/12/2026)
    views:{ ns_notas:vNotas, ns_recebidas:vRecebidas, ns_empresas:vEmpresas, ns_tomadores:vTomadores, relatorios:vRelNfse },
    icones:{ ns_notas:'<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/><path d="M10 13h6M10 17h6"/>', ns_empresas:'<path d="M3 21h18M5 21V7l7-4 7 4v14"/><path d="M9 10h1M14 10h1M9 14h1M14 14h1"/>', ns_tomadores:'<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>', ns_recebidas:'<path d="M4 4h16v12H4z"/><path d="M4 16l4 4h8l4-4"/><path d="M12 7v6M9 10l3 3 3-3"/>' },
    // emitir: qualquer pessoa da equipe; empresas, certificado, ambiente e cancelamento: gerente/dono
    perm:{ nsNova:'emitir', nsNovaDe:'emitir', nsEmitir:'emitir', nsCorrigir:'emitir', nsCopiar:'emitir', nsCancelar:'empresa', nsCancelarOk:'empresa',
      nsEmpNova:'empresa', nsEmpImportar:'empresa', nsEmpImpOk:'empresa', nsEmpEditar:'empresa', nsEmpSalvar:'empresa', nsEmpAtivar:'empresa', nsCertEsc:'empresa', nsCertProprio:'empresa', nsCertEnviar:'empresa', nsAmbiente:'empresa',
      nsTomNovo:'cliente', nsTomImportar:'cliente', nsTomImpOk:'cliente', nsTomEditar:'cliente', nsTomSalvar:'cliente', nsTomExcluir:'empresa', nsRelPlanilha:'relatorio', nsXmlZip:'relatorio' },
    acoes, inicioHtml, empresaHtml, demoDados,
    _teste:{ lerPlanilhaTom, lerPlanilhaPrest, completarPrest, faltaPrest, certTxt, msgNota, rs, SIT, filtrar, fmtNbs, itemDe, opcoes, lerNfseXml, danfseHtml, danfseDoc, danfsePagina, xmlDemo, usarTabelas:t => { TAB = t; } } // usado pelos testes automáticos
  };
});
