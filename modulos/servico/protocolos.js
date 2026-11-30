/* =====================================================================
   NotaOne — MÓDULO SERVIÇO › PROTOCOLOS DE SERVIÇOS (pedido do Lucas, 30/11/2026)
   Escritório/despachante: o cliente pede um serviço (ex.: regularizar CPF),
   o escritório abre a ordem de serviço, o sistema gera o nº do protocolo e o
   cliente acompanha on-line em /acompanhar (só com o nº do protocolo).
   Tudo o que é só deste módulo fica neste arquivo.
   Usa as funções do núcleo (index.html): S, put, del, esc, num, isoNow, diaMais,
   dataBR, fld, sel, openModal, closeModal, mhead, toast, safe, val, $, uid, dig,
   fmtDoc, pode, render, emp, api, qrSvg, nomeVendedor, dKpi, dBarrasH, dBarrasV,
   dVazio, dUltMeses, dStack.
   Coleções próprias (empresas/<id>/...): pr_protocolos, pr_servicos.
   Arquivos (anexos) ficam no Storage do Supabase, bucket privado "protocolos",
   gravados e lidos só pelo servidor (api/protocolo.js).
   ===================================================================== */
(window.NOTAONE_MODULOS = window.NOTAONE_MODULOS || []).push(() => {
  const hojeISO = () => isoNow().slice(0, 10);
  const dias = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
  const fone = t => { const d = dig(t); return d.length >= 10 ? (d.startsWith('55') ? d : '55' + d) : ''; };
  // etapas fixas (escolha do Lucas): o cliente vê a mesma lista na página de acompanhamento
  const ETAPAS = [['recebido','Recebido'],['analise','Em análise'],['documentos','Aguardando documentos'],['andamento','Em andamento'],['concluido','Concluído']];
  const ETAPA_NOME = { ...Object.fromEntries(ETAPAS), cancelado:'Cancelado' };
  const ETAPA_COR = { recebido:'#257de0', analise:'#6a4ce2', documentos:'#f2a600', andamento:'#0ea5a4', concluido:'#13804a', cancelado:'#8a93a6' };
  const aberto = p => !['concluido', 'cancelado'].includes(p.etapa);
  const protocolos = () => S.pr_protocolos || [];
  const servicos = () => (S.pr_servicos || []).slice().sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));

  // nº do protocolo: ano + 6 letras/números sorteados (sem 0/O/1/I/L para não confundir ao digitar).
  // Não é sequencial: só quem recebeu o número consegue ver o andamento.
  const ALFA = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  function novoCodigo(ano = hojeISO().slice(0, 4)){
    const b = new Uint8Array(6); (globalThis.crypto || window.crypto).getRandomValues(b);
    return ano + '-' + Array.from(b, x => ALFA[x % ALFA.length]).join('');
  }
  const normCodigo = c => String(c || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/^(\d{4})([0-9A-Z]{6})$/, '$1-$2');
  const linkAcomp = p => location.origin + '/acompanhar?p=' + encodeURIComponent(p.codigo);

  // situação do prazo
  function prazoSit(p){
    if (!aberto(p) || !p.prazo) return null;
    const d = dias(hojeISO(), p.prazo);
    if (d < 0) return { k:'atrasado', txt:`prazo vencido há ${-d} dia${d === -1 ? '' : 's'}`, cls:'b' };
    if (d <= 3) return { k:'vencendo', txt:d === 0 ? 'prazo vence hoje' : `prazo em ${d} dia${d === 1 ? '' : 's'}`, cls:'w' };
    return { k:'ok', txt:'prazo ' + dataBR(p.prazo), cls:'' };
  }
  const tagEtapa = p => `<span class="tag" style="background:${ETAPA_COR[p.etapa] || '#8a93a6'}1f;color:${ETAPA_COR[p.etapa] || '#555'}">${esc(ETAPA_NOME[p.etapa] || p.etapa)}</span>`;

  // linha de etapas (a mesma ideia da página do cliente)
  function trilha(p){
    if (p.etapa === 'cancelado') return '<div class="msg err" style="margin:8px 0">Protocolo cancelado.</div>';
    const i = ETAPAS.findIndex(([k]) => k === p.etapa);
    return `<div class="pr-trilha">${ETAPAS.map(([k, l], j) => `<div class="${j < i ? 'ok' : j === i ? 'on' : ''}"><i>${j < i ? '✓' : j + 1}</i><span>${l}</span></div>`).join('')}</div>`;
  }

  /* ---------------- Lista ---------------- */
  function vProtocolos(){
    estilo();
    const f = S.prFiltro || 'abertos', q = (S.prBusca || '').trim().toLowerCase(), L = protocolos();
    const filtros = [['abertos','Em aberto', p => aberto(p)], ['atrasados','Prazo vencido', p => (prazoSit(p) || {}).k === 'atrasado'], ['documentos','Aguardando documentos', p => p.etapa === 'documentos'],
      ['concluidos','Concluídos', p => p.etapa === 'concluido'], ['cancelados','Cancelados', p => p.etapa === 'cancelado'], ['todos','Todos', () => true]];
    const fil = (filtros.find(x => x[0] === f) || filtros[0])[2];
    const lista = L.filter(p => q ? true : fil(p))
      .filter(p => !q || [p.codigo, p.cliente_nome, p.servico, p.cpf, p.telefone, String(p.numero || '')].some(x => String(x || '').toLowerCase().includes(q)) || (dig(q) && (dig(p.cpf).includes(dig(q)) || dig(p.telefone).includes(dig(q)))))
      .sort((a, b) => String(b.criado_em || '').localeCompare(String(a.criado_em || '')));
    const lim = S.prLim || 30;
    return `<div class="row" style="align-items:center"><h2 style="flex:1">Protocolos</h2><button class="btn pri" data-act="prNovo" style="flex:0 0 auto">+ Novo protocolo</button></div>
    <div class="card"><input id="prBusca" placeholder="Buscar por nº do protocolo, cliente, CPF, telefone ou serviço…" value="${esc(S.prBusca || '')}" autocomplete="off">
      ${q ? '<p class="small" style="margin:6px 0 0">Buscando em todos os protocolos.</p>' : `<div class="seg" style="margin-top:8px;flex-wrap:wrap">${filtros.map(([k, l, fn]) => `<button data-act="prFiltro" data-f="${k}" class="${f === k ? 'on' : ''}">${l} (${L.filter(fn).length})</button>`).join('')}</div>`}</div>
    <div class="card">${lista.length ? `<div class="fin-lista">${lista.slice(0, lim).map(p => { const ps = prazoSit(p); return `
      <div class="fin-l nt-l ${ps && ps.k === 'atrasado' ? 'vencido' : ps && ps.k === 'vencendo' ? 'hoje' : ''}" data-act="prVer" data-id="${esc(p.id)}">
        <div class="fin-v">${(p.criado_em || '').slice(8, 10)}/${(p.criado_em || '').slice(5, 7)}<small>${p.numero ? 'OS ' + p.numero : ''}</small></div>
        <div class="fin-d"><b>${esc(p.cliente_nome)} · ${esc(p.servico)}</b><span>Protocolo <b>${esc(p.codigo)}</b>${ps ? ' · ' + ps.txt : p.prazo && aberto(p) ? '' : p.concluido_em ? ' · concluído em ' + dataBR(p.concluido_em) : ''}${(p.anexos || []).length ? ` · 📎 ${(p.anexos || []).length}` : ''}</span></div>
        <div class="fin-r">${tagEtapa(p)}</div></div>`; }).join('')}</div>
        ${lista.length > lim ? `<div class="actions"><button class="btn" data-act="prMais">Mostrar mais (${lista.length - lim})</button></div>` : ''}`
      : `<p class="empty">${L.length ? 'Nenhum protocolo neste filtro.' : 'Nenhum protocolo ainda. Toque em <b>+ Novo protocolo</b> para abrir a primeira ordem de serviço.'}</p>`}</div>`;
  }

  /* ---------------- Novo / editar ---------------- */
  function formProtocolo(p){
    const novo = !p; p = p || {};
    const SV = servicos();
    openModal(`${mhead(novo ? 'Nova ordem de serviço' : 'Editar protocolo ' + esc(p.codigo))}
      <div class="row">${fld('prNome', 'Nome do cliente *', p.cliente_nome)}${fld('prCpf', 'CPF ou CNPJ do cliente', p.cpf ? fmtDoc(p.cpf) : '', 'inputmode="numeric" autocomplete="off"')}</div>
      <div class="row">${fld('prFone', 'WhatsApp do cliente', p.telefone, 'inputmode="tel" placeholder="(86) 99999-9999"')}${fld('prEmail', 'E-mail (opcional)', p.email, 'type="email"')}</div>
      <div class="row"><div><label for="prServico">Serviço *</label><input id="prServico" list="prServLista" value="${esc(p.servico || '')}" placeholder="ex.: Regularizar CPF" autocomplete="off">
        <datalist id="prServLista">${[...new Set([...SV.map(s => s.nome), ...protocolos().map(x => x.servico)].filter(Boolean))].map(n => `<option value="${esc(n)}">`).join('')}</datalist></div>
        ${fld('prPrazo', 'Prazo previsto', p.prazo || '', 'type="date"')}</div>
      ${fld('prDesc', 'O que o cliente pediu (aparece para o cliente)', p.descricao, 'placeholder="ex.: CPF suspenso por falta de declaração; regularizar junto à Receita"')}
      ${fld('prInterna', 'Anotação interna (só o escritório vê)', p.obs_interna)}
      ${SV.length ? '' : '<p class="small">Dica: cadastre os serviços que você oferece em <b>Empresa → Serviços oferecidos</b>, com o prazo de cada um, e o prazo aparece sozinho.</p>'}
      <div id="errM"></div>
      <div class="actions">${!novo && pode('empresa') ? `<button class="btn bad" data-act="prExcluir" data-id="${esc(p.id)}">Excluir</button>` : ''}<button class="btn pri" data-act="prSalvar" data-id="${esc(p.id || '')}">${novo ? 'Gerar protocolo' : 'Salvar'}</button></div>`);
  }
  // escolheu um serviço do cadastro: prazo previsto = hoje + prazo do serviço (se o campo estiver vazio)
  function prazoDoServico(){
    const s = servicos().find(x => (x.nome || '').toLowerCase() === val('prServico').toLowerCase()), c = $('#prPrazo');
    if (s && num(s.prazo_dias) > 0 && c && !c.value) c.value = diaMais(hojeISO(), num(s.prazo_dias));
  }
  async function salvarProtocolo(id, t){
    const antigo = id ? protocolos().find(x => x.id === id) : null;
    const p = { ...(antigo || {}), cliente_nome:val('prNome'), cpf:dig(val('prCpf')), telefone:val('prFone'), email:val('prEmail'), servico:val('prServico'), prazo:val('prPrazo'), descricao:val('prDesc'), obs_interna:val('prInterna') };
    const e = [];
    if (p.cliente_nome.length < 3) e.push('Informe o nome do cliente.');
    if (p.servico.length < 3) e.push('Informe o serviço (ex.: Regularizar CPF).');
    if (p.cpf && ![11, 14].includes(p.cpf.length)) e.push('CPF/CNPJ incompleto.');
    if (e.length) return $('#errM').innerHTML = `<div class="msg err">${e.join('<br>')}</div>`;
    if (!antigo){
      const agora = isoNow();
      Object.assign(p, { numero:protocolos().reduce((m, x) => Math.max(m, num(x.numero)), 0) + 1, etapa:'recebido', criado_em:agora, criado_por:S.meuId || null, anexos:[],
        historico:[{ etapa:'recebido', obs:'Pedido recebido pelo escritório.', em:agora, por:S.meuId || null }] });
    }
    t.disabled = true;
    // o nº do protocolo é único no NotaOne inteiro (índice no banco): se por acaso repetir, sorteia outro
    for (let tent = 0; tent < 4; tent++){
      if (!antigo) p.codigo = novoCodigo();
      try { const salvo = await put('pr_protocolos', p); toast(antigo ? 'Protocolo salvo.' : 'Protocolo ' + salvo.codigo + ' gerado.'); verProtocolo(salvo.id, salvo, !antigo); return; }
      catch(err){ if (antigo || !/duplicate|unique|docs_protocolo_codigo/i.test(err.message || '')){ t.disabled = false; return $('#errM').innerHTML = `<div class="msg err">${esc(err.message || 'Não foi possível salvar.')}</div>`; } }
    }
    t.disabled = false; $('#errM').innerHTML = '<div class="msg err">Não foi possível gerar o número. Tente de novo.</div>';
  }

  /* ---------------- Ver protocolo ---------------- */
  function verProtocolo(id, pNovo, recemCriado){
    estilo();
    const p = pNovo || protocolos().find(x => x.id === id); if (!p) return; // recém-salvo: usa o que acabou de gravar
    S.prAberto = p.id;
    const ps = prazoSit(p), tel = fone(p.telefone), H = (p.historico || []).slice().reverse(), A = p.anexos || [];
    openModal(`${mhead('Protocolo ' + esc(p.codigo))}
      ${recemCriado ? `<div class="msg ok">Protocolo gerado! Entregue o comprovante ao cliente ou mande o número pelo WhatsApp: com ele o cliente acompanha o andamento on-line.</div>` : ''}
      <div class="pr-cab"><div><small>Nº do protocolo</small><b>${esc(p.codigo)}</b></div><div style="text-align:right">${tagEtapa(p)}${ps ? `<div><span class="tag ${ps.cls}">${ps.txt}</span></div>` : ''}</div></div>
      ${trilha(p)}
      <p><b>${esc(p.cliente_nome)}</b>${p.cpf ? ' · ' + fmtDoc(p.cpf) : ''}${p.telefone ? ' · ' + esc(p.telefone) : ''}<br><span class="small">${esc(p.servico)}${p.numero ? ' · OS nº ' + p.numero : ''} · aberto em ${dataBR(p.criado_em)}${p.prazo ? ' · prazo previsto ' + dataBR(p.prazo) : ''}</span></p>
      ${p.descricao ? `<div class="msg info">${esc(p.descricao)}</div>` : ''}
      ${p.obs_interna ? `<p class="small">🔒 <b>Anotação interna:</b> ${esc(p.obs_interna)}</p>` : ''}
      <div class="actions pr-acoes" style="justify-content:flex-start;flex-wrap:wrap">
        ${aberto(p) ? `<button class="btn pri" data-act="prEtapa" data-id="${esc(p.id)}">Mudar etapa</button>` : ''}
        ${tel ? `<a class="btn" target="_blank" rel="noopener" href="https://wa.me/${tel}?text=${encodeURIComponent(msgWhats(p))}">Avisar no WhatsApp</a>` : ''}
        <button class="btn" data-act="prImprimir" data-id="${esc(p.id)}">Imprimir comprovante</button>
        <button class="btn" data-act="prCopiar" data-id="${esc(p.id)}">Copiar link</button>
        <button class="btn" data-act="prEditar" data-id="${esc(p.id)}">Editar</button>
        ${!aberto(p) && pode('empresa') ? `<button class="btn" data-act="prReabrir" data-id="${esc(p.id)}">Reabrir</button>` : ''}</div>
      <h3>Documentos <span class="small" style="font-weight:400">(até 3 MB cada)</span></h3>
      ${A.length ? A.map(a => `<div class="total"><span>📎 ${esc(a.nome)} <span class="small">${tamTxt(a.tamanho)} · ${dataBR(a.em)}</span>${a.entregar ? ' <span class="tag g">o cliente baixa</span>' : ''}</span>
        <span style="white-space:nowrap"><button class="btn sm" data-act="prBaixar" data-id="${esc(a.id)}">Abrir</button> <button class="btn sm" data-act="prEntregar" data-id="${esc(a.id)}" title="Mostrar ou esconder este arquivo na página do cliente">${a.entregar ? 'Esconder do cliente' : 'Entregar ao cliente'}</button>${pode('empresa') ? ` <button class="btn sm bad" data-act="prRemArq" data-id="${esc(a.id)}">×</button>` : ''}</span></div>`).join('')
        : '<p class="small">Nenhum documento. Guarde aqui os documentos do cliente (RG, comprovantes) e o resultado final. Marque <b>Entregar ao cliente</b> para ele baixar pela página de acompanhamento.</p>'}
      <div class="actions" style="justify-content:flex-start"><label class="btn" style="cursor:pointer">+ Anexar documento<input type="file" id="prArquivo" multiple accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.txt,.zip" style="display:none"></label><span id="prUp" class="small"></span></div>
      <h3>Andamento</h3>
      ${H.map(h => `<div class="pr-hist"><i style="background:${ETAPA_COR[h.etapa] || '#8a93a6'}"></i><div><b>${esc(ETAPA_NOME[h.etapa] || h.etapa)}</b> <span class="small">${dataBR(h.em)} ${String(h.em || '').slice(11, 16)}${h.por ? ' · ' + esc(nomeVendedor(h.por)) : ''}</span>${h.obs ? `<div>${esc(h.obs)}</div>` : ''}</div></div>`).join('')}`);
  }
  const tamTxt = b => !b ? '' : b < 1024 * 1024 ? Math.max(1, Math.round(b / 1024)) + ' KB' : String(Math.round(b / 104857.6) / 10).replace('.', ',') + ' MB';

  function msgWhats(p){
    const nome = (p.cliente_nome || '').split(' ')[0], loja = (emp() || {}).fantasia || (emp() || {}).razao || 'escritório';
    const ult = (p.historico || []).slice(-1)[0] || {};
    const etapaTxt = p.etapa === 'recebido' ? `Recebemos o seu pedido de *${p.servico}*.` : `Seu protocolo de *${p.servico}* está agora em: *${ETAPA_NOME[p.etapa]}*.`;
    return `Olá ${nome}! Aqui é do(a) ${loja}. ${etapaTxt}${ult.obs && p.etapa !== 'recebido' ? '\n' + ult.obs : ''}${p.etapa === 'documentos' && !ult.obs ? '\nPrecisamos de documentos seus para continuar.' : ''}\n\nNº do protocolo: *${p.codigo}*\nAcompanhe on-line: ${linkAcomp(p)}`;
  }

  /* ---------------- Mudar etapa ---------------- */
  function formEtapa(id){
    const p = protocolos().find(x => x.id === id); if (!p) return;
    const prox = ETAPAS[Math.min(ETAPAS.findIndex(([k]) => k === p.etapa) + 1, ETAPAS.length - 1)][0];
    openModal(`${mhead('Mudar etapa · ' + esc(p.codigo))}
      <p><b>${esc(p.cliente_nome)}</b> · ${esc(p.servico)} · agora: ${tagEtapa(p)}</p>
      <div class="seg" id="prEtapas" style="flex-wrap:wrap;margin-bottom:10px">${[...ETAPAS, ['cancelado','Cancelado']].map(([k, l]) => `<button type="button" data-act="prEscEtapa" data-e="${k}" class="${k === prox ? 'on' : ''}">${l}</button>`).join('')}</div>
      <input type="hidden" id="prNovaEtapa" value="${prox}">
      ${fld('prObsEtapa', 'Observação para o cliente (opcional)', '', 'placeholder="ex.: falta enviar o comprovante de endereço"')}
      <p class="small">A etapa e a observação aparecem na página de acompanhamento do cliente. Depois de salvar, use <b>Avisar no WhatsApp</b> para mandar a novidade.</p>
      <div id="errM"></div>
      <div class="actions"><button class="btn pri" data-act="prSalvarEtapa" data-id="${esc(p.id)}">Salvar etapa</button></div>`);
  }
  async function salvarEtapa(id, etapa, obs){
    const p = protocolos().find(x => x.id === id); if (!p) return;
    if (!ETAPA_NOME[etapa]) return;
    if (etapa === p.etapa && !obs) return toast('Escolha outra etapa ou escreva uma observação.');
    if (etapa === 'cancelado' && !confirm('Cancelar este protocolo? O cliente verá "Cancelado" na página de acompanhamento.')) return;
    const agora = isoNow(), n = { ...p, etapa, historico:[...(p.historico || []), { etapa, obs:obs || '', em:agora, por:S.meuId || null }] };
    if (etapa === 'concluido') n.concluido_em = agora; else if (etapa !== 'cancelado') delete n.concluido_em;
    if (etapa === 'cancelado') n.cancelado_em = agora; else delete n.cancelado_em;
    let salvo; if (!await safe(async () => { salvo = await put('pr_protocolos', n); }, 'Etapa atualizada: ' + ETAPA_NOME[etapa] + '.')) return;
    verProtocolo(salvo.id, salvo);
    const tel = fone(salvo.telefone);
    if (tel) setTimeout(() => { const b = document.querySelector('#mbox a[href^="https://wa.me/"]'); if (b){ b.classList.add('pri'); b.textContent = 'Avisar o cliente no WhatsApp'; } }, 0);
  }

  /* ---------------- Documentos (anexos) ---------------- */
  // imagem grande é reduzida antes de enviar (foto de celular passa de 3 MB fácil)
  async function prepararArquivo(f){
    if (!/^image\/(jpeg|png|webp)$/.test(f.type) || f.size < 1.2 * 1024 * 1024) return f;
    try {
      const img = await createImageBitmap(f), k = Math.min(1, 2000 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82));
      return blob && blob.size < f.size ? new File([blob], f.name.replace(/\.\w+$/, '') + '.jpg', { type:'image/jpeg' }) : f;
    } catch(_){ return f; }
  }
  const b64 = f => new Promise((ok, erro) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = erro; r.readAsDataURL(f); });
  async function anexar(files){
    const p = protocolos().find(x => x.id === S.prAberto); if (!p || !files.length) return;
    const st = $('#prUp'), novos = [];
    for (const f0 of files){
      const f = await prepararArquivo(f0);
      if (f.size > 3 * 1024 * 1024){ toast(`"${f0.name}" passa de 3 MB. Diminua o arquivo e tente de novo.`); continue; }
      if (st) st.textContent = 'Enviando ' + f.name + '…';
      try {
        const r = await api('protocolo', { acao:'anexar', empresa_id:S.empId, protocolo_id:p.id, nome:f.name, tipo:f.type || 'application/octet-stream', conteudo:await b64(f) });
        novos.push({ id:uid(), nome:f.name, tipo:f.type || '', tamanho:f.size, caminho:r.caminho, em:isoNow(), por:S.meuId || null, entregar:false });
      } catch(err){ toast('Não foi possível enviar "' + f.name + '": ' + err.message); }
    }
    if (st) st.textContent = '';
    if (!novos.length) return;
    const atual = protocolos().find(x => x.id === p.id) || p;
    let salvo; if (await safe(async () => { salvo = await put('pr_protocolos', { ...atual, anexos:[...(atual.anexos || []), ...novos] }); }, novos.length > 1 ? novos.length + ' documentos anexados.' : 'Documento anexado.')) verProtocolo(salvo.id, salvo);
  }
  async function abrirArquivo(aid){
    const p = protocolos().find(x => x.id === S.prAberto), a = p && (p.anexos || []).find(x => x.id === aid); if (!a) return;
    const w = window.open('about:blank', '_blank');
    try { const r = await api('protocolo', { acao:'link', empresa_id:S.empId, caminho:a.caminho }); if (w) w.location = r.url; else location.href = r.url; }
    catch(err){ if (w) w.close(); toast(err.message); }
  }
  async function alternarEntrega(aid){
    const p = protocolos().find(x => x.id === S.prAberto); if (!p) return;
    const anexos = (p.anexos || []).map(a => a.id === aid ? { ...a, entregar:!a.entregar } : a), a = anexos.find(x => x.id === aid);
    let salvo; if (await safe(async () => { salvo = await put('pr_protocolos', { ...p, anexos }); }, a.entregar ? 'O cliente já pode baixar este documento na página de acompanhamento.' : 'Documento escondido do cliente.')) verProtocolo(salvo.id, salvo);
  }
  async function removerArquivo(aid){
    const p = protocolos().find(x => x.id === S.prAberto), a = p && (p.anexos || []).find(x => x.id === aid); if (!a) return;
    if (!confirm(`Excluir o documento "${a.nome}"?`)) return;
    try { await api('protocolo', { acao:'remover', empresa_id:S.empId, caminho:a.caminho }); } catch(err){ return toast(err.message); }
    let salvo; if (await safe(async () => { salvo = await put('pr_protocolos', { ...p, anexos:(p.anexos || []).filter(x => x.id !== aid) }); }, 'Documento excluído.')) verProtocolo(salvo.id, salvo);
  }

  /* ---------------- Comprovante impresso ---------------- */
  function comprovanteHtml(p, e){
    e = e || {};
    const end = [e.logradouro && (e.logradouro + (e.numero ? ', ' + e.numero : '')), e.bairro, e.municipio && (e.municipio + (e.uf ? '/' + e.uf : ''))].filter(Boolean).join(' · ');
    const via = titulo => `<div class="via"><div class="top"><div><b class="emp">${esc(e.fantasia || e.razao || '')}</b><div>${esc(end)}</div><div>${[e.cnpj ? 'CNPJ ' + fmtDoc(e.cnpj) : e.cpf ? 'CPF ' + fmtDoc(e.cpf) : '', e.telefone ? 'Tel. ' + e.telefone : ''].filter(Boolean).join(' · ')}</div></div>
      <div class="cod"><small>${titulo}</small><b>${esc(p.codigo)}</b><small>${p.numero ? 'OS nº ' + p.numero + ' · ' : ''}${dataBR(p.criado_em)} ${String(p.criado_em || '').slice(11, 16)}</small></div></div>
      <table><tr><td><small>Cliente</small>${esc(p.cliente_nome)}</td><td><small>CPF/CNPJ</small>${p.cpf ? fmtDoc(p.cpf) : '—'}</td><td><small>Telefone</small>${esc(p.telefone || '—')}</td></tr>
        <tr><td colspan="2"><small>Serviço</small><b>${esc(p.servico)}</b></td><td><small>Prazo previsto</small>${p.prazo ? dataBR(p.prazo) : 'a definir'}</td></tr>
        ${p.descricao ? `<tr><td colspan="3"><small>Pedido</small>${esc(p.descricao)}</td></tr>` : ''}</table>
      <div class="acomp"><div>${qrSvg(linkAcomp(p), 96)}</div><div><b>Acompanhe o seu pedido on-line</b><br>Aponte a câmera do celular para o QR Code ou acesse<br><u>${esc(location.origin.replace(/^https?:\/\//, ''))}/acompanhar</u> e digite o nº do protocolo <b>${esc(p.codigo)}</b>.</div></div>
      <div class="ass"><span>Assinatura do cliente</span><span>${esc(e.fantasia || e.razao || 'Escritório')}</span></div></div>`;
    return via('Protocolo · via do cliente') + '<div class="corte">✂ - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - -</div>' + via('Protocolo · via do escritório');
  }
  const COMPROVANTE_CSS = `@page{size:A4;margin:12mm}body{font:12px/1.4 Arial,Helvetica,sans-serif;color:#111;margin:0}.via{border:1.5px solid #222;border-radius:8px;padding:12px 14px}
    .top{display:flex;justify-content:space-between;gap:12px;border-bottom:1px solid #999;padding-bottom:8px;margin-bottom:8px}.emp{font-size:15px}.cod{text-align:right}.cod b{display:block;font-size:22px;letter-spacing:1px}.cod small{display:block;color:#444}
    table{width:100%;border-collapse:collapse}td{border:1px solid #bbb;padding:5px 7px;vertical-align:top}td small{display:block;font-size:9px;color:#555;text-transform:uppercase}
    .acomp{display:flex;align-items:center;gap:12px;margin-top:8px;padding:6px 8px;background:#f3f5f9;border-radius:6px}.acomp svg{margin:0!important}
    .ass{display:flex;justify-content:space-between;gap:30px;margin-top:26px}.ass span{flex:1;border-top:1px solid #333;text-align:center;padding-top:3px;font-size:10px}
    .corte{text-align:center;color:#888;margin:12px 0;letter-spacing:1px;font-size:10px}`;
  function imprimir(p){
    const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.appendChild(f);
    const d = f.contentDocument; d.open(); d.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Protocolo ${esc(p.codigo)}</title><style>${COMPROVANTE_CSS}</style></head><body>${comprovanteHtml(p, emp())}</body></html>`); d.close();
    setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch(_){ toast('Não foi possível abrir a impressão.'); } setTimeout(() => f.remove(), 60000); }, 250);
  }

  /* ---------------- Início ---------------- */
  function inicioHtml(){
    estilo();
    const L = protocolos(), A = L.filter(aberto), hoje = hojeISO(), mes = hoje.slice(0, 7);
    const atras = A.filter(p => (prazoSit(p) || {}).k === 'atrasado'), venc = A.filter(p => (prazoSit(p) || {}).k === 'vencendo'), docs = A.filter(p => p.etapa === 'documentos');
    const concl = L.filter(p => p.etapa === 'concluido' && (p.concluido_em || '').slice(0, 7) === mes), novosHoje = L.filter(p => (p.criado_em || '').slice(0, 10) === hoje);
    const urg = [...atras, ...venc].sort((a, b) => String(a.prazo).localeCompare(String(b.prazo)));
    return `<div class="card"><div class="row" style="align-items:center"><h3 style="margin:0;flex:1">Protocolos</h3><button class="btn pri sm" data-act="prNovo" style="flex:0 0 auto">+ Novo protocolo</button></div>
      <div class="pr-stats">
        <div data-act="prFiltro" data-f="abertos" data-ir="1"><b>${A.length}</b><span>em aberto</span></div>
        <div data-act="prFiltro" data-f="atrasados" data-ir="1" class="${atras.length ? 'bad' : ''}"><b>${atras.length}</b><span>prazo vencido</span></div>
        <div data-act="prFiltro" data-f="documentos" data-ir="1" class="${docs.length ? 'warn' : ''}"><b>${docs.length}</b><span>aguardando documentos</span></div>
        <div data-act="prFiltro" data-f="concluidos" data-ir="1"><b>${concl.length}</b><span>concluídos no mês</span></div>
        <div><b>${novosHoje.length}</b><span>abertos hoje</span></div></div>
      ${urg.length ? `<h3 style="margin:12px 0 4px;font-size:14px">Prazos para olhar</h3>${urg.slice(0, 8).map(p => `<div class="fin-l nt-l ${(prazoSit(p) || {}).k === 'atrasado' ? 'vencido' : 'hoje'}" data-act="prVer" data-id="${esc(p.id)}"><div class="fin-v">${p.prazo.slice(8, 10)}/${p.prazo.slice(5, 7)}<small>prazo</small></div><div class="fin-d"><b>${esc(p.cliente_nome)} · ${esc(p.servico)}</b><span>${esc(p.codigo)} · ${prazoSit(p).txt}</span></div><div class="fin-r">${tagEtapa(p)}</div></div>`).join('')}` : ''}</div>`;
  }

  /* ---------------- Empresa → Serviços oferecidos ---------------- */
  function empresaHtml(){
    if (!pode('empresa')) return '';
    const SV = servicos();
    return `<div class="card"><h3 style="margin-top:0">Serviços oferecidos</h3>
      <p class="small">Cadastre os serviços que o escritório faz e o prazo normal de cada um. Ao abrir um protocolo, o serviço aparece na lista e o prazo previsto é preenchido sozinho.</p>
      ${SV.length ? `<div class="list">${SV.map(s => `<div class="it"><div class="grow"><div class="t">${esc(s.nome)}</div><div class="s">${num(s.prazo_dias) ? 'prazo normal: ' + num(s.prazo_dias) + ' dia(s)' : 'sem prazo padrão'}</div></div><button class="btn sm" data-act="prEditServ" data-id="${esc(s.id)}">Editar</button></div>`).join('')}</div>` : ''}
      <div class="actions"><button class="btn pri" data-act="prNovoServ">+ Novo serviço</button></div></div>`;
  }
  function formServico(s){
    s = s || {};
    openModal(`${mhead(s.id ? 'Editar serviço' : 'Novo serviço')}
      <div class="row">${fld('prsNome', 'Nome do serviço *', s.nome, 'placeholder="ex.: Regularizar CPF"')}${fld('prsPrazo', 'Prazo normal (dias)', s.prazo_dias || '', 'inputmode="numeric" placeholder="ex.: 15"')}</div>
      <div id="errM"></div>
      <div class="actions">${s.id ? `<button class="btn bad" data-act="prDelServ" data-id="${esc(s.id)}">Excluir</button>` : ''}<button class="btn pri" data-act="prSalvarServ" data-id="${esc(s.id || '')}">Salvar</button></div>`);
  }
  async function salvarServico(id){
    const s = { id:id || undefined, nome:val('prsNome'), prazo_dias:Math.max(0, Math.round(num(val('prsPrazo')))) };
    if (s.nome.length < 3) return $('#errM').innerHTML = '<div class="msg err">Informe o nome do serviço.</div>';
    if (servicos().some(x => x.id !== id && (x.nome || '').toLowerCase() === s.nome.toLowerCase())) return $('#errM').innerHTML = '<div class="msg err">Este serviço já está cadastrado.</div>';
    if (await safe(() => put('pr_servicos', s), 'Serviço salvo.')) closeModal();
  }

  /* ---------------- Relatórios ---------------- */
  function vRelProtocolos(){
    if (!pode('relatorio')) return '<h2>Relatórios</h2><div class="card empty">Seu acesso não inclui relatórios.</div>';
    estilo();
    const per = S.prRelPer || 'mes', hoje = hojeISO();
    const ini = per === 'mes' ? hoje.slice(0, 8) + '01' : per === '30d' ? diaMais(hoje, -29) : per === '90d' ? diaMais(hoje, -89) : hoje.slice(0, 4) + '-01-01';
    const noPer = d => d && d.slice(0, 10) >= ini && d.slice(0, 10) <= hoje;
    const L = protocolos(), A = L.filter(aberto), novos = L.filter(p => noPer(p.criado_em)), concl = L.filter(p => p.etapa === 'concluido' && noPer(p.concluido_em));
    const tempos = concl.map(p => dias(p.criado_em.slice(0, 10), p.concluido_em.slice(0, 10)));
    const media = tempos.length ? Math.round(tempos.reduce((a, b) => a + b, 0) / tempos.length * 10) / 10 : null;
    const noPrazo = concl.filter(p => p.prazo && p.concluido_em.slice(0, 10) <= p.prazo).length, comPrazo = concl.filter(p => p.prazo).length;
    const porEtapa = [...ETAPAS.slice(0, 4)].map(([k, l]) => ({ rot:l, v:A.filter(p => p.etapa === k).length, cor:ETAPA_COR[k] }));
    const porServ = {}; novos.forEach(p => { porServ[p.servico] = (porServ[p.servico] || 0) + 1; });
    const tServ = {}; concl.forEach(p => { const t = dias(p.criado_em.slice(0, 10), p.concluido_em.slice(0, 10)); (tServ[p.servico] = tServ[p.servico] || []).push(t); });
    const meses = dUltMeses(m => L.filter(p => (p.criado_em || '').slice(0, 7) === m).length);
    const atras = A.filter(p => (prazoSit(p) || {}).k === 'atrasado').sort((a, b) => String(a.prazo).localeCompare(String(b.prazo)));
    const parados = A.filter(p => { const u = (p.historico || []).slice(-1)[0]; return u && dias(String(u.em).slice(0, 10), hoje) >= 10; });
    const n = v => v + ' protocolo' + (v === 1 ? '' : 's');
    return `<h2>Relatórios dos protocolos</h2>
    <div class="seg" style="margin:0 0 12px">${[['mes','Este mês'],['30d','30 dias'],['90d','90 dias'],['ano','Este ano']].map(([k, l]) => `<button data-act="prRelPer" data-p="${k}" class="${per === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="dsh-kpis">${dKpi('Abertos no período', novos.length, 'novos protocolos', '#257de0')}${dKpi('Concluídos no período', concl.length, comPrazo ? `${Math.round(noPrazo / comPrazo * 100)}% dentro do prazo` : '', '#13804a')}${dKpi('Tempo médio', media === null ? '—' : String(media).replace('.', ',') + ' dias', 'da abertura à conclusão', '#6a4ce2')}${dKpi('Em aberto agora', A.length, `${atras.length} com prazo vencido`, atras.length ? '#c2362f' : '#0A1630', atras.length ? 'var(--bad)' : '')}</div>
    <div class="pr-grid"><div class="card"><h3 style="margin-top:0">Em aberto por etapa</h3>${A.length ? dStack(porEtapa) + dBarrasH(porEtapa, n) : dVazio('Nenhum protocolo em aberto.')}</div>
      <div class="card"><h3 style="margin-top:0">Protocolos abertos por mês</h3>${dBarrasV(meses, v => String(v))}</div></div>
    <div class="pr-grid"><div class="card"><h3 style="margin-top:0">Serviços mais pedidos</h3><p class="small">Protocolos abertos no período</p>${Object.keys(porServ).length ? dBarrasH(Object.entries(porServ).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => ({ rot:k, v })), n) : dVazio('Nenhum protocolo no período.')}</div>
      <div class="card"><h3 style="margin-top:0">Tempo médio por serviço</h3><p class="small">Dias da abertura até concluir (concluídos no período)</p>${Object.keys(tServ).length ? dBarrasH(Object.entries(tServ).map(([k, v]) => ({ rot:k, v:Math.round(v.reduce((a, b) => a + b, 0) / v.length * 10) / 10 })).sort((a, b) => b.v - a.v).slice(0, 10), v => String(v).replace('.', ',') + ' dias') : dVazio('Nenhum protocolo concluído no período.')}</div></div>
    <div class="pr-grid"><div class="card"><h3 style="margin-top:0">Prazo vencido</h3>${atras.length ? atras.slice(0, 15).map(p => linhaRel(p, prazoSit(p).txt)).join('') : dVazio('Nenhum prazo vencido. 👏')}</div>
      <div class="card"><h3 style="margin-top:0">Parados há 10 dias ou mais</h3><p class="small">Sem mudança de etapa: vale dar uma olhada ou avisar o cliente</p>${parados.length ? parados.slice(0, 15).map(p => linhaRel(p, 'última mudança ' + dataBR((p.historico || []).slice(-1)[0].em))).join('') : dVazio('Tudo andando.')}</div></div>`;
  }
  const linhaRel = (p, sub) => `<div class="fin-l nt-l" data-act="prVer" data-id="${esc(p.id)}"><div class="fin-d"><b>${esc(p.cliente_nome)} · ${esc(p.servico)}</b><span>${esc(p.codigo)} · ${esc(sub)}</span></div><div class="fin-r">${tagEtapa(p)}</div></div>`;

  // CSS próprio (uma vez)
  function estilo(){
    if (typeof document === 'undefined' || document.getElementById('prEstilo')) return;
    const s = document.createElement('style'); s.id = 'prEstilo';
    s.textContent = `.pr-cab{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;background:#0A1630;color:#fff;border-radius:14px;padding:12px 14px;margin-bottom:6px}
      .pr-cab small{display:block;opacity:.7;font-size:11px}.pr-cab b{font-family:'Space Grotesk',Inter,sans-serif;font-size:24px;letter-spacing:1px;color:#C6F432}
      .pr-trilha{display:flex;gap:4px;margin:10px 0 12px}.pr-trilha>div{flex:1;text-align:center;font-size:11px;color:#8a93a6;position:relative}
      .pr-trilha>div i{display:flex;align-items:center;justify-content:center;width:26px;height:26px;margin:0 auto 4px;border-radius:50%;background:#eef1f6;font-style:normal;font-weight:700;color:#8a93a6}
      .pr-trilha>div.ok i{background:#13804a;color:#fff}.pr-trilha>div.on i{background:#0A1630;color:#C6F432;box-shadow:0 0 0 4px #C6F43266}.pr-trilha>div.on{color:#0A1630;font-weight:700}.pr-trilha>div.ok{color:#13804a}
      .pr-hist{display:flex;gap:10px;padding:7px 0;border-bottom:1px solid #eef1f6}.pr-hist>i{flex:0 0 10px;height:10px;border-radius:50%;margin-top:5px}
      .pr-stats{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-top:10px}.pr-stats>div{background:#f4f6fa;border-radius:12px;padding:10px;cursor:pointer;min-width:0}
      .pr-stats b{display:block;font-family:'Space Grotesk',Inter,sans-serif;font-size:24px}.pr-stats span{font-size:12px;color:#5a6478}.pr-stats .bad b{color:var(--bad,#c2362f)}.pr-stats .warn b{color:#b07800}
      .pr-acoes .btn{flex:0 0 auto;padding:9px 14px}
      .pr-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.pr-grid>.card{margin:0 0 12px;min-width:0}
      @media(max-width:760px){.pr-stats{grid-template-columns:repeat(2,1fr)}.pr-grid{grid-template-columns:1fr}.pr-trilha span{font-size:9px}.pr-cab b{font-size:19px}}`;
    document.head.appendChild(s);
  }

  // campos digitados
  if (typeof document !== 'undefined'){
    document.addEventListener('input', ev => {
      const t = ev.target; if (!modServ() || modServ().id !== 'protocolos') return;
      if (t.id === 'prBusca'){ S.prBusca = t.value; S.prLim = 30; render(); const c = $('#prBusca'); if (c){ c.focus(); c.setSelectionRange(c.value.length, c.value.length); } }
    });
    document.addEventListener('change', ev => {
      const t = ev.target; if (!modServ() || modServ().id !== 'protocolos') return;
      if (t.id === 'prServico') prazoDoServico();
      else if (t.id === 'prArquivo'){ const fs = [...(t.files || [])]; t.value = ''; anexar(fs); }
    });
  }

  async function acoes(a, t, id){
    switch (a){
      case 'prNovo': formProtocolo(); return true;
      case 'prEditar': formProtocolo({ ...protocolos().find(x => x.id === id) }); return true;
      case 'prSalvar': await salvarProtocolo(id, t); return true;
      case 'prVer': verProtocolo(id); return true;
      case 'prFiltro': S.prFiltro = t.dataset.f; S.prBusca = ''; S.prLim = 30; if (t.dataset.ir) S.tab = 'pr_protocolos'; render(); return true;
      case 'prMais': S.prLim = (S.prLim || 30) + 30; render(); return true;
      case 'prEtapa': formEtapa(id); return true;
      case 'prEscEtapa': $('#prNovaEtapa').value = t.dataset.e; document.querySelectorAll('#prEtapas button').forEach(b => b.classList.toggle('on', b === t)); return true;
      case 'prSalvarEtapa': await salvarEtapa(id, val('prNovaEtapa'), val('prObsEtapa')); return true;
      case 'prReabrir': if (confirm('Reabrir este protocolo? Ele volta para "Em andamento".')) await salvarEtapa(id, 'andamento', 'Protocolo reaberto.'); return true;
      case 'prImprimir': { const p = protocolos().find(x => x.id === id); if (p) imprimir(p); return true; }
      case 'prCopiar': { const p = protocolos().find(x => x.id === id); if (!p) return true;
        const txt = `Protocolo ${p.codigo} — acompanhe em ${linkAcomp(p)}`;
        try { await navigator.clipboard.writeText(txt); toast('Link copiado. Cole no WhatsApp ou e-mail do cliente.'); } catch(_){ prompt('Copie o link:', txt); } return true; }
      case 'prBaixar': await abrirArquivo(id); return true;
      case 'prEntregar': await alternarEntrega(id); return true;
      case 'prRemArq': await removerArquivo(id); return true;
      case 'prExcluir': {
        const p = protocolos().find(x => x.id === id); if (!p) return true;
        if (!confirm(`Excluir o protocolo ${p.codigo}? O cliente não conseguirá mais acompanhar. Prefira "Mudar etapa → Cancelado" para manter o histórico.`)) return true;
        for (const x of p.anexos || []) { try { await api('protocolo', { acao:'remover', empresa_id:S.empId, caminho:x.caminho }); } catch(_){} }
        if (await safe(() => del('pr_protocolos', id), 'Protocolo excluído.')) closeModal(); return true; }
      case 'prNovoServ': formServico(); return true;
      case 'prEditServ': formServico({ ...servicos().find(x => x.id === id) }); return true;
      case 'prSalvarServ': await salvarServico(id); return true;
      case 'prDelServ': if (confirm('Excluir este serviço da lista? Os protocolos já abertos não mudam.') && await safe(() => del('pr_servicos', id), 'Serviço excluído.')) closeModal(); return true;
      case 'prRelPer': S.prRelPer = t.dataset.p; render(); return true;
    }
    return false;
  }

  return {
    id:'protocolos', nome:'Protocolos',
    cols:['pr_protocolos', 'pr_servicos'],
    // [chave, rótulo, funcionário vê?]
    abas:[['pr_protocolos', 'Protocolos', true]],
    // escritório de serviços não vende produtos: fica Início, Protocolos, Financeiro, Relatórios e Empresa
    esconder:['nfe', 'clientes', 'venda', 'notas', 'compras', 'produtos', 'caixa'],
    views:{ pr_protocolos:vProtocolos, relatorios:vRelProtocolos },
    icones:{ pr_protocolos:'<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/><path d="M10 13h6M10 17h4"/>' },
    // funcionário abre protocolo, muda etapa e anexa; excluir protocolo/documento e serviços oferecidos: só gerente/dono
    perm:{ prNovo:'cliente', prEditar:'cliente', prSalvar:'cliente', prEtapa:'cliente', prSalvarEtapa:'cliente', prEntregar:'cliente',
      prExcluir:'empresa', prRemArq:'empresa', prReabrir:'empresa', prNovoServ:'empresa', prEditServ:'empresa', prSalvarServ:'empresa', prDelServ:'empresa', prRelPer:'relatorio' },
    acoes, inicioHtml, empresaHtml,
    _teste:{ novoCodigo, normCodigo, prazoSit, msgWhats, ETAPAS } // usado pelos testes automáticos
  };
});
