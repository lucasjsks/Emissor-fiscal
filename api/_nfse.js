// Emissor de NFS-e para escritórios de contabilidade (módulo Serviço › NFS-e; pedido do Lucas, 02/12/2026).
// Fala com a API da Notaas (https://docs.notaas.com.br), que emite a NFS-e do Padrão Nacional.
// Entra pela rota /api/evento com tipo:'nfse' (a Vercel grátis aceita no máximo 12 funções em api/: por isso o "_").
//
// Como fica na Notaas: a conta (organização) é do NotaOne; cada EMPRESA CLIENTE do escritório vira um "projeto"
// (POST /org/projects) com a sua própria chave de emissão (ntaas_…), guardada só no servidor em
// empresas/<escritório>/segredos/notaas_<cliente> (a tela não lê "segredos").
// Certificado: o do ESCRITÓRIO (procuração eletrônica da Receita, serviço 00233) vai para cada empresa cliente com
// allowProxy; ou o certificado A1 da PRÓPRIA empresa cliente. O arquivo e a senha nunca são gravados no NotaOne.
// A emissão é assíncrona: a Notaas devolve um invoiceId; a situação vem pela consulta (a tela consulta sozinha)
// e pelo webhook (POST /api/evento com o cabeçalho X-Notaas-Event), que só dispara uma nova consulta.
//
// Variáveis da Vercel: NOTAAS_ORG_TOKEN (Organization Token ntaas_org_… criado no painel da Notaas).
import { Falha, env, getDoc, putDoc, putDocs, sb, rpc, isoBR } from './_lib.js';

import { zipar } from './_zip.js';
export const NOTAAS = 'https://platform.notaas.com.br/api/v1';

const dig = s => String(s || '').replace(/\D/g, '');
const txt = (s, n = 200) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const r2 = v => Math.round((Number(v) || 0) * 100) / 100;
export function docValido(d){
  d = dig(d);
  if (d.length === 11){ if (/^(\d)\1+$/.test(d)) return false;
    const dv = k => { let s = 0; for (let i = 0; i < k; i++) s += +d[i] * (k + 1 - i); const r = s * 10 % 11; return r === 10 ? 0 : r; };
    return dv(9) === +d[9] && dv(10) === +d[10]; }
  if (d.length === 14){ if (/^(\d)\1+$/.test(d)) return false;
    const dv = k => { const p = k === 12 ? [5,4,3,2,9,8,7,6,5,4,3,2] : [6,5,4,3,2,9,8,7,6,5,4,3,2]; let s = 0; for (let i = 0; i < k; i++) s += +d[i] * p[i]; const r = s % 11; return r < 2 ? 0 : 11 - r; };
    return dv(12) === +d[12] && dv(13) === +d[13]; }
  return false;
}

// ---------- chamada à Notaas ----------
// chave: a do projeto (emitir/consultar/cancelar) ou, sem ela, o Organization Token (cadastro de empresas e certificados)
export async function notaas(method, path, { body, form, chave, redirect } = {}){
  const k = chave || env('NOTAAS_ORG_TOKEN');
  let r;
  try {
    r = await fetch(NOTAAS + path, { method, redirect:redirect || 'follow',
      headers:{ 'x-api-key':k, Authorization:'Bearer ' + k, ...(form ? {} : { 'Content-Type':'application/json' }), ...(body && body.__idem ? { 'Idempotency-Key':body.__idem } : {}) },
      body:form || (body === undefined ? undefined : JSON.stringify(limpaIdem(body))) });
  } catch(e){ return { status:0, body:{ error:'Não foi possível conectar à Notaas: ' + e.message }, headers:{ get:() => null } }; }
  if (redirect === 'manual' && r.status >= 300 && r.status < 400) return { status:r.status, body:{}, headers:r.headers };
  const t = await r.text(); let j;
  try { j = t ? JSON.parse(t) : {}; } catch { j = { error:t.slice(0, 400) }; }
  return { status:r.status, body:j, headers:r.headers || { get:() => null } };
}
const limpaIdem = b => { if (b && b.__idem){ const o = { ...b }; delete o.__idem; return o; } return b; };

// mensagem de erro da Notaas em português simples
export function erroNotaas(r = {}){
  const b = r.body || {}, cod = b.code || b.errorCode || (b.error && b.error.code) || '';
  const MSG = {
    PAYWALL_PRODUCTION_PROJECT_REQUIRED:'A conta da Notaas do NotaOne ainda está no plano grátis: empresa em produção precisa do plano pago. Fale com o suporte do NotaOne.',
    SANDBOX_PROJECT_LIMIT_REACHED:'A conta da Notaas chegou ao limite de empresas de teste do plano grátis. Fale com o suporte do NotaOne.',
    PAYWALL_PROXY_CERTIFICATE_REQUIRED:'O certificado de procuração exige o plano pago da Notaas. Fale com o suporte do NotaOne.',
    NO_ACTIVE_SUBSCRIPTION:'A assinatura da Notaas do NotaOne não está ativa. Fale com o suporte do NotaOne.',
    HOLDER_MISMATCH:'Este certificado não é desta empresa. Se for o certificado do escritório (procuração), envie em Empresa → Certificado do escritório.',
    PROXY_CERTIFICATE_UNSUPPORTED_ENGINE:'A prefeitura desta empresa não usa o Emissor Nacional: aqui a procuração não vale, use o certificado A1 da própria empresa.'
  };
  if (MSG[cod]) return MSG[cod];
  if (r.status === 0) return b.error || 'Sem conexão com a Notaas.';
  const m = b.message || b.mensagem || b.errorMessage || (typeof b.error === 'string' ? b.error : b.error && b.error.message) || '';
  const det = Array.isArray(b.errors) ? b.errors.map(e => [e.Codigo || e.codigo || e.code, e.Descricao || e.descricao || e.message, e.Complemento || e.complemento].filter(Boolean).join(' — ')).join('; ')
    : Array.isArray(b.details) ? b.details.map(e => e.message || e.msg || JSON.stringify(e)).join('; ') : '';
  if (r.status === 401 || r.status === 403) return 'A Notaas recusou o acesso (chave inválida ou sem permissão). Fale com o suporte do NotaOne.' + (m ? ' (' + m + ')' : '');
  if (r.status === 429) return 'Muitas notas de uma vez: aguarde um minuto e tente de novo.';
  return [m, det].filter(Boolean).join(' ') || `A Notaas não aceitou (HTTP ${r.status}).`;
}

