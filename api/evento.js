// POST /api/evento — consultar, cancelar, carta de correção e inutilização.
// Também atende o Emissor de NFS-e (tipo:'nfse', api/_nfse.js) e o webhook da Notaas (cabeçalho X-Notaas-Event).
import { acaoNfse, webhookNotaas } from './_nfse.js';
import { rota, Falha, usuario, papelDe, sb, getDoc, putDoc, rpc, focus as focusAmb, statusDe, resumoFocus, mensagemFocus, isoBR, ambienteEmp, focusBase } from './_lib.js';

const SO_GERENTE = ['cancelar','cce','inutilizar'];

export default rota(async (req, b) => {
  // aviso da Notaas (nota de serviço autorizada/recusada/cancelada): só dispara uma nova consulta da nota
  if ((req.headers && req.headers['x-notaas-event']) || /^nfse\./.test(String(b.event || ''))) return webhookNotaas(b);
  const u = await usuario(req);
  const { empresa_id, tipo } = b;
  if (!empresa_id || !tipo) throw new Falha('Requisição incompleta.');
  // NFS-e recebidas: por enquanto só o administrador do NotaOne usa (pedido do Lucas, 09/12/2026)
  if (tipo === 'nfse' && /^recebida/.test(String(b.acao || ''))){
    const adm = await sb('/rest/v1/admins?select=user_id&user_id=eq.' + encodeURIComponent(u.id));
    if (!(adm && adm.length)) throw new Falha('A busca de NFS-e recebidas ainda está em teste e é só para o administrador do NotaOne.', 403);
    return acaoNfse(req, b, u, 'admin');
  }
  const papel = await papelDe(empresa_id, u.id);
  if (!papel) throw new Falha('Você não tem acesso a esta empresa.', 403);
  if (tipo === 'nfse') return acaoNfse(req, b, u, papel);
  if (SO_GERENTE.includes(tipo) && papel === 'operador') throw new Falha('Essa ação é só para gerente ou dono.', 403);

  let amb = 'homologacao'; const focus = (m, p, b) => focusAmb(m, p, b, { amb });
  if (tipo === 'inutilizar'){
    const emp = await getDoc('empresas/' + empresa_id); amb = ambienteEmp(emp);
    const modelo = b.modelo === '55' ? '55' : '65', serie = String(parseInt(b.serie)), ini = parseInt(b.ini), fim = parseInt(b.fim);
    const just = String(b.justificativa || '').replace(/\s+/g, ' ').trim();
    if (!(ini > 0) || !(fim >= ini) || fim - ini >= 10000) throw new Falha('Faixa de numeração inválida.');
    if (just.length < 15) throw new Falha('A justificativa precisa ter pelo menos 15 caracteres.');
    const r = await focus('POST', `/v2/${modelo === '65' ? 'nfce' : 'nfe'}/inutilizacao`,
      { cnpj:emp.cnpj, serie, numero_inicial:String(ini), numero_final:String(fim), justificativa:just });
    if (!(r.status >= 200 && r.status < 300) || (r.body.status && r.body.status !== 'autorizado'))
      return { ok:false, mensagem:mensagemFocus(r.body) || `A SEFAZ não confirmou (HTTP ${r.status}).` };
    const doc = { modelo, serie, ini, fim, justificativa:just, em:isoBR(), por:u.id, ambiente:amb, focus:resumoFocus(r.body) };
    await putDoc(`empresas/${empresa_id}/inutilizacoes/${modelo}-${serie}-${ini}-${fim}${amb === 'producao' ? '-p' : ''}`, doc, u.id);
    const sc = modelo === '65' ? 'serie_nfce' : 'serie_nfe';
    if (String(emp[sc]) === serie) await rpc('ajustar_proximo', { e:empresa_id, campo:modelo === '65' ? 'prox_nfce' : 'prox_nfe', minimo:fim + 1 });
    return { ok:true, inutilizacao:doc };
  }

  const path = `empresas/${empresa_id}/notas/${b.ref}`;
  const n = b.ref ? await getDoc(path) : null;
  if (!n) throw new Falha('Nota não encontrada.', 404);
  amb = n.ambiente === 'producao' ? 'producao' : 'homologacao'; // cada nota volta ao ambiente em que foi emitida
  // venda sem nota (empresa com CPF): não existe na SEFAZ — só consultar (devolve como está) e cancelar (aqui mesmo)
  if (n.modelo === '99'){
    if (tipo === 'consultar') return { ok:true, nota:n };
    if (tipo !== 'cancelar') throw new Falha('Venda sem nota fiscal não tem essa opção.');
    if (n.status !== 'autorizada') throw new Falha('Esta venda já está cancelada.');
    const just = String(b.justificativa || '').replace(/\s+/g, ' ').trim();
    if (just.length < 5) throw new Falha('Escreva o motivo do cancelamento (pelo menos 5 letras).');
    n.status = 'cancelada'; n.justificativa = just; n.cancelada_em = isoBR(); n.cancelada_por = u.id;
    n.eventos = [...(n.eventos || []), { tipo:'cancelamento', texto:just, em:n.cancelada_em }];
    await putDoc(path, n, u.id);
    await rpc('aplicar_estoque_nota', { e:empresa_id, p_ref:n.ref, desfazer:true });
    return { ok:true, nota:n };
  }
  const base = `/v2/${n.modelo === '65' ? 'nfce' : 'nfe'}/${encodeURIComponent(n.ref)}`;

  if (tipo === 'consultar'){
    const r = await focus('GET', base);
    if (r.status === 200){
      n.status = statusDe(r.body); n.focus = { ...resumoFocus(r.body), http:r.status };
      if (r.body.chave_nfe) n.chave = String(r.body.chave_nfe).replace(/\D/g, '');
      await putDoc(path, n, u.id);
      if (n.status === 'autorizada') await rpc('aplicar_estoque_nota', { e:empresa_id, p_ref:n.ref, desfazer:false });
      if (n.status === 'cancelada') await rpc('aplicar_estoque_nota', { e:empresa_id, p_ref:n.ref, desfazer:true });
    }
    return { ok:r.status === 200, nota:n, mensagem:mensagemFocus(r.body) };
  }

  if (n.status !== 'autorizada') throw new Falha('Só é possível fazer isso com nota autorizada.');

  if (tipo === 'cancelar'){
    const just = String(b.justificativa || '').replace(/\s+/g, ' ').trim();
    if (just.length < 15) throw new Falha('A justificativa precisa ter pelo menos 15 caracteres.');
    const r = await focus('DELETE', base, { justificativa:just });
    if (r.body.status !== 'cancelado') return { ok:false, nota:n, mensagem:mensagemFocus(r.body) || `A SEFAZ não confirmou o cancelamento (HTTP ${r.status}).` };
    n.status = 'cancelada'; n.justificativa = just; n.cancelada_em = isoBR();
    n.eventos = [...(n.eventos || []), { tipo:'cancelamento', texto:just, em:n.cancelada_em, focus:resumoFocus(r.body) }];
    await putDoc(path, n, u.id);
    await rpc('aplicar_estoque_nota', { e:empresa_id, p_ref:n.ref, desfazer:true });
    return { ok:true, nota:n };
  }

  if (tipo === 'email'){
    const emails = (Array.isArray(b.emails) ? b.emails : []).map(m => String(m).trim()).filter(m => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m)).slice(0, 10);
    if (!emails.length) throw new Falha('Informe um e-mail válido.');
    const r = await focus('POST', base + '/email', { emails });
    if (!(r.status >= 200 && r.status < 300)) return { ok:false, mensagem:mensagemFocus(r.body) || `A Focus não enviou o e-mail (HTTP ${r.status}).` };
    n.enviada_para = [...new Set([...(n.enviada_para || []), ...emails])];
    await putDoc(path, n, u.id);
    return { ok:true, nota:n };
  }

  if (tipo === 'cce'){
    if (n.modelo !== '55') throw new Falha('Carta de correção só existe para NF-e.');
    const texto = String(b.texto || '').replace(/\s+/g, ' ').trim();
    if (texto.length < 15 || texto.length > 1000) throw new Falha('O texto precisa ter entre 15 e 1.000 caracteres.');
    const seq = (n.eventos || []).filter(e => e.tipo === 'cce').length + 1;
    if (seq > 20) throw new Falha('Esta nota já tem 20 cartas de correção.');
    const r = await focus('POST', base + '/carta_correcao', { correcao:texto });
    if (r.body.status !== 'autorizado') return { ok:false, nota:n, mensagem:mensagemFocus(r.body) || `A SEFAZ não confirmou a carta (HTTP ${r.status}).` };
    // protocolo e data de registro do evento (vão impressos no PDF da carta): lidos do XML da carta, se a Focus já tiver
    const ev = { tipo:'cce', seq, texto, em:isoBR(), focus:resumoFocus(r.body) };
    try {
      if (r.body.caminho_xml_carta_correcao){
        const c = r.body.caminho_xml_carta_correcao, x = await fetch(/^https?:/.test(c) ? c : focusBase(n.ambiente === 'producao' ? 'producao' : 'homologacao') + c);
        const xml = x.ok ? await x.text() : '';
        const tag = t => (xml.match(new RegExp('<' + t + '>([^<]+)</' + t + '>')) || [])[1] || '';
        if (tag('nProt')) ev.protocolo = tag('nProt');
        if (tag('dhRegEvento')) ev.registro = tag('dhRegEvento');
      }
    } catch(_){}
    n.eventos = [...(n.eventos || []), ev];
    await putDoc(path, n, u.id);
    return { ok:true, nota:n };
  }

  throw new Falha('Tipo de evento desconhecido.');
});
