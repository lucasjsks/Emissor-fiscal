import { PLANOS } from './_planos.js';
import { contarUso } from './_uso.js';
// Entrega ao navegador só o que é público: endereço do Supabase e chave anônima (protegida pelas regras RLS).
export default function handler(req, res){
  if (req.method === 'POST') return contarUso(req, res); // contagem de DANFEs do site dos contadores
  const url = process.env.SUPABASE_URL, anon = process.env.SUPABASE_ANON_KEY;
  if (!url || !anon) return res.status(500).json({ erro:'Configure SUPABASE_URL e SUPABASE_ANON_KEY nas variáveis da Vercel.' });
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ supabaseUrl:url, supabaseAnonKey:anon, planos:PLANOS, ambiente:process.env.FOCUS_AMBIENTE === 'producao' ? 'producao' : 'homologacao',
    // mensalidade pelo Asaas: só aparece na tela com a chave cadastrada E o interruptor ASAAS_ATIVO = sim na Vercel
    mensalidade:process.env.ASAAS_API_KEY && process.env.ASAAS_ATIVO === 'sim' ? { valor:Number(String(process.env.ASAAS_VALOR || '').replace(',', '.')) || 89.99, teste:process.env.ASAAS_AMBIENTE !== 'producao' } : null });
}