// ---------- situação da nota ----------
const SIT = { queued:'processando', processing:'processando', validated:'processando', issued:'autorizada', error:'rejeitada', cancelling:'cancelando', cancelled:'cancelada' };
// no Padrão Nacional o nº curto da NFS-e (13 dígitos) fica dentro da chave de acesso
export const numeroDaChave = ch => { const s = dig(ch); return s.length >= 36 ? String(Number(s.substring(23, 36))) : ''; };
export function aplicarStatus(n, s = {}){
  const o = { ...n, status:SIT[s.status] || n.status, notaas_status:s.status || n.notaas_status, atualizado_em:isoBR() };
  if (s.chNFSe) o.chave = String(s.chNFSe);
  const nn = numeroDaChave(s.chNFSe) || (s.numeroNfe && String(s.numeroNfe).length <= 15 ? String(s.numeroNfe) : '');
  if (nn) o.numero = nn;
  if (s.emittedAt) o.emitida_em = s.emittedAt;
  if (s.pdfUrl) o.pdf_url = s.pdfUrl;
  if (s.xmlUrl) o.xml_url = s.xmlUrl;
  if (s.cancelXmlUrl) o.xml_cancel_url = s.cancelXmlUrl;
  if (s.status === 'error'){
    const det = (s.errors || s.rejection_errors || []).map(e => [e.Codigo, e.Descricao, e.Complemento].filter(Boolean).join(' — ')).filter(Boolean);
    o.erro = { codigo:s.errorCode || s.cod_rejeicao || '', mensagem:s.errorMessage || s.msg_rejeicao || 'A prefeitura recusou a nota.', detalhes:det.slice(0, 10) };
  } else if (s.status === 'issued' || s.status === 'cancelled') delete o.erro;
  if (s.cancelOutcome){ o.cancel = { ...(n.cancel || {}), resultado:s.cancelOutcome, pedido_em:s.cancelRequestedAt || (n.cancel || {}).pedido_em, decisao_em:s.cancelDecisionAt || null };
    if (s.cancelOutcome === 'rejected') o.cancel.recusado = true; }
  if (s.cancelledAt) o.cancelada_em = s.cancelledAt;
  return o;
}

// ---------- montagem da nota (o que vai para POST /emitir) ----------
export function montarEnvio(cli, d){
  const tom = d.tomador || {}, td = dig(tom.doc), s = d.servico || {}, v = d.valores || {};
  const tomador = {};
  if (td.length === 14) tomador.cnpj = td; else if (td.length === 11) tomador.cpf = td;
  if (txt(tom.nome)) tomador.nome = txt(tom.nome, 150);
  if (txt(tom.email)) tomador.email = txt(tom.email, 80);
  if (dig(tom.telefone)) tomador.telefone = dig(tom.telefone);
  if (txt(tom.im)) tomador.inscricaoMunicipal = txt(tom.im, 20);
  const end = tom.endereco || {};
  if (txt(end.logradouro) && dig(end.cep).length === 8)
    tomador.endereco = { logradouro:txt(end.logradouro, 120), numero:txt(end.numero, 10) || 'S/N', ...(txt(end.complemento) ? { complemento:txt(end.complemento, 60) } : {}),
      bairro:txt(end.bairro, 60) || 'Centro', cidade:txt(end.cidade, 60), uf:txt(end.uf, 2).toUpperCase(), cep:dig(end.cep), pais:'BR' };
  const servico = { descricao:txt(s.descricao, 2000) };
  const cod = dig(s.codigo || (cli.padrao || {}).codigo);
  if (cod) servico.codigo = cod;
  if (txt(s.codigo_municipal || (cli.padrao || {}).codigo_municipal)) servico.codigoTributacaoMunicipal = txt(s.codigo_municipal || (cli.padrao || {}).codigo_municipal, 20);
  if (dig(s.nbs || (cli.padrao || {}).nbs)) servico.nbs = dig(s.nbs || (cli.padrao || {}).nbs);
  if (dig(s.local)) servico.localPrestacao = dig(s.local);
  if (txt(s.info)) servico.informacoesComplementares = txt(s.info, 2000);
  const valores = { total:r2(v.total), aliquotaIss:r2(v.aliquota), issRetido:!!v.iss_retido };
  // regime do prestador também em cada nota (não depende só do que está gravado no projeto da Notaas)
  const reg = regimeDe(cli);
  if (reg === 'simples' || reg === 'excesso') valores.regimeApuracaoSimplesNacional = regimeIssDe(cli);
  if (regimeEspDe(cli)) valores.regimeEspecialTributacao = regimeEspDe(cli);
  if (r2(v.desconto) > 0) valores.descontoIncondicionado = r2(v.desconto);
  // IBS/CBS (pedido do Lucas, 02/12/2026): vai explícito com o padrão da empresa cliente; vazio = a Notaas resolve pelo projeto/Anexo VIII.
  // A nota pode trocar o padrão (v.ibscbs, pedido do Lucas, 03/12/2026)
  const P = cli.padrao || {}, N = v.ibscbs || {}, ibscbs = {};
  const cst = dig(N.cst || P.cst_ibscbs), cct = dig(N.cclasstrib || P.cclasstrib), iop = dig(N.indop || P.indop);
  if (cst) ibscbs.cst = cst;
  if (cct) ibscbs.classificacaoTributaria = cct;
  if (iop) ibscbs.indicadorOperacao = iop;
  if (Object.keys(ibscbs).length) valores.ibscbs = ibscbs;
  // tributos federais (pedido do Lucas, 03/12/2026): PIS/COFINS de apuração própria (empresa do regime normal) e retenções na fonte
  const f = reg === 'mei' ? {} : v.federais || {}, baseFed = r2(r2(v.total) - r2(v.desconto)); // MEI não destaca tributos federais
  const aP = r2(f.aliq_pis), aC = r2(f.aliq_cofins), pcst = dig(f.pis_cst).slice(0, 2);
  if (pcst || aP > 0 || aC > 0){
    valores.pisCofins = { ...(pcst ? { cst:pcst.padStart(2, '0') } : {}), baseCalculo:baseFed };
    if (aP > 0){ valores.pisCofins.aliquotaPis = aP; valores.pisCofins.valorPis = r2(baseFed * aP / 100); }
    if (aC > 0){ valores.pisCofins.aliquotaCofins = aC; valores.pisCofins.valorCofins = r2(baseFed * aC / 100); }
  }
  [['ret_irrf', 'retencaoIrrf'], ['ret_cp', 'retencaoCp'], ['ret_csll', 'retencaoCsll'], ['ret_pis', 'retencaoPis'], ['ret_cofins', 'retencaoCofins']]
    .forEach(([k, campo]) => { if (r2(f[k]) > 0) valores[campo] = r2(f[k]); });
  const body = { referencia:d.ref, tomador, servico, valores };
  if (/^\d{4}-\d{2}$/.test(d.competencia || '')) body.competencia = d.competencia;
  return body;
}
// resumo dos tributos federais que foram na nota (para mostrar e duplicar)
export function fedDaNota(val = {}){
  const pc = val.pisCofins || {}, o = { pis_cst:pc.cst || '', aliq_pis:pc.aliquotaPis || 0, aliq_cofins:pc.aliquotaCofins || 0, valor_pis:pc.valorPis || 0, valor_cofins:pc.valorCofins || 0,
    ret_irrf:val.retencaoIrrf || 0, ret_cp:val.retencaoCp || 0, ret_csll:val.retencaoCsll || 0, ret_pis:val.retencaoPis || 0, ret_cofins:val.retencaoCofins || 0 };
  return Object.values(o).some(x => x) ? o : null;
}
export function conferirNota(cli, d){
  const e = [], s = d.servico || {}, v = d.valores || {}, td = dig((d.tomador || {}).doc);
  if (!cli || cli.ativo === false) e.push('Escolha a empresa que vai emitir.');
  else if (!regimeDe(cli)) e.push('Informe o regime tributário do prestador (Prestadores de serviços → Editar).');
  if (txt(s.descricao).length < 5) e.push('Descreva o serviço prestado.');
  if (!(r2(v.total) > 0)) e.push('Informe o valor do serviço.');
  if (!(r2(v.aliquota) >= 0 && r2(v.aliquota) <= 5)) e.push('A alíquota do ISS vai de 0% a 5%.');
  if (r2(v.desconto) >= r2(v.total) && r2(v.desconto) > 0) e.push('O desconto não pode ser maior que o valor.');
  if (td && !docValido(td)) e.push('CPF/CNPJ do tomador inválido.');
  if (td.length === 14 && txt((d.tomador || {}).nome).length < 2) e.push('Informe o nome (razão social) do tomador.');
  const cod = dig(s.codigo || ((cli || {}).padrao || {}).codigo);
  if (cod && cod.length !== 6) e.push('O código do serviço (tributação nacional) tem 6 dígitos.');
  if (d.competencia && !/^\d{4}-\d{2}$/.test(d.competencia)) e.push('Competência inválida.');
  const f = v.federais || {}, base = r2(v.total) - r2(v.desconto);
  if (r2(f.aliq_pis) < 0 || r2(f.aliq_pis) > 20 || r2(f.aliq_cofins) < 0 || r2(f.aliq_cofins) > 20) e.push('Confira as alíquotas de PIS/COFINS.');
  const ret = ['ret_irrf', 'ret_cp', 'ret_csll', 'ret_pis', 'ret_cofins'].reduce((a, k) => a + Math.max(0, r2(f[k])), 0);
  if (ret > 0 && ret >= base) e.push('As retenções federais não podem passar do valor do serviço.');
  return e;
}

