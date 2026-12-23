/* =====================================================================
   NotaOne — MÓDULO SERVIÇO › PROTOCOLOS DE SERVIÇOS (pedido do Lucas, 30/11/2026)
   Dois lados na mesma empresa (pedido do Lucas, 30/11/2026):
   - ADMINISTRADOR (dono/gerente) cria a DEMANDA de serviço (ex.: regularizar CPF),
     escolhe o EXECUTOR e acompanha todas as demandas;
   - EXECUTOR (funcionário, papel operador) vê só as demandas dele, PEGA a demanda
     (é aí que o nº do protocolo é gerado), muda as etapas e anexa os documentos.
   O administrador NÃO acompanha o andamento (pedido do Lucas, 30/11/2026): depois de criar,
   ele só vê se a demanda já foi pega e o nº do protocolo. Quem acompanha é o CLIENTE FINAL,
   pela página /acompanhar com o nº que o executor manda no WhatsApp ao pegar a demanda
   (empresa.protocolo_publico; ligado por padrão — só desliga se gravado false).
   Tudo o que é só deste módulo fica neste arquivo.
   Usa as funções do núcleo (index.html): S, put, del, esc, num, isoNow, diaMais,
   dataBR, fld, sel, openModal, closeModal, mhead, toast, safe, val, $, uid, dig,
   fmtDoc, pode, render, emp, api, qrSvg, nomeVendedor, dKpi, dBarrasH, dBarrasV,
   dVazio, dUltMeses, dStack, clone.
   Coleções próprias (empresas/<id>/...): pr_protocolos, pr_servicos.
   Arquivos (anexos) ficam no Storage do Supabase, bucket privado "protocolos",
   gravados e lidos só pelo servidor (api/protocolo.js).
   ===================================================================== */
