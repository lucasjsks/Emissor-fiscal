// Conta o uso do site: DANFEs gerados na página /contadores e visitas das páginas do site (pedido do Lucas, 15/12/2026).
// Chamado pelo POST de /api/config (a Vercel grátis aceita só 12 funções). Público (o site não tem login):
//  - {evento:'danfe', qtd 1–50} → função do banco contar_uso;
//  - {evento:'visita', pagina:'nome-da-pagina', novo:true|false} → função do banco contar_visita (nome só com letras minúsculas, números e hífen).
import { rpc } from './_lib.js';

export async function contarUso(req, res){
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ erro:'Use POST.' });
  let b = req.body; if (typeof b === 'string'){ try { b = JSON.parse(b); } catch { b = {}; } }
  b = b || {};
  if (b.evento === 'visita'){
    const pagina = String(b.pagina || '');
    if (!/^[a-z0-9-]{1,40}$/.test(pagina)) return res.status(400).json({ erro:'Uso inválido.' });
    try { await rpc('contar_visita', { p_pagina:pagina, p_novo:b.novo === true }); return res.status(200).json({ ok:true }); }
    catch(e){ return res.status(500).json({ erro:'Não foi possível registrar.' }); }
  }
  const qtd = Math.floor(Number(b.qtd));
  if (b.evento !== 'danfe' || !(qtd >= 1 && qtd <= 50)) return res.status(400).json({ erro:'Uso inválido.' });
  try { await rpc('contar_uso', { p_evento:'danfe', p_qtd:qtd }); return res.status(200).json({ ok:true }); }
  catch(e){ return res.status(500).json({ erro:'Não foi possível registrar.' }); }
}