// ---------- empresa cliente → projeto da Notaas ----------
// Regime do prestador (revisão de 08/12/2026). Guardado por nome para não confundir com os códigos da Notaas:
// 'simples' (ME/EPP), 'mei', 'excesso' (Simples com excesso de sublimite) e 'normal' (Lucro Presumido/Real = não optante).
// Cadastros antigos usavam '1' = Simples/MEI, '2' = excesso, '3' = normal.
// Na Notaas: "1" = Não Optante, "2" = MEI, "3" = SN ME/EPP, "3e" = SN excesso de sublimite.
export const REGIMES = ['simples', 'mei', 'excesso', 'normal'];
const REGIME_ANTIGO = { '1':'simples', '2':'excesso', '3':'normal' };
export const regimeDe = c => { const r = String((c || {}).regime || ''); return REGIMES.includes(r) ? r : REGIME_ANTIGO[r] || ''; };
export const REGIME_NOTAAS = { normal:'1', mei:'2', simples:'3', excesso:'3e' };
// como o ISS é pago no Simples (regApTribSN): 1 = tudo no DAS, 2 = federais no DAS e ISS fora, 3 = tudo fora. No excesso de sublimite o ISS sai do DAS.
export const regimeIssDe = c => { const r = regimeDe(c), v = Number((c || {}).regime_iss);
  if (r === 'excesso') return v === 3 ? 3 : 2;
  if (r === 'simples') return [1, 2, 3].includes(v) ? v : 1;
  return 0; };
const regimeEspDe = c => { const v = Number((c || {}).regime_especial); return [1, 2, 3, 4, 5, 6].includes(v) ? v : 0; };
export function projetoDe(c, ambiente){
  const d = dig(c.doc), p = { name:txt(c.fantasia || c.razao, 80), razaoSocial:txt(c.razao, 150), [d.length === 11 ? 'cpf' : 'cnpj']:d };
  if (txt(c.fantasia)) p.nomeFantasia = txt(c.fantasia, 80);
  if (txt(c.im)) p.inscricaoMunicipal = txt(c.im, 20);
  const reg = regimeDe(c);
  if (reg) p.regimeTributario = REGIME_NOTAAS[reg];
  if (reg === 'simples' || reg === 'excesso'){
    p.regimeIss = regimeIssDe(c);
    if (r2(c.aliquota_simples) > 0) p.aliquotaSimples = r2(c.aliquota_simples);
  }
  if (reg === 'normal' && dig((c.padrao || {}).pis_cst)) p.cstPisCofins = dig((c.padrao || {}).pis_cst).slice(0, 2).padStart(2, '0');
  if (dig(c.ibge).length === 7) p.codigoMunicipio = dig(c.ibge);
  if (txt(c.email)) p.email = txt(c.email, 80);
  if (dig(c.telefone)) p.telefone = dig(c.telefone);
  if (txt(c.logradouro)) p.endereco = { logradouro:txt(c.logradouro, 120), numero:txt(c.numero, 10) || 'S/N', bairro:txt(c.bairro, 60), cidade:txt(c.municipio, 60), uf:txt(c.uf, 2).toUpperCase(), cep:dig(c.cep) };
  const P = c.padrao || {}; // padrão de IBS/CBS da empresa (o projeto da Notaas usa quando a nota não traz)
  if (dig(P.cst_ibscbs)) p.defaultCstIbscbs = dig(P.cst_ibscbs);
  if (dig(P.cclasstrib)) p.defaultClassificacaoTributaria = dig(P.cclasstrib);
  if (dig(P.indop)) p.defaultIndicadorOperacao = dig(P.indop);
  if (dig(P.nbs)) p.defaultNbs = dig(P.nbs);
  if (ambiente) p.ambiente = ambiente === 'producao' ? 1 : 2;
  return p;
}
function conferirCliente(c){
  const e = [], d = dig(c.doc);
  if (!docValido(d)) e.push('CNPJ/CPF da empresa inválido.');
  if (txt(c.razao).length < 3) e.push('Informe a razão social.');
  if (dig(c.ibge).length !== 7) e.push('Informe o município (código IBGE com 7 dígitos; o CEP preenche sozinho).');
  if (!regimeDe(c)) e.push('Escolha o regime tributário.');
  if (r2(c.aliquota_simples) < 0 || r2(c.aliquota_simples) > 33) e.push('A alíquota do Simples vai de 0% a 33%.');
  const p = c.padrao || {};
  if (dig(p.codigo) && dig(p.codigo).length !== 6) e.push('O código do serviço (tributação nacional) tem 6 dígitos.');
  if (p.aliquota !== undefined && p.aliquota !== '' && !(Number(p.aliquota) >= 0 && Number(p.aliquota) <= 5)) e.push('A alíquota padrão do ISS vai de 0% a 5%.');
  if (dig(p.cst_ibscbs) && dig(p.cst_ibscbs).length !== 3) e.push('O CST do IBS/CBS tem 3 dígitos (ex.: 000).');
  if (dig(p.cclasstrib) && dig(p.cclasstrib).length !== 6) e.push('O cClassTrib tem 6 dígitos (ex.: 000001).');
  if (dig(p.indop) && dig(p.indop).length !== 6) e.push('O indicador da operação (cIndOp) tem 6 dígitos.');
  if (dig(p.nbs) && dig(p.nbs).length !== 9) e.push('O NBS tem 9 dígitos.');
  return e;
}
const segredo = (esc, cli) => `empresas/${esc}/segredos/notaas_${cli}`;
// produção por padrão (pedido do Lucas, 02/12/2026): o escritório já nasce emitindo de verdade; homologação só se o dono escolher
const ambEsc = e => (e && e.nfse_ambiente === 'homologacao') ? 'homologacao' : 'producao';
async function clientesDe(escId){
  const rows = await sb('/rest/v1/docs?select=data&col=eq.' + encodeURIComponent(`empresas/${escId}/ns_empresas`));
  return (rows || []).map(r => r.data).filter(Boolean);
}
// chave de emissão do projeto (cria uma se ainda não houver)
async function chaveDo(escId, cli, userId){
  const s = await getDoc(segredo(escId, cli.id));
  if (s && s.key) return s.key;
  const pid = (cli.notaas || {}).project_id; if (!pid) throw new Falha('Esta empresa ainda não está ligada à Notaas. Abra a empresa e toque em Salvar.');
  const r = await notaas('POST', `/org/projects/${encodeURIComponent(pid)}/api-keys`, { body:{ name:'NotaOne' } });
  if (r.status !== 201 && r.status !== 200 || !r.body.key) throw new Falha('Não foi possível criar a chave de emissão na Notaas: ' + erroNotaas(r), 502);
  await putDoc(segredo(escId, cli.id), { key:r.body.key, key_id:r.body.id || null, criada_em:isoBR() }, userId);
  return r.body.key;
}
async function ligarWebhook(chave, url){
  if (!url) return;
  try { await notaas('POST', '/webhooks/endpoints', { chave, body:{ url, events:['nfse.issued', 'nfse.error', 'nfse.cancelled', 'nfse.documents_ready'], active:true } }); } catch { /* o webhook é só um atalho: a tela também consulta */ }
}

