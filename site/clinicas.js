// Simulador da reforma tributária para clínicas (site/contadores.html#clinicas) — pedido do Lucas, 22/12/2026.
// Só a conta; usa o calendário e as alíquotas de site/reforma.js (window.REFORMA), que precisa ser carregado antes.
// Regras usadas (conferidas em 22/12/2026):
//  - Serviços de saúde do Anexo III da LC 214/2025 (art. 130, pela NBS): redução de 60% do IBS e da CBS.
//    Serviço fora da lista (ex.: estética sem finalidade de saúde) paga a alíquota padrão.
//  - Materiais médicos e medicamentos: a maioria tem redução de 60% (arts. 131 e 133) — o crédito é 40% da alíquota.
//  - Hoje: Lucro Presumido = PIS/Cofins 3,65% do faturamento; Lucro Real = 9,25% descontando os gastos com crédito.
//  - Simples: parte do DAS do Anexo III ou V que é PIS/Cofins e ISS (site/reforma.js ANEXOS) vira CBS/IBS.
//  - IRPJ, CSLL e INSS da folha não mudam com a reforma (não entram na conta).
(function(){
const R = () => window.REFORMA;
const r2 = v => Math.round((v + Number.EPSILON) * 100) / 100;
const RED_SAUDE = 0.6;

// d = { regime:'presumido'|'real'|'simples', fat (mensal), fora (% do faturamento fora do Anexo III), iss (%),
//       mat (materiais/medicamentos com nota, mensal), outros (outros gastos com nota de empresas do regime regular, mensal),
//       das (% efetivo), anexo:'III'|'V', particular, convenio, empresas (% do faturamento), consulta (R$) }
function calc(d, p){
  const F = R(), n = F.num;
  const fat = n(d.fat), fora = Math.min(100, Math.max(0, n(d.fora))) / 100, iss = n(d.iss);
  const mat = n(d.mat), outros = n(d.outros), consulta = n(d.consulta);
  // quanto da alíquota cheia a clínica paga, na média do faturamento
  const fRed = r2(((1 - fora) * (1 - RED_SAUDE) + fora) * 10000) / 10000;
  const credBase = mat * (1 - RED_SAUDE) + outros; // compras que geram crédito, já no peso da alíquota
  const issV = r2(fat * iss / 100);
  const simples = d.regime === 'simples';
  let hoje;
  if (simples){ const das = r2(fat * n(d.das) / 100); hoje = { das, total:das }; }
  else {
    const pisCof = d.regime === 'real' ? r2(Math.max(0, fat - mat - outros) * 0.0925) : r2(fat * 0.0365);
    hoje = { pisCof, iss:issV, total:r2(pisCof + issV) };
  }
  hoje.cargaPct = fat ? r2(hoje.total / fat * 100) : 0;

  const an = F.ANEXOS[d.anexo === 'V' ? 'V' : 'III'];
  const anos = F.ANOS.map(a => {
    const A = F.ano(a, p), taxa = A.cbs + A.ibs;
    const debito = A.teste ? 0 : r2(fat * taxa * fRed / 100);
    const credito = A.teste ? 0 : r2(credBase * taxa / 100);
    const novos = Math.max(0, r2(debito - credito)), sobra = r2(Math.max(0, credito - debito));
    const efetiva = r2(taxa * fRed); // % do faturamento em CBS+IBS antes dos créditos
    if (simples){
      // ficar: DAS igual; sair: DAS sem a parte de CBS/IBS + CBS/IBS por fora
      const parteNova = A.teste ? 0 : (an.pisCof + an.icmsIss * (1 - A.antigos)) / 100;
      const ficar = { total:hoje.das, creditoCliente:r2(hoje.das * parteNova) };
      const das2 = r2(hoje.das * (1 - parteNova));
      const sair = { das:das2, debito, credito, porFora:novos, sobra, total:A.teste ? hoje.das : r2(das2 + novos), creditoCliente:debito };
      return { ...A, efetiva, ficar, sair, total:ficar.total, diferenca:0, custoSair:r2(sair.total - ficar.total), creditoExtra:r2(sair.creditoCliente - ficar.creditoCliente) };
    }
    const antigos = r2((A.pisCof ? hoje.pisCof : 0) + issV * A.antigos);
    const total = r2(antigos + novos);
    return { ...A, efetiva, antigos, issAno:r2(issV * A.antigos), debito, credito, novos, sobra, total,
      diferenca:r2(total - hoje.total), cargaPct:fat ? r2(total / fat * 100) : 0 };
  });

  // preço da consulta particular para a clínica ficar com o mesmo líquido (custo do imposto repassado)
  const precoConsulta = a => {
    const A = anos.find(x => x.ano === a); if (!consulta || !fat || !A) return 0;
    const extra = simples ? 0 : A.diferenca / fat;
    return r2(consulta * (1 + extra));
  };

  let decisao = null;
  if (simples){
    const ref = anos.find(x => x.ano === 2027), fim = anos[anos.length - 1];
    const empresas = Math.min(100, Math.max(0, n(d.empresas))) / 100;
    const avalia = A => A.custoSair <= 0 ? 'sair' : (A.creditoExtra * empresas > A.custoSair ? 'depende' : 'ficar');
    decisao = { em2027:avalia(ref), em2033:avalia(fim), empresas:r2(empresas * 100) };
  }
  return { fRed, fora:r2(fora * 100), hoje, anos, anexo:an, simples,
    consulta, consulta2027:precoConsulta(2027), consulta2033:precoConsulta(2033), decisao };
}

window.CLINICA = { calc, RED_SAUDE };
})();
