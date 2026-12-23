/* =====================================================================
   NotaOne — MÓDULO SERVIÇO › ESCALA DE TRABALHO (pedido do Lucas, 16/12/2026)
   Para ESCRITÓRIO DE CONTABILIDADE (plano previsto: R$ 49,99, empresas ilimitadas): o escritório
   cadastra as empresas clientes e os funcionários de cada uma, e monta, guarda e imprime a escala de
   cada mês (5x2 fixa, 5x2 com revezamento ou 12x36), com os avisos das regras da escala 5x2
   (EC 141/2026). Lançado em 16/12/2026 (plano escala, R$ 49,99, empresas ilimitadas).
   A conta da escala é a mesma da ferramenta grátis do site: site/escala.js (window.ESCALA),
   carregado pelo index.html antes deste arquivo. O rodízio usa a posição fixa do funcionário no
   cadastro (idx), então a escala do mês seguinte continua a do anterior mesmo se alguém sair.
   Usa as funções do núcleo (index.html): S, put, del, esc, isoNow, fld, sel, openModal, closeModal,
   mhead, toast, safe, val, $, uid, dig, fmtDoc, pode, render, emp, consultaCnpj, cnpjOk, cpfOk, dKpi.
   Coleções (empresas/<id>/...): es_empresas {doc, razao, fantasia, ativo, tipo, entrada, saida, intervalo,
   ciclo, funcionarios:[{id, nome, ativo}]} e es_escalas (id <empresa>_<AAAA-MM>) {empresa_id, mes,
   tipo, entrada, saida, intervalo, ciclo, linhas:[{fid, nome, cel:'TTFF…'}], salvo_em, por_nome}.
   ===================================================================== */