// ---------- ações (chamadas por api/evento.js) ----------
const SO_GERENTE = ['empresa_salvar', 'empresa_ativar', 'certificado', 'ambiente', 'cancelar', 'xml_zip', 'recebidas_zip'];
export async function acaoNfse(req, b, u, papel){
  const acao = b.acao, escId = b.empresa_id;
  if (SO_GERENTE.includes(acao) && papel === 'operador') throw new Falha('Essa ação é só para gerente ou dono.', 403);
  const esc = await getDoc('empresas/' + escId);
  if (!esc || esc.modulo !== 'servico' || esc.servico !== 'nfse') throw new Falha('Esta empresa não usa o Emissor de NFS-e.', 400);
  const amb = ambEsc(esc);
  const hookUrl = req.headers && req.headers.host ? `https://${req.headers.host}/api/evento` : null;

  if (acao === 'empresa_salvar'){
    const c = b.cliente || {}, d = dig(c.doc), id = d;
    const erros = conferirCliente(c); if (erros.length) throw new Falha(erros.join(' '));
    const todos = await clientesDe(escId), antigo = todos.find(x => x.id === id);
    const cli = { ...(antigo || {}), id, doc:d, razao:txt(c.razao, 150).toUpperCase(), fantasia:txt(c.fantasia, 80), im:txt(c.im, 20), regime:regimeDe(c), regime_iss:regimeIssDe(c), regime_especial:regimeEspDe(c),
      aliquota_simples:['simples', 'excesso'].includes(regimeDe(c)) ? Math.max(0, r2(c.aliquota_simples)) : 0,
      email:txt(c.email, 80), telefone:txt(c.telefone, 20), cep:dig(c.cep), logradouro:txt(c.logradouro, 120), numero:txt(c.numero, 10), bairro:txt(c.bairro, 60),
      municipio:txt(c.municipio, 60), uf:txt(c.uf, 2).toUpperCase(), ibge:dig(c.ibge),
      padrao:{ codigo:dig((c.padrao || {}).codigo), codigo_municipal:txt((c.padrao || {}).codigo_municipal, 20), nbs:dig((c.padrao || {}).nbs), cst_ibscbs:dig((c.padrao || {}).cst_ibscbs), cclasstrib:dig((c.padrao || {}).cclasstrib), indop:dig((c.padrao || {}).indop), descricao:txt((c.padrao || {}).descricao, 2000), aliquota:(c.padrao || {}).aliquota === '' || (c.padrao || {}).aliquota == null ? '' : r2((c.padrao || {}).aliquota),
        // tributos federais padrão (pedido do Lucas, 03/12/2026): PIS/COFINS próprios e % de retenção
        ...Object.fromEntries(['aliq_pis', 'aliq_cofins', 'pr_irrf', 'pr_cp', 'pr_csll', 'pr_pis', 'pr_cofins'].map(k => [k, Math.min(30, Math.max(0, r2((c.padrao || {})[k])))])),
        pis_cst:dig((c.padrao || {}).pis_cst).slice(0, 2) },
      ativo:antigo ? antigo.ativo !== false : true, atualizado_em:isoBR(), ...(antigo ? {} : { criado_em:isoBR(), criado_por:u.id }) };
    const corpo = projetoDe(cli, amb);
    let pid = (cli.notaas || {}).project_id;
    if (pid){
      const p = { ...corpo }; delete p.cnpj; delete p.cpf; // CNPJ/CPF não muda na Notaas
      const r = await notaas('PATCH', `/org/projects/${encodeURIComponent(pid)}`, { body:p });
      if (r.status >= 300) throw new Falha('A Notaas não aceitou os dados: ' + erroNotaas(r), 502);
    } else {
      const r = await notaas('POST', '/org/projects', { body:corpo });
      if (r.status === 409 && r.body.existingProjectId){
        pid = r.body.existingProjectId; // a empresa já existia na conta (ex.: cadastrada antes): reaproveita
        const p = { ...corpo }; delete p.cnpj; delete p.cpf;
        await notaas('PATCH', `/org/projects/${encodeURIComponent(pid)}`, { body:p });
      } else if (r.status !== 201 && r.status !== 200 || !r.body.id) throw new Falha('Não foi possível cadastrar a empresa na Notaas: ' + erroNotaas(r), 502);
      else pid = r.body.id;
      cli.notaas = { project_id:pid, ambiente:amb, ligada_em:isoBR() };
      const chave = await chaveDo(escId, cli, u.id);
      await ligarWebhook(chave, hookUrl);
    }
    cli.notaas = { ...(cli.notaas || {}), project_id:pid, ambiente:amb, regime:REGIME_NOTAAS[cli.regime] };
    await putDoc(`empresas/${escId}/ns_empresas/${id}`, cli, u.id);
    return { ok:true, cliente:cli };
  }

  if (acao === 'empresa_ativar'){
    const cli = await getDoc(`empresas/${escId}/ns_empresas/${dig(b.cliente_id)}`); if (!cli) throw new Falha('Empresa não encontrada.', 404);
    const ativar = !!b.ativo;
    const o = { ...cli, ativo:ativar, atualizado_em:isoBR() };
    await putDoc(`empresas/${escId}/ns_empresas/${cli.id}`, o, u.id);
    return { ok:true, cliente:o };
  }

  if (acao === 'certificado'){
    // modo 'escritorio' = certificado do escritório (procuração) em todas as empresas ativas (ou só em b.cliente_id);
    // modo 'proprio' = certificado A1 da própria empresa cliente
    const modo = b.modo === 'proprio' ? 'proprio' : 'escritorio';
    const buf = Buffer.from(String(b.pfx || ''), 'base64');
    if (!buf.length) throw new Falha('Escolha o arquivo do certificado (.pfx ou .p12).');
    if (buf.length > 50 * 1024) throw new Falha('Este arquivo passa de 50 KB: confira se é mesmo o certificado A1 (.pfx).');
    if (!String(b.senha || '')) throw new Falha('Digite a senha do certificado.');
    let alvo = (await clientesDe(escId)).filter(c => c.ativo !== false && (c.notaas || {}).project_id);
    if (b.cliente_id) alvo = alvo.filter(c => c.id === dig(b.cliente_id));
    if (modo === 'proprio' && alvo.length !== 1) throw new Falha('Escolha a empresa dona do certificado.');
    if (!alvo.length) throw new Falha('Cadastre primeiro as empresas clientes.');
    const res = []; let info = null;
    for (const c of alvo){
      const f = new FormData();
      f.append('file', new Blob([buf], { type:'application/x-pkcs12' }), 'certificado.pfx');
      f.append('password', String(b.senha));
      if (modo === 'escritorio') f.append('allowProxy', 'true');
      const r = await notaas('POST', `/org/projects/${encodeURIComponent(c.notaas.project_id)}/certificate`, { form:f });
      if (r.status === 200 || r.status === 201){
        info = info || { titular:r.body.holderDocument || '', valido_ate:r.body.validUntil || null, nome:r.body.subjectCN || '' };
        await putDoc(`empresas/${escId}/ns_empresas/${c.id}`, { ...c, cert:{ modo:modo === 'escritorio' ? 'procuracao' : 'proprio', valido_ate:r.body.validUntil || null, titular:r.body.holderDocument || '', enviado_em:isoBR() } }, u.id);
        res.push({ id:c.id, ok:true });
      } else {
        res.push({ id:c.id, ok:false, erro:erroNotaas(r) });
        if (r.status === 400 && /senha|password/i.test(JSON.stringify(r.body))) throw new Falha('Senha do certificado incorreta (ou arquivo inválido).');
      }
    }
    if (modo === 'escritorio' && info) await rpc('gravar_campo_empresa', { e:escId, caminho:['nfse_cert'], valor:{ ...info, enviado_em:isoBR(), empresas:res.filter(x => x.ok).length } });
    if (!res.some(x => x.ok)) throw new Falha(res[0].erro || 'A Notaas não aceitou o certificado.');
    return { ok:true, resultado:res, certificado:info };
  }

  if (acao === 'ambiente'){
    // homologação (teste) ou produção para todas as empresas clientes do escritório (só o dono)
    if (papel !== 'dono') throw new Falha('Só o dono muda o ambiente.', 403);
    const novo = b.ambiente === 'producao' ? 'producao' : 'homologacao';
    const falhas = [];
    for (const c of await clientesDe(escId)){
      const pid = (c.notaas || {}).project_id; if (!pid) continue;
      const r = await notaas('PATCH', `/org/projects/${encodeURIComponent(pid)}`, { body:{ ambiente:novo === 'producao' ? 1 : 2 } });
      if (r.status >= 300){ falhas.push((c.fantasia || c.razao) + ': ' + erroNotaas(r)); continue; }
      await putDoc(`empresas/${escId}/ns_empresas/${c.id}`, { ...c, notaas:{ ...c.notaas, ambiente:novo } }, u.id);
    }
    if (falhas.length) throw new Falha('Não foi possível mudar: ' + falhas.join(' · '));
    await rpc('gravar_campo_empresa', { e:escId, caminho:['nfse_ambiente'], valor:novo });
    return { ok:true, ambiente:novo };
  }

  if (acao === 'emitir'){
    const d = b.nota || {};
    const cli = await getDoc(`empresas/${escId}/ns_empresas/${dig(d.cliente_id)}`);
    const erros = conferirNota(cli, d); if (erros.length) throw new Falha(erros.join(' '));
    const id = /^[A-Za-z0-9_-]{8,60}$/.test(d.id || '') ? d.id : 'ns' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const ja = await getDoc(`empresas/${escId}/ns_notas/${id}`);
    if (ja && ja.invoice_id) return { ok:true, nota:ja, repetida:true }; // a mesma nota não sai duas vezes
    const envio = montarEnvio(cli, { ...d, ref:id });
    // cadastros antigos foram para a Notaas com o código de regime trocado: acerta o projeto antes da primeira nota
    const pid = (cli.notaas || {}).project_id, regN = REGIME_NOTAAS[regimeDe(cli)];
    if (pid && regN && (cli.notaas || {}).regime !== regN){
      const p = projetoDe(cli); delete p.cnpj; delete p.cpf;
      const rp = await notaas('PATCH', `/org/projects/${encodeURIComponent(pid)}`, { body:p });
      if (rp.status >= 300) throw new Falha('Não foi possível atualizar o regime da empresa na Notaas: ' + erroNotaas(rp), 502);
      cli.notaas = { ...cli.notaas, regime:regN };
      await putDoc(`empresas/${escId}/ns_empresas/${cli.id}`, { ...cli, regime:regimeDe(cli) }, u.id);
    }
    const chave = await chaveDo(escId, cli, u.id);
    const r = await notaas('POST', '/emitir', { chave, body:{ ...envio, __idem:'notaone-' + id } });
    const v = d.valores || {}, tom = d.tomador || {};
    const nota = { id, cliente_id:cli.id, cliente_nome:cli.fantasia || cli.razao, cliente_doc:cli.doc, ambiente:(cli.notaas || {}).ambiente || amb,
      tomador:{ doc:dig(tom.doc), nome:txt(tom.nome, 150), email:txt(tom.email, 80), telefone:txt(tom.telefone, 20) },
      servico:{ descricao:envio.servico.descricao, codigo:envio.servico.codigo || '', info:envio.servico.informacoesComplementares || '' },
      valor:r2(v.total), desconto:r2(v.desconto), aliquota:r2(v.aliquota), iss:r2((r2(v.total) - r2(v.desconto)) * r2(v.aliquota) / 100), iss_retido:!!v.iss_retido,
      competencia:envio.competencia || isoBR().slice(0, 7), criada_em:isoBR(), emitida_por:u.id, envio,
      federais:fedDaNota(envio.valores), ibscbs:envio.valores.ibscbs || null };
    if (r.status === 202 || r.status === 200 || r.status === 201){
      Object.assign(nota, { invoice_id:r.body.invoiceId || r.body.id, status:'processando', notaas_status:r.body.status || 'queued' });
    } else {
      Object.assign(nota, { status:r.status === 0 || r.status >= 500 ? 'erro_envio' : 'rejeitada', erro:{ codigo:String(r.body.code || r.status), mensagem:erroNotaas(r), detalhes:[] } });
    }
    await putDoc(`empresas/${escId}/ns_notas/${id}`, nota, u.id);
    if (b.guardar_tomador && dig(tom.doc)) await putDoc(`empresas/${escId}/ns_tomadores/${dig(tom.doc)}`, { id:dig(tom.doc), doc:dig(tom.doc), nome:nota.tomador.nome, email:nota.tomador.email, telefone:nota.tomador.telefone, im:txt(tom.im, 20), endereco:tom.endereco || null, atualizado_em:isoBR() }, u.id);
    return { ok:true, nota };
  }

  // XMLs do mês num ZIP, por empresa cliente ou de todas (pedido do Lucas, 03/12/2026: Relatórios → Baixar XMLs)
  if (acao === 'xml_zip') return await xmlZip(escId, b, u);
  // NFS-e recebidas (pedido do Lucas, 08/12/2026) — por enquanto só o administrador do NotaOne (pedido de 09/12/2026; conferido em api/evento.js)
  if (/^recebida/.test(acao) && papel !== 'admin') throw new Falha('A busca de NFS-e recebidas ainda está em teste e é só para o administrador do NotaOne.', 403);
  if (acao === 'recebidas_buscar') return await buscarRecebidas(escId, b.cliente_id && b.cliente_id !== 'todas' ? [String(b.cliente_id)] : null, u.id);
  if (acao === 'recebida_xml'){
    const r = await getDoc(`${REC_COL(escId)}/${String(b.id || '').replace(/[^\w-]/g, '')}`); if (!r) throw new Falha('Nota não encontrada.', 404);
    const cli = await getDoc(`empresas/${escId}/ns_empresas/${r.cliente_id}`); if (!cli) throw new Falha('A empresa desta nota não foi encontrada.', 404);
    return { ok:true, xml:await xmlRecebida(r, await chaveDo(escId, cli, u.id)) };
  }
  if (acao === 'recebidas_zip') return await recebidasZip(escId, b, u);
  if (acao === 'recebidas_xmls') return await recebidasXmls(escId, b, u);

  // as demais ações são sobre uma nota já feita
  const path = `empresas/${escId}/ns_notas/${String(b.nota_id || '').replace(/[^\w-]/g, '')}`;
  const n = b.nota_id ? await getDoc(path) : null;
  if (!n) throw new Falha('Nota não encontrada.', 404);
  const cli = await getDoc(`empresas/${escId}/ns_empresas/${n.cliente_id}`);
  if (!cli) throw new Falha('A empresa desta nota não foi encontrada.', 404);
  if (!n.invoice_id) throw new Falha('Esta nota não chegou à Notaas. Emita de novo.');
  const chave = await chaveDo(escId, cli, u.id);

  if (acao === 'status'){
    const o = await atualizarNota(path, n, chave, u.id);
    return { ok:true, nota:o };
  }
  if (acao === 'cancelar'){
    if (n.status !== 'autorizada') throw new Falha('Só dá para cancelar nota autorizada.');
    const motivo = txt(b.motivo, 255);
    if (motivo.length < 15) throw new Falha('Escreva o motivo do cancelamento (pelo menos 15 letras).');
    const cod = [1, 2, 9].includes(Number(b.codigo)) ? Number(b.codigo) : 1;
    const r = await notaas('POST', '/cancelar', { chave, body:{ invoiceId:n.invoice_id, motivo, codigoMotivo:cod } });
    if (r.status >= 300) throw new Falha('Não foi possível cancelar: ' + erroNotaas(r));
    const o = { ...n, status:'cancelando', cancel:{ motivo, codigo:cod, pedido_em:isoBR(), por:u.id } };
    await putDoc(path, o, u.id);
    return { ok:true, nota:o };
  }
  if (acao === 'pdf' || acao === 'xml'){
    const pronto = acao === 'pdf' ? n.pdf_url : b.cancelamento ? n.xml_cancel_url : n.xml_url;
    if (pronto) return { ok:true, url:pronto };
    const r = await notaas('GET', `/invoices/${encodeURIComponent(n.invoice_id)}/${acao}${acao === 'xml' && b.cancelamento ? '?type=cancel' : ''}`, { chave, redirect:'manual' });
    const loc = r.headers && r.headers.get && r.headers.get('location');
    if (loc) return { ok:true, url:loc };
    if (r.status === 200){
      // documento ao vivo (sem link do CDN): devolve o conteúdo
      const conteudo = acao === 'xml' ? (typeof r.body === 'object' && r.body.error ? r.body.error : JSON.stringify(r.body)) : null;
      if (acao === 'xml' && conteudo) return { ok:true, xml:conteudo };
    }
    if (r.status === 409) throw new Falha(acao === 'pdf' ? 'A nota ainda não foi autorizada: o PDF sai depois.' : 'O XML ainda não está pronto.');
    throw new Falha(`Não foi possível baixar o ${acao.toUpperCase()} agora: ` + erroNotaas(r));
  }
  throw new Falha('Ação desconhecida.');
}

