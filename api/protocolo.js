// POST /api/protocolo — módulo Protocolos de serviços (pedido do Lucas, 30/11/2026)
//  - consultar (PÚBLICO, sem login): o cliente digita o nº do protocolo na página /acompanhar e vê o andamento.
//    Só sai o que o cliente pode ver (nada de anotação interna, CPF completo ou documentos não entregues).
//  - anexar / link / remover (equipe da empresa): documentos no Storage do Supabase, bucket privado "protocolos".
//    O arquivo nunca fica público: o download é por link assinado que vale poucos minutos.
import { rota, Falha, usuario, papelDe, sb, getDoc, env } from './_lib.js';

const BUCKET = 'protocolos';
const MAX_BYTES = 3 * 1024 * 1024;
const ETAPAS = ['recebido', 'analise', 'documentos', 'andamento', 'concluido', 'cancelado'];

// "2026-7k4p9q", "2026 7K4P9Q", "20267K4P9Q" → "2026-7K4P9Q"
export const normCodigo = c => String(c || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/^(\d{4})([0-9A-Z]{6})$/, '$1-$2');
const codigoValido = c => /^\d{4}-[0-9A-Z]{6}$/.test(c);
// nome do arquivo sem acento, espaço ou barra (vai no caminho do Storage)
const nomeSeguro = n => String(n || 'arquivo').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.\-]+/g, '_').replace(/^_+|_+$/g, '').slice(-80) || 'arquivo';
const mascaraDoc = d => { d = String(d || '').replace(/\D/g, ''); return d.length === 11 ? `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**` : d.length === 14 ? `${d.slice(0, 2)}.***.***/${d.slice(8, 12)}-**` : ''; };

async function storage(method, caminho, { body, tipo } = {}){
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  const r = await fetch(env('SUPABASE_URL') + '/storage/v1/object/' + caminho, {
    method, headers:{ apikey:key, ...(key.startsWith('eyJ') ? { Authorization:'Bearer ' + key } : {}), ...(tipo ? { 'Content-Type':tipo } : {}), ...(method === 'POST' && body instanceof Buffer ? { 'x-upsert':'false' } : {}) },
    body:body instanceof Buffer ? body : body === undefined ? undefined : JSON.stringify(body)
  });
  const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch { j = t; }
  if (!r.ok) throw new Falha('Erro ao guardar o documento: ' + ((j && (j.message || j.error)) || r.status), 500);
  return j;
}
const caminhoDoc = c => c.split('/').map(encodeURIComponent).join('/');
export async function linkAssinado(caminho, segundos = 600){
  const j = await storage('POST', 'sign/' + BUCKET + '/' + caminhoDoc(caminho), { body:{ expiresIn:segundos }, tipo:'application/json' });
  const u = j && (j.signedURL || j.signedUrl); if (!u) throw new Falha('Não foi possível gerar o link do documento.', 500);
  return env('SUPABASE_URL') + '/storage/v1' + (u.startsWith('/') ? u : '/' + u);
}

// o que o cliente vê na página de acompanhamento
export async function consultar(codigo){
  codigo = normCodigo(codigo);
  if (!codigoValido(codigo)) throw new Falha('Confira o número do protocolo (ex.: 2026-7K4P9Q).', 400);
  const rows = await sb('/rest/v1/docs?select=path,empresa_id,data&col=like.' + encodeURIComponent('empresas/*/pr_protocolos') + '&data->>codigo=eq.' + encodeURIComponent(codigo) + '&limit=1');
  const d = Array.isArray(rows) && rows[0];
  if (!d) throw new Falha('Protocolo não encontrado. Confira o número digitado.', 404);
  const p = d.data || {}, e = (await getDoc('empresas/' + d.empresa_id)) || {};
  // a empresa escolhe se o cliente acompanha on-line (padrão: desligado — só administrador e executor acompanham)
  if (!e.protocolo_publico || !p.codigo) throw new Falha('Protocolo não encontrado. Confira o número digitado.', 404);
  const docs = [];
  for (const a of (p.anexos || []).filter(a => a.entregar && a.caminho && String(a.caminho).startsWith(d.empresa_id + '/'))){
    try { docs.push({ nome:a.nome, tamanho:a.tamanho || null, em:a.em || null, url:await linkAssinado(a.caminho, 3600) }); } catch { /* um arquivo com problema não derruba a página */ }
  }
  return {
    ok:true,
    protocolo:{ codigo:p.codigo, servico:p.servico || '', descricao:p.descricao || '', etapa:ETAPAS.includes(p.etapa) ? p.etapa : 'recebido',
      cliente:String(p.cliente_nome || '').trim().split(/\s+/)[0] || '', documento:mascaraDoc(p.cpf), aberto_em:p.criado_em || null, prazo:p.prazo || null,
      concluido_em:p.concluido_em || null, cancelado_em:p.cancelado_em || null,
      historico:(p.historico || []).map(h => ({ etapa:h.etapa, obs:h.obs || '', em:h.em })), documentos:docs },
    empresa:{ nome:e.fantasia || e.razao || '', telefone:e.telefone || '', cidade:[e.municipio, e.uf].filter(Boolean).join('/') }
  };
}

export default rota(async (req, b) => {
  const acao = b.acao || 'consultar';
  if (acao === 'consultar') return consultar(b.codigo);

  const u = await usuario(req);
  const { empresa_id } = b;
  if (!empresa_id) throw new Falha('Requisição incompleta.');
  const papel = await papelDe(empresa_id, u.id);
  if (!papel) throw new Falha('Sem acesso a esta empresa.', 403);
  // o caminho do arquivo sempre começa pela empresa: ninguém mexe em documento de outra empresa
  const meu = c => typeof c === 'string' && c.startsWith(empresa_id + '/') && !c.includes('..');

  if (acao === 'anexar'){
    const pid = String(b.protocolo_id || '').replace(/[^\w-]/g, '');
    if (!pid) throw new Falha('Protocolo não informado.');
    const buf = Buffer.from(String(b.conteudo || ''), 'base64');
    if (!buf.length) throw new Falha('Arquivo vazio.');
    if (buf.length > MAX_BYTES) throw new Falha('O arquivo passa de 3 MB. Diminua e tente de novo.', 413);
    const caminho = `${empresa_id}/${pid}/${Date.now().toString(36)}-${nomeSeguro(b.nome)}`;
    await storage('POST', BUCKET + '/' + caminhoDoc(caminho), { body:buf, tipo:String(b.tipo || 'application/octet-stream').slice(0, 100) });
    return { ok:true, caminho, tamanho:buf.length };
  }
  if (acao === 'link'){
    if (!meu(b.caminho)) throw new Falha('Documento não encontrado.', 404);
    return { ok:true, url:await linkAssinado(b.caminho, 600) };
  }
  if (acao === 'remover'){
    if (!meu(b.caminho)) throw new Falha('Documento não encontrado.', 404);
    if (!['dono', 'gerente'].includes(papel)) throw new Falha('Só o gerente ou o dono exclui documentos.', 403);
    try { await storage('DELETE', BUCKET + '/' + caminhoDoc(b.caminho)); } catch (err) { if (!/not.?found|404/i.test(err.message)) throw err; }
    return { ok:true };
  }
  throw new Falha('Ação desconhecida.');
});