(window.NOTAONE_MODULOS = window.NOTAONE_MODULOS || []).push(() => {
  const E = () => window.ESCALA;
  const hojeISO = () => isoNow().slice(0, 10);
  const mesAtual = () => hojeISO().slice(0, 7);
  const p2 = n => String(n).padStart(2, '0');
  const somaMes = (mes, k) => { const [a, m] = mes.split('-').map(Number), t = a * 12 + (m - 1) + k; return Math.floor(t / 12) + '-' + p2(t % 12 + 1); };
  const MESES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
  const mesNome = m => MESES[+m.slice(5, 7) - 1] + ' de ' + m.slice(0, 4);
  const TIPOS = [['5x2', '5x2 fixa', 'Segunda a sexta, folga sábado e domingo'], ['5x2rev', '5x2 com revezamento', 'Abre todos os dias: 2 folgas por semana, domingo em rodízio'], ['12x36', '12x36', '12 horas de trabalho e 36 de descanso']];
  const nomeTipo = t => (TIPOS.find(x => x[0] === t) || [, t])[1];
  const PADRAO = { '5x2':['08:00', '17:24', '01:00'], '5x2rev':['08:00', '17:24', '01:00'], '12x36':['07:00', '19:00', '01:00'] };
  const semAcento = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const nomeEmp = e => e ? (e.fantasia || e.razao || 'Empresa') : '';
  const quemSou = () => { const e = emp() || {}; const f = (e.funcionarios || []).find(x => x.user_id === S.meuId); return f ? f.nome : 'Administrador'; };

  /* ---------------- dados ---------------- */
  const empresas = () => (S.es_empresas || []).slice().sort((a, b) => nomeEmp(a).localeCompare(nomeEmp(b)));
  const ativas = () => empresas().filter(e => e.ativo !== false);
  const empDe = id => (S.es_empresas || []).find(e => e.id === id);
  const idEscala = (empId, mes) => empId + '_' + mes;
  const escalaDe = (empId, mes) => (S.es_escalas || []).find(x => x.id === idEscala(empId, mes));
  const funcsAtivos = e => (e.funcionarios || []).filter(f => f.ativo !== false);
  const minDia = x => { const m = E().minutosDia(x.entrada, x.saida, x.intervalo); return isNaN(m) ? 0 : m; };

  // nomes digitados (um por linha) → lista de funcionários, mantendo o id e a posição no rodízio de quem já existia;
  // quem sumiu da lista fica inativo (não sai do cadastro, para o rodízio dos outros não mudar)
  function mesclarFuncs(antigos, texto){
    const nomes = String(texto || '').split(/\n/).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const lista = (antigos || []).map(f => ({ ...f, ativo:false })), vistos = new Set();
    nomes.forEach(n => {
      const k = semAcento(n); if (vistos.has(k)) return; vistos.add(k);
      const f = lista.find(x => semAcento(x.nome) === k);
      if (f){ f.ativo = true; f.nome = n; } else lista.push({ id:uid(), nome:n, ativo:true });
    });
    return lista;
  }

  // monta as linhas da escala (cel em texto 'TTFF…') para os funcionários ativos da empresa
  function montarLinhas(e, cfg, mes, so){
    const todos = e.funcionarios || [], ativos = funcsAtivos(e).filter(f => !so || so.includes(f.id));
    const g = E().gerar({ mes, tipo:cfg.tipo, nomes:ativos.map(f => f.nome), idx:ativos.map(f => todos.indexOf(f)), ciclo:cfg.ciclo });
    return g.linhas.map((l, k) => ({ fid:ativos[k].id, nome:ativos[k].nome, cel:l.cel.join('') }));
  }
  const cfgDe = e => ({ tipo:e.tipo || '5x2', entrada:e.entrada || PADRAO[e.tipo || '5x2'][0], saida:e.saida || PADRAO[e.tipo || '5x2'][1], intervalo:e.intervalo || PADRAO[e.tipo || '5x2'][2], ciclo:+e.ciclo || 3 });
  function novaEscala(e, mes, cfg){
    cfg = cfg || cfgDe(e);
    return { id:idEscala(e.id, mes), empresa_id:e.id, empresa_nome:nomeEmp(e), mes, ...cfg, linhas:montarLinhas(e, cfg, mes), salvo_em:isoNow(), por_nome:quemSou() };
  }
  // escala gravada → formato da conta (dias + cel em lista)
  const paraConta = x => ({ mes:x.mes, tipo:x.tipo, dias:E().diasDoMes(x.mes), linhas:(x.linhas || []).map(l => ({ nome:l.nome, cel:String(l.cel || '').split('') })) });
  const resumo = x => E().resumir(paraConta(x), minDia(x));
  const alertas = x => resumo(x).avisos.filter(a => a.g !== 'info');
  const novosSemEscala = (e, x) => funcsAtivos(e).filter(f => !(x.linhas || []).some(l => l.fid === f.id));

  /* ======================= telas ======================= */
  const pg = f => () => '<div class="esm">' + f() + '</div>';
  const mesSel = () => S.esMes || mesAtual();
  const barraMes = () => `<div class="esm-mes"><button class="btn sm" data-act="esMes" data-d="-1" aria-label="Mês anterior">‹</button><b>${mesNome(mesSel()).replace(/^./, c => c.toUpperCase())}</b><button class="btn sm" data-act="esMes" data-d="1" aria-label="Próximo mês">›</button></div>`;

  function vEscalas(){
    estilo();
    if (S.esEmp && empDe(S.esEmp)) return vEditor(empDe(S.esEmp));
    const mes = mesSel(), L = ativas(), feitas = L.filter(e => escalaDe(e.id, mes)), faltam = L.filter(e => !escalaDe(e.id, mes) && funcsAtivos(e).length);
    const comAviso = feitas.filter(e => alertas(escalaDe(e.id, mes)).length).length, nf = L.reduce((s, e) => s + funcsAtivos(e).length, 0);
    return `<div class="row" style="align-items:center"><h2 style="flex:1">Escalas de trabalho</h2>${barraMes()}</div>
      <div class="dsh-kpis">${dKpi('Empresas', L.length, 'ativas no escritório')}${dKpi('Funcionários', nf, 'somando todas as empresas')}${dKpi('Escalas prontas', `${feitas.length}/${L.length}`, mesNome(mes), '#13804a')}${dKpi('Com aviso', comAviso, 'regras da 5x2 para conferir', comAviso ? '#d4453b' : '#7b8699')}</div>
      ${faltam.length ? `<div class="card esm-falta"><div><b>${faltam.length} escala${faltam.length > 1 ? 's' : ''} de ${mesNome(mes)} por fazer</b><span>O sistema monta com o tipo e o horário de cada empresa. Depois é só conferir e ajustar com um clique.</span></div><button class="btn pri" data-act="esGerarTodas">Gerar as ${faltam.length} que faltam</button></div>` : ''}
      <div class="card">${L.length ? `<div class="esm-lista">${L.map(e => { const x = escalaDe(e.id, mes), av = x ? alertas(x).length : 0, nf = funcsAtivos(e).length;
        return `<div class="esm-it" data-act="esAbrir" data-id="${esc(e.id)}"><div class="esm-ini" style="background:${corDe(e.id)}">${esc(iniciais(nomeEmp(e)))}</div>
          <div class="esm-d"><b>${esc(nomeEmp(e))}</b><span>${nf} funcionário${nf === 1 ? '' : 's'} · ${esc(nomeTipo(e.tipo || '5x2'))} · ${esc((e.entrada || PADRAO[e.tipo || '5x2'][0]) + ' às ' + (e.saida || PADRAO[e.tipo || '5x2'][1]))}</span></div>
          <div class="esm-s">${!nf ? '<span class="tag">sem funcionários</span>' : x ? (av ? `<span class="tag b">pronta · ${av} aviso${av > 1 ? 's' : ''}</span>` : '<span class="tag g">✓ pronta</span>') : '<span class="tag esm-n">a fazer</span>'}</div></div>`; }).join('')}</div>`
        : `<p class="empty">Nenhuma empresa ainda. Vá em <b>Empresas</b> e toque em <b>+ Nova empresa</b>: digite o CNPJ e os nomes dos funcionários, um por linha.</p>`}</div>`;
  }

  function vEditor(e){
    const mes = mesSel(), x = escalaDe(e.id, mes), cfg = x || cfgDe(e), nf = funcsAtivos(e).length;
    const topo = `<button class="btn sm" data-act="esVoltar">← Todas as empresas</button>
      <div class="row" style="align-items:center;margin-top:10px"><div style="flex:1"><h2 style="margin:0">${esc(nomeEmp(e))}</h2><div class="small">${e.doc ? esc(fmtDoc(e.doc)) + ' · ' : ''}${nf} funcionário${nf === 1 ? '' : 's'}</div></div>${barraMes()}</div>`;
    if (!x) return `${topo}<div class="card esm-vazio"><h3>Escala de ${mesNome(mes)} ainda não feita</h3>
      <p>${nf ? `Será montada como <b>${esc(nomeTipo(cfg.tipo))}</b>, das ${esc(cfg.entrada)} às ${esc(cfg.saida)} (intervalo de ${esc(cfg.intervalo)})${cfg.tipo === '5x2rev' ? `, com domingo de folga a cada ${cfg.ciclo} semanas` : ''}.` : 'Cadastre os funcionários desta empresa primeiro.'}</p>
      <div class="esm-ac">${nf ? `<button class="btn pri" data-act="esGerar" data-id="${esc(e.id)}">Gerar escala de ${MESES[+mes.slice(5, 7) - 1]}</button><button class="btn" data-act="esConfig" data-id="${esc(e.id)}">Mudar tipo ou horário</button>` : ''}<button class="btn" data-act="esEmpEditar" data-id="${esc(e.id)}">${nf ? 'Editar funcionários' : 'Cadastrar funcionários'}</button></div></div>`;
    const conta = paraConta(x), m = minDia(x), r = E().resumir(conta, m), novos = novosSemEscala(e, x);
    const av = r.avisos.length ? r.avisos : [{ g:'ok', t:'Nenhum problema encontrado: todos com as folgas da semana e dentro do limite de horas.' }];
    return `${topo}
      <div class="card"><div class="esm-cab"><div><b>${esc(nomeTipo(x.tipo))}</b> · ${esc(x.entrada)} às ${esc(x.saida)} · intervalo ${esc(x.intervalo)} · <b>${E().fmtH(m)}</b> por dia${x.tipo === '5x2rev' ? ` · domingo de folga a cada ${x.ciclo} semanas` : ''}<div class="small">Salva ${x.salvo_em ? 'em ' + esc(x.salvo_em.slice(8, 10) + '/' + x.salvo_em.slice(5, 7) + ' às ' + x.salvo_em.slice(11, 16)) : ''}${x.por_nome ? ' por ' + esc(x.por_nome) : ''} · clique num dia para trocar trabalho por folga</div></div>
        <div class="esm-ac"><button class="btn pri" data-act="esPdf" data-id="${esc(x.id)}">Imprimir / PDF</button><button class="btn" data-act="esCsv" data-id="${esc(x.id)}">Planilha</button><button class="btn" data-act="esConfig" data-id="${esc(e.id)}">Mudar tipo ou horário</button><button class="btn" data-act="esRefazer" data-id="${esc(e.id)}">Refazer</button></div></div>
        ${novos.length ? `<div class="msg info" style="margin-top:10px">${novos.length === 1 ? esc(novos[0].nome) + ' não está' : novos.length + ' funcionários novos não estão'} nesta escala. <button class="btn sm" data-act="esIncluir" data-id="${esc(e.id)}">Incluir na escala</button></div>` : ''}
        <div class="es-w" style="margin-top:12px">${tabela(x, conta, r, true)}</div>
        <div class="es-av">${av.map(a => `<div class="${a.g}">${a.g === 'ok' ? '✓ ' : '⚠ '}${esc(a.t)}</div>`).join('')}</div>
        <p class="small" style="margin-top:10px">Feriados não entram sozinhos: ajuste esses dias com um clique.</p></div>`;
  }

  function tabela(x, conta, r, clique){
    const d = conta.dias, L = E().LETRA_DIA;
    return `<table class="es-t"><thead><tr><th class="nm">Funcionário</th>${d.map(z => `<th class="${z.dow >= 5 ? 'fds' : ''} ${z.dow === 6 ? 'dom' : ''}">${z.d}<small>${L[z.dow]}</small></th>`).join('')}<th class="es-tot">Dias</th><th class="es-tot">Folgas</th><th class="es-tot">Dom.<br>folga</th><th class="es-tot">Horas</th></tr></thead><tbody>
      ${conta.linhas.map((l, i) => `<tr><td class="nm">${esc(l.nome)}</td>${l.cel.map((c, k) => `<td>${clique ? `<button class="es-c ${c}" data-act="esCel" data-id="${esc(x.id)}" data-i="${i}" data-k="${k}" title="${d[k].d}/${x.mes.slice(5)} · clique para trocar">${c}</button>` : `<span class="es-c ${c}">${c}</span>`}</td>`).join('')}<td class="es-tot">${r.pessoas[i].trab}</td><td class="es-tot">${r.pessoas[i].folgas}</td><td class="es-tot">${r.pessoas[i].domFolga}</td><td class="es-tot">${E().fmtH(r.pessoas[i].minutos)}</td></tr>`).join('')}
      <tr class="cob"><td class="nm">Trabalhando no dia</td>${r.cobertura.map(c => `<td class="${c ? '' : 'zero'}">${c}</td>`).join('')}<td colspan="4"></td></tr></tbody></table>`;
  }

  function vEmpresas(){
    estilo();
    const q = semAcento(S.esBusca || ''), L = empresas().filter(e => !q || semAcento(nomeEmp(e) + ' ' + (e.razao || '')).includes(q) || (dig(q) && dig(e.doc).includes(dig(q))));
    return `<div class="row" style="align-items:center"><h2 style="flex:1">Empresas do escritório</h2><button class="btn pri" data-act="esEmpNova" style="flex:0 0 auto">+ Nova empresa</button></div>
      <div class="card"><input id="esBusca" placeholder="Buscar por nome ou CNPJ…" value="${esc(S.esBusca || '')}" autocomplete="off"></div>
      <div class="card">${L.length ? `<div class="esm-lista">${L.map(e => { const nf = funcsAtivos(e).length;
        return `<div class="esm-it ${e.ativo === false ? 'esm-ina' : ''}" data-act="esEmpEditar" data-id="${esc(e.id)}"><div class="esm-ini" style="background:${corDe(e.id)}">${esc(iniciais(nomeEmp(e)))}</div>
          <div class="esm-d"><b>${esc(nomeEmp(e))}</b><span>${e.doc ? esc(fmtDoc(e.doc)) + ' · ' : ''}${nf} funcionário${nf === 1 ? '' : 's'} · ${esc(nomeTipo(e.tipo || '5x2'))}</span></div>
          <div class="esm-s">${e.ativo === false ? '<span class="tag">inativa</span>' : `<button class="btn sm" data-act="esAbrir" data-id="${esc(e.id)}">Escala</button>`}</div></div>`; }).join('')}</div>`
        : `<p class="empty">${empresas().length ? 'Nenhuma empresa encontrada.' : 'Nenhuma empresa ainda. Toque em <b>+ Nova empresa</b>.'}</p>`}</div>`;
  }

  function inicioHtml(){ // visual novo (pedido do Lucas, 23/12/2026): faixa de destaque, cartões e listas do Início moderno do núcleo
    estilo();
    const mes = mesAtual(), prox = somaMes(mes, 1), L = ativas().filter(e => funcsAtivos(e).length);
    const feitas = L.filter(e => escalaDe(e.id, mes)), proxF = L.filter(e => escalaDe(e.id, prox)), faltaProx = L.filter(e => !escalaDe(e.id, prox)), faltaMes = L.filter(e => !escalaDe(e.id, mes));
    const comAviso = feitas.filter(e => alertas(escalaDe(e.id, mes)).length), nFunc = L.reduce((a, e) => a + funcsAtivos(e).length, 0);
    const nm = m => MESES[+m.slice(5, 7) - 1];
    const it = (e, m, txt, cls) => `<div class="hx-li" data-act="esAbrirMes" data-id="${esc(e.id)}" data-m="${m}">${iniAv(nomeEmp(e))}<div class="hx-lt"><b>${esc(nomeEmp(e))}</b><span>${funcsAtivos(e).length} funcionários · ${esc(nomeTipo(e.tipo || '5x2'))}</span></div><span class="tag ${cls}">${txt}</span></div>`;
    const pend = faltaMes.length + faltaProx.length;
    return `<div class="hx">
      ${iniHero({ tag:'ESCALA DE TRABALHO', titulo:pend ? `<em>${pend}</em> ${pend === 1 ? 'escala por fazer' : 'escalas por fazer'}` : 'Todas as escalas prontas ✓',
        sub:`${L.length} empresa${L.length === 1 ? '' : 's'} com ${nFunc} funcionário${nFunc === 1 ? '' : 's'} · ${nm(mes)}: ${feitas.length}/${L.length} prontas · ${nm(prox)}: ${proxF.length}/${L.length} prontas`,
        botoes:'<button class="hx-bt lime" data-tab="es_escalas">Montar escalas</button><button class="hx-bt" data-tab="es_empresas_v">Empresas</button>' })}
      <div class="hx-ks">
        ${iniKpi('🏢', 'az', L.length, 'empresas', `${nFunc} funcionário(s) ao todo`, 'data-tab="es_empresas_v"')}
        ${iniKpi('📅', faltaMes.length ? 'am' : 'vd', `${feitas.length}/${L.length}`, `escalas de ${nm(mes)}`, faltaMes.length ? `${faltaMes.length} por fazer` : 'todas prontas', 'data-tab="es_escalas"')}
        ${iniKpi('🗓️', faltaProx.length ? 'lm' : 'vd', `${proxF.length}/${L.length}`, `escalas de ${nm(prox)}`, faltaProx.length ? `${faltaProx.length} por fazer` : 'todas prontas', 'data-tab="es_escalas"')}
        ${iniKpi('⚠️', comAviso.length ? 'vm' : 'vd', comAviso.length, 'escalas com aviso', comAviso.length ? `no mês de ${nm(mes)}` : 'nenhum aviso', 'data-tab="es_escalas"')}
      </div>
      <div class="hx-g"><div>
        <div class="card"><div class="hx-ch"><h3>Faltam as escalas de ${mesNome(prox)}</h3>${faltaProx.length > 8 ? `<span class="small">mostrando 8 de ${faltaProx.length}</span>` : ''}</div>
          ${faltaProx.length ? `<div class="hx-list">${faltaProx.slice(0, 8).map(e => it(e, prox, 'a fazer', 'w')).join('')}</div>` : L.length ? `<p class="hx-vz">✓ Todas as escalas de ${mesNome(prox)} já estão prontas.</p>` : '<p class="hx-vz">Cadastre as empresas e os funcionários em <b>Empresas</b>.</p>'}</div>
      </div><div>
        <div class="card"><div class="hx-ch"><h3>Escalas de ${nm(mes)} com aviso</h3></div>
          ${comAviso.length ? `<div class="hx-list">${comAviso.map(e => it(e, mes, alertas(escalaDe(e.id, mes)).length + ' aviso(s)', 'b')).join('')}</div>` : '<p class="hx-vz">Nenhuma escala com aviso. ✨</p>'}</div>
        ${faltaMes.length ? `<div class="card"><div class="hx-ch"><h3>Ainda faltam em ${nm(mes)}</h3></div><div class="hx-list">${faltaMes.slice(0, 6).map(e => it(e, mes, 'a fazer', 'w')).join('')}</div></div>` : ''}
      </div></div>
    </div>`;
  }


  /* ======================= formulários ======================= */
  function formEmpresa(e){
    const novo = !e; e = e || { tipo:'5x2', ativo:true, ciclo:3 };
    const cfg = cfgDe(e);
    S.esForm = { id:e.id || null };
    openModal(`${mhead(novo ? 'Nova empresa' : 'Editar empresa')}
      <div class="row">${fld('esfDoc', 'CNPJ ou CPF', e.doc ? fmtDoc(e.doc) : '', 'inputmode="numeric" placeholder="só números (opcional)"')}<div style="flex:0 0 auto;align-self:flex-end"><button class="btn" data-act="esReceita">Buscar na Receita</button></div></div>
      <p class="small" id="esfMsg" style="margin:-4px 0 6px"></p>
      <div class="row">${fld('esfRazao', 'Razão social / nome *', e.razao)}${fld('esfFant', 'Nome fantasia', e.fantasia)}</div>
      <div><label for="esfFuncs">Funcionários <small>(um nome por linha)</small></label><textarea id="esfFuncs" rows="7" placeholder="Ana Souza&#10;Bruno Lima&#10;Carla Mendes">${esc(funcsAtivos(e).map(f => f.nome).join('\n'))}</textarea></div>
      <h4 style="margin:14px 0 6px">Escala padrão da empresa</h4>
      ${camposCfg(cfg, 'esf')}
      ${novo ? '' : `<label class="esm-chk"><input type="checkbox" id="esfAtivo" ${e.ativo === false ? '' : 'checked'}> Empresa ativa</label>`}
      <div id="errM"></div>
      <div class="actions">${!novo && pode('empresa') ? `<button class="btn bad" data-act="esEmpExcluir" data-id="${esc(e.id)}">Excluir</button>` : ''}<button class="btn pri" data-act="esEmpSalvar">Salvar</button></div>`);
  }
  const camposCfg = (c, p) => `<div class="row">${sel(p + 'Tipo', 'Tipo de escala', c.tipo, TIPOS.map(t => [t[0], t[1] + ' — ' + t[2]]))}</div>
      <div class="row">${fld(p + 'Ent', 'Entrada', c.entrada, 'type="time"')}${fld(p + 'Sai', 'Saída', c.saida, 'type="time"')}${fld(p + 'Int', 'Intervalo', c.intervalo, 'type="time"')}</div>
      <div class="row" id="${p}CicloBox" ${c.tipo === '5x2rev' ? '' : 'style="display:none"'}>${sel(p + 'Ciclo', 'Domingo de folga', String(c.ciclo || 3), [['3', 'a cada 3 semanas'], ['2', 'a cada 2 semanas']])}</div>
      <p class="small" id="${p}Horas">${textoHoras(c)}</p>`;
  function textoHoras(c){
    const m = E().minutosDia(c.entrada, c.saida, c.intervalo); if (isNaN(m)) return 'Informe entrada, saída e intervalo.';
    if (c.tipo === '12x36') return `${E().fmtH(m)} por plantão, em dias alternados.`;
    return `${E().fmtH(m)} por dia · ${E().fmtH(m * 5)} por semana${m * 5 > 42 * 60 ? ' · acima do limite de 42h' : ''}.`;
  }
  const lerCfg = p => ({ tipo:val(p + 'Tipo') || '5x2', entrada:val(p + 'Ent'), saida:val(p + 'Sai'), intervalo:val(p + 'Int') || '00:00', ciclo:+val(p + 'Ciclo') || 3 });

  async function salvarEmpresa(){
    const err = m => { const z = $('#errM'); if (z) z.innerHTML = `<div class="msg err">${esc(m)}</div>`; };
    const doc = dig(val('esfDoc')), razao = val('esfRazao');
    if (!razao) return err('Informe o nome da empresa.');
    if (doc && !(doc.length === 14 ? cnpjOk(doc) : doc.length === 11 ? cpfOk(doc) : false)) return err('CNPJ ou CPF inválido. Confira os números ou deixe em branco.');
    const ant = S.esForm.id ? empDe(S.esForm.id) : null;
    if (doc && empresas().some(x => x.doc === doc && (!ant || x.id !== ant.id))) return err('Já existe uma empresa com esse CNPJ/CPF.');
    const cfg = lerCfg('esf'); if (isNaN(E().minutosDia(cfg.entrada, cfg.saida, cfg.intervalo))) return err('Confira o horário de entrada, saída e intervalo.');
    const funcionarios = mesclarFuncs(ant ? ant.funcionarios : [], $('#esfFuncs') ? $('#esfFuncs').value : '');
    const o = { ...(ant || {}), id:ant ? ant.id : uid(), doc, razao, fantasia:val('esfFant'), ...cfg, funcionarios, ativo:$('#esfAtivo') ? $('#esfAtivo').checked : true, atualizado_em:isoNow(), ...(ant ? {} : { criado_em:isoNow() }) };
    if (await safe(() => put('es_empresas', o), ant ? 'Empresa salva.' : 'Empresa cadastrada.')) closeModal();
  }
  async function buscarReceita(){
    const m = $('#esfMsg'), c = dig(val('esfDoc'));
    if (c.length !== 14 || !cnpjOk(c)){ if (m) m.textContent = 'Digite um CNPJ válido para buscar.'; return; }
    if (m) m.textContent = 'Buscando na Receita…';
    try {
      const j = await consultaCnpj(c, t => { if (m) m.textContent = t; });
      if (!j){ if (m) m.textContent = 'CNPJ não encontrado.'; return; }
      $('#esfRazao').value = j.razao_social || ''; if (j.nome_fantasia) $('#esfFant').value = j.nome_fantasia;
      if (m) m.textContent = '✓ Dados da Receita preenchidos.';
    } catch(err){ if (m) m.textContent = err.message || 'A Receita não respondeu agora.'; }
  }

  function formConfig(e){
    const mes = mesSel(), x = escalaDe(e.id, mes), c = x || cfgDe(e);
    S.esCfg = { id:e.id };
    openModal(`${mhead('Tipo e horário da escala')}
      <p class="small" style="margin-top:0">${esc(nomeEmp(e))} · ${mesNome(mes)}</p>
      ${camposCfg(c, 'esc')}
      <label class="esm-chk"><input type="checkbox" id="escPadrao" checked> Usar também como padrão da empresa nos próximos meses</label>
      ${x ? '<p class="msg info" style="margin-top:10px">Mudando o <b>tipo</b> ou o <b>domingo de folga</b>, a escala do mês é refeita e as trocas feitas à mão se perdem. Mudando só o horário, os dias continuam como estão.</p>' : ''}
      <div id="errM"></div><div class="actions"><button class="btn pri" data-act="esCfgSalvar">${x ? 'Aplicar' : 'Gerar escala'}</button></div>`);
  }
  async function salvarConfig(){
    const e = empDe(S.esCfg.id), mes = mesSel(), x = escalaDe(e.id, mes), cfg = lerCfg('esc');
    if (isNaN(E().minutosDia(cfg.entrada, cfg.saida, cfg.intervalo))){ $('#errM').innerHTML = '<div class="msg err">Confira o horário de entrada, saída e intervalo.</div>'; return; }
    if ($('#escPadrao') && $('#escPadrao').checked) await safe(() => put('es_empresas', { ...e, ...cfg, atualizado_em:isoNow() }));
    let novo;
    if (x && x.tipo === cfg.tipo && (cfg.tipo !== '5x2rev' || +x.ciclo === +cfg.ciclo)) novo = { ...x, ...cfg, salvo_em:isoNow(), por_nome:quemSou() };
    else novo = novaEscala({ ...e, ...cfg }, mes, cfg);
    if (await safe(() => put('es_escalas', novo), x ? 'Escala atualizada.' : 'Escala gerada.')) closeModal();
  }

  /* ======================= PDF e planilha ======================= */
  function imprimir(x){
    const e = empDe(x.empresa_id) || {}, conta = paraConta(x), m = minDia(x), r = E().resumir(conta, m), w = window.open('', '_blank');
    if (!w) return toast('Permita a abertura de janelas para gerar o PDF.');
    const escr = emp() || {};
    w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Escala ${esc(nomeEmp(e))} · ${mesNome(x.mes)}</title><style>
      @page{size:A4 landscape;margin:10mm}body{font-family:Inter,Arial,sans-serif;color:#0A1630;margin:0}${CSS_TAB}
      h1{font-size:18px;margin:0}.sb{font-size:12px;color:#4A5875;margin:4px 0 10px}.es-t{font-size:10px;width:100%}.es-t .nm{min-width:0;position:static}.es-c{width:18px;height:16px;margin:1px auto;font-size:9px;cursor:default}
      .es-t thead th{min-width:0;padding:3px 0}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}.ass{display:grid;grid-template-columns:repeat(3,1fr);gap:28px 30px;margin-top:34px;font-size:11px}.ass div{border-top:1px solid #0A1630;padding-top:4px;text-align:center}
      .bar{margin:12px 0}.bar button{font:inherit;padding:8px 16px;border-radius:10px;border:0;background:#0A1630;color:#fff;cursor:pointer}@media print{.bar{display:none}}</style></head><body>
      <div class="bar"><button onclick="print()">Imprimir / salvar PDF</button></div>
      <h1>${esc(nomeEmp(e))} · Escala de trabalho de ${mesNome(x.mes)}</h1>
      <div class="sb">${e.doc ? esc(fmtDoc(e.doc)) + ' · ' : ''}${esc(nomeTipo(x.tipo))} · jornada ${esc(x.entrada)} às ${esc(x.saida)}, intervalo ${esc(x.intervalo)} (${E().fmtH(m)} por dia) · T = trabalho · F = folga</div>
      <div class="es-w">${tabela(x, conta, r, false)}</div>
      <div class="ass">${conta.linhas.map(l => `<div>${esc(l.nome)}</div>`).join('')}<div>Responsável pela empresa</div></div>
      <p style="font-size:9px;color:#6A7690;margin-top:18px">Elaborada por ${esc(escr.fantasia || escr.razao || 'escritório')} com o NotaOne</p></body></html>`);
    w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch(_){} }, 400);
  }
  function planilha(x){
    const e = empDe(x.empresa_id) || {}, b = new Blob([E().csv(paraConta(x), minDia(x))], { type:'text/csv;charset=utf-8' }), a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = 'escala-' + semAcento(nomeEmp(e)).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + x.mes + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  /* ======================= estilo ======================= */
  const CSS_TAB = `.es-w{overflow-x:auto;border:1px solid #E6EAF1;border-radius:14px}
    .es-t{border-collapse:separate;border-spacing:0;font-size:12.5px;min-width:100%}
    .es-t th,.es-t td{padding:0;text-align:center;border-bottom:1px solid #EEF1F6}
    .es-t thead th{background:#F8FAFD;font-weight:700;color:#4A5875;padding:6px 0;min-width:30px;line-height:1.15}.es-t thead th small{display:block;font-weight:600;font-size:10.5px;color:#8792A8}
    .es-t th.fds{background:#EEF2F8}.es-t th.dom small{color:#C2362F}
    .es-t .nm{position:sticky;left:0;background:#fff;text-align:left;padding:6px 12px;font-weight:700;white-space:nowrap;z-index:1;border-right:1px solid #EEF1F6;min-width:130px}
    .es-t thead .nm{background:#F8FAFD}
    .es-c{width:26px;height:24px;margin:3px auto;border-radius:7px;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:11px;cursor:pointer;user-select:none;border:0;font-family:inherit;padding:0;min-height:0}
    .es-c.T{background:#E3EAF8;color:#0A1630}.es-c.F{background:#C6F432;color:#0A1630}
    .es-t .es-tot{font-weight:700;padding:0 8px;white-space:nowrap;color:#0A1630}.es-t thead .es-tot{font-size:11px}
    .es-t tr.cob td{background:#F8FAFD;font-weight:700;color:#4A5875;padding:6px 0}.es-t tr.cob .zero{color:#C2362F}`;
  function estilo(){
    if (document.getElementById('esmEstilo')) return;
    const s = document.createElement('style'); s.id = 'esmEstilo';
    s.textContent = CSS_TAB + `
      .esm .es-c:hover{outline:2px solid #0A1630}
      .es-av{margin-top:12px;display:flex;flex-direction:column;gap:6px}.es-av div{border-radius:12px;padding:9px 14px;font-size:14px;line-height:1.45}
      .es-av .alto{background:#FFF1F0;color:#A1271F}.es-av .medio{background:#FFF4DB;color:#8A5A00}.es-av .info{background:#EEF3FC;color:#24406E}.es-av .ok{background:#EEFAF3;color:#0b5f43}
      .esm-mes{display:flex;align-items:center;gap:6px}.esm-mes b{min-width:150px;text-align:center;font-family:'Space Grotesk',Inter,sans-serif}
      .esm-chk{display:flex!important;gap:8px;align-items:center;font-weight:600;font-size:14px;margin-top:8px;cursor:pointer}.esm-chk input{width:auto!important;min-height:0!important;margin:0;flex:0 0 auto}
      .esm-lista{display:flex;flex-direction:column}.esm-it{display:flex;align-items:center;gap:12px;padding:10px 4px;border-bottom:1px solid #EEF1F6;cursor:pointer}.esm-it:last-child{border:0}.esm-it:hover{background:#F8FAFD}
      .esm-ini{flex:0 0 38px;height:38px;border-radius:12px;color:#fff;font-weight:800;font-size:14px;display:flex;align-items:center;justify-content:center}
      .esm-d{flex:1;min-width:0}.esm-d b{display:block;font-size:15px}.esm-d span{font-size:12.5px;color:#5a6478}.esm-s{flex:0 0 auto}.esm-ina{opacity:.55}
      .tag.esm-n{background:#EEF1F6;color:#4A5875}
      .esm-falta{display:flex;align-items:center;gap:14px;flex-wrap:wrap;background:#0A1630;color:#fff}.esm-falta>div{flex:1;min-width:220px}.esm-falta b{display:block;font-size:16px}.esm-falta span{font-size:13.5px;color:#C9D3E6}
      .esm-falta .btn.pri{background:#C6F432;color:#0A1630;border-color:#C6F432}
      .esm-vazio{text-align:center;padding:30px 20px}.esm-vazio h3{margin:0 0 6px}.esm-vazio p{color:#4A5875;margin:0 0 16px}
      .esm-ac{display:flex;gap:8px;flex-wrap:wrap;justify-content:inherit}.esm-vazio .esm-ac{justify-content:center}
      .esm-cab{display:flex;gap:12px;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;font-size:14px}
      .esm-h4{margin:14px 0 4px;font-size:13px;text-transform:uppercase;letter-spacing:.5px;color:#4A5875}
      @media(max-width:700px){.esm-mes b{min-width:0;font-size:14px}.es-t .nm{min-width:96px;padding:6px 8px}}`;
    document.head.appendChild(s);
  }
  const iniciais = n => String(n || '?').split(/\s+/).filter(w => w.length > 2 || /^[A-Z]/.test(w)).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
  const CORES = ['#0A1630', '#257de0', '#6a4ce2', '#0ea5a4', '#13804a', '#b07800', '#c2362f', '#8a4fd0'];
  const corDe = id => CORES[[...String(id)].reduce((s, ch) => s + ch.charCodeAt(0), 0) % CORES.length];

  /* ======================= campos e ações ======================= */
  if (typeof document !== 'undefined'){
    const ativo = () => modServ() && modServ().id === 'escala';
    document.addEventListener('input', ev => {
      const t = ev.target; if (!ativo()) return;
      if (t.id === 'esBusca'){ S.esBusca = t.value; render(); const c = $('#esBusca'); if (c){ c.focus(); c.setSelectionRange(c.value.length, c.value.length); } }
      else if (/^(esf|esc)(Ent|Sai|Int)$/.test(t.id)){ const p = t.id.slice(0, 3), h = $('#' + p + 'Horas'); if (h) h.textContent = textoHoras(lerCfg(p)); }
    });
    document.addEventListener('change', ev => {
      const t = ev.target; if (!ativo()) return;
      if (/^(esf|esc)Tipo$/.test(t.id)){ const p = t.id.slice(0, 3), d = PADRAO[t.value] || PADRAO['5x2'];
        $('#' + p + 'Ent').value = d[0]; $('#' + p + 'Sai').value = d[1]; $('#' + p + 'Int').value = d[2];
        const b = $('#' + p + 'CicloBox'); if (b) b.style.display = t.value === '5x2rev' ? '' : 'none';
        const h = $('#' + p + 'Horas'); if (h) h.textContent = textoHoras(lerCfg(p)); }
    });
  }

  async function acoes(a, t, id){
    switch (a){
      case 'esMes': { const d = Number(t.dataset.d); S.esMes = somaMes(mesSel(), d); if (S.esMes === mesAtual()) S.esMes = null; render(); return true; }
      case 'esAbrir': S.esEmp = id; S.tab = 'es_escalas'; render(); window.scrollTo(0, 0); return true;
      case 'esAbrirMes': S.esEmp = id; S.esMes = t.dataset.m === mesAtual() ? null : t.dataset.m; S.tab = 'es_escalas'; render(); window.scrollTo(0, 0); return true;
      case 'esVoltar': S.esEmp = null; render(); return true;
      case 'esGerar': { const e = empDe(id); if (e) await safe(() => put('es_escalas', novaEscala(e, mesSel())), 'Escala gerada. Confira e ajuste os dias com um clique.'); return true; }
      case 'esGerarTodas': {
        const mes = mesSel(), L = ativas().filter(e => !escalaDe(e.id, mes) && funcsAtivos(e).length);
        if (!L.length || !confirm(`Gerar ${L.length} escala${L.length > 1 ? 's' : ''} de ${mesNome(mes)} com o tipo e o horário padrão de cada empresa?`)) return true;
        let ok = 0; for (const e of L){ try { await put('es_escalas', novaEscala(e, mes)); ok++; } catch(err){ console.error(err); } }
        toast(`${ok} escala${ok === 1 ? '' : 's'} gerada${ok === 1 ? '' : 's'}.`); render(); return true; }
      case 'esRefazer': { const e = empDe(id), x = e && escalaDe(e.id, mesSel());
        if (!e || !confirm('Refazer a escala do mês? As trocas feitas à mão nesta escala se perdem.')) return true;
        await safe(() => put('es_escalas', novaEscala(e, mesSel(), x ? { tipo:x.tipo, entrada:x.entrada, saida:x.saida, intervalo:x.intervalo, ciclo:x.ciclo } : null)), 'Escala refeita.'); return true; }
      case 'esIncluir': { const e = empDe(id), x = e && escalaDe(e.id, mesSel()); if (!x) return true;
        const novos = novosSemEscala(e, x).map(f => f.id), add = montarLinhas(e, x, x.mes, novos);
        await safe(() => put('es_escalas', { ...x, linhas:[...x.linhas, ...add], salvo_em:isoNow(), por_nome:quemSou() }), 'Funcionário incluído na escala.'); return true; }
      case 'esCel': { const x = (S.es_escalas || []).find(z => z.id === id); if (!x) return true;
        const i = +t.dataset.i, k = +t.dataset.k, linhas = x.linhas.map(l => ({ ...l }));
        const c = linhas[i].cel.split(''); c[k] = c[k] === 'T' ? 'F' : 'T'; linhas[i].cel = c.join('');
        await safe(() => put('es_escalas', { ...x, linhas, salvo_em:isoNow(), por_nome:quemSou() })); return true; }
      case 'esConfig': { const e = empDe(id); if (e) formConfig(e); return true; }
      case 'esCfgSalvar': await salvarConfig(); return true;
      case 'esPdf': { const x = (S.es_escalas || []).find(z => z.id === id); if (x) imprimir(x); return true; }
      case 'esCsv': { const x = (S.es_escalas || []).find(z => z.id === id); if (x) planilha(x); return true; }
      case 'esEmpNova': formEmpresa(); return true;
      case 'esEmpEditar': { const e = empDe(id); if (e) formEmpresa({ ...e }); return true; }
      case 'esEmpSalvar': await salvarEmpresa(); return true;
      case 'esReceita': await buscarReceita(); return true;
      case 'esEmpExcluir': { const e = empDe(id); if (!e || !confirm(`Excluir ${nomeEmp(e)}? As escalas já feitas desta empresa ficam guardadas. Prefira desmarcar "Empresa ativa".`)) return true;
        if (await safe(() => del('es_empresas', id), 'Empresa excluída.')){ closeModal(); if (S.esEmp === id) S.esEmp = null; } return true; }
    }
    return false;
  }

  /* ======================= exemplo do modo de teste ======================= */
  function demoDados(add, dh){
    const f = (nomes) => nomes.map((nome, i) => ({ id:'f' + i + nome.slice(0, 3).toLowerCase(), nome, ativo:true }));
    const EMP = [
      { id:'e1', doc:'11222333000181', razao:'MERCADINHO BOM PRECO LTDA', fantasia:'Mercadinho Bom Preço', tipo:'5x2rev', entrada:'08:00', saida:'17:24', intervalo:'01:00', ciclo:3, funcionarios:f(['Ana Souza', 'Bruno Lima', 'Carla Mendes', 'Diego Rocha', 'Elaine Costa', 'Fábio Nunes']) },
      { id:'e2', doc:'45997418000153', razao:'CLINICA SORRIR LTDA', fantasia:'Clínica Sorrir', tipo:'5x2', entrada:'08:00', saida:'17:24', intervalo:'01:00', ciclo:3, funcionarios:f(['Gabriela Melo', 'Helena Dias', 'Igor Freitas']) },
      { id:'e3', doc:'19131243000197', razao:'POSTO AVENIDA LTDA', fantasia:'Posto Avenida', tipo:'12x36', entrada:'07:00', saida:'19:00', intervalo:'01:00', ciclo:3, funcionarios:f(['João Batista', 'Kleber Santos', 'Luana Prado', 'Marcos Vieira']) },
      { id:'e4', doc:'33683111000107', razao:'PADARIA PAO QUENTE LTDA', fantasia:'Padaria Pão Quente', tipo:'5x2rev', entrada:'06:00', saida:'15:24', intervalo:'01:00', ciclo:2, funcionarios:f(['Nair Lopes', 'Otávio Reis', 'Paula Teixeira', 'Rafael Moura']) }
    ];
    EMP.forEach(e => add('es_empresas', { ...e, ativo:true, criado_em:dh(-30) }));
    // escala do mês atual já pronta para o mercadinho e para a clínica (a da clínica com um sábado trabalhado, para mostrar o aviso)
    const mes = mesAtual(), quem = 'Joana Lima';
    const m1 = novaEscala(EMP[0], mes); add('es_escalas', { ...m1, salvo_em:dh(-3), por_nome:quem });
    const m2 = novaEscala(EMP[1], mes), dias = E().diasDoMes(mes), sab = dias.findIndex((d, k) => d.dow === 5 && k > 6);
    if (sab >= 0){ const c = m2.linhas[0].cel.split(''); c[sab] = 'T'; m2.linhas[0].cel = c.join(''); }
    add('es_escalas', { ...m2, salvo_em:dh(-2), por_nome:'Administrador' });
  }

  return {
    id:'escala', nome:'Escala de trabalho',
    cols:['es_empresas', 'es_escalas'],
    // o funcionário do escritório não tem o Início do sistema: ganha o Início do módulo
    get abas(){ return [...(S.papel === 'operador' ? [['es_inicio', 'Início', true]] : []), ['es_escalas', 'Escalas', true], ['es_empresas_v', 'Empresas', true]]; },
    esconder:['nfe', 'clientes', 'venda', 'notas', 'compras', 'produtos', 'caixa', 'financeiro', 'relatorios'],
    views:{ es_inicio:pg(inicioHtml), es_escalas:pg(vEscalas), es_empresas_v:pg(vEmpresas) },
    icones:{ es_inicio:'<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>', es_escalas:'<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/>',
      es_empresas_v:'<path d="M3 21h18M5 21V7l7-4 7 4v14"/><path d="M9 21v-6h6v6"/>' },
    perm:{ esEmpExcluir:'empresa' },
    acoes, inicioHtml:pg(inicioHtml), demoDados,
    equipeTextos:() => ({ titulo:'Equipe do escritório', um:'funcionário', Um:'Funcionário', varios:'funcionários', renomear:true,
      texto:'Cada funcionário do escritório entra com o nome e a senha dele (sem e-mail), cadastra as empresas e monta as escalas. Ele não vê os dados do escritório.' }),
    _teste:{ mesclarFuncs, montarLinhas, cfgDe, novaEscala, paraConta, somaMes, novosSemEscala } // usado pelos testes automáticos
  };
});