const LIMITE_ZIP = 300; // notas por pacote (a função tem tempo e tamanho de resposta limitados)
const nomeArq = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w .-]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'empresa';
// baixa um XML: link pronto do CDN, ou pede à Notaas (que devolve um redirecionamento ou o próprio conteúdo)
async function baixarXml(n, chave, cancel){
  let url = cancel ? n.xml_cancel_url : n.xml_url;
  if (!url){
    const r = await notaas('GET', `/invoices/${encodeURIComponent(n.invoice_id)}/xml${cancel ? '?type=cancel' : ''}`, { chave, redirect:'manual' });
    url = r.headers && r.headers.get && r.headers.get('location');
    if (!url){
      if (r.status === 200 && r.body){ const t = typeof r.body === 'string' ? r.body : r.body.xml || ''; if (/<\?xml|<NFSe|<DPS|<infNFSe/i.test(t)) return t; }
      throw new Error(r.status === 409 ? 'XML ainda não está pronto' : 'Notaas: ' + erroNotaas(r));
    }
  }
  const x = await fetch(url); if (!x.ok) throw new Error('HTTP ' + x.status);
  return await x.text();
}
export async function xmlZip(escId, b, u){
  const mes = String(b.mes || ''); if (!/^\d{4}-\d{2}$/.test(mes)) throw new Falha('Escolha a competência.');
  const todas = !b.cliente_id || b.cliente_id === 'todas';
  const clis = (await clientesDe(escId)).filter(c => todas || c.id === b.cliente_id);
  if (!clis.length) throw new Falha('Empresa não encontrada.', 404);
  const rows = await sb('/rest/v1/docs?select=data&col=eq.' + encodeURIComponent(`empresas/${escId}/ns_notas`)) || [];
  const ids = new Set(clis.map(c => c.id));
  const L = rows.map(r => r.data).filter(n => n && ids.has(n.cliente_id) && n.invoice_id && ['autorizada', 'cancelada'].includes(n.status)
    && (n.competencia || String(n.criada_em || '').slice(0, 7)) === mes);
  if (!L.length) throw new Falha('Nenhuma nota autorizada ou cancelada nesta competência.');
  if (L.length > LIMITE_ZIP) throw new Falha(`São ${L.length} notas nesta competência. Baixe por empresa (até ${LIMITE_ZIP} notas por vez).`);
  const chaves = {}, cliDe = id => clis.find(c => c.id === id);
  for (const c of clis) if (L.some(n => n.cliente_id === c.id)) chaves[c.id] = await chaveDo(escId, c, u.id);
  const pasta = c => todas ? nomeArq(c.fantasia || c.razao) + ' - ' + String(c.doc || c.id) + '/' : '';
  const tarefas = [];
  L.forEach(n => { tarefas.push({ n, cancel:false }); if (n.status === 'cancelada') tarefas.push({ n, cancel:true }); });
  const arquivos = [], falhas = [];
  for (let i = 0; i < tarefas.length; i += 8){ // 8 por vez
    await Promise.all(tarefas.slice(i, i + 8).map(async ({ n, cancel }) => {
      const c = cliDe(n.cliente_id), nome = `${pasta(c)}NFSe-${n.numero || n.id}${cancel ? '-cancelamento' : ''}.xml`;
      try { arquivos.push({ nome, dados:await baixarXml(n, chaves[n.cliente_id], cancel) }); }
      catch(e){ falhas.push(`${nomeArq(c.fantasia || c.razao)} · NFS-e ${n.numero || n.id}${cancel ? ' (cancelamento)' : ''}: ${e.message}`); }
    }));
  }
  if (!arquivos.length) throw new Falha('Não foi possível baixar os XMLs agora. Tente de novo em alguns minutos.' + (falhas[0] ? ' (' + falhas[0] + ')' : ''));
  arquivos.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric:true }));
  if (falhas.length) arquivos.push({ nome:'LEIA-ME - notas que faltaram.txt', dados:'Estes XMLs não puderam ser baixados agora. Tente de novo mais tarde ou baixe pela nota no sistema:\r\n\r\n' + falhas.join('\r\n') });
  const zip = zipar(arquivos), um = !todas ? clis[0] : null;
  return { ok:true, nome:`XML NFS-e ${um ? nomeArq(um.fantasia || um.razao) + ' ' : 'todas as empresas '}${mes}.zip`, arquivo:zip.toString('base64'), total:arquivos.length - (falhas.length ? 1 : 0), falhas:falhas.length };
}

