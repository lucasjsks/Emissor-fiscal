/* =====================================================================
   NotaOne — MÓDULO INDÚSTRIA › REDES (pedido do Lucas, 01/12/2026)
   Indústria (um sistema só para todos os tipos; pedido do Lucas, 01/12/2026 — nasceu com a fábrica de redes,
   por isso o id interno é 'redes'): tudo do Comércio (NF-e, NFC-e, produtos,
   estoque, compras, caixa, financeiro) + as abas da produção:
     • Pedidos — pedidos dos lojistas com data de entrega; geram ordens de
       produção e viram NF-e (Faturar).
     • Produção — ordens de produção com as etapas (tecelagem, varanda,
       punho e acabamento, embalagem), quem fez cada etapa e o valor por
       peça; concluir dá baixa nos insumos e entrada nas redes prontas
       (função do banco lancar_producao).
     • Fichas técnicas — o que vai em cada rede (fio, punho, varanda…) e a
       mão de obra por peça → custo de produção e margem.
   Mão de obra das etapas feitas por prestadores entra no Financeiro como
   conta a pagar (categoria "Mão de obra da produção").
   Coleções próprias (empresas/<id>/...): in_pedidos, in_ops, in_fichas,
   in_prestadores.
   ===================================================================== */
(window.NOTAONE_MODULOS = window.NOTAONE_MODULOS || []).push(() => {
  const hoje = () => isoNow().slice(0, 10);
  const dias = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);
  const fmtQ = q => String(Math.round(num(q) * 1000) / 1000).replace('.', ',');
  const fone = t => { const d = dig(t); return d.length >= 10 ? (d.startsWith('55') ? d : '55' + d) : ''; };
  const ETAPAS_PADRAO = [['Produção', 0], ['Acabamento', 0], ['Embalagem', 0]]; // a indústria troca, tira ou põe etapas na ficha
  const FUNCOES = ['Produção', 'Costura', 'Tecelagem', 'Montagem', 'Acabamento', 'Embalagem', 'Outra'];
  const SIT_PED = { aberto:['Aberto', ''], producao:['Em produção', 'w'], pronto:['Pronto', 'g'], entregue:['Entregue', ''], cancelado:['Cancelado', 'b'] };

  const prods = () => S.produtos || [];
  const prod = id => prods().find(p => p.id === id) || null;
  const fichas = () => S.in_fichas || [];
  const ficha = pid => fichas().find(f => f.produto_id === pid) || null;
  const prestadores = () => (S.in_prestadores || []).slice().sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
  const ops = () => S.in_ops || [];
  const pedidos = () => S.in_pedidos || [];
  // custo do insumo = preço de compra do cadastro do produto (custo da última nota de compra); sem ele, o custo médio
  const custoProd = p => num(p && (p.custo || p.custo_medio));
  const linhaCustoIns = i => { const p = prod(i.pid); if (!p) return ''; const cu = custoProd(p); if (!cu) return '<b style="color:#b07800">sem custo</b>'; return `${brlCusto(cu)}/${esc(p.unidade || 'UN')} · <b>${brl(r2(num(i.q) * cu))}</b>`; };
  // insumo de alguma ficha técnica, que não é rede pronta e não tem preço: não cobra preço de venda
  const soInsumo = p => !num(p.preco) && !ficha(p.id) && fichas().some(f => (f.insumos || []).some(i => i.pid === p.id));
  const stat = (v, k, sub, attr = '') => `<div ${attr}><b>${v}</b>${k}${sub ? `<span class="small" style="display:block">${sub}</span>` : ''}</div>`;
  const proximo = L => L.reduce((m, x) => Math.max(m, num(x.numero)), 0) + 1;
  const rsNum = v => { const n = numRS(v); return isNaN(n) ? 0 : n; }; // campo em reais: "1.250" = mil duzentos e cinquenta

  // custo de produção de 1 peça pela ficha técnica: insumos (preço de compra do produto) + mão de obra
  function custoFicha(f){
    if (!f) return { insumos:0, mao:0, total:0, semCusto:[] };
    const semCusto = [];
    const insumos = r2((f.insumos || []).reduce((a, i) => { const p = prod(i.pid); if (p && !custoProd(p)) semCusto.push(p.descricao); return a + num(i.q) * custoProd(p); }, 0) * 100) / 100;
    const mao = r2((f.etapas || []).reduce((a, e) => a + num(e.valor), 0));
    return { insumos:r2(insumos), mao, total:r2(insumos + mao), semCusto };
  }
  // nota fiscal ligada ao pedido (Faturar → NF-e leva vinculo {modulo:'redes', id})
  const notaDoPedido = p => (S.notas || []).find(n => n.vinculo && n.vinculo.id === p.id && notaValida(n)) || null;
  const totalPed = p => r2((p.itens || []).reduce((a, i) => a + num(i.q) * num(i.v), 0));
  const pecasPed = p => (p.itens || []).reduce((a, i) => a + num(i.q), 0);
  const atrasado = p => !['entregue', 'cancelado'].includes(p.situacao) && p.entrega && p.entrega < hoje();
  const opsDoPedido = p => ops().filter(o => o.pedido_id === p.id && o.situacao !== 'cancelada');
  const opAberta = o => o.situacao === 'aberta';
  const etapasFeitas = o => (o.etapas || []).filter(e => e.feita_em).length;

  /* ======================= PEDIDOS ======================= */
  function vPedidos(){
    const f = S.inPedF || 'abertos', q = (S.inPedBusca || '').trim().toLowerCase(), L = pedidos();
    const abertos = x => !['entregue', 'cancelado'].includes(x.situacao);
    const cont = { abertos:L.filter(abertos).length, atrasados:L.filter(atrasado).length, entregues:L.filter(x => x.situacao === 'entregue').length, todos:L.length };
    const lista = L.filter(x => f === 'todos' || (f === 'abertos' && abertos(x)) || (f === 'atrasados' && atrasado(x)) || (f === 'entregues' && x.situacao === 'entregue'))
      .filter(x => !q || [x.cliente_nome, String(x.numero), ...(x.itens || []).map(i => i.d)].some(v => String(v || '').toLowerCase().includes(q)))
      .sort((a, b) => f === 'entregues' || f === 'todos' ? String(b.criado_em || '').localeCompare(String(a.criado_em || '')) : String(a.entrega || '9').localeCompare(String(b.entrega || '9')));
    const sem7 = L.filter(x => abertos(x) && x.entrega && x.entrega >= hoje() && dias(hoje(), x.entrega) <= 7);
    return `<div class="row" style="align-items:center"><h2 style="flex:1">Pedidos</h2><button class="btn pri" data-act="inPedNovo" style="flex:0 0 auto">+ Novo pedido</button></div>
    <div class="card"><div class="stats in-stats">${stat(cont.abertos, 'pedidos abertos', fmtQ(L.filter(abertos).reduce((a, x) => a + pecasPed(x), 0)) + ' peças')}${stat(sem7.length, 'entregar em 7 dias', fmtQ(sem7.reduce((a, x) => a + pecasPed(x), 0)) + ' peças')}${stat(`<span style="${cont.atrasados ? 'color:var(--bad)' : ''}">${cont.atrasados}</span>`, 'atrasados', 'passou da data de entrega')}</div></div>
    <div class="card"><input id="inPedBusca" placeholder="Buscar por cliente, nº do pedido ou produto…" value="${esc(S.inPedBusca || '')}" autocomplete="off">
      <div class="seg" style="margin-top:8px;flex-wrap:wrap">${[['abertos','Abertos'],['atrasados','Atrasados'],['entregues','Entregues'],['todos','Todos']].map(([k, l]) => `<button data-act="inPedF" data-f="${k}" class="${f === k ? 'on' : ''}">${l} (${cont[k]})</button>`).join('')}</div></div>
    <div class="card">${lista.length ? `<div class="fin-lista">${lista.map(x => { const s = SIT_PED[x.situacao] || SIT_PED.aberto, nf = notaDoPedido(x);
      return `<div class="fin-l nt-l ${atrasado(x) ? 'vencido' : ''}" data-act="inPedVer" data-id="${esc(x.id)}">
        <div class="fin-v">${x.entrega ? x.entrega.slice(8, 10) + '/' + x.entrega.slice(5, 7) : '—'}<small>entrega</small></div>
        <div class="fin-d"><b>Pedido nº ${x.numero} · ${esc(x.cliente_nome || 'sem cliente')}</b><span>${(x.itens || []).map(i => fmtQ(i.q) + '× ' + esc(i.d)).join(' · ')}</span></div>
        <div class="fin-r"><b>${brl(totalPed(x))}</b><span><span class="tag ${s[1]}">${atrasado(x) ? 'Atrasado' : s[0]}</span>${nf ? ' <span class="tag g">NF-e ' + nf.numero + '</span>' : ''}</span></div></div>`; }).join('')}</div>`
      : `<div class="empty">${L.length ? 'Nenhum pedido neste filtro.' : 'Nenhum pedido ainda. Clique em <b>+ Novo pedido</b> para lançar o pedido de um lojista.'}</div>`}</div>`;
  }
  function formPedido(p){
    S.inPed = clone(p || { itens:[], entrega:'', obs:'' });
    if (!S.inPed.itens.length) S.inPed.itens.push({ pid:'', q:'', v:'' });
    renderPedido();
  }
  function renderPedido(){
    const p = S.inPed, acabados = prods().filter(x => ficha(x.id)), outros = prods().filter(x => !ficha(x.id));
    const opts = sel => `<option value="">Escolha o produto…</option>${acabados.length ? `<optgroup label="Com ficha técnica">${acabados.map(x => `<option value="${esc(x.id)}" ${x.id === sel ? 'selected' : ''}>${esc(x.descricao)}</option>`).join('')}</optgroup>` : ''}<optgroup label="Outros produtos">${outros.map(x => `<option value="${esc(x.id)}" ${x.id === sel ? 'selected' : ''}>${esc(x.descricao)}</option>`).join('')}</optgroup>`;
    const clis = (S.clientes || []).slice().sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
    openModal(`${mhead(p.id ? 'Pedido nº ' + p.numero : 'Novo pedido')}
      <div class="row"><div><label for="inPCli">Cliente (lojista)</label><select id="inPCli"><option value="">— escolha —</option>${clis.map(c => `<option value="${esc(c.id)}" ${c.id === p.cliente_id ? 'selected' : ''}>${esc(c.nome)}${c.municipio ? ' · ' + esc(c.municipio) : ''}</option>`).join('')}</select></div>
        ${fld('inPEnt', 'Data de entrega', p.entrega, 'type="date"')}</div>
      <p class="small" style="margin-top:-4px">Cliente novo? Cadastre na aba <b>Clientes</b> (precisa para emitir a NF-e). Ou escreva só o nome:</p>
      ${fld('inPNome', 'Nome do cliente (se não estiver cadastrado)', p.cliente_id ? '' : p.cliente_nome)}
      <h4 style="margin:10px 0 6px">Produtos do pedido</h4>
      <div class="in-itens">${p.itens.map((i, k) => `<div class="in-item"><select data-inpi="${k}" data-f="pid">${opts(i.pid)}</select>
        <input data-inpi="${k}" data-f="q" data-qtd inputmode="decimal" placeholder="Qtd" value="${esc(i.q === '' ? '' : qtdTxt(i.q))}">
        <input data-inpi="${k}" data-f="v" data-rs inputmode="decimal" placeholder="Valor un." value="${esc(i.v === '' ? '' : fmtRS(i.v))}">
        <button class="btn sm" data-act="inPedRemItem" data-k="${k}" aria-label="Remover">×</button></div>`).join('')}</div>
      <button class="btn sm" data-act="inPedAddItem">+ Outro produto</button>
      <div class="small" style="margin:8px 0" id="inPTot">${resumoItens()}</div>
      ${fld('inPObs', 'Observações (cores, tamanho, bordado…)', p.obs)}
      <div id="errM"></div>
      <div class="actions"><button class="btn pri" data-act="inPedSalvar">Salvar pedido</button></div>`);
  }
  const resumoItens = () => { const p = S.inPed, t = r2(p.itens.reduce((a, i) => a + num(i.q) * num(i.v), 0)), n = p.itens.reduce((a, i) => a + num(i.q), 0); return `Total: <b>${qtdTxt(n)} peças · ${brl(t)}</b>`; };
  function lerPedido(){
    const p = S.inPed; p.cliente_id = val('inPCli'); p.entrega = val('inPEnt'); p.obs = val('inPObs');
    const c = (S.clientes || []).find(x => x.id === p.cliente_id);
    p.cliente_nome = c ? c.nome : val('inPNome').trim(); p.cliente_doc = c ? c.doc || '' : ''; p.telefone = c ? c.telefone || '' : p.telefone || '';
  }
  async function salvarPedido(t){
    lerPedido(); const p = S.inPed, err = m => { $('#errM').innerHTML = `<div class="msg err">${esc(m)}</div>`; };
    const itens = p.itens.filter(i => i.pid && num(i.q) > 0).map(i => ({ pid:i.pid, d:(prod(i.pid) || {}).descricao || i.d || '', q:num(i.q), v:r2(num(i.v)) }));
    if (!p.cliente_nome) return err('Escolha o cliente ou escreva o nome.');
    if (!itens.length) return err('Coloque pelo menos um produto com a quantidade.');
    const novo = !p.id, o = { ...p, itens, situacao:p.situacao || 'aberto', numero:p.numero || proximo(pedidos()), criado_em:p.criado_em || isoNow(), criado_por:p.criado_por || S.meuId || null };
    t.disabled = true;
    try { const s = await put('in_pedidos', o); closeModal(); toast(novo ? `Pedido nº ${s.numero} salvo.` : 'Pedido salvo.'); verPedido(s.id, s); }
    catch(e){ t.disabled = false; err(e.message); }
  }
  function verPedido(id, pNovo){
    const p = pNovo || pedidos().find(x => x.id === id); if (!p) return;
    const s = SIT_PED[p.situacao] || SIT_PED.aberto, nf = notaDoPedido(p), OPs = opsDoPedido(p), e = emp() || {};
    const linhas = (p.itens || []).map(i => { const pr = prod(i.pid), est = num(pr && pr.estoque), emOp = OPs.filter(o => o.produto_id === i.pid && opAberta(o)).reduce((a, o) => a + num(o.qtd), 0);
      const falta = Math.max(0, num(i.q) - Math.max(0, est) - emOp);
      return `<tr><td>${esc(i.d)}</td><td class="r">${fmtQ(i.q)}</td><td class="r">${brl(i.v)}</td><td class="r">${brl(num(i.q) * num(i.v))}</td><td class="r small">${fmtQ(est)} em estoque${emOp ? `<br>${fmtQ(emOp)} em produção` : ''}${falta ? `<br><b style="color:var(--bad)">faltam ${fmtQ(falta)}</b>` : ''}</td></tr>`; }).join('');
    const faltaAlgo = (p.itens || []).some(i => ficha(i.pid) && num(i.q) - Math.max(0, num((prod(i.pid) || {}).estoque)) - OPs.filter(o => o.produto_id === i.pid && opAberta(o)).reduce((a, o) => a + num(o.qtd), 0) > 0);
    const w = fone(p.telefone || ((S.clientes || []).find(c => c.id === p.cliente_id) || {}).telefone);
    openModal(`${mhead('Pedido nº ' + p.numero)}
      <div class="row" style="align-items:center;margin:0 0 8px"><div><b>${esc(p.cliente_nome || '')}</b><div class="small">Entrega: ${p.entrega ? dataBR(p.entrega) : 'sem data'}${atrasado(p) ? ` · <b style="color:var(--bad)">atrasado ${dias(p.entrega, hoje())} dia(s)</b>` : ''}</div></div>
        <div style="text-align:right"><span class="tag ${s[1]}">${s[0]}</span>${nf ? ` <span class="tag g">NF-e nº ${nf.numero}</span>` : ''}</div></div>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Produto</th><th class="r">Qtd</th><th class="r">Valor un.</th><th class="r">Total</th><th class="r">Situação</th></tr></thead><tbody>${linhas}</tbody>
        <tfoot><tr><th>Total</th><th class="r">${fmtQ(pecasPed(p))}</th><th></th><th class="r">${brl(totalPed(p))}</th><th></th></tr></tfoot></table></div>
      ${p.obs ? `<p class="small"><b>Obs.:</b> ${esc(p.obs)}</p>` : ''}
      ${OPs.length ? `<p class="small" style="margin:8px 0 4px"><b>Ordens de produção:</b> ${OPs.map(o => `<a href="#" data-act="inOpVer" data-id="${esc(o.id)}">OP nº ${o.numero}</a> (${fmtQ(o.qtd)}× ${esc(o.produto_nome)} · ${o.situacao === 'concluida' ? 'concluída' : etapasFeitas(o) + '/' + (o.etapas || []).length + ' etapas'})`).join(' · ')}</p>` : ''}
      <label for="inPSit" style="margin-top:8px">Situação do pedido</label>
      <div class="seg" style="flex-wrap:wrap;margin-bottom:10px">${Object.entries(SIT_PED).map(([k, v]) => `<button data-act="inPedSit" data-id="${esc(p.id)}" data-s="${k}" class="${(p.situacao || 'aberto') === k ? 'on' : ''}">${v[0]}</button>`).join('')}</div>
      <div class="actions" style="flex-wrap:wrap">
        ${p.situacao !== 'cancelado' && faltaAlgo && pode('cadProduto') ? `<button class="btn" data-act="inPedGerarOps" data-id="${esc(p.id)}">Gerar ordens de produção do que falta</button>` : ''}
        ${w ? `<a class="btn" target="_blank" rel="noopener" href="https://wa.me/${w}?text=${encodeURIComponent(`Olá, ${(p.cliente_nome || '').split(' ')[0]}! Seu pedido nº ${p.numero} na ${e.fantasia || e.razao || ''} está: ${s[0]}${p.entrega ? '. Entrega prevista: ' + dataBR(p.entrega) : ''}.`)}">WhatsApp</a>` : ''}
        <button class="btn" data-act="inPedEditar" data-id="${esc(p.id)}">Editar</button>
        ${!nf && p.situacao !== 'cancelado' && !semNota() && pode('emitir') ? `<button class="btn pri" data-act="inPedFaturar" data-id="${esc(p.id)}">Faturar (emitir NF-e)</button>` : ''}
        ${nf ? `<button class="btn" data-act="inVerNota" data-id="${esc(nf.id)}">Ver NF-e nº ${nf.numero}</button>` : ''}
        ${pode('empresa') && !nf ? `<button class="btn bad" data-act="inPedExcluir" data-id="${esc(p.id)}">Excluir</button>` : ''}
      </div>`);
  }
  async function gerarOpsPedido(p){
    const OPs = opsDoPedido(p), novas = [];
    const porProd = {}; (p.itens || []).forEach(i => { porProd[i.pid] = (porProd[i.pid] || 0) + num(i.q); }); // o mesmo produto em duas linhas vira uma ordem só
    for (const [pid, q] of Object.entries(porProd)){
      const i = { pid, q }, f = ficha(i.pid); if (!f) continue;
      const pr = prod(i.pid), emOp = OPs.filter(o => o.produto_id === i.pid && opAberta(o)).reduce((a, o) => a + num(o.qtd), 0);
      const falta = Math.ceil(num(i.q) - Math.max(0, num(pr && pr.estoque)) - emOp);
      if (falta > 0) novas.push(novaOp(pr, falta, { pedido:p, prazo:p.entrega }));
    }
    if (!novas.length) return toast('Nada para produzir: o estoque e as ordens abertas já cobrem o pedido.');
    let n = proximo(ops());
    for (const o of novas){ o.numero = n++; await put('in_ops', o); }
    if ((p.situacao || 'aberto') === 'aberto') await put('in_pedidos', { ...p, situacao:'producao' });
    toast(novas.length === 1 ? 'Ordem de produção criada.' : novas.length + ' ordens de produção criadas.');
    verPedido(p.id);
  }
  function faturarPedido(p){
    const nf = nfeVazia(), sem = [];
    const cli = (S.clientes || []).find(c => c.id === p.cliente_id) || (p.cliente_doc ? (S.clientes || []).find(c => c.doc === p.cliente_doc) : null);
    if (cli) nf.clienteId = cli.id;
    nf.itens = (p.itens || []).map(i => prod(i.pid) ? { pid:i.pid, qtd:i.q, preco:i.v, desc:'' } : (sem.push(i.d), null)).filter(Boolean);
    nf.obs = `Pedido nº ${p.numero}` + (p.obs ? ' — ' + p.obs : '');
    nf.vinculo = { modulo:'redes', id:p.id, numero:p.numero };
    S.nfe = nf; S.nfeForm = true; S.tab = 'nfe'; closeModal(); render(); window.scrollTo(0, 0);
    toast(!cli ? 'Escolha ou cadastre o cliente (lojista) na NF-e antes de emitir.' : sem.length ? 'Alguns itens não estão cadastrados como produto: confira.' : 'Confira a NF-e do pedido e clique em Emitir.');
  }

  /* ======================= PRODUÇÃO (ordens) ======================= */
  // monta uma ordem de produção a partir da ficha técnica do produto
  function novaOp(p, qtd, { pedido, prazo } = {}){
    const f = ficha(p.id) || { insumos:[], etapas:[] };
    return { id:uid(), produto_id:p.id, produto_nome:p.descricao, qtd:num(qtd), prazo:prazo || '', situacao:'aberta',
      pedido_id:pedido ? pedido.id : null, pedido_num:pedido ? pedido.numero : null, cliente_nome:pedido ? pedido.cliente_nome : '',
      etapas:(f.etapas || []).map(e => ({ nome:e.nome, valor:r2(num(e.valor)), prestador_id:e.prestador_id || '', prestador_nome:e.prestador_nome || '', feita_em:'' })),
      insumos:(f.insumos || []).map(i => { const x = prod(i.pid) || {}; return { pid:i.pid, d:x.descricao || i.d || '', u:x.unidade || 'UN', por:num(i.q), q:r2(num(i.q) * num(qtd) * 1000) / 1000 }; }),
      criado_em:isoNow(), criado_por:S.meuId || null };
  }
  function vProducao(){
    const f = S.inOpF || 'abertas', L = ops(), mes = hoje().slice(0, 7);
    const lista = L.filter(o => f === 'todas' || (f === 'abertas' && opAberta(o)) || (f === 'concluidas' && o.situacao === 'concluida'))
      .sort((a, b) => f === 'abertas' ? String(a.prazo || '9').localeCompare(String(b.prazo || '9')) || num(a.numero) - num(b.numero) : String(b.concluida_em || b.criado_em || '').localeCompare(String(a.concluida_em || a.criado_em || '')));
    const emProd = L.filter(opAberta).reduce((a, o) => a + num(o.qtd), 0);
    const feitasMes = L.filter(o => o.situacao === 'concluida' && (o.concluida_em || '').slice(0, 7) === mes);
    const pecasMes = feitasMes.reduce((a, o) => a + num(o.qtd_produzida || o.qtd), 0);
    const T = titulosFin().filter(t => !t.pago_em), aPagar = r2(T.reduce((a, t) => a + num(t.valor), 0));
    const porPrest = {}; T.forEach(t => { const k = t.pessoa || '—'; (porPrest[k] = porPrest[k] || { v:0, n:0 }); porPrest[k].v = r2(porPrest[k].v + num(t.valor)); porPrest[k].n += num(t.pecas); });
    const porProd = {}; feitasMes.forEach(o => { porProd[o.produto_nome] = (porProd[o.produto_nome] || 0) + num(o.qtd_produzida || o.qtd); });
    return `<div class="row" style="align-items:center"><h2 style="flex:1">Produção</h2><button class="btn pri" data-act="inOpNova" style="flex:0 0 auto">+ Nova ordem de produção</button></div>
    <div class="card"><div class="stats in-stats">${stat(fmtQ(emProd), 'peças em produção', L.filter(opAberta).length + ' ordem(ns)')}${stat(fmtQ(pecasMes), 'produzidas no mês', feitasMes.length + ' ordem(ns) concluída(s)')}${pode('financeiro') ? stat(brl(aPagar), 'a pagar à produção', Object.keys(porPrest).length + ' prestador(es)') : ''}</div></div>
    <div class="card"><div class="seg" style="flex-wrap:wrap">${[['abertas','Em produção'],['concluidas','Concluídas'],['todas','Todas']].map(([k, l]) => `<button data-act="inOpF" data-f="${k}" class="${f === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${lista.length ? `<div class="fin-lista" style="margin-top:8px">${lista.map(o => { const tot = (o.etapas || []).length, fe = etapasFeitas(o), atr = opAberta(o) && o.prazo && o.prazo < hoje();
        return `<div class="fin-l nt-l ${atr ? 'vencido' : ''}" data-act="inOpVer" data-id="${esc(o.id)}">
          <div class="fin-v">${o.prazo ? o.prazo.slice(8, 10) + '/' + o.prazo.slice(5, 7) : '—'}<small>prazo</small></div>
          <div class="fin-d"><b>OP nº ${o.numero} · ${fmtQ(o.situacao === 'concluida' ? o.qtd_produzida || o.qtd : o.qtd)}× ${esc(o.produto_nome)}</b><span>${o.pedido_num ? 'Pedido nº ' + o.pedido_num + ' · ' + esc(o.cliente_nome || '') + ' · ' : 'Para estoque · '}${opAberta(o) ? (o.etapas || []).map(e => (e.feita_em ? '✓ ' : '') + esc(e.nome)).join(' → ') : o.situacao === 'concluida' ? 'concluída em ' + dataBR((o.concluida_em || '').slice(0, 10)) : 'cancelada'}</span></div>
          <div class="fin-r">${opAberta(o) ? `<div class="in-prog" title="${fe} de ${tot} etapas"><i style="width:${tot ? fe / tot * 100 : 0}%"></i></div><span class="small">${fe}/${tot} etapas</span>` : `<span class="tag ${o.situacao === 'concluida' ? 'g' : 'b'}">${o.situacao === 'concluida' ? 'Concluída' : 'Cancelada'}</span>`}</div></div>`; }).join('')}</div>`
      : `<div class="empty">${L.length ? 'Nenhuma ordem neste filtro.' : 'Nenhuma ordem de produção ainda. Crie as <b>Fichas técnicas</b> dos produtos e depois clique em <b>+ Nova ordem de produção</b> (ou gere pelo pedido).'}</div>`}</div>
    <div class="in-2">
      ${pode('financeiro') ? `<div class="card"><h3 style="margin-top:0">A pagar aos prestadores</h3>${Object.keys(porPrest).length ? `<div class="fin-lista">${Object.entries(porPrest).sort((a, b) => b[1].v - a[1].v).map(([n, x]) => `<div class="fin-l nt-l"><div class="fin-d"><b>${esc(n)}</b><span>${fmtQ(x.n)} peça(s) feitas</span></div><div class="fin-r"><b>${brl(x.v)}</b></div></div>`).join('')}</div><p class="small" style="margin-top:8px">O pagamento é feito na aba <b>Financeiro</b> (categoria "Mão de obra da produção").</p><button class="btn sm" data-tab="financeiro">Abrir Financeiro</button>` : '<div class="empty">Nada a pagar. As etapas marcadas como feitas por um prestador entram aqui.</div>'}</div>` : ''}
      <div class="card"><h3 style="margin-top:0">Produzido no mês</h3>${Object.keys(porProd).length ? dBarrasH(Object.entries(porProd).sort((a, b) => b[1] - a[1]).map(([rot, v]) => ({ rot, v, extra:'' })), v => fmtQ(v) + ' un.') : '<div class="empty">Nenhuma ordem concluída neste mês.</div>'}</div>
    </div>
    <div class="card"><div class="row" style="align-items:center;margin:0 0 6px"><h3 style="margin:0;flex:1">Prestadores da produção</h3>${pode('empresa') ? '<button class="btn sm" data-act="inPrestNovo" style="flex:0 0 auto">+ Prestador</button>' : ''}</div>
      <p class="small" style="margin-top:0">Quem faz etapas da produção e recebe por peça (costureiras, tecelões, montadores…). Escolha quem fez cada etapa na ordem de produção.</p>
      ${prestadores().length ? `<div class="fin-lista">${prestadores().map(x => `<div class="fin-l nt-l" ${pode('empresa') ? `data-act="inPrestEditar" data-id="${esc(x.id)}"` : ''}><div class="fin-d"><b>${esc(x.nome)}</b><span>${esc(x.funcao || '')}${x.telefone ? ' · ' + esc(x.telefone) : ''}</span></div></div>`).join('')}</div>` : '<div class="empty">Nenhum prestador cadastrado.</div>'}</div>`;
  }
  function formNovaOp(){
    const acabados = prods().filter(x => ficha(x.id));
    if (!acabados.length) return openModal(`${mhead('Nova ordem de produção')}<div class="msg info">Primeiro crie a <b>ficha técnica</b> do produto (aba Fichas técnicas): o que vai nela e as etapas da produção.</div><div class="actions"><button class="btn pri" data-tab="in_fichas">Ir para Fichas técnicas</button></div>`);
    openModal(`${mhead('Nova ordem de produção')}
      ${sel('inOpProd', 'Produto a fabricar', '', [['', 'Escolha…'], ...acabados.map(p => [p.id, p.descricao])])}
      <div class="row">${fld('inOpQtd', 'Quantidade', '', 'inputmode="decimal" data-qtd')}${fld('inOpPrazo', 'Prazo', '', 'type="date"')}</div>
      <div id="inOpPrev" class="small"></div><div id="errM"></div>
      <div class="actions"><button class="btn pri" data-act="inOpCriar">Criar ordem</button></div>`);
  }
  function prevNovaOp(){
    const p = prod(val('inOpProd')), q = numQtd(val('inOpQtd')), box = $('#inOpPrev'); if (!box) return;
    if (!p || !(q > 0)) { box.innerHTML = ''; return; }
    const o = novaOp(p, q), c = custoFicha(ficha(p.id));
    box.innerHTML = `<b>Vai usar:</b><br>${o.insumos.map(i => { const est = num((prod(i.pid) || {}).estoque); return `${esc(i.d)}: <b>${fmtQ(i.q)} ${esc(i.u)}</b> <span style="color:${est < i.q ? 'var(--bad)' : 'var(--muted)'}">(estoque ${fmtQ(est)})</span>`; }).join('<br>') || 'nenhum insumo na ficha'}
      ${verCusto() ? `<br><b>Custo estimado:</b> ${brl(c.total * q)} (${brl(c.total)} por peça)` : ''}`;
  }
  function verOp(id, oNovo){
    const o = oNovo || ops().find(x => x.id === id); if (!o) return;
    const aberta = opAberta(o), P = prestadores();
    const faltaIns = (o.insumos || []).filter(i => num((prod(i.pid) || {}).estoque) < num(i.q));
    openModal(`${mhead(`OP nº ${o.numero} · ${fmtQ(o.qtd)}× ${o.produto_nome}`)}
      <div class="small" style="margin-bottom:8px">${o.pedido_num ? `Pedido nº ${o.pedido_num} · ${esc(o.cliente_nome || '')}` : 'Produção para estoque'}${o.prazo ? ` · prazo ${dataBR(o.prazo)}` : ''} · criada em ${dataBR((o.criado_em || '').slice(0, 10))}
        ${o.situacao === 'concluida' && !o.estoque_aplicado ? `<br><span class="tag b">Concluída, mas as peças não entraram no estoque</span>` : o.situacao === 'concluida' ? `<br><span class="tag g">Concluída em ${dataBR((o.concluida_em || '').slice(0, 10))}: ${fmtQ(o.qtd_produzida || o.qtd)} peças entraram no estoque</span>${verCusto() && o.custo_unit ? ` · custo ${brl(o.custo_unit)} por peça` : ''}` : o.situacao === 'cancelada' ? '<br><span class="tag b">Cancelada</span>' : ''}</div>
      <h4 style="margin:6px 0">Etapas</h4>
      <div class="in-etapas">${(o.etapas || []).map((e, k) => `<div class="in-etapa ${e.feita_em ? 'ok' : ''}">
        <label class="chk" style="margin:0;flex:1"><input type="checkbox" data-inet="${k}" ${e.feita_em ? 'checked' : ''} ${aberta ? '' : 'disabled'}> <b>${esc(e.nome)}</b>${e.feita_em ? ` <span class="small">feita em ${dataBR(e.feita_em)}</span>` : ''}</label>
        <select data-inetp="${k}" ${aberta ? '' : 'disabled'}><option value="">Produção própria</option>${P.map(x => `<option value="${esc(x.id)}" ${x.id === e.prestador_id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select>
        ${verCusto() ? `<span class="small" style="white-space:nowrap">${num(e.valor) ? brl(e.valor) + '/peça' : ''}</span>` : ''}</div>`).join('') || '<div class="empty">Sem etapas na ficha técnica.</div>'}</div>
      ${aberta && (o.etapas || []).length ? '<p class="small">Marque cada etapa quando ficar pronta e escolha quem fez. O que um prestador fez vira conta a pagar no Financeiro (quantidade × valor por peça).</p>' : ''}
      <h4 style="margin:10px 0 6px">Insumos</h4>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Insumo</th><th class="r">Por peça</th><th class="r">Total</th>${aberta ? '<th class="r">Estoque</th>' : ''}</tr></thead><tbody>${(o.insumos || []).map(i => { const est = num((prod(i.pid) || {}).estoque);
        return `<tr><td>${esc(i.d)}</td><td class="r">${fmtQ(i.por)} ${esc(i.u)}</td><td class="r">${fmtQ(i.q)} ${esc(i.u)}</td>${aberta ? `<td class="r" style="${est < num(i.q) ? 'color:var(--bad);font-weight:700' : ''}">${fmtQ(est)}</td>` : ''}</tr>`; }).join('') || '<tr><td colspan="4" class="small">Sem insumos.</td></tr>'}</tbody></table></div>
      ${aberta && faltaIns.length ? `<div class="msg warn" style="margin-top:8px">Estoque insuficiente de ${faltaIns.map(i => esc(i.d)).join(', ')}. Dá para concluir mesmo assim (o estoque fica negativo), mas lance a compra desses insumos.</div>` : ''}
      <div id="errM"></div>
      <div class="actions" style="flex-wrap:wrap">
        ${aberta ? `<button class="btn" data-act="inOpSalvar" data-id="${esc(o.id)}">Salvar etapas</button><button class="btn pri" data-act="inOpConcluir" data-id="${esc(o.id)}">Concluir produção</button>` : ''}
        ${aberta && pode('empresa') ? `<button class="btn bad" data-act="inOpCancelar" data-id="${esc(o.id)}">Cancelar ordem</button>` : ''}
        ${o.situacao === 'concluida' && !o.estoque_aplicado && pode('cadProduto') ? `<button class="btn pri" data-act="inOpLancar" data-id="${esc(o.id)}">Lançar no estoque agora</button>` : ''}
        ${o.situacao === 'concluida' && o.estoque_aplicado && pode('empresa') ? `<button class="btn" data-act="inOpDesfazer" data-id="${esc(o.id)}">Desfazer conclusão</button>` : ''}
        <button class="btn" data-act="inOpImprimir" data-id="${esc(o.id)}">Imprimir ordem</button>
      </div>`);
  }
  // lê as etapas (feita / prestador) da janela da ordem
  function etapasDaTela(o){
    return (o.etapas || []).map((e, k) => {
      const ck = document.querySelector(`[data-inet="${k}"]`), ps = document.querySelector(`[data-inetp="${k}"]`);
      const pr = ps ? prestadores().find(x => x.id === ps.value) : null;
      return { ...e, feita_em:ck ? (ck.checked ? e.feita_em || hoje() : '') : e.feita_em, prestador_id:pr ? pr.id : '', prestador_nome:pr ? pr.nome : '' };
    });
  }
  // estoque: no banco pela função lancar_producao (baixa os insumos, entra a rede pronta e calcula o custo); no modo de teste, só na memória
  async function lancarProducao(o, desfazer){
    if (SB && db){ const { error } = await SB.rpc('lancar_producao', { e:S.empId, op_id:o.id, desfazer:!!desfazer }); if (error) throw new Error(error.message); return; }
    const dir = desfazer ? -1 : 1, c = colOf('produtos'), P = local[c] || {}, qtd = num(o.qtd_produzida || o.qtd);
    (o.insumos || []).forEach(i => { if (P[i.pid]) P[i.pid].estoque = r2((num(P[i.pid].estoque) - dir * num(i.q)) * 1000) / 1000; });
    // como no banco: insumos pelo custo médio (o que de fato está no estoque); desfazer volta o custo do produto
    const medio = p => num(p && (p.custo_medio || p.custo));
    const mao = (o.etapas || []).reduce((a, e) => a + num(e.valor), 0), ins = (o.insumos || []).reduce((a, i) => a + num(i.q) * medio(P[i.pid]), 0);
    const x = (local[colOf('in_ops')] || {})[o.id];
    const cu = desfazer ? num(x && x.custo_unit) : qtd ? r2((ins + mao * qtd) / qtd) : 0;
    if (P[o.produto_id]){ const p = P[o.produto_id], est = num(p.estoque), cm = medio(p), ant = (x && x.produto_antes) || {};
      if (!desfazer){ const novo = est > 0 ? r2((est * cm + qtd * cu) / (est + qtd)) : cu; if (x) x.produto_antes = { custo:p.custo, custo_medio:p.custo_medio, medio_depois:novo }; p.custo_medio = novo; p.custo = cu; }
      else { const resto = est - qtd; p.custo_medio = num(p.custo_medio) === num(ant.medio_depois) && ant.medio_depois !== undefined ? ant.custo_medio : resto > 0 && est * cm - qtd * cu > 0 ? r2((est * cm - qtd * cu) / resto) : ant.custo_medio ?? p.custo_medio; if (num(p.custo) === cu && ant.custo !== undefined) p.custo = ant.custo; }
      p.estoque = est + dir * qtd; }
    if (x){ x.estoque_aplicado = !desfazer; if (!desfazer) x.custo_unit = cu; }
    lsSave(); refreshFromLocal();
  }
  async function concluirOp(o, t){
    const q = prompt(`Quantas peças ficaram prontas na OP nº ${o.numero}?`, qtdTxt(o.qtd)); if (q === null) return;
    const qtd = numQtd(q); if (!(qtd > 0)) return toast('Informe a quantidade produzida.');
    t.disabled = true;
    try {
      const etapas = $('[data-inet="0"]') ? etapasDaTela(o) : o.etapas;
      const prop = qtd / (num(o.qtd) || qtd); // produziu menos/mais que o planejado: os insumos acompanham
      const novo = { ...o, etapas:etapas.map(e => ({ ...e, feita_em:e.feita_em || hoje() })), qtd_produzida:qtd,
        insumos:(o.insumos || []).map(i => ({ ...i, q:r2(num(i.por) * qtd * 1000) / 1000 || r2(num(i.q) * prop * 1000) / 1000 })), situacao:'concluida', concluida_em:isoNow(), concluida_por:S.meuId || null };
      await put('in_ops', novo);
      // o estoque não pôde ser lançado: a ordem volta a ficar aberta, para não parecer concluída sem as peças no estoque
      try { await lancarProducao(novo, false); }
      catch(e){ try { await put('in_ops', o); } catch(_){} throw new Error('A produção não entrou no estoque: ' + e.message + ' A ordem continua aberta; tente de novo.'); }
      const ped = o.pedido_id && pedidos().find(p => p.id === o.pedido_id);
      if (ped && ped.situacao !== 'entregue' && ped.situacao !== 'cancelado' && opsDoPedido(ped).every(x => x.id === o.id || x.situacao !== 'aberta')) await put('in_pedidos', { ...ped, situacao:'pronto' });
      closeModal(); toast(`${fmtQ(qtd)} peças entraram no estoque. Insumos baixados.`);
    } catch(e){ t.disabled = false; $('#errM').innerHTML = `<div class="msg err">${esc(e.message)}</div>`; }
  }
  function imprimirOp(o){
    const e = emp() || {}, w = window.open('', '_blank'); if (!w) return toast('Libere as janelas (pop-up) do navegador para imprimir.');
    w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>OP nº ${o.numero}</title><style>body{font:13px Arial,sans-serif;margin:24px;color:#111}h1{font-size:20px;margin:0 0 4px}table{width:100%;border-collapse:collapse;margin:10px 0}td,th{border:1px solid #999;padding:6px;text-align:left}th{background:#eee}.r{text-align:right}.ass{height:28px}</style></head><body>
      <h1>Ordem de produção nº ${o.numero}</h1><div>${esc(e.fantasia || e.razao || '')} · emitida em ${dataBR(hoje())}</div>
      <p><b>Produto:</b> ${esc(o.produto_nome)} &nbsp; <b>Quantidade:</b> ${fmtQ(o.qtd)} &nbsp; ${o.prazo ? `<b>Prazo:</b> ${dataBR(o.prazo)}` : ''}<br>${o.pedido_num ? `<b>Pedido:</b> nº ${o.pedido_num} — ${esc(o.cliente_nome || '')}` : 'Produção para estoque'}</p>
      <table><thead><tr><th>Insumo</th><th class="r">Por peça</th><th class="r">Total</th><th>Retirado</th></tr></thead><tbody>${(o.insumos || []).map(i => `<tr><td>${esc(i.d)}</td><td class="r">${fmtQ(i.por)} ${esc(i.u)}</td><td class="r">${fmtQ(i.q)} ${esc(i.u)}</td><td></td></tr>`).join('')}</tbody></table>
      <table><thead><tr><th>Etapa</th><th>Quem fez</th><th>Data</th><th>Assinatura</th></tr></thead><tbody>${(o.etapas || []).map(x => `<tr><td>${esc(x.nome)}</td><td>${esc(x.prestador_nome || '')}</td><td>${x.feita_em ? dataBR(x.feita_em) : ''}</td><td class="ass"></td></tr>`).join('')}</tbody></table>
      <script>print()<\/script></body></html>`); w.document.close();
  }

  /* ======================= FICHAS TÉCNICAS ======================= */
  function vFichas(){
    if (!pode('empresa')) return '<h2>Fichas técnicas</h2><div class="card empty">Só o gerente ou o dono mexe nas fichas técnicas.</div>';
    const L = fichas().map(f => ({ f, p:prod(f.produto_id) })).filter(x => x.p).sort((a, b) => a.p.descricao.localeCompare(b.p.descricao));
    return `<div class="row" style="align-items:center"><h2 style="flex:1">Fichas técnicas</h2><button class="btn pri" data-act="inFichaNova" style="flex:0 0 auto">+ Nova ficha técnica</button></div>
    <p class="small" style="margin-top:-6px">A ficha diz o que vai em <b>uma</b> peça do produto (matérias-primas e embalagem) e quanto se paga em cada etapa. Com ela o sistema calcula o custo de produção, baixa os insumos ao concluir a produção e mostra a margem.</p>
    <div class="card">${L.length ? `<div class="fin-lista">${L.map(({ f, p }) => { const c = custoFicha(f), pr = num(p.preco), mg = pr ? Math.round((pr - c.total) / pr * 100) : null;
      return `<div class="fin-l nt-l" data-act="inFichaEditar" data-id="${esc(f.id)}"><div class="fin-d"><b>${esc(p.descricao)}</b><span>${(f.insumos || []).length} insumo(s) · ${(f.etapas || []).map(e => esc(e.nome)).join(' → ')}${c.semCusto.length ? ` · <b style="color:#b07800">sem custo: ${c.semCusto.map(esc).join(', ')}</b>` : ''}</span></div>
        <div class="fin-r"><b>${brl(c.total)}</b><span class="small">custo · venda ${brl(pr)}${mg !== null ? ` · <b style="color:${mg < 20 ? 'var(--bad)' : '#13804a'}">margem ${mg}%</b>` : ''}</span></div></div>`; }).join('')}</div>`
      : '<div class="empty">Nenhuma ficha técnica ainda.<br><br>Passo a passo: 1) cadastre em <b>Produtos</b> o produto pronto e os insumos (matérias-primas, embalagens…), com o preço de compra; 2) aqui, clique em <b>+ Nova ficha técnica</b>.</div>'}</div>`;
  }
  function formFicha(f){
    S.inFicha = clone(f || { produto_id:'', insumos:[{ pid:'', q:'' }], etapas:ETAPAS_PADRAO.map(([nome, valor]) => ({ nome, valor })) });
    renderFicha();
  }
  function renderFicha(){
    const f = S.inFicha, usadas = new Set(fichas().filter(x => x.id !== f.id).map(x => x.produto_id));
    const P = prods().slice().sort((a, b) => a.descricao.localeCompare(b.descricao));
    const optIns = s => `<option value="">Escolha o insumo…</option>${P.filter(p => p.id !== f.produto_id).map(p => `<option value="${esc(p.id)}" ${p.id === s ? 'selected' : ''}>${esc(p.descricao)} (${esc(p.unidade || 'UN')})</option>`).join('')}`;
    openModal(`${mhead(f.id ? 'Ficha técnica' : 'Nova ficha técnica')}
      <label for="inFProd">Produto pronto</label><select id="inFProd" ${f.id ? 'disabled' : ''}><option value="">Escolha…</option>${P.filter(p => !usadas.has(p.id)).map(p => `<option value="${esc(p.id)}" ${p.id === f.produto_id ? 'selected' : ''}>${esc(p.descricao)}</option>`).join('')}</select>
      <h4 style="margin:12px 0 4px">Insumos para fazer 1 peça</h4><p class="small" style="margin:0 0 6px">Na unidade do cadastro do insumo. Ex.: tecido em metro → 1,5 · fio em KG → 0,9 · embalagem → 1. O custo vem do <b>Preço de compra</b> do cadastro do produto (última nota de compra). Ao concluir a produção, o custo que entra no estoque usa o custo médio dos insumos no estoque.</p>
      <div class="in-itens">${f.insumos.map((i, k) => `<div class="in-item"><select data-infi="${k}" data-f="pid">${optIns(i.pid)}</select><input data-infi="${k}" data-f="q" data-qtd inputmode="decimal" placeholder="Qtd por peça" value="${esc(i.q === '' ? '' : qtdTxt(i.q))}"><span class="small in-u">${esc((prod(i.pid) || {}).unidade || '')}</span><span class="small in-c" id="inFc${k}">${linhaCustoIns(i)}</span><button class="btn sm" data-act="inFRemIns" data-k="${k}" aria-label="Remover">×</button></div>`).join('')}</div>
      <button class="btn sm" data-act="inFAddIns">+ Insumo</button>
      <h4 style="margin:14px 0 4px">Etapas da produção e mão de obra por peça</h4><p class="small" style="margin:0 0 6px">Valor pago por peça em cada etapa (deixe 0 se é feita pela própria equipe, sem pagar por peça).</p>
      <div class="in-itens">${f.etapas.map((e, k) => `<div class="in-item"><input data-infe="${k}" data-f="nome" placeholder="Etapa" value="${esc(e.nome)}"><input data-infe="${k}" data-f="valor" data-rs inputmode="decimal" placeholder="R$ por peça" value="${esc(num(e.valor) ? fmtRS(e.valor) : '')}"><button class="btn sm" data-act="inFRemEt" data-k="${k}" aria-label="Remover">×</button></div>`).join('')}</div>
      <button class="btn sm" data-act="inFAddEt">+ Etapa</button>
      <div class="card" style="margin:12px 0 0;padding:10px 12px" id="inFCusto">${resumoFicha()}</div>
      <div id="errM"></div>
      <div class="actions">${f.id ? `<button class="btn bad" data-act="inFichaExcluir" data-id="${esc(f.id)}">Excluir</button>` : ''}<button class="btn pri" data-act="inFichaSalvar">Salvar ficha</button></div>`);
  }
  function resumoFicha(){
    const f = S.inFicha, c = custoFicha(f), p = prod(f.produto_id), pr = num(p && p.preco), lucro = r2(pr - c.total);
    return `<div class="row" style="margin:0;gap:10px;flex-wrap:wrap"><div><div class="small">Insumos</div><b>${brl(c.insumos)}</b></div><div><div class="small">Mão de obra</div><b>${brl(c.mao)}</b></div><div><div class="small">Custo por peça</div><b>${brl(c.total)}</b></div>${p ? `<div><div class="small">Preço de venda</div><b>${brl(pr)}</b></div><div><div class="small">Lucro por peça</div><b style="color:${lucro < 0 ? 'var(--bad)' : '#13804a'}">${brl(lucro)}${pr ? ` (${Math.round(lucro / pr * 100)}%)` : ''}</b></div>` : ''}</div>
      ${c.semCusto.length ? `<p class="small" style="margin:6px 0 0;color:#b07800">Sem preço de compra: ${c.semCusto.map(esc).join(', ')}. Informe em Produtos (Preço de compra) ou lance uma compra.</p>` : ''}`;
  }
  async function salvarFicha(t){
    const f = S.inFicha, err = m => { $('#errM').innerHTML = `<div class="msg err">${esc(m)}</div>`; };
    if (!f.id) f.produto_id = val('inFProd');
    if (!prod(f.produto_id)) return err('Escolha o produto pronto.');
    const insumos = f.insumos.filter(i => i.pid && num(i.q) > 0).map(i => ({ pid:i.pid, d:(prod(i.pid) || {}).descricao || '', q:num(i.q) }));
    const etapas = f.etapas.filter(e => String(e.nome || '').trim()).map(e => ({ nome:String(e.nome).trim(), valor:r2(num(e.valor)) }));
    if (!insumos.length) return err('Coloque pelo menos um insumo com a quantidade por peça.');
    t.disabled = true;
    try { await put('in_fichas', { ...f, insumos, etapas, produto_nome:prod(f.produto_id).descricao, atualizado_em:isoNow() }); closeModal(); toast('Ficha técnica salva.'); }
    catch(e){ t.disabled = false; err(e.message); }
  }

  /* ======================= PRESTADORES ======================= */
  function formPrest(x = {}){
    openModal(`${mhead(x.id ? 'Prestador' : 'Novo prestador')}
      ${fld('inPrNome', 'Nome *', x.nome)}
      <div class="row">${sel('inPrFun', 'O que faz', x.funcao || FUNCOES[0], FUNCOES.map(f => [f, f]))}${fld('inPrTel', 'WhatsApp', x.telefone, 'inputmode="tel"')}</div>
      <div id="errM"></div>
      <div class="actions">${x.id ? `<button class="btn bad" data-act="inPrestExcluir" data-id="${esc(x.id)}">Excluir</button>` : ''}<button class="btn pri" data-act="inPrestSalvar" data-id="${esc(x.id || '')}">Salvar</button></div>`);
  }

  /* ======================= INÍCIO, FINANCEIRO ======================= */
  function inicioHtml(){ // visual novo (pedido do Lucas, 23/12/2026): cartões e listas do Início moderno do núcleo (iniKpi)
    const P = pedidos().filter(p => !['entregue', 'cancelado'].includes(p.situacao)), atr = P.filter(atrasado), sem7 = P.filter(p => p.entrega && p.entrega >= hoje() && dias(hoje(), p.entrega) <= 7);
    const O = ops().filter(opAberta), mes = hoje().slice(0, 7), prodMes = ops().filter(o => o.situacao === 'concluida' && (o.concluida_em || '').slice(0, 7) === mes).reduce((a, o) => a + num(o.qtd_produzida || o.qtd), 0);
    const prontos = P.filter(p => p.situacao === 'pronto' && !notaDoPedido(p));
    const li = (p, dot, ic, txt) => `<div class="hx-li" data-act="inPedVer" data-id="${esc(p.id)}"><span class="hx-dot ${dot}">${ic}</span><div class="hx-lt"><b>Pedido nº ${p.numero} · ${esc(p.cliente_nome || '')}</b><span>${txt}</span></div><span class="small">ver ›</span></div>`;
    const linhas = [...atr.slice(0, 4).map(p => li(p, 'bad', '!', `atrasado · entrega era ${dataBR(p.entrega)}`)), ...sem7.filter(p => !atr.includes(p)).slice(0, 5).map(p => li(p, 'warn', '📦', `entregar até ${dataBR(p.entrega)} · ${fmtQ(pecasPed(p))} peças`)),
      ...(semNota() ? [] : prontos.slice(0, 4).map(p => li(p, 'info', '✓', 'pronto para faturar')))];
    return `<div class="card" style="margin:0"><div class="hx-ch"><h3>🏭 Produção</h3><div style="display:flex;gap:6px"><button class="btn sm" data-tab="in_pedidos">Pedidos</button><button class="btn sm" data-tab="in_producao">Produção</button></div></div>
      <div class="hx-ks k3">${iniKpi('📋', atr.length ? 'vm' : 'az', P.length, 'pedidos abertos', `${fmtQ(P.reduce((a, p) => a + pecasPed(p), 0))} peças${atr.length ? ` · ${atr.length} atrasado(s)` : ''}`, 'data-tab="in_pedidos"')}${iniKpi('⚙️', 'am', fmtQ(O.reduce((a, o) => a + num(o.qtd), 0)), 'peças em produção', `${O.length} ordem(ns) aberta(s)`, 'data-tab="in_producao"')}${iniKpi('✅', 'vd', fmtQ(prodMes), 'produzidas no mês', prontos.length && !semNota() ? `${prontos.length} pedido(s) para faturar` : 'peças prontas', 'data-tab="in_producao"')}</div>
      ${linhas.length ? `<div class="hx-list" style="margin-top:10px">${linhas.join('')}</div>` : ''}
    </div>`;
  }

  // mão de obra das etapas feitas por prestadores → contas a pagar no Financeiro (a baixa é feita lá, como nos outros títulos automáticos)
  function titulosFin(){
    const baixa = {}; (S.financeiro || []).forEach(f => { if (f.origem_auto) baixa[f.id] = f; });
    const T = [];
    ops().filter(o => o.situacao !== 'cancelada' || (o.etapas || []).some(e => e.feita_em)).forEach(o => (o.etapas || []).forEach((e, k) => {
      if (!e.feita_em || !e.prestador_id || !(num(e.valor) > 0)) return;
      const q = num(o.situacao === 'concluida' ? o.qtd_produzida || o.qtd : o.qtd), id = `in_${o.id}_${k}`, b = baixa[id] || {};
      T.push({ id, tipo:'pagar', auto:'producao', ref:o.id, descricao:`${e.nome} · OP nº ${o.numero} · ${fmtQ(q)}× ${o.produto_nome}`, pessoa:e.prestador_nome, categoria:'Mão de obra da produção',
        valor:r2(q * num(e.valor)), pecas:q, venc:diaMais(e.feita_em, 7), pago_em:b.pago_em || null, valor_pago:b.valor_pago, forma:b.forma, obs_baixa:b.obs });
    }));
    return T;
  }

  /* ======================= AÇÕES ======================= */
  async function acoes(a, t, id){
    switch (a){
      case 'inPedNovo': formPedido(); return true;
      case 'inPedF': S.inPedF = t.dataset.f; render(); return true;
      case 'inPedVer': verPedido(id); return true;
      case 'inPedEditar': { const p = pedidos().find(x => x.id === id); if (p) formPedido(p); return true; }
      case 'inPedAddItem': lerPedido(); S.inPed.itens.push({ pid:'', q:'', v:'' }); renderPedido(); return true;
      case 'inPedRemItem': lerPedido(); S.inPed.itens.splice(+t.dataset.k, 1); if (!S.inPed.itens.length) S.inPed.itens.push({ pid:'', q:'', v:'' }); renderPedido(); return true;
      case 'inPedSalvar': await salvarPedido(t); return true;
      case 'inPedSit': { const p = pedidos().find(x => x.id === id); if (!p) return true; const s = { ...p, situacao:t.dataset.s, ...(t.dataset.s === 'entregue' ? { entregue_em:isoNow() } : {}) }; await put('in_pedidos', s); verPedido(id, s); toast('Situação: ' + SIT_PED[t.dataset.s][0]); return true; }
      case 'inPedGerarOps': { const p = pedidos().find(x => x.id === id); if (p) await gerarOpsPedido(p); return true; }
      case 'inPedFaturar': { const p = pedidos().find(x => x.id === id); if (p) faturarPedido(p); return true; }
      case 'inVerNota': closeModal(); verNota(id); return true;
      case 'inPedExcluir': { const p = pedidos().find(x => x.id === id); if (!p || !confirm(`Excluir o pedido nº ${p.numero}? As ordens de produção dele continuam.`)) return true; await del('in_pedidos', p.id); closeModal(); toast('Pedido excluído.'); return true; }

      case 'inOpNova': formNovaOp(); return true;
      case 'inOpF': S.inOpF = t.dataset.f; render(); return true;
      case 'inOpVer': verOp(id); return true;
      case 'inOpCriar': {
        const p = prod(val('inOpProd')), q = numQtd(val('inOpQtd'));
        if (!p) return $('#errM').innerHTML = '<div class="msg err">Escolha o produto.</div>', true;
        if (!(q > 0)) return $('#errM').innerHTML = '<div class="msg err">Informe a quantidade.</div>', true;
        const o = novaOp(p, q, { prazo:val('inOpPrazo') }); o.numero = proximo(ops()); t.disabled = true;
        try { const s = await put('in_ops', o); toast(`OP nº ${s.numero} criada.`); verOp(s.id, s); } catch(e){ t.disabled = false; $('#errM').innerHTML = `<div class="msg err">${esc(e.message)}</div>`; }
        return true; }
      case 'inOpSalvar': { const o = ops().find(x => x.id === id); if (!o) return true; const s = { ...o, etapas:etapasDaTela(o) }; await put('in_ops', s); toast('Etapas salvas.'); verOp(id, s); return true; }
      case 'inOpConcluir': { const o = ops().find(x => x.id === id); if (o) await concluirOp(o, t); return true; }
      case 'inOpCancelar': { const o = ops().find(x => x.id === id); if (!o || !confirm(`Cancelar a OP nº ${o.numero}? Nada sai do estoque.`)) return true; await put('in_ops', { ...o, situacao:'cancelada', cancelada_em:isoNow() }); closeModal(); toast('Ordem cancelada.'); return true; }
      case 'inOpDesfazer': { const o = ops().find(x => x.id === id); if (!o || !confirm(`Desfazer a conclusão da OP nº ${o.numero}? As peças saem do estoque e os insumos voltam.`)) return true;
        try { await lancarProducao(o, true); const s = { ...o, situacao:'aberta', concluida_em:'', qtd_produzida:null }; await put('in_ops', s); toast('Conclusão desfeita.'); verOp(id, s); } catch(e){ toast(e.message); } return true; }
      case 'inOpLancar': { const o = ops().find(x => x.id === id); if (!o) return true; t.disabled = true;
        try { await lancarProducao(o, false); closeModal(); toast(`${fmtQ(o.qtd_produzida || o.qtd)} peças entraram no estoque.`); } catch(e){ t.disabled = false; $('#errM').innerHTML = `<div class="msg err">${esc(e.message)}</div>`; }
        return true; }
      case 'inOpImprimir': { const o = ops().find(x => x.id === id); if (o) imprimirOp(o); return true; }

      case 'inFichaNova': formFicha(); return true;
      case 'inFichaEditar': { const f = fichas().find(x => x.id === id); if (f) formFicha(f); return true; }
      case 'inFAddIns': S.inFicha.insumos.push({ pid:'', q:'' }); renderFicha(); return true;
      case 'inFRemIns': S.inFicha.insumos.splice(+t.dataset.k, 1); renderFicha(); return true;
      case 'inFAddEt': S.inFicha.etapas.push({ nome:'', valor:'' }); renderFicha(); return true;
      case 'inFRemEt': S.inFicha.etapas.splice(+t.dataset.k, 1); renderFicha(); return true;
      case 'inFichaSalvar': await salvarFicha(t); return true;
      case 'inFichaExcluir': if (!confirm('Excluir esta ficha técnica? As ordens já criadas continuam.')) return true; await del('in_fichas', id); closeModal(); toast('Ficha excluída.'); return true;

      case 'inPrestNovo': formPrest(); return true;
      case 'inPrestEditar': { const x = prestadores().find(p => p.id === id); if (x) formPrest(x); return true; }
      case 'inPrestSalvar': { const nome = val('inPrNome').trim(); if (!nome) return $('#errM').innerHTML = '<div class="msg err">Informe o nome.</div>', true;
        const x = { ...(prestadores().find(p => p.id === id) || {}), ...(id ? { id } : {}), nome, funcao:val('inPrFun'), telefone:val('inPrTel') };
        await put('in_prestadores', x); closeModal(); toast('Prestador salvo.'); return true; }
      case 'inPrestExcluir': if (!confirm('Excluir este prestador? O que ele já fez continua nas ordens e no Financeiro.')) return true; await del('in_prestadores', id); closeModal(); toast('Excluído.'); return true;
    }
    return false;
  }

  // campos digitados nas janelas (itens do pedido, ficha, nova OP)
  const meu = () => modServ() && modServ().id === 'redes';
  document.addEventListener('input', ev => {
    const t = ev.target; if (!meu()) return;
    if (t.id === 'inPedBusca'){ S.inPedBusca = t.value; render(); const c = $('#inPedBusca'); if (c){ c.focus(); c.setSelectionRange(c.value.length, c.value.length); } return; }
    if (t.dataset.inpi !== undefined && S.inPed){ const i = S.inPed.itens[+t.dataset.inpi]; i[t.dataset.f] = t.dataset.f === 'pid' ? t.value : t.value === '' ? '' : t.dataset.f === 'q' ? numQtd(t.value) : rsNum(t.value); const b = $('#inPTot'); if (b) b.innerHTML = resumoItens(); }
    if (t.dataset.infi !== undefined && S.inFicha){ const i = S.inFicha.insumos[+t.dataset.infi]; i[t.dataset.f] = t.dataset.f === 'pid' ? t.value : t.value === '' ? '' : numQtd(t.value); const lc = $('#inFc' + t.dataset.infi); if (lc) lc.innerHTML = linhaCustoIns(i); const b = $('#inFCusto'); if (b) b.innerHTML = resumoFicha(); }
    if (t.dataset.infe !== undefined && S.inFicha){ const e = S.inFicha.etapas[+t.dataset.infe]; e[t.dataset.f] = t.dataset.f === 'nome' ? t.value : t.value === '' ? '' : rsNum(t.value); const b = $('#inFCusto'); if (b) b.innerHTML = resumoFicha(); }
    if (t.id === 'inOpQtd') prevNovaOp();
  });
  document.addEventListener('change', ev => {
    const t = ev.target; if (!meu()) return;
    if (t.dataset.inpi !== undefined && t.dataset.f === 'pid' && S.inPed){ // escolheu a rede: valor = preço de venda do produto
      const i = S.inPed.itens[+t.dataset.inpi], p = prod(t.value); i.pid = t.value; if (p && !num(i.v)) i.v = num(p.preco); lerPedido(); renderPedido(); }
    if (t.dataset.infi !== undefined && t.dataset.f === 'pid' && S.inFicha){ S.inFicha.insumos[+t.dataset.infi].pid = t.value; renderFicha(); }
    if (t.id === 'inFProd' && S.inFicha){ S.inFicha.produto_id = t.value; const b = $('#inFCusto'); if (b) b.innerHTML = resumoFicha(); }
    if (t.id === 'inOpProd') prevNovaOp();
  });

  // estilo próprio (uma vez)
  const css = document.createElement('style');
  css.textContent = `.in-stats{display:grid!important;grid-template-columns:repeat(auto-fit,minmax(120px,1fr))}.in-stats>div{min-width:0}
    .in-itens{display:flex;flex-direction:column;gap:6px;margin-bottom:6px}.in-item{display:flex;gap:6px;align-items:center}.in-item select{flex:2;min-width:0}.in-item input{flex:1;min-width:0}.in-item .btn{flex:0 0 auto;width:auto;margin:0}.in-u{flex:0 0 28px}.in-c{flex:0 0 150px;text-align:right;white-space:nowrap}
    .in-etapas{display:flex;flex-direction:column;gap:6px}.in-etapa{display:flex;gap:8px;align-items:center;flex-wrap:wrap;border:1px solid #e3e7ef;border-radius:12px;padding:8px 10px}.in-etapa.ok{background:#eefaf2;border-color:#bfe5cc}.in-etapa select{flex:1;min-width:150px;width:auto}
    .in-prog{width:90px;height:8px;border-radius:5px;background:#edf0f5;overflow:hidden;display:inline-block}.in-prog i{display:block;height:100%;background:#13804a}
    .in-2{display:grid;grid-template-columns:1fr 1fr;gap:12px}.in-2>.card{margin:0 0 12px;min-width:0}@media(max-width:760px){.in-2{grid-template-columns:1fr}.in-item{flex-wrap:wrap}.in-item select{flex:1 1 100%}.in-c{flex:1 1 auto;text-align:left}}`;
  document.head.appendChild(css);

  // dados de exemplo para o modo de teste do Painel NotaOne
  function demoDados(add, dh){
    const P = [['r1','REDE DE DORMIR CASAL ALGODÃO','UN',189.9,0,12,'56089000'],['r2','REDE DE DORMIR SOLTEIRO','UN',129.9,0,20,'56089000'],['r3','REDE BEBÊ COM MOSQUITEIRO','UN',99.9,0,6,'56089000'],
      ['i1','FIO DE ALGODÃO 8/2','KG',0,24,85,'52052200'],['i2','PUNHO DE NYLON (PAR)','PAR',0,6.5,140,'56090090'],['i3','VARANDA CROCHÊ','M',0,3.2,320,'58089000'],['i4','LINHA DE COSTURA','UN',0,4.9,40,'52041100'],['i5','EMBALAGEM PLÁSTICA','UN',0,0.8,300,'39232190']];
    P.forEach(([id, d, u, preco, custo, est, ncm], k) => add('produtos', { id, descricao:d, codigo:String(k + 1).padStart(3, '0'), unidade:u, preco, custo, custo_medio:custo, estoque:est, ncm, origem:'0', cst_csosn:'102' }));
    const ET = (a, b, c) => [{ nome:'Tecelagem', valor:a }, { nome:'Varanda', valor:b }, { nome:'Punho e acabamento', valor:c }, { nome:'Embalagem', valor:1 }];
    add('in_fichas', { id:'f1', produto_id:'r1', produto_nome:'REDE DE DORMIR CASAL ALGODÃO', insumos:[{ pid:'i1', q:1.2 }, { pid:'i2', q:1 }, { pid:'i3', q:5 }, { pid:'i4', q:0.2 }, { pid:'i5', q:1 }], etapas:ET(18, 9, 6) });
    add('in_fichas', { id:'f2', produto_id:'r2', produto_nome:'REDE DE DORMIR SOLTEIRO', insumos:[{ pid:'i1', q:0.85 }, { pid:'i2', q:1 }, { pid:'i3', q:4 }, { pid:'i4', q:0.15 }, { pid:'i5', q:1 }], etapas:ET(14, 7, 5) });
    add('in_fichas', { id:'f3', produto_id:'r3', produto_nome:'REDE BEBÊ COM MOSQUITEIRO', insumos:[{ pid:'i1', q:0.5 }, { pid:'i2', q:1 }, { pid:'i4', q:0.3 }, { pid:'i5', q:1 }], etapas:[{ nome:'Tecelagem', valor:10 }, { nome:'Costura do mosquiteiro', valor:8 }, { nome:'Embalagem', valor:1 }] });
    [['s1','Antônio Tecelão','Tecelão / tecelã'],['s2','Dona Francisca','Varandeira'],['s3','Rita Punhos','Punheira']].forEach(([id, nome, funcao]) => add('in_prestadores', { id, nome, funcao, telefone:'(86) 99999-0000' }));
    add('clientes', { id:'c1', nome:'LOJA DAS REDES LTDA', doc:'11222333000181', ie:'', ind_ie:'9', telefone:'(85) 98877-6655', logradouro:'Rua do Comércio', numero:'50', bairro:'Centro', municipio:'Fortaleza', uf:'CE', cep:'60000000', ibge:'2304400' });
    add('clientes', { id:'c2', nome:'MAGAZINE NORDESTE', doc:'22333444000155', ie:'', ind_ie:'9', telefone:'(86) 98111-2233', logradouro:'Av. Frei Serafim', numero:'1000', bairro:'Centro', municipio:'Teresina', uf:'PI', cep:'64000000', ibge:'2211001' });
    add('in_pedidos', { id:'pd1', numero:1, cliente_id:'c1', cliente_nome:'LOJA DAS REDES LTDA', cliente_doc:'11222333000181', telefone:'(85) 98877-6655', itens:[{ pid:'r1', d:'REDE DE DORMIR CASAL ALGODÃO', q:40, v:165 }, { pid:'r2', d:'REDE DE DORMIR SOLTEIRO', q:30, v:115 }], entrega:dh(6).slice(0, 10), situacao:'producao', obs:'Cores sortidas', criado_em:dh(-5) });
    add('in_pedidos', { id:'pd2', numero:2, cliente_id:'c2', cliente_nome:'MAGAZINE NORDESTE', cliente_doc:'22333444000155', telefone:'(86) 98111-2233', itens:[{ pid:'r3', d:'REDE BEBÊ COM MOSQUITEIRO', q:15, v:89 }], entrega:dh(-1).slice(0, 10), situacao:'aberto', obs:'', criado_em:dh(-9) });
    add('in_pedidos', { id:'pd3', numero:3, cliente_id:'c2', cliente_nome:'MAGAZINE NORDESTE', cliente_doc:'22333444000155', itens:[{ pid:'r2', d:'REDE DE DORMIR SOLTEIRO', q:10, v:115 }], entrega:dh(-12).slice(0, 10), situacao:'entregue', obs:'', criado_em:dh(-20) });
    const ins = (f, q) => f.map(([pid, d, u, por]) => ({ pid, d, u, por, q:r2(por * q * 1000) / 1000 }));
    const I1 = [['i1','FIO DE ALGODÃO 8/2','KG',1.2],['i2','PUNHO DE NYLON (PAR)','PAR',1],['i3','VARANDA CROCHÊ','M',5],['i4','LINHA DE COSTURA','UN',0.2],['i5','EMBALAGEM PLÁSTICA','UN',1]];
    const I2 = [['i1','FIO DE ALGODÃO 8/2','KG',0.85],['i2','PUNHO DE NYLON (PAR)','PAR',1],['i3','VARANDA CROCHÊ','M',4],['i4','LINHA DE COSTURA','UN',0.15],['i5','EMBALAGEM PLÁSTICA','UN',1]];
    const et = (L, feitas) => L.map((e, k) => ({ ...e, prestador_id:['s1','s2','s3',''][k] || '', prestador_nome:['Antônio Tecelão','Dona Francisca','Rita Punhos',''][k] || '', feita_em:k < feitas ? dh(-3 + k).slice(0, 10) : '' }));
    add('in_ops', { id:'op1', numero:1, produto_id:'r1', produto_nome:'REDE DE DORMIR CASAL ALGODÃO', qtd:28, prazo:dh(4).slice(0, 10), situacao:'aberta', pedido_id:'pd1', pedido_num:1, cliente_nome:'LOJA DAS REDES LTDA', etapas:et(ET(18, 9, 6), 2), insumos:ins(I1, 28), criado_em:dh(-4) });
    add('in_ops', { id:'op2', numero:2, produto_id:'r2', produto_nome:'REDE DE DORMIR SOLTEIRO', qtd:10, prazo:dh(5).slice(0, 10), situacao:'aberta', pedido_id:'pd1', pedido_num:1, cliente_nome:'LOJA DAS REDES LTDA', etapas:et(ET(14, 7, 5), 1), insumos:ins(I2, 10), criado_em:dh(-4) });
    add('in_ops', { id:'op3', numero:3, produto_id:'r2', produto_nome:'REDE DE DORMIR SOLTEIRO', qtd:20, qtd_produzida:20, prazo:dh(-10).slice(0, 10), situacao:'concluida', concluida_em:dh(-11), estoque_aplicado:true, custo_unit:58.42, etapas:et(ET(14, 7, 5), 4), insumos:ins(I2, 20), criado_em:dh(-18) });
  }

  return {
    id:'redes', nome:'Indústria', secao:'Produção',
    cols:['in_pedidos', 'in_ops', 'in_fichas', 'in_prestadores'],
    // [chave, rótulo, funcionário vê?] — a indústria continua com tudo do comércio (NF-e, cupom, produtos, compras, caixa…)
    abas:[['in_pedidos', 'Pedidos', true], ['in_producao', 'Produção', true], ['in_fichas', 'Fichas técnicas', false]],
    esconder:[],
    views:{ in_pedidos:vPedidos, in_producao:vProducao, in_fichas:vFichas },
    icones:{
      in_pedidos:'<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',
      in_producao:'<path d="M3 21V10l5 3V10l5 3V10l5 3V5h3v16z"/><path d="M7 17h2M12 17h2M17 17h2"/>',
      in_fichas:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>'
    },
    // permissões: funcionário lança pedido e mexe na produção; fichas, prestadores, cancelar e desfazer só gerente/dono; faturar = emitir nota
    perm:{ inPedNovo:'cliente', inPedEditar:'cliente', inPedSalvar:'cliente', inPedSit:'cliente', inPedAddItem:'cliente', inPedRemItem:'cliente', inPedExcluir:'empresa', inPedFaturar:'emitir', inPedGerarOps:'cadProduto',
      inOpNova:'cadProduto', inOpCriar:'cadProduto', inOpSalvar:'cadProduto', inOpConcluir:'cadProduto', inOpLancar:'cadProduto', inOpCancelar:'empresa', inOpDesfazer:'empresa',
      inFichaNova:'empresa', inFichaEditar:'empresa', inFichaSalvar:'empresa', inFichaExcluir:'empresa', inFAddIns:'empresa', inFRemIns:'empresa', inFAddEt:'empresa', inFRemEt:'empresa',
      inPrestNovo:'empresa', inPrestEditar:'empresa', inPrestSalvar:'empresa', inPrestExcluir:'empresa' },
    acoes, inicioHtml, titulosFin, demoDados, soInsumo,
    _teste:{ custoFicha, novaOp, titulosFin } // usado pelos testes automáticos
  };
});