(window.NOTAONE_MODULOS = window.NOTAONE_MODULOS || []).push(() => {
  const hojeISO = () => isoNow().slice(0, 10);
  const dias = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
  const fone = t => { const d = dig(t); return d.length >= 10 ? (d.startsWith('55') ? d : '55' + d) : ''; };
  // etapas fixas (escolha do Lucas). "Nova demanda" = criada pelo administrador, ainda sem executor ter pegado (sem protocolo).
  const ETAPAS = [['recebido','Recebido'],['analise','Em análise'],['documentos','Aguardando documentos'],['andamento','Em andamento'],['concluido','Concluído']];
  const ETAPA_NOME = { nova:'Nova demanda', ...Object.fromEntries(ETAPAS), cancelado:'Cancelado' };
  const ETAPA_COR = { nova:'#c2362f', recebido:'#257de0', analise:'#6a4ce2', documentos:'#f2a600', andamento:'#0ea5a4', concluido:'#13804a', cancelado:'#8a93a6' };
  const aberto = p => !['concluido', 'cancelado'].includes(p.etapa);
  const todas = () => S.pr_protocolos || [];
  const servicos = () => (S.pr_servicos || []).slice().sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));

  /* ---------- quem é quem ---------- */
  const souExecutor = () => S.papel === 'operador';       // funcionário = executor
  const souAdmin = () => !souExecutor() && pode('empresa'); // dono/gerente = administrador
  const eu = () => S.meuId || null;
  // executores: os funcionários da empresa (Empresa → Funcionários) e o próprio administrador
  const executores = () => ((emp() || {}).funcionarios || []).map(f => ({ id:f.user_id, nome:f.nome || 'Executor' }));
  const nomeExec = id => !id ? 'A definir' : id === eu() && !souExecutor() ? 'Eu (administrador)' : (executores().find(x => x.id === id) || {}).nome || 'Administrador';
  // a demanda é "minha" (executor): mandada para mim, ou nova sem executor definido (qualquer um pode pegar)
  // demanda que eu (executor) peguei — mesmo que depois tenha ido para outra pessoa (pedido do Lucas, 03/12/2026)
  const pegueiEu = p => (p.executor_id === eu() && p.etapa !== 'nova') || (p.historico || []).some(h => h && h.etapa === 'recebido' && h.por === eu());
  const minha = p => p.executor_id === eu() || (!p.executor_id && p.etapa === 'nova') || (souExecutor() && pegueiEu(p));
  // o que cada um vê: administrador vê tudo; executor só as dele
  const protocolos = () => souExecutor() ? todas().filter(minha) : todas();
  // só quem executa trabalha na demanda (o administrador também, quando escolhe "Eu mesmo")
  const possoTrabalhar = p => p.executor_id === eu();
  // visão do administrador numa demanda de outra pessoa já pega: só o nº do protocolo, sem etapas, histórico nem documentos
  const restrita = p => !souExecutor() && p.executor_id !== eu() && p.etapa !== 'nova';
  const publico = () => (emp() || {}).protocolo_publico !== false;
  const tagVis = p => p.etapa === 'nova' && !souExecutor() ? '<span class="tag w">Aguardando executor</span>' : restrita(p) ? (p.codigo ? '<span class="tag g">Protocolo gerado</span>' : tagEtapa(p)) : tagEtapa(p);

  // nº do protocolo: ano + 6 letras/números sorteados (sem 0/O/1/I/L para não confundir ao digitar).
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

  // linha de etapas
  function trilha(p){
    if (p.etapa === 'cancelado') return '<div class="msg err" style="margin:8px 0">Demanda cancelada.</div>';
    if (p.etapa === 'nova') return `<div class="msg warn" style="margin:8px 0">${p.executor_id ? `Aguardando <b>${esc(nomeExec(p.executor_id))}</b> pegar a demanda.` : 'Aguardando um executor pegar a demanda.'} O nº do protocolo é gerado quando o executor pega.</div>`;
    const i = ETAPAS.findIndex(([k]) => k === p.etapa);
    return `<div class="pr-trilha">${ETAPAS.map(([k, l], j) => `<div class="${j < i ? 'ok' : j === i ? 'on' : ''}"><i>${j < i ? '✓' : j + 1}</i><span>${l}</span></div>`).join('')}</div>`;
  }

  // executor: avisa quando chega demanda nova para ele
  function avisarNovas(){
    if (!souExecutor()) return;
    const novas = todas().filter(p => p.etapa === 'nova' && minha(p)).map(p => p.id), vistos = S.prVistos;
    S.prVistos = new Set(novas);
    if (!vistos) return; // primeira vez: só guarda
    const chegaram = novas.filter(id => !vistos.has(id));
    if (chegaram.length) toast(chegaram.length === 1 ? '📥 Chegou uma demanda nova para você.' : `📥 Chegaram ${chegaram.length} demandas novas para você.`);
  }

  /* ---------------- Lista ---------------- */
  function vProtocolos(){
    estilo(); avisarNovas();
    const ex = souExecutor(), q = (S.prBusca || '').trim().toLowerCase(), L = protocolos(), fe = ex ? '' : (S.prExec || '');
    const filtros = ex
      ? [['pegar','Para pegar', p => p.etapa === 'nova' && (!p.executor_id || p.executor_id === eu())], ['minhas','Em andamento', p => aberto(p) && p.etapa !== 'nova' && p.executor_id === eu()],
         ['atrasados','Prazo vencido', p => p.executor_id === eu() && (prazoSit(p) || {}).k === 'atrasado'],
         ['concluidos','Concluídas', p => p.etapa === 'concluido' && pegueiEu(p)], ['peguei','Todas que peguei', pegueiEu], ['todos','Todas', () => true]]
      : [['aguardando','Aguardando executor', p => p.etapa === 'nova'], ['gerados','Protocolo gerado', p => !!p.codigo && p.executor_id !== eu()],
         ...(L.some(p => p.executor_id === eu() && p.etapa !== 'nova') ? [['eu','Executo eu', p => p.executor_id === eu() && p.etapa !== 'nova']] : []), ['todos','Todas', () => true]];
    const f = filtros.some(x => x[0] === S.prFiltro) ? S.prFiltro : (ex && L.some(p => p.etapa === 'nova') ? 'pegar' : ex ? 'minhas' : L.some(p => p.etapa === 'nova') ? 'aguardando' : 'gerados');
    const fil = filtros.find(x => x[0] === f)[2];
    const base = L.filter(p => !fe || (fe === '-' ? !p.executor_id : p.executor_id === fe));
    const lista = base.filter(p => q ? true : fil(p))
      .filter(p => !q || [p.codigo, p.cliente_nome, p.servico, p.cpf, p.telefone, String(p.numero || '')].some(x => String(x || '').toLowerCase().includes(q)) || (dig(q) && (dig(p.cpf).includes(dig(q)) || dig(p.telefone).includes(dig(q)))))
      .sort((a, b) => (a.etapa === 'nova') - (b.etapa === 'nova') ? (b.etapa === 'nova') - (a.etapa === 'nova') : String(b.pego_em || b.criado_em || '').localeCompare(String(a.pego_em || a.criado_em || '')));
    const lim = S.prLim || 30, EX = executores();
    const RM = pode('financeiro') ? Object.fromEntries(titulosFin().map(t => [t.ref, t])) : {};
    const sub = p => restrita(p) ? `Protocolo <b>${esc(p.codigo || '')}</b> · ${esc(nomeExec(p.executor_id))}${p.pego_em ? ' · pegou em ' + dataBR(p.pego_em) + ' ' + String(p.pego_em).slice(11, 16) : ''}`
      : p.etapa === 'nova' ? `sem protocolo ainda${!ex ? ' · ' + esc(nomeExec(p.executor_id)) : ''}${p.prazo ? ' · prazo ' + dataBR(p.prazo) : ''}`
      : (() => { const ps = prazoSit(p); return `Protocolo <b>${esc(p.codigo)}</b>${ps ? ' · ' + ps.txt : p.concluido_em ? ' · concluída em ' + dataBR(p.concluido_em) : ''}${(p.anexos || []).length ? ` · 📎 ${(p.anexos || []).length}` : ''}`; })();
    const cls = p => { if (p.etapa === 'nova') return 'hoje'; if (restrita(p)) return ''; const ps = prazoSit(p); return ps && ps.k === 'atrasado' ? 'vencido' : ps && ps.k === 'vencendo' ? 'hoje' : ''; };
    return `<div class="row" style="align-items:center"><h2 style="flex:1">${ex ? 'Minhas demandas' : 'Demandas'}</h2>${souAdmin() ? '<button class="btn pri" data-act="prNovo" style="flex:0 0 auto">+ Nova demanda</button>' : ''}</div>
    ${!ex && !EX.length ? '<div class="msg info">Para mandar demandas para outra pessoa, cadastre os executores em <b>Empresa → Executores</b>. Cada executor entra com o próprio nome e senha e vê só as demandas dele.</div>' : ''}
    ${!ex ? '<p class="small" style="margin:-4px 0 10px">Depois que o executor pega a demanda, o protocolo é gerado e quem acompanha o andamento é o cliente, pelo nº do protocolo.</p>' : ''}
    <div class="card"><div class="row" style="margin:0"><input id="prBusca" placeholder="Buscar por nº do protocolo, cliente, CPF, telefone ou serviço…" value="${esc(S.prBusca || '')}" autocomplete="off" style="flex:3">
      ${!ex && EX.length ? `<select id="prExec" style="flex:1;min-width:160px"><option value="">Todos os executores</option>${EX.map(x => `<option value="${esc(x.id)}" ${fe === x.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}<option value="${esc(eu() || '')}" ${fe && fe === eu() ? 'selected' : ''}>Eu (administrador)</option><option value="-" ${fe === '-' ? 'selected' : ''}>Sem executor</option></select>` : ''}</div>
      ${q ? '<p class="small" style="margin:6px 0 0">Buscando em todas as demandas.</p>' : `<div class="seg" style="margin-top:8px;flex-wrap:wrap">${filtros.map(([k, l, fn]) => `<button data-act="prFiltro" data-f="${k}" class="${f === k ? 'on' : ''}">${l} (${base.filter(fn).length})</button>`).join('')}</div>`}</div>
    <div class="card">${lista.length ? `<div class="fin-lista">${lista.slice(0, lim).map(p => `
      <div class="fin-l nt-l ${cls(p)}" data-act="prVer" data-id="${esc(p.id)}">
        <div class="fin-v">${(p.criado_em || '').slice(8, 10)}/${(p.criado_em || '').slice(5, 7)}<small>${p.numero ? 'OS ' + p.numero : ''}</small></div>
        <div class="fin-d"><b>${esc(p.cliente_nome)} · ${esc(p.servico)}</b><span>${sub(p)}</span></div>
        <div class="fin-r">${num(p.valor) ? `<b class="pr-val">${brl(p.valor)}${RM[p.id] ? (RM[p.id].pago_em ? ' <span class="tag g">recebido</span>' : ' <span class="tag w">a receber</span>') : ''}</b> ` : ''}${tagVis(p)}${ex && p.etapa === 'nova' ? ` <button class="btn sm pri" data-act="prPegar" data-id="${esc(p.id)}">Pegar</button>` : ''}</div></div>`).join('')}</div>
        ${lista.length > lim ? `<div class="actions"><button class="btn" data-act="prMais">Mostrar mais (${lista.length - lim})</button></div>` : ''}`
      : `<p class="empty">${ex ? (L.length ? 'Nenhuma demanda neste filtro.' : 'Nenhuma demanda para você ainda. Quando o administrador mandar, ela aparece aqui.') : base.length ? 'Nenhuma demanda neste filtro.' : 'Nenhuma demanda ainda. Toque em <b>+ Nova demanda</b>.'}</p>`}</div>`;
  }
  /* ---------------- Nova / editar demanda (administrador) ---------------- */
  function formProtocolo(p){
    const novo = !p; p = p || {};
    const SV = servicos(), EX = executores();
    const opExec = [['', 'A definir (qualquer executor pode pegar)'], ...EX.map(x => [x.id, x.nome]), [eu() || '', 'Eu mesmo (administrador)']];
    openModal(`${mhead(novo ? 'Nova demanda de serviço' : 'Editar demanda' + (p.codigo ? ' · ' + esc(p.codigo) : ''))}
      <div class="row">${fld('prNome', 'Nome do cliente *', p.cliente_nome)}${fld('prCpf', 'CPF ou CNPJ do cliente', p.cpf ? fmtDoc(p.cpf) : '', 'inputmode="numeric" autocomplete="off"')}</div>
      <div class="row">${fld('prFone', 'WhatsApp do cliente', p.telefone, 'inputmode="tel" placeholder="(86) 99999-9999"')}${fld('prEmail', 'E-mail (opcional)', p.email, 'type="email"')}</div>
      <div class="row"><div><label for="prServico">Serviço *</label><input id="prServico" list="prServLista" value="${esc(p.servico || '')}" placeholder="ex.: Regularizar CPF" autocomplete="off">
        <datalist id="prServLista">${[...new Set([...SV.map(s => s.nome), ...todas().map(x => x.servico)].filter(Boolean))].map(n => `<option value="${esc(n)}">`).join('')}</datalist></div>
        ${fld('prPrazo', 'Prazo previsto', p.prazo || '', 'type="date"')}</div>
      <div class="row">${sel('prExecSel', 'Executor responsável', p.executor_id || '', opExec)}${fld('prValor', 'Valor do serviço', num(p.valor) ? fmtRS(p.valor) : '', 'inputmode="decimal" data-rs placeholder="R$ 0,00"')}</div>
      ${fld('prDesc', 'O que precisa ser feito', p.descricao, 'placeholder="ex.: CPF suspenso por falta de declaração; regularizar junto à Receita"')}
      ${fld('prInterna', 'Anotação interna (opcional)', p.obs_interna)}
      ${!EX.length ? '<p class="small">Ainda não há executores. Cadastre em <b>Empresa → Executores</b>; enquanto isso, você mesmo pode executar.</p>' : ''}
      <div id="errM"></div>
      <div class="actions">${!novo ? `<button class="btn bad" data-act="prExcluir" data-id="${esc(p.id)}">Excluir</button>` : ''}<button class="btn pri" data-act="prSalvar" data-id="${esc(p.id || '')}">${novo ? 'Criar demanda' : 'Salvar'}</button></div>`);
  }
  function prazoDoServico(){
    const s = servicos().find(x => (x.nome || '').toLowerCase() === val('prServico').toLowerCase()), c = $('#prPrazo');
    if (s && num(s.prazo_dias) > 0 && c && !c.value) c.value = diaMais(hojeISO(), num(s.prazo_dias));
    const v = $('#prValor'); if (s && num(s.valor) > 0 && v && !num(v.value)) v.value = fmtRS(s.valor);
  }
  async function salvarProtocolo(id, t){
    const antigo = id ? todas().find(x => x.id === id) : null, agora = isoNow();
    const p = { ...(antigo || {}), cliente_nome:val('prNome'), cpf:dig(val('prCpf')), telefone:val('prFone'), email:val('prEmail'), servico:val('prServico'), prazo:val('prPrazo'), descricao:val('prDesc'), obs_interna:val('prInterna'), valor:r2(Math.max(0, num(val('prValor')))), executor_id:val('prExecSel') || null };
    const e = [];
    if (p.cliente_nome.length < 3) e.push('Informe o nome do cliente.');
    if (p.servico.length < 3) e.push('Informe o serviço (ex.: Regularizar CPF).');
    if (p.cpf && ![11, 14].includes(p.cpf.length)) e.push('CPF/CNPJ incompleto.');
    if (antigo && antigo.etapa !== 'nova' && !p.executor_id) e.push('Esta demanda já foi pegada: escolha um executor.');
    if (e.length) return $('#errM').innerHTML = `<div class="msg err">${e.join('<br>')}</div>`;
    p.executor_nome = p.executor_id ? nomeExec(p.executor_id).replace('Eu (administrador)', 'Administrador') : '';
    if (!antigo){
      Object.assign(p, { numero:todas().reduce((m, x) => Math.max(m, num(x.numero)), 0) + 1, etapa:'nova', criado_em:agora, criado_por:eu(), anexos:[],
        historico:[{ etapa:'nova', obs:p.executor_id ? 'Demanda criada e enviada para ' + p.executor_nome + '.' : 'Demanda criada.', em:agora, por:eu() }] });
    } else if ((antigo.executor_id || null) !== p.executor_id){
      p.historico = [...(p.historico || []), { etapa:p.etapa, obs:p.executor_id ? 'Demanda encaminhada para ' + p.executor_nome + '.' : 'Executor retirado: qualquer executor pode pegar.', em:agora, por:eu() }];
    }
    t.disabled = true;
    let salvo; if (!await safe(async () => { salvo = await put('pr_protocolos', p); }, antigo ? 'Demanda salva.' : 'Demanda criada' + (p.executor_id ? ' e enviada para ' + p.executor_nome : '') + '.')){ t.disabled = false; return; }
    verProtocolo(salvo.id, salvo);
  }

  /* ---------------- Pegar a demanda (executor) → gera o protocolo ---------------- */
  async function pegar(id){
    const p = todas().find(x => x.id === id); if (!p || p.etapa !== 'nova') return;
    if (p.executor_id && p.executor_id !== eu() && !souAdmin()) return toast('Esta demanda é de outro executor.');
    const agora = isoNow(), quem = p.executor_id || eu(), nome = nomeExec(quem).replace('Eu (administrador)', 'Administrador');
    const n = { ...p, executor_id:quem, executor_nome:nome, etapa:'recebido', pego_em:agora,
      historico:[...(p.historico || []), { etapa:'recebido', obs:`Demanda recebida por ${nome}. Protocolo gerado.`, em:agora, por:eu() }] };
    // o nº do protocolo é único no NotaOne inteiro (índice no banco): se por acaso repetir, sorteia outro
    for (let tent = 0; tent < 4; tent++){
      n.codigo = novoCodigo();
      try { const salvo = await put('pr_protocolos', n); toast('Protocolo ' + salvo.codigo + ' gerado. A demanda agora é sua.'); verProtocolo(salvo.id, salvo, true); return; }
      catch(err){ if (!/duplicate|unique|docs_protocolo_codigo/i.test(err.message || '')) return toast(err.message || 'Não foi possível pegar a demanda.'); }
    }
    toast('Não foi possível gerar o número. Tente de novo.');
  }

  /* ---------------- Ver demanda ---------------- */
  function verProtocolo(id, pNovo, recemPego){
    estilo();
    const p = pNovo || todas().find(x => x.id === id); if (!p) return; // recém-salvo: usa o que acabou de gravar
    S.prAberto = p.id;
    if (restrita(p)) return openModal(`${mhead('Demanda OS ' + (p.numero || ''))}
      <div class="pr-cab"><div><small>Nº do protocolo</small><b>${esc(p.codigo || '—')}</b></div><div style="text-align:right"><span class="tag g">Protocolo gerado</span><div class="small" style="color:#B8C2D9;margin-top:4px">Executor: <b style="color:#fff">${esc(nomeExec(p.executor_id))}</b></div></div></div>
      <p><b>${esc(p.cliente_nome)}</b>${p.cpf ? ' · ' + fmtDoc(p.cpf) : ''}${p.telefone ? ' · ' + esc(p.telefone) : ''}<br><span class="small">${esc(p.servico)}${num(p.valor) ? ' · valor <b>' + brl(p.valor) + '</b>' : ''}${p.numero ? ' · OS nº ' + p.numero : ''} · criada em ${dataBR(p.criado_em)}${p.pego_em ? ` · pega por ${esc(nomeExec(p.executor_id))} em ${dataBR(p.pego_em)} às ${String(p.pego_em).slice(11, 16)}` : ''}</span></p>
      ${p.descricao ? `<div class="msg info">${esc(p.descricao)}</div>` : ''}
      ${quadroReceber(p)}
      <div class="msg ok">A demanda já está com o executor e o protocolo foi gerado. O andamento é acompanhado pelo cliente, com o nº do protocolo${publico() ? ' na página de acompanhamento' : ''}.</div>`);
    const ps = prazoSit(p), tel = fone(p.telefone), H = (p.historico || []).slice().reverse(), A = p.anexos || [], trab = possoTrabalhar(p), ex = souExecutor();
    const podePegar = p.etapa === 'nova' && (!p.executor_id || p.executor_id === eu());
    openModal(`${mhead(p.codigo ? 'Protocolo ' + esc(p.codigo) : 'Demanda OS ' + (p.numero || ''))}
      ${recemPego ? `<div class="msg ok"><b>Protocolo gerado!</b> Agora mande o nº ao cliente${tel ? ' pelo botão do WhatsApp abaixo' : ''}${publico() ? ': com ele o cliente acompanha cada etapa on-line' : ''}. Depois é só mudar a etapa conforme o serviço anda.</div>` : ''}
      ${recemPego && !tel && publico() ? '<div class="msg warn">Esta demanda está sem WhatsApp do cliente: use <b>Copiar link do cliente</b> ou <b>Imprimir comprovante</b> para entregar o nº.</div>' : ''}
      <div class="pr-cab"><div><small>${p.codigo ? 'Nº do protocolo' : 'Protocolo'}</small><b>${p.codigo ? esc(p.codigo) : 'ainda não gerado'}</b></div><div style="text-align:right">${tagEtapa(p)}${ps ? `<div><span class="tag ${ps.cls}">${ps.txt}</span></div>` : ''}<div class="small" style="color:#B8C2D9;margin-top:4px">Executor: <b style="color:#fff">${esc(nomeExec(p.executor_id))}</b></div></div></div>
      ${trilha(p)}
      <p><b>${esc(p.cliente_nome)}</b>${p.cpf ? ' · ' + fmtDoc(p.cpf) : ''}${p.telefone ? ' · ' + esc(p.telefone) : ''}<br><span class="small">${esc(p.servico)}${num(p.valor) ? ' · valor <b>' + brl(p.valor) + '</b>' : ''}${p.numero ? ' · OS nº ' + p.numero : ''} · criada em ${dataBR(p.criado_em)}${p.prazo ? ' · prazo previsto ' + dataBR(p.prazo) : ''}</span></p>
      ${p.descricao ? `<div class="msg info">${esc(p.descricao)}</div>` : ''}
      ${p.obs_interna ? `<p class="small">🔒 <b>Anotação interna:</b> ${esc(p.obs_interna)}</p>` : ''}
      ${quadroReceber(p)}
      <div class="actions pr-acoes" style="justify-content:flex-start;flex-wrap:wrap">
        ${podePegar ? `<button class="btn pri" data-act="prPegar" data-id="${esc(p.id)}">${ex ? 'Pegar demanda e gerar protocolo' : 'Executar eu mesmo (gerar protocolo)'}</button>` : ''}
        ${aberto(p) && p.etapa !== 'nova' && trab ? `<button class="btn pri" data-act="prEtapa" data-id="${esc(p.id)}">Mudar etapa</button>` : ''}
        ${tel && p.codigo && trab ? `<a class="btn${recemPego ? ' pri' : ''}" target="_blank" rel="noopener" href="https://wa.me/${tel}?text=${encodeURIComponent(msgWhats(p))}">${recemPego ? 'Mandar o nº ao cliente no WhatsApp' : 'Avisar o cliente no WhatsApp'}</a>` : ''}
        ${p.codigo ? `<button class="btn" data-act="prImprimir" data-id="${esc(p.id)}">Imprimir comprovante</button>` : ''}
        ${p.codigo && publico() ? `<button class="btn" data-act="prCopiar" data-id="${esc(p.id)}">Copiar link do cliente</button>` : ''}
        ${souAdmin() && (p.etapa === 'nova' || trab) ? `<button class="btn" data-act="prEditar" data-id="${esc(p.id)}">${p.etapa === 'nova' ? 'Editar / encaminhar' : 'Editar'}</button>` : ''}
        ${souAdmin() && p.etapa === 'nova' ? `<button class="btn bad" data-act="prCancelarNova" data-id="${esc(p.id)}">Cancelar demanda</button>` : ''}
        ${!aberto(p) && trab ? `<button class="btn" data-act="prReabrir" data-id="${esc(p.id)}">Reabrir</button>` : ''}</div>
      ${p.etapa === 'nova' ? '' : `<h3>Documentos <span class="small" style="font-weight:400">(até 3 MB cada)</span></h3>
      ${A.length ? A.map(a => `<div class="total"><span>📎 ${esc(a.nome)} <span class="small">${tamTxt(a.tamanho)} · ${dataBR(a.em)}</span>${a.entregar && publico() ? ' <span class="tag g">o cliente baixa</span>' : ''}</span>
        <span style="white-space:nowrap"><button class="btn sm" data-act="prBaixar" data-id="${esc(a.id)}">Abrir</button>${publico() && trab ? ` <button class="btn sm" data-act="prEntregar" data-id="${esc(a.id)}" title="Mostrar ou esconder este arquivo na página do cliente">${a.entregar ? 'Esconder do cliente' : 'Entregar ao cliente'}</button>` : ''}${trab ? ` <button class="btn sm bad" data-act="prRemArq" data-id="${esc(a.id)}">×</button>` : ''}</span></div>`).join('')
        : `<p class="small">Nenhum documento. Guarde aqui os documentos do cliente (RG, comprovantes) e o resultado final${publico() ? '. Marque <b>Entregar ao cliente</b> para ele baixar pela página de acompanhamento' : ''}.</p>`}
      ${trab ? `<div class="actions" style="justify-content:flex-start"><label class="btn" style="cursor:pointer">+ Anexar documento<input type="file" id="prArquivo" multiple accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.txt,.zip" style="display:none"></label><span id="prUp" class="small"></span></div>` : ''}`}
      <h3>Andamento</h3>
      ${H.map(h => `<div class="pr-hist"><i style="background:${ETAPA_COR[h.etapa] || '#8a93a6'}"></i><div><b>${esc(ETAPA_NOME[h.etapa] || h.etapa)}</b> <span class="small">${dataBR(h.em)} ${String(h.em || '').slice(11, 16)}${h.por ? ' · ' + esc(nomeExec(h.por).replace('Eu (administrador)', 'Administrador')) : ''}</span>${h.obs ? `<div>${esc(h.obs)}</div>` : ''}</div></div>`).join('')}`);
  }
  const tamTxt = b => !b ? '' : b < 1024 * 1024 ? Math.max(1, Math.round(b / 1024)) + ' KB' : String(Math.round(b / 104857.6) / 10).replace('.', ',') + ' MB';

  function msgWhats(p){
    const nome = (p.cliente_nome || '').split(' ')[0], loja = (emp() || {}).fantasia || (emp() || {}).razao || 'escritório';
    const ult = (p.historico || []).slice(-1)[0] || {};
    const etapaTxt = p.etapa === 'recebido' ? `Recebemos o seu pedido de *${p.servico}*.` : `Seu pedido de *${p.servico}* está agora em: *${ETAPA_NOME[p.etapa]}*.`;
    const obs = ult.obs && !/^Demanda |Protocolo gerado/.test(ult.obs) && p.etapa !== 'recebido' ? '\n' + ult.obs : '';
    return `Olá ${nome}! Aqui é do(a) ${loja}. ${etapaTxt}${obs}${p.etapa === 'documentos' && !obs ? '\nPrecisamos de documentos seus para continuar.' : ''}\n\nNº do protocolo: *${p.codigo}*${publico() ? `\nAcompanhe on-line: ${linkAcomp(p)}` : ''}`;
  }

  /* ---------------- Mudar etapa (executor responsável ou administrador) ---------------- */
  function formEtapa(id){
    const p = todas().find(x => x.id === id); if (!p || !possoTrabalhar(p)) return;
    const prox = ETAPAS[Math.min(ETAPAS.findIndex(([k]) => k === p.etapa) + 1, ETAPAS.length - 1)][0];
    openModal(`${mhead('Mudar etapa · ' + esc(p.codigo || ''))}
      <p><b>${esc(p.cliente_nome)}</b> · ${esc(p.servico)} · agora: ${tagEtapa(p)}</p>
      <div class="seg" id="prEtapas" style="flex-wrap:wrap;margin-bottom:10px">${[...ETAPAS, ['cancelado','Cancelado']].map(([k, l]) => `<button type="button" data-act="prEscEtapa" data-e="${k}" class="${k === prox ? 'on' : ''}">${l}</button>`).join('')}</div>
      <input type="hidden" id="prNovaEtapa" value="${prox}">
      ${fld('prObsEtapa', 'Observação (opcional)', '', 'placeholder="ex.: falta o comprovante de endereço do cliente"')}
      <p class="small">${publico() ? 'O cliente vê a etapa e a observação na página de acompanhamento, com o nº do protocolo.' : 'A etapa e a observação ficam no andamento da demanda.'}</p>
      <div id="errM"></div>
      <div class="actions"><button class="btn pri" data-act="prSalvarEtapa" data-id="${esc(p.id)}">Salvar etapa</button></div>`);
  }
  async function salvarEtapa(id, etapa, obs){
    const p = todas().find(x => x.id === id); if (!p || !possoTrabalhar(p)) return;
    if (!ETAPA_NOME[etapa] || etapa === 'nova') return;
    if (etapa === p.etapa && !obs) return toast('Escolha outra etapa ou escreva uma observação.');
    if (etapa === 'cancelado' && !confirm('Cancelar esta demanda?')) return;
    const agora = isoNow(), n = { ...p, etapa, historico:[...(p.historico || []), { etapa, obs:obs || '', em:agora, por:eu() }] };
    if (etapa === 'concluido') n.concluido_em = agora; else if (etapa !== 'cancelado') delete n.concluido_em;
    if (etapa === 'cancelado') n.cancelado_em = agora; else delete n.cancelado_em;
    let salvo; if (!await safe(async () => { salvo = await put('pr_protocolos', n); }, 'Etapa atualizada: ' + ETAPA_NOME[etapa] + '.')) return;
    verProtocolo(salvo.id, salvo);
  }

  /* ---------------- Documentos (anexos) ---------------- */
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
    const p = todas().find(x => x.id === S.prAberto); if (!p || !files.length || !possoTrabalhar(p)) return;
    const st = $('#prUp'), novos = [];
    for (const f0 of files){
      const f = await prepararArquivo(f0);
      if (f.size > 3 * 1024 * 1024){ toast(`"${f0.name}" passa de 3 MB. Diminua o arquivo e tente de novo.`); continue; }
      if (st) st.textContent = 'Enviando ' + f.name + '…';
      try {
        const r = await api('protocolo', { acao:'anexar', empresa_id:S.empId, protocolo_id:p.id, nome:f.name, tipo:f.type || 'application/octet-stream', conteudo:await b64(f) });
        novos.push({ id:uid(), nome:f.name, tipo:f.type || '', tamanho:f.size, caminho:r.caminho, em:isoNow(), por:eu(), entregar:false });
      } catch(err){ toast('Não foi possível enviar "' + f.name + '": ' + err.message); }
    }
    if (st) st.textContent = '';
    if (!novos.length) return;
    const atual = todas().find(x => x.id === p.id) || p;
    let salvo; if (await safe(async () => { salvo = await put('pr_protocolos', { ...atual, anexos:[...(atual.anexos || []), ...novos] }); }, novos.length > 1 ? novos.length + ' documentos anexados.' : 'Documento anexado.')) verProtocolo(salvo.id, salvo);
  }
  async function abrirArquivo(aid){
    const p = todas().find(x => x.id === S.prAberto), a = p && (p.anexos || []).find(x => x.id === aid); if (!a) return;
    const w = window.open('about:blank', '_blank');
    try { const r = await api('protocolo', { acao:'link', empresa_id:S.empId, caminho:a.caminho }); if (w) w.location = r.url; else location.href = r.url; }
    catch(err){ if (w) w.close(); toast(err.message); }
  }
  async function alternarEntrega(aid){
    const p = todas().find(x => x.id === S.prAberto); if (!p || !possoTrabalhar(p)) return;
    const anexos = (p.anexos || []).map(a => a.id === aid ? { ...a, entregar:!a.entregar } : a), a = anexos.find(x => x.id === aid);
    let salvo; if (await safe(async () => { salvo = await put('pr_protocolos', { ...p, anexos }); }, a.entregar ? 'O cliente já pode baixar este documento na página de acompanhamento.' : 'Documento escondido do cliente.')) verProtocolo(salvo.id, salvo);
  }
  async function removerArquivo(aid){
    const p = todas().find(x => x.id === S.prAberto), a = p && (p.anexos || []).find(x => x.id === aid); if (!a) return;
    if (!confirm(`Excluir o documento "${a.nome}"?`)) return;
    try { await api('protocolo', { acao:'remover', empresa_id:S.empId, caminho:a.caminho }); } catch(err){ return toast(err.message); }
    let salvo; if (await safe(async () => { salvo = await put('pr_protocolos', { ...p, anexos:(p.anexos || []).filter(x => x.id !== aid) }); }, 'Documento excluído.')) verProtocolo(salvo.id, salvo);
  }

  /* ---------------- Comprovante impresso ---------------- */
  function comprovanteHtml(p, e){
    e = e || {};
    const end = [e.logradouro && (e.logradouro + (e.numero ? ', ' + e.numero : '')), e.bairro, e.municipio && (e.municipio + (e.uf ? '/' + e.uf : ''))].filter(Boolean).join(' · ');
    const acomp = e.protocolo_publico !== false
      ? `<div class="acomp"><div>${qrSvg(linkAcomp(p), 96)}</div><div><b>Acompanhe o seu pedido on-line</b><br>Aponte a câmera do celular para o QR Code ou acesse<br><u>${esc(location.origin.replace(/^https?:\/\//, ''))}/acompanhar</u> e digite o nº do protocolo <b>${esc(p.codigo)}</b>.</div></div>`
      : `<div class="acomp"><div><b>Para saber do andamento</b>, fale com ${esc(e.fantasia || e.razao || 'o escritório')}${e.telefone ? ' pelo telefone ' + esc(e.telefone) : ''} e informe o nº do protocolo <b>${esc(p.codigo)}</b>.</div></div>`;
    const via = titulo => `<div class="via"><div class="top"><div><b class="emp">${esc(e.fantasia || e.razao || '')}</b><div>${esc(end)}</div><div>${[e.cnpj ? 'CNPJ ' + fmtDoc(e.cnpj) : e.cpf ? 'CPF ' + fmtDoc(e.cpf) : '', e.telefone ? 'Tel. ' + e.telefone : ''].filter(Boolean).join(' · ')}</div></div>
      <div class="cod"><small>${titulo}</small><b>${esc(p.codigo)}</b><small>${p.numero ? 'OS nº ' + p.numero + ' · ' : ''}${dataBR(p.criado_em)} ${String(p.criado_em || '').slice(11, 16)}</small></div></div>
      <table><tr><td><small>Cliente</small>${esc(p.cliente_nome)}</td><td><small>CPF/CNPJ</small>${p.cpf ? fmtDoc(p.cpf) : '—'}</td><td><small>Telefone</small>${esc(p.telefone || '—')}</td></tr>
        <tr><td colspan="2"><small>Serviço</small><b>${esc(p.servico)}</b></td><td><small>Prazo previsto</small>${p.prazo ? dataBR(p.prazo) : 'a definir'}</td></tr>
        ${p.descricao ? `<tr><td colspan="3"><small>Pedido</small>${esc(p.descricao)}</td></tr>` : ''}
        <tr><td colspan="3"><small>Responsável</small>${esc(nomeExec(p.executor_id).replace('Eu (administrador)', e.fantasia || 'Escritório'))}</td></tr></table>
      ${acomp}
      <div class="ass"><span>Assinatura do cliente</span><span>${esc(e.fantasia || e.razao || 'Escritório')}</span></div></div>`;
    return via('Protocolo · via do cliente') + '<div class="corte">✂ - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - -</div>' + via('Protocolo · via do escritório');
  }
  const COMPROVANTE_CSS = `@page{size:A4;margin:12mm}body{font:12px/1.4 Arial,Helvetica,sans-serif;color:#111;margin:0}.via{border:1.5px solid #222;border-radius:8px;padding:12px 14px}
    .top{display:flex;justify-content:space-between;gap:12px;border-bottom:1px solid #999;padding-bottom:8px;margin-bottom:8px}.emp{font-size:15px}.cod{text-align:right}.cod b{display:block;font-size:22px;letter-spacing:1px}.cod small{display:block;color:#444}
    table{width:100%;border-collapse:collapse}td{border:1px solid #bbb;padding:5px 7px;vertical-align:top}td small{display:block;font-size:9px;color:#555;text-transform:uppercase}
    .acomp{display:flex;align-items:center;gap:12px;margin-top:8px;padding:8px 10px;background:#f3f5f9;border-radius:6px}.acomp svg{margin:0!important}
    .ass{display:flex;justify-content:space-between;gap:30px;margin-top:26px}.ass span{flex:1;border-top:1px solid #333;text-align:center;padding-top:3px;font-size:10px}
    .corte{text-align:center;color:#888;margin:12px 0;letter-spacing:1px;font-size:10px}`;
  function imprimir(p){
    const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.appendChild(f);
    const d = f.contentDocument; d.open(); d.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Protocolo ${esc(p.codigo)}</title><style>${COMPROVANTE_CSS}</style></head><body>${comprovanteHtml(p, emp())}</body></html>`); d.close();
    setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch(_){ toast('Não foi possível abrir a impressão.'); } setTimeout(() => f.remove(), 60000); }, 250);
  }

  /* ---------------- Início (administrador) ---------------- */
  function inicioHtml(){ // visual novo (pedido do Lucas, 23/12/2026): faixa de destaque, cartões e listas do Início moderno do núcleo
    estilo();
    const L = todas(), hoje = hojeISO(), mes = hoje.slice(0, 7);
    const novas = L.filter(p => p.etapa === 'nova'), gerHoje = L.filter(p => (p.pego_em || '').slice(0, 10) === hoje), gerMes = L.filter(p => (p.pego_em || '').slice(0, 7) === mes), criadasMes = L.filter(p => (p.criado_em || '').slice(0, 7) === mes);
    const ids = [...new Set(L.filter(p => p.etapa === 'nova' || (p.pego_em || '').slice(0, 7) === mes).map(p => p.executor_id || '-'))];
    const porExec = ids.map(id => ({ id, nome:id === '-' ? 'Sem executor' : nomeExec(id), nov:novas.filter(p => (p.executor_id || '-') === id).length, ger:gerMes.filter(p => p.executor_id === id).length })).sort((a, b) => b.nov - a.nov || b.ger - a.ger);
    const meu = L.filter(p => p.executor_id === eu() && p.etapa !== 'nova' && aberto(p));
    const dias7 = Array.from({ length:7 }, (_, k) => { const d = diaMais(hoje, k - 6); return { d, v:L.filter(p => (p.pego_em || '').slice(0, 10) === d).length }; });
    const bts = (souAdmin() ? '<button class="hx-bt lime" data-act="prNovo">＋ Nova demanda</button>' : '') + '<button class="hx-bt" data-tab="pr_protocolos">Ver demandas</button>';
    return `<div class="hx">
      ${iniHero({ tag:'PROTOCOLOS', titulo:novas.length ? `<em>${novas.length}</em> ${novas.length === 1 ? 'demanda aguardando' : 'demandas aguardando'} executor` : 'Nenhuma demanda aguardando ✓',
        sub:`${gerHoje.length} protocolo${gerHoje.length === 1 ? '' : 's'} gerado${gerHoje.length === 1 ? '' : 's'} hoje · ${gerMes.length} no mês · ${criadasMes.length} demanda${criadasMes.length === 1 ? '' : 's'} criada${criadasMes.length === 1 ? '' : 's'} no mês`, botoes:bts })}
      <div class="hx-ks">
        ${iniKpi('⏳', novas.length ? 'am' : 'vd', novas.length, 'aguardando', novas.length ? 'toque para ver' : 'tudo distribuído', 'data-act="prFiltro" data-f="aguardando" data-ir="1"')}
        ${iniKpi('🎫', 'lm', gerHoje.length, 'gerados hoje', `média de ${Math.round(dias7.slice(0, 6).reduce((a, x) => a + x.v, 0) / 6)} por dia`, 'data-act="prFiltro" data-f="gerados" data-ir="1"')}
        ${iniKpi('📅', 'az', gerMes.length, 'gerados no mês', 'gerados pelos executores', 'data-act="prFiltro" data-f="gerados" data-ir="1"')}
        ${iniKpi('📝', 'vd', criadasMes.length, 'criadas no mês', `${L.filter(aberto).length} em aberto ao todo`, 'data-act="prFiltro" data-f="todos" data-ir="1"')}
      </div>
      <div class="hx-g"><div>
        <div class="card"><div class="hx-ch"><h3>Protocolos gerados nos últimos 7 dias</h3><span class="small">${dias7.reduce((a, x) => a + x.v, 0)} no total</span></div>${iniBarras(dias7)}</div>
        <div class="card"><div class="hx-ch"><h3>Por executor</h3><span class="small">no mês</span></div>${porExec.length ? `<div class="hx-list">${porExec.map(x => `<div class="hx-li" data-act="prVerExec" data-id="${esc(x.id)}">${iniAv(x.nome)}<div class="hx-lt"><b>${esc(x.nome)}</b><span>${x.ger} protocolo(s) gerado(s) no mês</span></div>${x.nov ? `<span class="tag w">${x.nov} aguardando</span>` : ''}<span class="small">ver ›</span></div>`).join('')}</div>` : '<p class="hx-vz">Nenhuma demanda no mês ainda.</p>'}</div>
      </div><div>
        <div class="card"><div class="hx-ch"><h3>Aguardando executor</h3>${novas.length > 8 ? `<span class="small">mostrando 8 de ${novas.length}</span>` : ''}</div>${novas.length ? `<div class="hx-list">${novas.slice(0, 8).map(p => `<div class="hx-li" data-act="prVer" data-id="${esc(p.id)}">${iniAv(p.cliente_nome)}<div class="hx-lt"><b>${esc(p.cliente_nome)} · ${esc(p.servico)}</b><span>${esc(nomeExec(p.executor_id))} · criada há ${Math.max(0, dias(String(p.criado_em).slice(0, 10), hoje))} dia(s)</span></div>${tagVis(p)}</div>`).join('')}</div>` : '<p class="hx-vz">Nenhuma demanda esperando. ✨</p>'}</div>
        ${meu.length ? `<div class="card"><div class="hx-ch"><h3>Executadas por mim</h3></div><div class="hx-list">${meu.slice(0, 6).map(p => `<div class="hx-li" data-act="prVer" data-id="${esc(p.id)}">${iniAv(p.cliente_nome)}<div class="hx-lt"><b>${esc(p.cliente_nome)} · ${esc(p.servico)}</b><span>${esc(p.codigo)}${prazoSit(p) ? ' · ' + prazoSit(p).txt : ''}</span></div>${tagEtapa(p)}</div>`).join('')}</div></div>` : ''}
      </div></div>
    </div>`;
  }

  /* ---------------- Empresa → Serviços oferecidos e acompanhamento pelo cliente ---------------- */
  function empresaHtml(){
    if (!pode('empresa')) return '';
    const SV = servicos(), e = emp() || {};
    return `<div class="card"><h3 style="margin-top:0">Serviços oferecidos</h3>
      <p class="small">Cadastre os serviços, o prazo normal e o valor de cada um. Ao criar uma demanda, o serviço aparece na lista e o prazo previsto e o valor são preenchidos sozinhos.</p>
      ${SV.length ? `<div class="list">${SV.map(s => `<div class="it"><div class="grow"><div class="t">${esc(s.nome)}</div><div class="s">${num(s.prazo_dias) ? 'prazo normal: ' + num(s.prazo_dias) + ' dia(s)' : 'sem prazo padrão'}${num(s.valor) ? ' · valor ' + brl(s.valor) : ''}</div></div><button class="btn sm" data-act="prEditServ" data-id="${esc(s.id)}">Editar</button></div>`).join('')}</div>` : ''}
      <div class="actions"><button class="btn pri" data-act="prNovoServ">+ Novo serviço</button></div>
      <h3>Executores</h3><p class="small">Quem executa as demandas são os <b>executores</b> (quadro <b>Executores</b>, aqui na aba Empresa). Cada um entra com o próprio nome e senha, vê só as demandas dele e cuida do andamento até concluir.${executores().length ? ' Executores: <b>' + executores().map(x => esc(x.nome)).join(', ') + '</b>.' : ''}</p>
      <label class="chk"><input type="checkbox" id="prPublico" ${e.protocolo_publico !== false ? 'checked' : ''}> O cliente acompanha on-line pelo nº do protocolo</label>
      <p class="small">Quando o executor pega a demanda, o protocolo é gerado e ele manda o nº ao cliente pelo WhatsApp. O cliente vê as etapas em <b>/acompanhar</b> (sem anotação interna). O comprovante sai com QR Code.</p></div>`;
  }
  function formServico(s){
    s = s || {};
    openModal(`${mhead(s.id ? 'Editar serviço' : 'Novo serviço')}
      <div class="row">${fld('prsNome', 'Nome do serviço *', s.nome, 'placeholder="ex.: Regularizar CPF"')}${fld('prsPrazo', 'Prazo normal (dias)', s.prazo_dias || '', 'inputmode="numeric" placeholder="ex.: 15"')}${fld('prsValor', 'Valor do serviço', num(s.valor) ? fmtRS(s.valor) : '', 'inputmode="decimal" data-rs placeholder="R$ 0,00"')}</div>
      <div id="errM"></div>
      <div class="actions">${s.id ? `<button class="btn bad" data-act="prDelServ" data-id="${esc(s.id)}">Excluir</button>` : ''}<button class="btn pri" data-act="prSalvarServ" data-id="${esc(s.id || '')}">Salvar</button></div>`);
  }
  async function salvarServico(id){
    const s = { id:id || undefined, nome:val('prsNome'), prazo_dias:Math.max(0, Math.round(num(val('prsPrazo')))), valor:r2(Math.max(0, num(val('prsValor')))) };
    if (s.nome.length < 3) return $('#errM').innerHTML = '<div class="msg err">Informe o nome do serviço.</div>';
    if (servicos().some(x => x.id !== id && (x.nome || '').toLowerCase() === s.nome.toLowerCase())) return $('#errM').innerHTML = '<div class="msg err">Este serviço já está cadastrado.</div>';
    if (await safe(() => put('pr_servicos', s), 'Serviço salvo.')) closeModal();
  }

  /* ---------------- Financeiro: valor da demanda vira conta a receber ---------------- */
  // demanda com valor → a receber (vence no prazo previsto ou no dia da criação); a baixa é dada no Financeiro ou na ficha da demanda
  // demanda cancelada ou excluída some, a não ser que já tenha sido recebida
  function titulosFin(){
    const baixa = {}; (S.financeiro || []).forEach(f => { if (f.origem_auto) baixa[f.id] = f; });
    return todas().filter(p => num(p.valor) > 0).map(p => {
      const id = 'pr_' + p.id, b = baixa[id] || {};
      return { id, tipo:'receber', auto:'protocolo', ref:p.id, verAct:'prVer', verTxt:'Ver a demanda', origemTxt:'da demanda de serviço',
        cancelada:p.etapa === 'cancelado', canceladaTxt:'A demanda foi cancelada.',
        descricao:`${p.servico}${p.numero ? ' · OS nº ' + p.numero : ''}${p.codigo ? ' · protocolo ' + p.codigo : ''}`, pessoa:p.cliente_nome || '', categoria:'Serviços',
        valor:r2(num(p.valor)), venc:p.prazo || String(p.criado_em || isoNow()).slice(0, 10), pago_em:b.pago_em || null, valor_pago:b.valor_pago, forma:b.forma, obs_baixa:b.obs };
    }).filter(t => !t.cancelada || t.pago_em);
  }
  const recebimento = p => titulosFin().find(t => t.ref === p.id) || null;
  function quadroReceber(p){
    if (!pode('financeiro') || !(num(p.valor) > 0)) return '';
    const t = recebimento(p); if (!t) return '';
    return t.pago_em ? `<div class="msg ok" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span style="flex:1">✓ <b>Recebido</b> em ${dataBR(t.pago_em)}: ${brl(t.valor_pago)}</span><button class="btn sm" data-act="finVer" data-id="${esc(t.id)}">Ver no Financeiro</button></div>`
      : `<div class="msg warn" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span style="flex:1"><b>A receber:</b> ${brl(t.valor)} · vence ${dataBR(t.venc)}</span><button class="btn sm pri" data-act="finBaixar" data-id="${esc(t.id)}">Receber</button></div>`;
  }

  /* ---------------- Relatórios ---------------- */
  function vRelProtocolos(){
    if (!pode('relatorio')) return '<h2>Relatórios</h2><div class="card empty">Seu acesso não inclui relatórios.</div>';
    estilo();
    const per = S.prRelPer || 'mes', hoje = hojeISO();
    const ini = per === 'mes' ? hoje.slice(0, 8) + '01' : per === '30d' ? diaMais(hoje, -29) : per === '90d' ? diaMais(hoje, -89) : hoje.slice(0, 4) + '-01-01';
    const noPer = d => d && d.slice(0, 10) >= ini && d.slice(0, 10) <= hoje;
    const L = todas(), criadas = L.filter(p => noPer(p.criado_em)), geradas = L.filter(p => noPer(p.pego_em)), novas = L.filter(p => p.etapa === 'nova');
    const horas = p => Math.max(0, (Date.parse(p.pego_em) - Date.parse(p.criado_em)) / 36e5);
    const tTxt = arr => { if (!arr.length) return '—'; const h = arr.reduce((a, b) => a + b, 0) / arr.length; return h < 24 ? String(Math.round(h * 10) / 10).replace('.', ',') + ' h' : String(Math.round(h / 24 * 10) / 10).replace('.', ',') + ' dias'; };
    const ex = {}; L.filter(p => p.executor_id).forEach(p => { const k = p.executor_id; ex[k] = ex[k] || { nov:0, ger:0, t:[] }; if (p.etapa === 'nova') ex[k].nov++; if (noPer(p.pego_em)){ ex[k].ger++; ex[k].t.push(horas(p)); } });
    const porServ = {}; criadas.forEach(p => { porServ[p.servico] = (porServ[p.servico] || 0) + 1; });
    const valorPer = r2(criadas.filter(p => p.etapa !== 'cancelado').reduce((a, p) => a + num(p.valor), 0));
    const valServ = {}; criadas.filter(p => p.etapa !== 'cancelado' && num(p.valor) > 0).forEach(p => { valServ[p.servico] = r2((valServ[p.servico] || 0) + num(p.valor)); });
    const meses = dUltMeses(m => L.filter(p => (p.pego_em || '').slice(0, 7) === m).length);
    const paradas = novas.filter(p => dias(String(p.criado_em).slice(0, 10), hoje) >= 2);
    const n = v => v + ' demanda' + (v === 1 ? '' : 's');
    return `<h2>Relatórios das demandas</h2>
    <div class="seg" style="margin:0 0 12px">${[['mes','Este mês'],['30d','30 dias'],['90d','90 dias'],['ano','Este ano']].map(([k, l]) => `<button data-act="prRelPer" data-p="${k}" class="${per === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="dsh-kpis">${dKpi('Demandas criadas', criadas.length, 'no período', '#257de0')}${dKpi('Valor dos serviços', brl(valorPer), 'demandas criadas no período, sem as canceladas', '#13804a')}${dKpi('Protocolos gerados', geradas.length, 'demandas pegas pelos executores', '#13804a')}${dKpi('Tempo até pegar', tTxt(geradas.map(horas)), 'da criação até o protocolo', '#6a4ce2')}${dKpi('Aguardando executor', novas.length, paradas.length ? `${paradas.length} há 2 dias ou mais` : 'agora', novas.length ? '#b07800' : '#0A1630')}</div>
    <div class="card"><h3 style="margin-top:0">Por executor</h3>${Object.keys(ex).length ? `<div class="pr-tab"><div class="h"><span>Executor</span><span>Aguardando pegar</span><span>Protocolos gerados</span><span>Tempo até pegar</span><span></span></div>${Object.entries(ex).sort((a, b) => b[1].ger - a[1].ger).map(([id, x]) => `<div data-act="prVerExec" data-id="${esc(id)}"><span><b>${esc(nomeExec(id))}</b></span><span ${x.nov ? 'style="color:#b07800;font-weight:700"' : ''}>${x.nov}</span><span>${x.ger}</span><span>${tTxt(x.t)}</span><span></span></div>`).join('')}</div>` : dVazio('Nenhuma demanda com executor ainda.')}</div>
    <div class="pr-grid"><div class="card"><h3 style="margin-top:0">Serviços mais pedidos</h3><p class="small">Demandas criadas no período</p>${Object.keys(porServ).length ? dBarrasH(Object.entries(porServ).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => ({ rot:k, v })), n) : dVazio('Nenhuma demanda no período.')}</div>
      <div class="card"><h3 style="margin-top:0">Protocolos gerados por mês</h3>${dBarrasV(meses, v => String(v))}</div></div>
    ${Object.keys(valServ).length ? `<div class="card"><h3 style="margin-top:0">Valor por serviço</h3><p class="small">Soma do valor das demandas criadas no período (sem as canceladas)</p>${dBarrasH(Object.entries(valServ).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => ({ rot:k, v })), brl)}</div>` : ''}
    <div class="card"><h3 style="margin-top:0">Aguardando executor há 2 dias ou mais</h3>${paradas.length ? paradas.slice(0, 15).map(p => `<div class="fin-l nt-l" data-act="prVer" data-id="${esc(p.id)}"><div class="fin-d"><b>${esc(p.cliente_nome)} · ${esc(p.servico)}</b><span>${esc(nomeExec(p.executor_id))} · criada em ${dataBR(p.criado_em)}</span></div><div class="fin-r">${tagVis(p)}</div></div>`).join('') : dVazio('Nenhuma demanda parada esperando executor. 👏')}</div>`;
  }

  // CSS próprio (uma vez)
  function estilo(){
    if (typeof document === 'undefined' || document.getElementById('prEstilo')) return;
    const s = document.createElement('style'); s.id = 'prEstilo';
    s.textContent = `.pr-cab{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;background:#0A1630;color:#fff;border-radius:14px;padding:12px 14px;margin-bottom:6px}
      .pr-cab small{display:block;opacity:.7;font-size:11px}.pr-cab b{font-family:'Space Grotesk',Inter,sans-serif;font-size:24px;letter-spacing:1px;color:#C6F432}.pr-cab .small b{font-size:12px;letter-spacing:0;font-family:Inter,sans-serif}
      .pr-trilha{display:flex;gap:4px;margin:10px 0 12px}.pr-trilha>div{flex:1;text-align:center;font-size:11px;color:#8a93a6;position:relative}
      .pr-trilha>div i{display:flex;align-items:center;justify-content:center;width:26px;height:26px;margin:0 auto 4px;border-radius:50%;background:#eef1f6;font-style:normal;font-weight:700;color:#8a93a6}
      .pr-trilha>div.ok i{background:#13804a;color:#fff}.pr-trilha>div.on i{background:#0A1630;color:#C6F432;box-shadow:0 0 0 4px #C6F43266}.pr-trilha>div.on{color:#0A1630;font-weight:700}.pr-trilha>div.ok{color:#13804a}
      .pr-hist{display:flex;gap:10px;padding:7px 0;border-bottom:1px solid #eef1f6}.pr-hist>i{flex:0 0 10px;height:10px;border-radius:50%;margin-top:5px}
      .pr-stats{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-top:10px}.pr-stats>div{background:#f4f6fa;border-radius:12px;padding:10px;cursor:pointer;min-width:0}
      .pr-stats b{display:block;font-family:'Space Grotesk',Inter,sans-serif;font-size:24px}.pr-stats span{font-size:12px;color:#5a6478}.pr-stats .bad b{color:var(--bad,#c2362f)}.pr-stats .warn b{color:#b07800}
      .pr-ex{display:flex;align-items:center;gap:10px;padding:8px 2px;border-bottom:1px solid #eef1f6;cursor:pointer}.pr-ex .n{flex:1;min-width:0}.pr-ex .n span{display:block;font-size:12px;color:#5a6478}
      .pr-tab>div{display:grid;grid-template-columns:2fr 1fr 1fr 1.3fr 1fr;gap:8px;padding:8px 2px;border-bottom:1px solid #eef1f6;cursor:pointer;font-size:14px}.pr-tab .h{font-size:11px;color:#5a6478;text-transform:uppercase;cursor:default}
      .pr-acoes .btn{flex:0 0 auto;padding:9px 14px}.pr-val{font-size:13px;white-space:nowrap;margin-right:4px}
      .pr-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.pr-grid>.card{margin:0 0 12px;min-width:0}
      @media(max-width:760px){.pr-stats{grid-template-columns:repeat(2,1fr)}.pr-grid{grid-template-columns:1fr}.pr-trilha span{font-size:9px}.pr-cab b{font-size:19px}.pr-tab>div{grid-template-columns:2fr 1fr 1fr;font-size:13px}.pr-tab>div>span:nth-child(n+4){display:none}}`;
    document.head.appendChild(s);
  }

  // campos digitados
  if (typeof document !== 'undefined'){
    document.addEventListener('input', ev => {
      const t = ev.target; if (!modServ() || modServ().id !== 'protocolos') return;
      if (t.id === 'prBusca'){ S.prBusca = t.value; S.prLim = 30; render(); const c = $('#prBusca'); if (c){ c.focus(); c.setSelectionRange(c.value.length, c.value.length); } }
    });
    document.addEventListener('change', async ev => {
      const t = ev.target; if (!modServ() || modServ().id !== 'protocolos') return;
      if (t.id === 'prServico') prazoDoServico();
      else if (t.id === 'prExec'){ S.prExec = t.value; S.prLim = 30; render(); }
      else if (t.id === 'prArquivo'){ const fs = [...(t.files || [])]; t.value = ''; anexar(fs); }
      else if (t.id === 'prPublico' && pode('empresa')){ const e = clone(emp()); e.protocolo_publico = t.checked; await safe(() => put('empresas', e), t.checked ? 'Acompanhamento on-line pelo cliente ligado.' : 'Acompanhamento on-line pelo cliente desligado.'); }
    });
  }

  async function acoes(a, t, id){
    switch (a){
      case 'prNovo': formProtocolo(); return true;
      case 'prEditar': formProtocolo({ ...todas().find(x => x.id === id) }); return true;
      case 'prSalvar': await salvarProtocolo(id, t); return true;
      case 'prVer': verProtocolo(id); return true;
      case 'prPegar': await pegar(id); return true;
      case 'prVerExec': S.prExec = id; S.prFiltro = 'todos'; S.prBusca = ''; S.tab = 'pr_protocolos'; render(); return true;
      case 'prFiltro': S.prFiltro = t.dataset.f; S.prBusca = ''; S.prLim = 30; if (t.dataset.ir){ S.tab = 'pr_protocolos'; S.prExec = ''; } render(); return true;
      case 'prMais': S.prLim = (S.prLim || 30) + 30; render(); return true;
      case 'prEtapa': formEtapa(id); return true;
      case 'prEscEtapa': $('#prNovaEtapa').value = t.dataset.e; document.querySelectorAll('#prEtapas button').forEach(b => b.classList.toggle('on', b === t)); return true;
      case 'prSalvarEtapa': await salvarEtapa(id, val('prNovaEtapa'), val('prObsEtapa')); return true;
      case 'prCancelarNova': { const p = todas().find(x => x.id === id); if (!p || p.etapa !== 'nova' || !confirm('Cancelar esta demanda? O executor não vai mais vê-la para pegar.')) return true;
        const agora = isoNow(); let salvo; if (await safe(async () => { salvo = await put('pr_protocolos', { ...p, etapa:'cancelado', cancelado_em:agora, historico:[...(p.historico || []), { etapa:'cancelado', obs:'Demanda cancelada pelo administrador.', em:agora, por:eu() }] }); }, 'Demanda cancelada.')) closeModal(); return true; }
      case 'prReabrir': if (confirm('Reabrir esta demanda? Ela volta para "Em andamento".')) await salvarEtapa(id, 'andamento', 'Demanda reaberta.'); return true;
      case 'prImprimir': { const p = todas().find(x => x.id === id); if (p && p.codigo) imprimir(p); return true; }
      case 'prCopiar': { const p = todas().find(x => x.id === id); if (!p || !p.codigo) return true;
        const txt = `Protocolo ${p.codigo} — acompanhe em ${linkAcomp(p)}`;
        try { await navigator.clipboard.writeText(txt); toast('Link copiado. Cole no WhatsApp ou e-mail do cliente.'); } catch(_){ prompt('Copie o link:', txt); } return true; }
      case 'prBaixar': await abrirArquivo(id); return true;
      case 'prEntregar': await alternarEntrega(id); return true;
      case 'prRemArq': await removerArquivo(id); return true;
      case 'prExcluir': {
        const p = todas().find(x => x.id === id); if (!p) return true;
        if (!confirm(`Excluir a demanda OS ${p.numero || ''}${p.codigo ? ' (protocolo ' + p.codigo + ')' : ''}? Prefira "Mudar etapa → Cancelado" para manter o histórico.`)) return true;
        for (const x of p.anexos || []) { try { await api('protocolo', { acao:'remover', empresa_id:S.empId, caminho:x.caminho }); } catch(_){} }
        if (await safe(() => del('pr_protocolos', id), 'Demanda excluída.')) closeModal(); return true; }
      case 'prNovoServ': formServico(); return true;
      case 'prEditServ': formServico({ ...servicos().find(x => x.id === id) }); return true;
      case 'prSalvarServ': await salvarServico(id); return true;
      case 'prDelServ': if (confirm('Excluir este serviço da lista? As demandas já criadas não mudam.') && await safe(() => del('pr_servicos', id), 'Serviço excluído.')) closeModal(); return true;
      case 'prRelPer': S.prRelPer = t.dataset.p; render(); return true;
    }
    return false;
  }

  return {
    id:'protocolos', nome:'Protocolos',
    cols:['pr_protocolos', 'pr_servicos'],
    // [chave, rótulo, funcionário (executor) vê?]
    abas:[['pr_protocolos', 'Demandas', true]],
    // escritório de serviços não vende produtos: fica Início, Demandas, Financeiro, Relatórios e Empresa
    esconder:['nfe', 'clientes', 'venda', 'notas', 'compras', 'produtos', 'caixa'],
    views:{ pr_protocolos:vProtocolos, relatorios:vRelProtocolos },
    icones:{ pr_protocolos:'<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/><path d="M10 13h6M10 17h4"/>' },
    // administrador (gerente/dono) cria, edita, encaminha e cancela antes de ser pega; executor (funcionário) pega, gera o protocolo, manda ao cliente, muda etapas e cuida dos documentos
    perm:{ prNovo:'empresa', prEditar:'empresa', prSalvar:'empresa', prExcluir:'empresa', prCancelarNova:'empresa', prVerExec:'empresa', prReabrir:'cliente', prRemArq:'cliente',
      prPegar:'cliente', prEtapa:'cliente', prSalvarEtapa:'cliente', prEntregar:'cliente',
      prNovoServ:'empresa', prEditServ:'empresa', prSalvarServ:'empresa', prDelServ:'empresa', prRelPer:'relatorio' },
    acoes, inicioHtml, empresaHtml, titulosFin,
    // quadro "Funcionários" da aba Empresa vira "Executores", com o botão Mudar nome (pedido do Lucas, 03/12/2026)
    equipeTextos:() => ({ titulo:'Executores', um:'executor', Um:'Executor', varios:'executores', renomear:true,
      texto:'O executor entra pelo quadro com o nome dele e a senha dele (sem e-mail), vê <b>só as demandas dele</b>, pega cada uma (gera o nº do protocolo), muda as etapas e cuida dos documentos até concluir. Ele não vê o financeiro, os relatórios nem os dados da empresa.' }),
    _teste:{ titulosFin, novoCodigo, normCodigo, prazoSit, msgWhats, ETAPAS, minha, pegueiEu } // usado pelos testes automáticos
  };
});