// consulta a situação na Notaas e grava
export async function atualizarNota(path, n, chave, userId){
  const r = await notaas('GET', `/invoices/${encodeURIComponent(n.invoice_id)}/status`, { chave });
  if (r.status !== 200) throw new Falha('Não foi possível consultar a nota: ' + erroNotaas(r), 502);
  const o = aplicarStatus(n, r.body || {});
  await putDoc(path, o, userId);
  return o;
}

// webhook da Notaas: não confia no conteúdo — só descobre a nota e consulta de novo com a chave dela
export async function webhookNotaas(b = {}){
  const inv = String((b.data || {}).invoiceId || b.invoiceId || '').replace(/[^\w-]/g, '');
  if (!inv) return { ok:true, ignorado:true };
  const rows = await sb('/rest/v1/docs?select=path,empresa_id,data&col=like.' + encodeURIComponent('empresas/*/ns_notas') + '&data->>invoice_id=eq.' + encodeURIComponent(inv) + '&limit=1');
  const d = Array.isArray(rows) && rows[0]; if (!d) return { ok:true, ignorado:true };
  const s = await getDoc(segredo(d.empresa_id, d.data.cliente_id));
  if (!s || !s.key) return { ok:true, ignorado:true };
  await atualizarNota(d.path, d.data, s.key, null);
  return { ok:true };
}

