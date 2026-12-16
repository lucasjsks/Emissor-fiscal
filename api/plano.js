// POST /api/plano — o dono escolhe (ou troca) o plano da empresa: grava empresa.plano e o limite de caixas.
// A tela não consegue gravar esses campos (gatilhos no banco); só este servidor.
import { rota, Falha, usuario, papelDe, getDoc, rpc, isoBR } from './_lib.js';
import { planoPorId, docDaEmpresa, valorEspecial } from './_planos.js';
import { asaas, ambienteAsaas, assinar, asaasLigado } from './asaas.js';

export default rota(async (req, b) => {
  const u = await usuario(req);
  const { empresa_id } = b;
  if (!empresa_id) throw new Falha('Requisição incompleta.');
  if (await papelDe(empresa_id, u.id) !== 'dono') throw new Falha('Só o dono da empresa escolhe o plano.', 403);
  const e = await getDoc('empresas/' + empresa_id);
  if (!e) throw new Falha('Empresa não encontrada.', 404);
  const p = planoPorId(b.plano);
  if (!p) throw new Falha('Plano inválido.');
  const g = docDaEmpresa(e);
  if (p.doc !== g) throw new Falha(g === 'industria' ? 'Indústria usa o plano Indústria.' : p.doc === 'industria' ? 'O plano Indústria é só para indústrias.' : g === 'academia' ? 'Academia usa o plano Academia.' : g === 'protocolos' ? 'Este ramo usa o plano Protocolos.' : g === 'obrigacoes' ? 'Este ramo usa o plano Obrigações e certificados.' : p.doc === 'obrigacoes' ? 'O plano Obrigações e certificados é só para escritórios desse ramo.' : g === 'escala' ? 'Este ramo usa o plano Escala de trabalho.' : p.doc === 'escala' ? 'O plano Escala de trabalho é só para escritórios desse ramo.' : p.doc === 'academia' ? 'O plano Academia é só para academias.' : p.doc === 'protocolos' ? 'O plano Protocolos é só para o ramo de protocolos de serviços.' : p.doc === 'cpf' ? 'O plano Pessoa Física é só para quem não tem CNPJ.' : 'Empresa sem CNPJ usa o plano Pessoa Física.');
  // primeira escolha de uma conta criada pelo site: vale o plano escolhido lá (pedido do Lucas, 03/12/2026)
  const meta = u.user_metadata || {}, doSite = meta.origem === 'site' && !e.plano ? planoPorId(meta.plano) : null;
  if (doSite && doSite.doc === g && doSite.id !== p.id) throw new Falha(`O plano desta empresa é o escolhido no cadastro do site (${doSite.nome}).`);
  const caixas = Array.isArray(e.pdvs) ? e.pdvs.length : 0;
  if (caixas > p.caixas) throw new Falha(`Este plano permite ${p.caixas} caixa(s) e a empresa tem ${caixas} cadastrados. Exclua o caixa a mais em Empresa → Caixas da empresa e tente de novo.`);
  const plano = { id:p.id, nome:p.nome, valor:p.valor, caixas:p.caixas, escolhido_em:isoBR(), escolhido_por:u.id };
  await rpc('gravar_campo_empresa', { e:empresa_id, caminho:['plano'], valor:plano });
  await rpc('gravar_campo_empresa', { e:empresa_id, caminho:['limite_caixas'], valor:p.caixas });
  // mensalidade já assinada no Asaas: o valor acompanha o plano (inclusive as mensalidades em aberto)
  let aviso = '', assinatura = null;
  const a = e.assinatura || {};
  if (a.id && a.situacao !== 'cancelada' && process.env.ASAAS_API_KEY && (a.ambiente || 'sandbox') === ambienteAsaas()){
    try { await asaas('POST', `/subscriptions/${encodeURIComponent(a.id)}`, { value:valorEspecial(e) || p.valor, updatePendingPayments:true }); }
    catch(err){ aviso = 'O plano mudou, mas não foi possível atualizar o valor da mensalidade. Fale com o suporte.'; }
  } else if (asaasLigado()){
    // primeira escolha de plano: a mensalidade do NotaOne já nasce no Asaas, com a 1ª cobrança para daqui a 30 dias
    try { assinatura = await assinar(empresa_id, { ...e, plano, limite_caixas:p.caixas }, u); }
    catch(err){ aviso = 'O plano foi salvo, mas a mensalidade não foi gerada (' + err.message + '). Toque em "Assinar" em Empresa → Mensalidade do NotaOne ou fale com o suporte.'; }
  }
  return { ok:true, plano, aviso, assinatura };
});
