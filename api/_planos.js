// Planos do NotaOne (decisão do Lucas, 25/11/2026). Fonte única: o servidor usa daqui e a tela recebe por /api/config.
//   doc: para que tipo de empresa o plano vale ('cnpj' emite nota; 'cpf' vende sem nota; 'academia' = módulo Academia, com CPF ou CNPJ)
export const PLANOS = [
  { id:'cpf',     nome:'Pessoa Física', valor:49.99,  caixas:1, doc:'cpf',  resumo:'Sem CNPJ: vendas com comprovante, estoque, financeiro e relatórios' },
  { id:'1caixa',  nome:'NotaOne Básico', valor:89.99,  caixas:1, doc:'cnpj', resumo:'NF-e e NFC-e, 1 caixa (PDV), estoque, compras e financeiro' },
  { id:'2caixas', nome:'NotaOne Plus', valor:129.99, caixas:2, doc:'cnpj', resumo:'NF-e e NFC-e, 2 caixas (PDV), estoque, compras e financeiro' },
  // academia (pedido do Lucas, 26/11/2026): preço único, com CPF ou CNPJ
  { id:'academia', nome:'Academia',     valor:89.99,  caixas:1, doc:'academia', resumo:'Alunos, check-in, mensalidades, avisos no WhatsApp, financeiro e relatórios' },
  // protocolos de serviços (pedido do Lucas, 30/11/2026): escritório/despachante, com CPF ou CNPJ
  { id:'protocolos', nome:'Protocolos', valor:89.99,  caixas:1, doc:'protocolos', resumo:'Ordens de serviço, protocolo com acompanhamento on-line, prazos e documentos' },
  // indústria (pedido do Lucas, 01/12/2026): R$ 119,99, emite NF-e e NFC-e, com a produção
  { id:'industria', nome:'Indústria',   valor:119.99, caixas:1, doc:'industria', resumo:'NF-e e NFC-e, pedidos, ordens de produção, fichas técnicas, estoque e financeiro' },
  // emissor de NFS-e para escritório de contabilidade (pedido do Lucas, 02/12/2026): R$ 159,90 sem limite de empresas clientes (até 04/12/2026 eram 10)
  { id:'nfse', nome:'Emissor de NFS-e', valor:159.90, caixas:1, doc:'nfse', resumo:'NFS-e do Padrão Nacional de empresas clientes sem limite, por procuração ou certificado A1' },
  { id:'obrigacoes', nome:'Obrigações e certificados', valor:89.99, caixas:1, doc:'obrigacoes', resumo:'Obrigações acessórias, tarefas e vencimento de certificados dos clientes do escritório' },
  { id:'escala', nome:'Escala de trabalho', valor:49.99, caixas:1, doc:'escala', resumo:'Escalas de trabalho 5x2 e 12x36 das empresas clientes do escritório, sem limite de empresas' },
];
export const planoPorId = id => PLANOS.find(p => p.id === id) || null;
// grupo de planos da empresa: academia (qualquer documento) ou, nos outros ramos, CPF / CNPJ
export const docDaEmpresa = e => (e && e.modulo === 'industria') ? 'industria' : (e && e.modulo === 'servico' && ['academia', 'protocolos', 'nfse', 'obrigacoes', 'escala'].includes(e.servico)) ? e.servico : (e && e.doc_tipo === 'cpf') ? 'cpf' : 'cnpj';
// plano que vale para a empresa (o gravado, se combinar com o tipo da empresa)
export const planoDaEmpresa = e => { const p = planoPorId(((e || {}).plano || {}).id); return p && p.doc === docDaEmpresa(e) ? p : null; };
// valor especial combinado com o cliente (Painel NotaOne) vence o valor do plano
export const valorEspecial = e => { const v = Number((((e || {}).mensalidade_especial) || {}).valor); return v > 0 ? Math.round(v * 100) / 100 : null; };
export const valorDaEmpresa = e => valorEspecial(e) || (planoDaEmpresa(e) || {}).valor || null;
