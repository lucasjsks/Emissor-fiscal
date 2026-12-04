// Calculadora de rescisão trabalhista (site/contadores.html#rescisao) — pedido do Lucas, 04/12/2026.
// Só a conta; a tela fica no contadores.html. Tabelas de 2026: INSS (Portaria Interministerial MPS/MF nº 13/2026)
// e IRRF com a redução da Lei 15.270/2025 (vale também para o 13º). Ao virar o ano, atualizar as tabelas aqui.
(function(){
/* ===================== TABELAS 2026 ===================== */
const INSS_FAIXAS = [[1621.00,0.075],[2902.84,0.09],[4354.27,0.12],[8475.55,0.14]];
const IR_DEP = 189.59;
const IR_SIMPLIFICADO = 607.20;

/* ===================== UTILITÁRIOS ===================== */
const r2 = v => Math.round((v + Number.EPSILON) * 100) / 100;
const brl = v => v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
// entende 2000, 2.000, 2.000,50, 2000,5, 9.5 e "R$ 2.000,00"
function num(s){
  if(!s) return 0; s=String(s).trim().replace(/\s|R\$/g,'');
  if(s.includes(',')) s=s.replace(/\./g,'').replace(',','.');
  else if(/^\d{1,3}(\.\d{3})+$/.test(s)) s=s.replace(/\./g,'');
  const n=parseFloat(s); return isNaN(n)?0:n;
}
// número → "2.000,00" (para mostrar no campo)
const fmtRS = v => v.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
function dt(s){ const [y,m,d]=s.split('-').map(Number); return new Date(Date.UTC(y,m-1,d)); }
const addDias = (d,n) => new Date(d.getTime()+n*864e5);
const difDias = (a,b) => Math.round((b-a)/864e5);
const diasNoMes = (y,m) => new Date(Date.UTC(y,m+1,0)).getUTCDate();
function addMeses(d,n){
  const base=new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth()+n, 1));
  const y=base.getUTCFullYear(), m=base.getUTCMonth();
  return new Date(Date.UTC(y,m,Math.min(d.getUTCDate(),diasNoMes(y,m))));
}
const fmtData = d => d.toLocaleDateString('pt-BR',{timeZone:'UTC'});

// anos completos (o período fecha no dia anterior ao aniversário da admissão)
function anosCompletos(ini,fim){ let a=0; while(addMeses(ini,12*(a+1)) <= addDias(fim,1)) a++; return a; }
// avos: meses completos + fração de 15 dias ou mais
function avos(ini,fim){
  if(fim<ini) return 0;
  let m=0; while(addMeses(ini,m+1) <= addDias(fim,1)) m++;
  const resto=difDias(addMeses(ini,m),fim)+1;
  if(resto>=15) m++;
  return m;
}
// avos de 13º: por mês civil com 15 dias ou mais trabalhados
function avos13(ini,fim){
  let total=0, y=ini.getUTCFullYear(), m=ini.getUTCMonth();
  while(true){
    const pm=new Date(Date.UTC(y,m,1)), um=new Date(Date.UTC(y,m,diasNoMes(y,m)));
    if(pm>fim) break;
    const a=ini>pm?ini:pm, b=fim<um?fim:um;
    if(difDias(a,b)+1>=15) total++;
    m++; if(m>11){m=0;y++;}
  }
  return total;
}
function calcINSS(base){
  let t=0, ant=0;
  for(const [lim,aliq] of INSS_FAIXAS){ if(base>ant) t+=(Math.min(base,lim)-ant)*aliq; ant=lim; }
  return Math.round(t * 100 + 1e-6) / 100; // 1.621 × 7,5% = 121,575 → 121,58 (o float daria 121,57)
}
function irTabela(b){
  if(b<=2428.80) return 0;
  if(b<=2826.65) return b*0.075-182.16;
  if(b<=3751.05) return b*0.15-394.16;
  if(b<=4664.68) return b*0.225-675.49;
  return b*0.275-908.73;
}
function irReducao(rend,imp){
  let r=0;
  if(rend<=5000) r=312.89; else if(rend<=7350) r=978.62-0.133145*rend;
  return Math.max(0,Math.min(r,imp));
}
// IR mensal (aceita desconto simplificado) ou 13º (tributação exclusiva, só deduções legais)
function calcIR(rend,inss,dep,decimo){
  if(rend<=0) return 0;
  const legais=inss+dep*IR_DEP;
  const ded = decimo ? legais : Math.max(legais,IR_SIMPLIFICADO);
  const base=Math.max(0,rend-ded);
  const imp=Math.max(0,irTabela(base));
  return r2(Math.max(0,imp-irReducao(rend,imp)));
}

