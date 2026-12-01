// Conta o uso das ferramentas grátis do site (página /contadores): quantos DANFEs foram gerados.
// Chamado pelo POST de /api/config (a Vercel grátis aceita só 12 funções). Público (a página não tem login): só aceita o evento 'danfe' e de 1 a 50 de cada vez; grava pela função do banco contar_uso.
import { rpc } from './_lib.js';

export async function contarUso(req, res){
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ erro:'Use POST.' });
  let b = req.body; if (typeof b === 'string'){ try { b = JSON.parse(b); } catch { b = {}; } }
  const qtd = Math.floor(Number(b && b.qtd));
  if (!b || b.evento !== 'danfe' || !(qtd >= 1 && qtd <= 50)) return res.status(400).json({ erro:'Uso inválido.' });
  try { await rpc('contar_uso', { p_evento:'danfe', p_qtd:qtd }); return res.status(200).json({ ok:true }); }
  catch(e){ return res.status(500).json({ erro:'Não foi possível registrar.' }); }
}
