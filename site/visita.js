/* Contador de visitas do site (pedido do Lucas, 15/12/2026). Cada página do site carrega este arquivo com
   <script src="/site/visita.js" data-pagina="nome" defer></script>. Conta 1 visita por página a cada vez que a pessoa
   abre o site (sessionStorage) e 1 visitante por dia por navegador (localStorage). Não grava nada de quem visita:
   só manda o nome da página e se é a primeira visita do dia. Não conta robôs nem o site aberto fora do domínio. */
(function(){
  try {
    var s = document.currentScript, pag = (s && s.getAttribute('data-pagina')) || 'outra';
    if (!/^[a-z0-9-]{1,40}$/.test(pag)) return;
    if (navigator.webdriver || /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram/i.test(navigator.userAgent || '')) return;
    if (!/(^|\.)notaoneapp\.com\.br$/.test(location.hostname) || /^app\./.test(location.hostname)) return;
    var ss = window.sessionStorage, ls = window.localStorage, k = 'notaone.vis.' + pag;
    if (ss.getItem(k)) return; ss.setItem(k, '1');
    var hoje = new Date().toLocaleDateString('en-CA', { timeZone:'America/Sao_Paulo' }), novo = ls.getItem('notaone.vis.dia') !== hoje;
    if (novo) ls.setItem('notaone.vis.dia', hoje);
    fetch('/api/config', { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ evento:'visita', pagina:pag, novo:novo }), keepalive:true }).catch(function(){});
  } catch(_){}
})();