// ---------- NFS-e recebidas: notas em que a empresa cliente aparece (pedido do Lucas, 08/12/2026) ----------
// A Notaas busca no Ambiente de Dados Nacional (ADN, distribuição por NSU) as NFS-e ligadas ao CNPJ do projeto
// (principalmente as de serviços TOMADOS) com o certificado do projeto — o do escritório (procuração) ou o da própria empresa.
// GET /recebidas?tipo=nfse&cursor=&limite=  ·  GET /recebidas/nfse/{chave}/xml  (x-api-key = chave do projeto).
// Na Notaas o recurso está em acesso antecipado: precisa ser liberado no painel (platform.notaas.com.br/invoices/recebidas).
// Só aparecem notas de cidades que usam o Emissor Nacional ou mandam as notas para o ADN.
const REC_COL = esc => `empresas/${esc}/ns_recebidas`;
export const idRecebida = (cliId, ch) => `${String(cliId).replace(/[^\w-]/g, '')}_${dig(ch)}`;
const EVT_CANCEL = ['101101', '105102', '101103']; // cancelamento, cancelamento por substituição, cancelamento deferido em análise fiscal
export function itemRecebida(cli, it = {}, antigo = null){
  const ch = dig(it.chaveAcesso || it.chave || it.chNFSe), em = it.emitente || {}, emDoc = dig(em.documento || em.cnpj || em.cpf);
  const evs = (Array.isArray(it.eventos) ? it.eventos : []).map(e => ({ tp:String(e.tpEvento || e.tipo || ''), em:e.dhRegEvento || e.registered || null, motivo:txt(e.xMotivo, 120) }));
  const papel = emDoc && emDoc === dig(cli.doc) ? 'prestador' : ({ toma:'tomador', inter:'intermediario', interm:'intermediario' })[String(it.papelEmpresa || '')] || String(it.papelEmpresa || 'tomador');
  return { id:idRecebida(cli.id, ch), cliente_id:cli.id, cliente_nome:cli.fantasia || cli.razao || '', cliente_doc:cli.doc, chave:ch, papel,
    emitente:{ doc:emDoc, nome:txt(em.nome || em.razaoSocial, 150) }, numero:String(it.numero || numeroDaChave(ch) || ''), serie:String(it.serie || ''),
    emissao:it.dhEmissao || it.dataEmissao || null, valor:r2(it.valorTotal), valor_liquido:r2(it.valorLiquido ?? it.valorTotal), nsu:it.nsu ?? null,
    cancelada:evs.some(e => EVT_CANCEL.includes(e.tp)), eventos:evs.slice(0, 20), chegou_em:(antigo && antigo.chegou_em) || isoBR(), atualizada_em:isoBR() };
}
const itensDe = b => Array.isArray(b) ? b : (b && (b.items || b.data || b.itens || b.notas || b.recebidas || b.documentos)) || [];
function erroRecebidas(r){
  const cod = String(((r.body || {}).code || (r.body || {}).errorCode || ''));
  if (r.status === 404 || r.status === 403 || /EARLY|BETA|NOT_ENABLED|FEATURE/i.test(cod)) return 'A busca de NFS-e recebidas ainda não está liberada na Notaas para esta empresa. Fale com o suporte do NotaOne.' + (cod ? ` (${cod})` : '');
  return erroNotaas(r);
}
export async function buscarRecebidas(escId, cliIds, userId, prazoMs = 45000){
  const fim = Date.now() + prazoMs;
  const clis = (await clientesDe(escId)).filter(c => c.ativo !== false && (c.notaas || {}).project_id && (!cliIds || cliIds.includes(c.id)));
  if (!clis.length) throw new Falha('Nenhuma empresa ligada à Notaas para buscar.');
  // notas já guardadas (mantém a data em que chegaram ao NotaOne)
  const chegou = new Map(((await sb('/rest/v1/docs?select=path,ch:data->>chegou_em&col=eq.' + encodeURIComponent(REC_COL(escId)))) || []).map(r => [r.path, r.ch]));
  const out = []; let novas = 0;
  for (const cli of clis){
    if (Date.now() > fim){ out.push({ cliente_id:cli.id, ok:false, adiada:true }); continue; }
    const ref = `empresas/${escId}/ns_empresas/${cli.id}`;
    let cursor = (cli.notaas || {}).rec_cursor || '', lidas = 0, erro = null;
    try {
      const chave = await chaveDo(escId, cli, userId);
      for (let p = 0; p < 20 && Date.now() < fim; p++){
        const r = await notaas('GET', `/recebidas?tipo=nfse&limite=100${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`, { chave });
        if (r.status !== 200) throw new Error(erroRecebidas(r));
        const itens = itensDe(r.body).filter(it => String(it.tipo || 'nfse').toLowerCase() === 'nfse' && dig(it.chaveAcesso || it.chave || it.chNFSe));
        if (itens.length){
          const docs = itens.map(it => { const id = idRecebida(cli.id, it.chaveAcesso || it.chave || it.chNFSe), path = `${REC_COL(escId)}/${id}`;
            const data = itemRecebida(cli, it, chegou.has(path) ? { chegou_em:chegou.get(path) } : null);
            if (!chegou.has(path)){ novas++; chegou.set(path, data.chegou_em); }
            return { path, data }; });
          await putDocs(docs, userId);
          lidas += itens.length;
        }
        const prox = (r.body || {}).nextCursor || (r.body || {}).next_cursor || null;
        if (prox && prox !== cursor) cursor = prox; else break;
        if (!itens.length) break;
      }
    } catch(e){ erro = String(e.message || e).slice(0, 300); }
    const atual = await getDoc(ref) || cli;
    await putDoc(ref, { ...atual, notaas:{ ...(atual.notaas || {}), rec_cursor:cursor || null, rec_sinc_em:isoBR(), rec_erro:erro } }, userId);
    out.push({ cliente_id:cli.id, ok:!erro, lidas, erro });
  }
  const erros = out.filter(o => o.erro);
  if (erros.length === out.length && erros.length) throw new Falha(erros[0].erro, 502);
  return { ok:true, novas, empresas:out.length, resultado:out };
}
// XML completo da nota recebida (texto)
async function xmlRecebida(rec, chave){
  let r;
  try { r = await fetch(`${NOTAAS}/recebidas/nfse/${encodeURIComponent(rec.chave)}/xml`, { headers:{ 'x-api-key':chave, Authorization:'Bearer ' + chave } }); }
  catch(e){ throw new Falha('Não foi possível conectar à Notaas: ' + e.message, 502); }
  const t = await r.text();
  if (r.ok && /<\w/.test(t)){
    if (/^\s*[{[]/.test(t)){ try { const j = JSON.parse(t); const x = j.xml || j.conteudo || ''; if (x) return x; } catch { /* segue */ } }
    return t;
  }
  let body = {}; try { body = JSON.parse(t); } catch { body = { error:t.slice(0, 300) }; }
  if (r.status === 409) throw new Falha('O XML completo desta nota ainda não está disponível. Tente de novo em alguns minutos.');
  throw new Falha('Não foi possível baixar o XML: ' + erroRecebidas({ status:r.status, body }), 502);
}
export async function recebidasZip(escId, b, u){
  const mes = String(b.mes || ''); if (!/^\d{4}-\d{2}$/.test(mes)) throw new Falha('Escolha o mês.');
  const todas = !b.cliente_id || b.cliente_id === 'todas';
  const clis = (await clientesDe(escId)).filter(c => todas || c.id === b.cliente_id);
  if (!clis.length) throw new Falha('Empresa não encontrada.', 404);
  const ids = new Set(clis.map(c => c.id));
  const L = ((await sb('/rest/v1/docs?select=data&col=eq.' + encodeURIComponent(REC_COL(escId)))) || []).map(r => r.data)
    .filter(n => n && ids.has(n.cliente_id) && String(n.emissao || '').slice(0, 7) === mes && papelOk(n, b.papel));
  if (!L.length) throw new Falha(b.papel === 'prestador' ? 'Nenhuma nota prestada neste mês.' : b.papel === 'tomador' ? 'Nenhuma nota tomada neste mês.' : 'Nenhuma NFS-e recebida neste mês.');
  if (L.length > LIMITE_ZIP) throw new Falha(`São ${L.length} notas neste mês. Baixe por empresa (até ${LIMITE_ZIP} notas por vez).`);
  const chaves = {}; for (const c of clis) if (L.some(n => n.cliente_id === c.id)) chaves[c.id] = await chaveDo(escId, c, u.id);
  const cliDe = id => clis.find(c => c.id === id), pasta = c => todas ? nomeArq(c.fantasia || c.razao) + ' - ' + String(c.doc || c.id) + '/' : '';
  const arquivos = [], falhas = [];
  for (let i = 0; i < L.length; i += 8){
    await Promise.all(L.slice(i, i + 8).map(async n => {
      const c = cliDe(n.cliente_id), nome = `${pasta(c)}NFSe-${n.numero || n.chave}-${nomeArq(n.emitente && n.emitente.nome).slice(0, 30)}.xml`;
      try { arquivos.push({ nome, dados:await xmlRecebida(n, chaves[n.cliente_id]) }); }
      catch(e){ falhas.push(`${nomeArq(c.fantasia || c.razao)} · NFS-e ${n.numero || n.chave}: ${e.message}`); }
    }));
  }
  if (!arquivos.length) throw new Falha('Não foi possível baixar os XMLs agora. Tente de novo em alguns minutos.' + (falhas[0] ? ' (' + falhas[0] + ')' : ''));
  arquivos.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric:true }));
  if (falhas.length) arquivos.push({ nome:'LEIA-ME - notas que faltaram.txt', dados:'Estes XMLs não puderam ser baixados agora. Tente de novo mais tarde:\r\n\r\n' + falhas.join('\r\n') });
  const um = !todas ? clis[0] : null;
  return { ok:true, nome:`NFS-e ${({ tomador:'tomadas', prestador:'prestadas' })[b.papel] || 'capturadas'} ${um ? nomeArq(um.fantasia || um.razao) + ' ' : 'todas as empresas '}${mes}.zip`, arquivo:zipar(arquivos).toString('base64'), total:arquivos.length - (falhas.length ? 1 : 0), falhas:falhas.length };
}
// tomadas = a empresa contratou o serviço; prestadas = a empresa emitiu (aparece como prestador)
const papelOk = (n, p) => !p || (p === 'prestador' ? n.papel === 'prestador' : n.papel !== 'prestador');
// XMLs de várias notas de uma vez (a tela monta todos os DANFSe num PDF só) — até 60 por vez
export async function recebidasXmls(escId, b, u){
  const cli = await getDoc(`empresas/${escId}/ns_empresas/${String(b.cliente_id || '').replace(/[^\w-]/g, '')}`);
  if (!cli) throw new Falha('Empresa não encontrada.', 404);
  const mes = String(b.mes || '');
  const L = ((await sb('/rest/v1/docs?select=data&col=eq.' + encodeURIComponent(REC_COL(escId)))) || []).map(r => r.data)
    .filter(n => n && n.cliente_id === cli.id && (!mes || String(n.emissao || '').slice(0, 7) === mes) && papelOk(n, b.papel))
    .sort((a, c) => String(a.emissao || '').localeCompare(String(c.emissao || '')));
  if (!L.length) throw new Falha('Nenhuma nota neste filtro.');
  if (L.length > 60) throw new Falha(`São ${L.length} notas. Escolha um mês para gerar os PDFs (até 60 por vez).`);
  const chave = await chaveDo(escId, cli, u.id), out = [], falhas = [];
  for (let i = 0; i < L.length; i += 8){
    await Promise.all(L.slice(i, i + 8).map(async n => { try { out.push({ id:n.id, xml:await xmlRecebida(n, chave) }); } catch(e){ falhas.push(`NFS-e ${n.numero || n.chave}: ${e.message}`); } }));
  }
  if (!out.length) throw new Falha('Não foi possível baixar as notas agora. Tente de novo em alguns minutos.' + (falhas[0] ? ' (' + falhas[0] + ')' : ''));
  const ordem = new Map(L.map((n, i) => [n.id, i])); out.sort((a, c) => ordem.get(a.id) - ordem.get(c.id));
  return { ok:true, notas:out, falhas };
}
// cron diário (api/recebidas.js): busca as recebidas de todos os escritórios do Emissor de NFS-e
export async function cronRecebidasNfse(prazoMs = 25000){
  const fim = Date.now() + prazoMs;
  const rows = await sb('/rest/v1/docs?select=path,data&col=eq.empresas&data->>servico=eq.nfse&limit=5000') || [];
  const out = [];
  for (const r of rows){
    if (Date.now() > fim) break;
    const id = r.path.split('/')[1];
    try { const x = await buscarRecebidas(id, null, null, Math.max(3000, fim - Date.now())); out.push({ id, novas:x.novas }); }
    catch(e){ out.push({ id, erro:e.message }); }
  }
  return out;
}