/* ===================== CÁLCULO ===================== */
function calcular(p){
  const rem=p.salario+p.media, dia=rem/30;
  const adm=dt(p.admissao), sai=dt(p.saida), mot=p.motivo, av=p.aviso;
  const prov=[], desc=[], notas=[];

  // saldo de salário (mês comercial de 30 dias)
  let diasSaldo;
  if(adm.getUTCFullYear()===sai.getUTCFullYear() && adm.getUTCMonth()===sai.getUTCMonth()) diasSaldo=difDias(adm,sai)+1;
  else diasSaldo = sai.getUTCDate()===diasNoMes(sai.getUTCFullYear(),sai.getUTCMonth()) ? 30 : sai.getUTCDate();
  diasSaldo=Math.min(diasSaldo,30);
  const saldo=r2(dia*diasSaldo);
  prov.push([`Saldo de salário (${diasSaldo} dias)`,saldo]);

  // aviso prévio (Lei 12.506/2011)
  const anos=anosCompletos(adm,sai);
  const diasAvisoEmp=Math.min(30+3*anos,90);
  let avisoInd=0, proj=0;
  if(mot==='sem_justa' && av==='indenizado'){
    avisoInd=r2(dia*diasAvisoEmp); proj=diasAvisoEmp;
    prov.push([`Aviso prévio indenizado (${diasAvisoEmp} dias)`,avisoInd]);
  } else if(mot==='acordo' && av==='indenizado'){
    avisoInd=r2(dia*diasAvisoEmp/2); proj=Math.floor(diasAvisoEmp/2);
    prov.push([`Aviso prévio indenizado – metade (${diasAvisoEmp}/2 dias)`,avisoInd]);
    notas.push('No acordo, considerou-se a projeção apenas dos dias de aviso indenizados; há quem projete o aviso inteiro.');
  } else if(mot==='pedido' && av==='nao_cumprido'){
    desc.push(['Aviso prévio não cumprido (30 dias)',r2(rem)]);
  }
  const fimProj=addDias(sai,proj);

  // 13º proporcional
  let v13=0, a13=0;
  if(mot!=='justa'){
    // 13º já pago sem valor informado = o 13º do ano da saída foi pago inteiro; só entram os avos do ano seguinte (projeção do aviso)
    const pagoInteiro=!!p.decimoPago && !(p.adiant>0);
    const ini13=new Date(Date.UTC(sai.getUTCFullYear()+(pagoInteiro?1:0),0,1));
    a13=avos13(adm>ini13?adm:ini13,fimProj);
    v13=r2(rem/12*a13);
    if(a13>0) prov.push([`13º salário proporcional (${a13}/12)${pagoInteiro?' – ano seguinte':''}`,v13]);
    if(pagoInteiro) notas.push(`13º salário de ${sai.getUTCFullYear()} já pago: não entra na rescisão.`);
  }

  // férias
  if(p.vencidas>0){
    const fv=r2(rem*p.vencidas);
    prov.push([`Férias vencidas (${p.vencidas} período${p.vencidas>1?'s':''})`,fv]);
    prov.push(['1/3 sobre férias vencidas',r2(fv/3)]);
  }
  let aFer=0;
  if(mot!=='justa'){
    const inicioPer=addMeses(adm,12*anos);
    // período aquisitivo completado de verdade dentro da projeção do aviso = férias integrais; senão, proporcionais (até 12/12)
    const fechou=addMeses(inicioPer,12) <= addDias(fimProj,1);
    aFer = fechou ? avos(addMeses(inicioPer,12),fimProj) : Math.min(avos(inicioPer,fimProj),12);
    if(fechou){
      const fi=r2(rem);
      prov.push(['Férias integrais (período completado na projeção do aviso)',fi]);
      prov.push(['1/3 sobre férias integrais',r2(fi/3)]);
    }
    if(aFer>0){
      const fp=r2(rem/12*aFer);
      prov.push([`Férias proporcionais (${aFer}/12)`,fp]);
      prov.push(['1/3 sobre férias proporcionais',r2(fp/3)]);
    }
  }

  // descontos legais
  const inssS=calcINSS(saldo);
  const irS=calcIR(saldo,inssS,p.dep,false);
  const inss13=calcINSS(v13);
  const ir13=calcIR(v13,inss13,p.dep,true);
  if(inssS) desc.push(['INSS sobre saldo de salário',inssS]);
  if(irS) desc.push(['IRRF sobre saldo de salário',irS]);
  if(inss13) desc.push(['INSS sobre 13º salário',inss13]);
  if(ir13) desc.push(['IRRF sobre 13º salário',ir13]);
  if(p.adiant>0 && v13>0) desc.push(['13º salário já pago (adiantamento)',r2(Math.min(p.adiant,v13))]);

  const totProv=r2(prov.reduce((s,x)=>s+x[1],0));
  const totDesc=r2(desc.reduce((s,x)=>s+x[1],0));
  const liquido=r2(totProv-totDesc);

  // FGTS
  const fgtsResc=r2(0.08*(saldo+avisoInd+v13));
  let saldoF=p.fgts, estimado=false;
  if(!saldoF){
    const meses=Math.max(0,avos(adm,sai)-1);
    saldoF=r2(0.08*rem*meses*13/12); estimado=true;
  }
  const pctMulta = mot==='sem_justa'?0.40 : mot==='acordo'?0.20 : 0;
  const multa=r2((saldoF+fgtsResc)*pctMulta);
  const pctSaque = (mot==='sem_justa'||mot==='fim_exp')?1 : mot==='acordo'?0.8 : 0;
  const totalFgts=saldoF+fgtsResc+multa;
  // saque-aniversário: na demissão só a multa rescisória vai para o trabalhador; o saldo fica retido na conta
  const aniv=!!p.saqueAniv && pctSaque>0;
  const saque=aniv ? multa : r2(totalFgts*pctSaque);

  return {prov,desc,totProv,totDesc,liquido,
    fgts:{saldoF,estimado,fgtsResc,pctMulta,multa,pctSaque,saque,aniv,retido:aniv?r2(saldoF+fgtsResc):0},
    info:{anos,diasAvisoEmp,proj,fimProj,a13,mot,av},notas};
}

window.RESCISAO = { calcular, calcINSS, calcIR, avos, avos13, anosCompletos, num, fmtRS, dt, fmtData };
})();
