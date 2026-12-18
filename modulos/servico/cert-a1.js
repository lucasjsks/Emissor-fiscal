/* Leitor de certificado digital (pedido do Lucas, 18/12/2026) — window.CERT_A1.ler(bytes, senha)
   Lê, no próprio navegador, o certificado A1 (.pfx/.p12 com a senha) ou o certificado público
   (.cer/.crt/.pem, sem senha — serve para o A3 exportado do token) e devolve
   { valido_ate:'AAAA-MM-DD', valido_de, nome, doc, tipo_doc:'cnpj'|'cpf', certificadora, emissor }.
   O arquivo e a senha não saem do computador e não são gravados.
   Sem dependências: DER/BER, KDF do PKCS#12, PBES2 (WebCrypto), 3DES, RC2 e RC4 escritos aqui. */
(function(){
  'use strict';
  const subtle = () => (globalThis.crypto && globalThis.crypto.subtle) || null;

  /* ---------------- ASN.1 (DER e BER) ---------------- */
  function no(b, o){
    const tag = b[o]; let p = o + 1, len = b[p++];
    if (tag === undefined || len === undefined) throw new Error('fim');
    let indef = false;
    if (len === 0x80) indef = true;
    else if (len & 0x80){ const n = len & 0x7f; if (n > 4) throw new Error('tamanho'); len = 0; for (let i = 0; i < n; i++) len = len * 256 + b[p++]; }
    const ini = p, construido = !!(tag & 0x20); const filhos = [];
    let fim;
    if (indef){
      let q = ini;
      while (!(b[q] === 0 && b[q + 1] === 0)){ const f = no(b, q); filhos.push(f); q = f.fimTot; if (q >= b.length) throw new Error('fim'); }
      fim = q; return { tag, ini, fim, fimTot:q + 2, filhos, b };
    }
    fim = ini + len; if (fim > b.length) throw new Error('fim');
    if (construido){ let q = ini; while (q < fim){ const f = no(b, q); filhos.push(f); q = f.fimTot; } }
    return { tag, ini, fim, fimTot:fim, filhos, b };
  }
  const bytes = n => n.b.subarray(n.ini, n.fim);
  // OCTET STRING (inclusive a construída do BER, em pedaços)
  function octetos(n){
    if (!(n.tag & 0x20)) return bytes(n);
    const partes = n.filhos.map(octetos), tot = partes.reduce((s, x) => s + x.length, 0), r = new Uint8Array(tot); let o = 0;
    partes.forEach(x => { r.set(x, o); o += x.length; }); return r;
  }
  function oid(n){
    const v = bytes(n), r = [Math.floor(v[0] / 40), v[0] % 40]; let x = 0;
    for (let i = 1; i < v.length; i++){ x = x * 128 + (v[i] & 0x7f); if (!(v[i] & 0x80)){ r.push(x); x = 0; } }
    return r.join('.');
  }
  const inteiro = n => { let x = 0; for (const c of bytes(n)) x = x * 256 + c; return x; };
  const explicito = n => n.filhos[0]; // [0] EXPLICIT
  function texto(n){
    const v = bytes(n);
    if (n.tag === 0x1e){ let s = ''; for (let i = 0; i + 1 < v.length; i += 2) s += String.fromCharCode(v[i] * 256 + v[i + 1]); return s; }
    try { return new TextDecoder('utf-8').decode(v); } catch (_){ return String.fromCharCode.apply(null, v); }
  }

  /* ---------------- datas ---------------- */
  function dataDe(n){
    const s = texto(n); let a, r;
    if (n.tag === 0x17){ a = +s.slice(0, 2); a += a < 50 ? 2000 : 1900; r = s.slice(2); } else { a = +s.slice(0, 4); r = s.slice(4); }
    const d = new Date(Date.UTC(a, +r.slice(0, 2) - 1, +r.slice(2, 4), +r.slice(4, 6) || 0, +r.slice(6, 8) || 0, +r.slice(8, 10) || 0));
    return d;
  }
  // dia no horário de Brasília (UTC−3)
  const diaBR = d => { const x = new Date(d.getTime() - 3 * 3600e3); return x.toISOString().slice(0, 10); };

  /* ---------------- certificado X.509 ---------------- */
  function nome(n){ // Name → { '2.5.4.3': [...], ... }
    const r = {};
    (n.filhos || []).forEach(set => (set.filhos || []).forEach(atv => { const k = oid(atv.filhos[0]); (r[k] = r[k] || []).push(texto(atv.filhos[1])); }));
    return r;
  }
  function lerX509(der){
    const c = no(der, 0), tbs = c.filhos[0]; let i = 0;
    if (tbs.filhos[0].tag === 0xa0) i = 1;
    const emissor = nome(tbs.filhos[i + 2]), val = tbs.filhos[i + 3], titular = nome(tbs.filhos[i + 4]);
    const de = dataDe(val.filhos[0]), ate = dataDe(val.filhos[1]);
    let docSan = '', ca = false;
    const ext = tbs.filhos.find(f => f.tag === 0xa3);
    if (ext) (explicito(ext).filhos || []).forEach(e => {
      const id = oid(e.filhos[0]), v = octetos(e.filhos[e.filhos.length - 1]);
      try {
        if (id === '2.5.29.19'){ const bc = no(v, 0); ca = !!(bc.filhos[0] && bc.filhos[0].tag === 0x01 && bytes(bc.filhos[0])[0]); }
        if (id === '2.5.29.17') no(v, 0).filhos.forEach(g => {
          if (g.tag !== 0xa0) return; const t = oid(g.filhos[0]); let val2 = g.filhos[1]; if (val2 && val2.tag === 0xa0) val2 = val2.filhos[0];
          const dg = val2 ? texto(val2).replace(/\D/g, '') : '';
          if (t === '2.16.76.1.3.3' && dg.length >= 14) docSan = dg.slice(0, 14);           // CNPJ da pessoa jurídica
          if (t === '2.16.76.1.3.1' && dg.length >= 19 && !docSan) docSan = dg.slice(8, 19); // nascimento (8) + CPF (11)
        });
      } catch (_){}
    });
    const cn = (titular['2.5.4.3'] || [''])[0];
    const m = cn.match(/^(.*?):\s*(\d{14}|\d{11})\s*$/);
    const doc = m ? m[2] : docSan;
    return { der, de, ate, cn, nome:(m ? m[1] : cn).trim(), doc, ca, emissorCn:(emissor['2.5.4.3'] || [''])[0], emissorO:(emissor['2.5.4.10'] || [''])[0], emissorTxt:JSON.stringify(emissor), titularTxt:JSON.stringify(titular) };
  }
  function certificadora(cn, o){
    const s = String(cn || '').toUpperCase(), conh = { CERTISIGN:'Certisign', SERASA:'Serasa', VALID:'Valid', SOLUTI:'Soluti', SAFEWEB:'Safeweb', DIGITALSIGN:'Digitalsign', SERPRO:'Serpro', BOAVISTA:'Boa Vista', 'CAIXA':'Caixa', 'CERTIFICA':'Certifica', 'LINK':'AC Link', 'SYNGULAR':'Syngular', 'DIGICERT':'DigiCert', 'IMPRENSA OFICIAL':'Imprensa Oficial', 'ONLINE':'AC Online', 'SAFE':'Safeweb' };
    for (const k of Object.keys(conh)) if (new RegExp('\\b' + k + '\\b').test(s)) return conh[k];
    const t = String(cn || o || '').replace(/^AC\s+/i, '').replace(/\b(RFB|MULTIPLA|MÚLTIPLA|SSL|G\d+|V\d+)\b/gi, '').replace(/\s+/g, ' ').trim();
    return t ? t.toLowerCase().replace(/(^|\s)\S/g, x => x.toUpperCase()) : '';
  }

  /* ---------------- hashes e cifras ---------------- */
  async function hash(alg, d){ return new Uint8Array(await subtle().digest(alg, d)); }
  const HASH = { '1.3.14.3.2.26':['SHA-1', 20, 64], '2.16.840.1.101.3.4.2.1':['SHA-256', 32, 64], '2.16.840.1.101.3.4.2.2':['SHA-384', 48, 128], '2.16.840.1.101.3.4.2.3':['SHA-512', 64, 128] };
  function bmp(senha){ const r = new Uint8Array((senha.length + 1) * 2); for (let i = 0; i < senha.length; i++){ const c = senha.charCodeAt(i); r[2 * i] = c >> 8; r[2 * i + 1] = c & 255; } return r; }
  // RFC 7292, apêndice B
  async function kdf12(senhaB, sal, id, iter, n, h){
    const [alg, u, v] = h || HASH['1.3.14.3.2.26'];
    const D = new Uint8Array(v).fill(id), rep = (x) => { if (!x.length) return new Uint8Array(0); const L = v * Math.ceil(x.length / v), r = new Uint8Array(L); for (let i = 0; i < L; i++) r[i] = x[i % x.length]; return r; };
    const S = rep(sal), P = rep(senhaB), I = new Uint8Array(S.length + P.length); I.set(S); I.set(P, S.length);
    const out = new Uint8Array(n); let feito = 0;
    while (feito < n){
      let A = new Uint8Array(D.length + I.length); A.set(D); A.set(I, D.length);
      A = await hash(alg, A); for (let r = 1; r < iter; r++) A = await hash(alg, A);
      out.set(A.subarray(0, Math.min(u, n - feito)), feito); feito += u;
      if (feito >= n) break;
      const B = new Uint8Array(v); for (let i = 0; i < v; i++) B[i] = A[i % u];
      for (let j = 0; j < I.length; j += v){ let c = 1; for (let k = v - 1; k >= 0; k--){ c += I[j + k] + B[k]; I[j + k] = c & 255; c >>= 8; } }
    }
    return out;
  }
  function tiraPad(d, bl){ const p = d[d.length - 1]; if (!p || p > bl || p > d.length) throw new Error('senha'); for (let i = d.length - p; i < d.length; i++) if (d[i] !== p) throw new Error('senha'); return d.subarray(0, d.length - p); }

  // DES / 3DES (decifrar em CBC)
  const DES = (function(){
    const PC1 = [57,49,41,33,25,17,9,1,58,50,42,34,26,18,10,2,59,51,43,35,27,19,11,3,60,52,44,36,63,55,47,39,31,23,15,7,62,54,46,38,30,22,14,6,61,53,45,37,29,21,13,5,28,20,12,4];
    const PC2 = [14,17,11,24,1,5,3,28,15,6,21,10,23,19,12,4,26,8,16,7,27,20,13,2,41,52,31,37,47,55,30,40,51,45,33,48,44,49,39,56,34,53,46,42,50,36,29,32];
    const SH = [1,1,2,2,2,2,2,2,1,2,2,2,2,2,2,1];
    const IP = [58,50,42,34,26,18,10,2,60,52,44,36,28,20,12,4,62,54,46,38,30,22,14,6,64,56,48,40,32,24,16,8,57,49,41,33,25,17,9,1,59,51,43,35,27,19,11,3,61,53,45,37,29,21,13,5,63,55,47,39,31,23,15,7];
    const FP = [40,8,48,16,56,24,64,32,39,7,47,15,55,23,63,31,38,6,46,14,54,22,62,30,37,5,45,13,53,21,61,29,36,4,44,12,52,20,60,28,35,3,43,11,51,19,59,27,34,2,42,10,50,18,58,26,33,1,41,9,49,17,57,25];
    const E = [32,1,2,3,4,5,4,5,6,7,8,9,8,9,10,11,12,13,12,13,14,15,16,17,16,17,18,19,20,21,20,21,22,23,24,25,24,25,26,27,28,29,28,29,30,31,32,1];
    const P = [16,7,20,21,29,12,28,17,1,15,23,26,5,18,31,10,2,8,24,14,32,27,3,9,19,13,30,6,22,11,4,25];
    const SB = [
      [14,4,13,1,2,15,11,8,3,10,6,12,5,9,0,7,0,15,7,4,14,2,13,1,10,6,12,11,9,5,3,8,4,1,14,8,13,6,2,11,15,12,9,7,3,10,5,0,15,12,8,2,4,9,1,7,5,11,3,14,10,0,6,13],
      [15,1,8,14,6,11,3,4,9,7,2,13,12,0,5,10,3,13,4,7,15,2,8,14,12,0,1,10,6,9,11,5,0,14,7,11,10,4,13,1,5,8,12,6,9,3,2,15,13,8,10,1,3,15,4,2,11,6,7,12,0,5,14,9],
      [10,0,9,14,6,3,15,5,1,13,12,7,11,4,2,8,13,7,0,9,3,4,6,10,2,8,5,14,12,11,15,1,13,6,4,9,8,15,3,0,11,1,2,12,5,10,14,7,1,10,13,0,6,9,8,7,4,15,14,3,11,5,2,12],
      [7,13,14,3,0,6,9,10,1,2,8,5,11,12,4,15,13,8,11,5,6,15,0,3,4,7,2,12,1,10,14,9,10,6,9,0,12,11,7,13,15,1,3,14,5,2,8,4,3,15,0,6,10,1,13,8,9,4,5,11,12,7,2,14],
      [2,12,4,1,7,10,11,6,8,5,3,15,13,0,14,9,14,11,2,12,4,7,13,1,5,0,15,10,3,9,8,6,4,2,1,11,10,13,7,8,15,9,12,5,6,3,0,14,11,8,12,7,1,14,2,13,6,15,0,9,10,4,5,3],
      [12,1,10,15,9,2,6,8,0,13,3,4,14,7,5,11,10,15,4,2,7,12,9,5,6,1,13,14,0,11,3,8,9,14,15,5,2,8,12,3,7,0,4,10,1,13,11,6,4,3,2,12,9,5,15,10,11,14,1,7,6,0,8,13],
      [4,11,2,14,15,0,8,13,3,12,9,7,5,10,6,1,13,0,11,7,4,9,1,10,14,3,5,12,2,15,8,6,1,4,11,13,12,3,7,14,10,15,6,8,0,5,9,2,6,11,13,8,1,4,10,7,9,5,0,15,14,2,3,12],
      [13,2,8,4,6,15,11,1,10,9,3,14,5,0,12,7,1,15,13,8,10,3,7,4,12,5,6,11,0,14,9,2,7,11,4,1,9,12,14,2,0,6,10,13,15,3,5,8,2,1,14,7,4,10,8,13,15,12,9,0,3,5,6,11]];
    const bits = (b) => { const r = []; for (const x of b) for (let i = 7; i >= 0; i--) r.push((x >> i) & 1); return r; };
    const deBits = (r) => { const b = new Uint8Array(r.length / 8); for (let i = 0; i < r.length; i++) b[i >> 3] |= r[i] << (7 - (i & 7)); return b; };
    const perm = (t, x) => t.map(i => x[i - 1]);
    function chaves(k){
      const k56 = perm(PC1, bits(k)); let C = k56.slice(0, 28), D = k56.slice(28); const ks = [];
      for (let i = 0; i < 16; i++){ for (let s = 0; s < SH[i]; s++){ C.push(C.shift()); D.push(D.shift()); } ks.push(perm(PC2, C.concat(D))); }
      return ks;
    }
    function bloco(ks, b, decifra){
      const x = perm(IP, bits(b)); let L = x.slice(0, 32), R = x.slice(32);
      for (let i = 0; i < 16; i++){
        const k = ks[decifra ? 15 - i : i], e = perm(E, R).map((v, j) => v ^ k[j]), s = [];
        for (let j = 0; j < 8; j++){ const q = e.slice(6 * j, 6 * j + 6), lin = (q[0] << 1) | q[5], col = (q[1] << 3) | (q[2] << 2) | (q[3] << 1) | q[4], v = SB[j][lin * 16 + col]; s.push((v >> 3) & 1, (v >> 2) & 1, (v >> 1) & 1, v & 1); }
        const f = perm(P, s), nR = L.map((v, j) => v ^ f[j]); L = R; R = nR;
      }
      return deBits(perm(FP, R.concat(L)));
    }
    return { chaves, bloco };
  })();
  function des3cbc(key, iv, d){
    if (key.length === 16){ const k = new Uint8Array(24); k.set(key); k.set(key.subarray(0, 8), 16); key = k; }
    if (d.length % 8) throw new Error('senha');
    const k1 = DES.chaves(key.subarray(0, 8)), k2 = DES.chaves(key.subarray(8, 16)), k3 = DES.chaves(key.subarray(16, 24));
    const out = new Uint8Array(d.length); let ant = iv;
    for (let o = 0; o < d.length; o += 8){
      const c = d.subarray(o, o + 8); let x = DES.bloco(k3, c, true); x = DES.bloco(k2, x, false); x = DES.bloco(k1, x, true);
      for (let i = 0; i < 8; i++) out[o + i] = x[i] ^ ant[i]; ant = c;
    }
    return tiraPad(out, 8);
  }

  // RC2 (RFC 2268), decifrar em CBC
  const PIT = 'd978f9c419ddb5ed28e9fd794aa0d89dc67e37832b76538e624c6488448bfba2179a59f587b34f1361456d8d09817d32bd8f40eb86b77b0bf09521225c6b4e8254d66593ce60b21c7356c014a78cf1dc1275ca1f3bbee4d1423dd430a33cb6266fbf0eda4669075727f21d9bbc944303f811c7f690ef3ee706c3d52fc8661ed708e8eade8052eef784aa72ac354d6a2a961ad2715a1549744b9fd05e0418a4ecc2e0416e0f51cbcc2491af50a1f47039997c3a8523b8b47afc02365b255597312d5dfa98e38a92ae05df2910676cbac9d300e6cfe19ea82c6316013f58e289a90d38341bab33ffb0bb480c5fb9b1cd2ec5f3db47e5a59c770aa62068fe7fc1ad';
  function rc2cbc(key, iv, d, efBits){
    const T = key.length, L = new Uint8Array(128), pt = new Uint8Array(256);
    for (let i = 0; i < 256; i++) pt[i] = parseInt(PIT.substr(2 * i, 2), 16);
    L.set(key);
    for (let i = T; i < 128; i++) L[i] = pt[(L[i - 1] + L[i - T]) & 255];
    const T8 = Math.ceil(efBits / 8), TM = 255 % Math.pow(2, 8 + efBits - 8 * T8);
    L[128 - T8] = pt[L[128 - T8] & TM];
    for (let i = 127 - T8; i >= 0; i--) L[i] = pt[L[i + 1] ^ L[i + T8]];
    const K = new Uint16Array(64); for (let i = 0; i < 64; i++) K[i] = L[2 * i] + 256 * L[2 * i + 1];
    const ror = (x, s) => ((x >> s) | (x << (16 - s))) & 0xffff;
    if (d.length % 8) throw new Error('senha');
    const out = new Uint8Array(d.length); let ant = iv;
    for (let o = 0; o < d.length; o += 8){
      const c = d.subarray(o, o + 8), R = [c[0] | c[1] << 8, c[2] | c[3] << 8, c[4] | c[5] << 8, c[6] | c[7] << 8];
      let j = 63;
      const mix = () => { for (let i = 3; i >= 0; i--){ R[i] = ror(R[i], [1, 2, 3, 5][i]); R[i] = (R[i] - K[j--] - (R[(i + 3) & 3] & R[(i + 2) & 3]) - ((~R[(i + 3) & 3]) & R[(i + 1) & 3])) & 0xffff; } };
      const mash = () => { for (let i = 3; i >= 0; i--) R[i] = (R[i] - K[R[(i + 3) & 3] & 63]) & 0xffff; };
      for (let r = 0; r < 5; r++) mix(); mash(); for (let r = 0; r < 6; r++) mix(); mash(); for (let r = 0; r < 5; r++) mix();
      for (let i = 0; i < 4; i++){ out[o + 2 * i] = (R[i] & 255) ^ ant[2 * i]; out[o + 2 * i + 1] = (R[i] >> 8) ^ ant[2 * i + 1]; }
      ant = c;
    }
    return tiraPad(out, 8);
  }
  function rc4(key, d){
    const s = new Uint8Array(256); for (let i = 0; i < 256; i++) s[i] = i;
    for (let i = 0, j = 0; i < 256; i++){ j = (j + s[i] + key[i % key.length]) & 255; [s[i], s[j]] = [s[j], s[i]]; }
    const out = new Uint8Array(d.length);
    for (let n = 0, i = 0, j = 0; n < d.length; n++){ i = (i + 1) & 255; j = (j + s[i]) & 255; [s[i], s[j]] = [s[j], s[i]]; out[n] = d[n] ^ s[(s[i] + s[j]) & 255]; }
    return out;
  }

  const PBE12 = { '1.2.840.113549.1.12.1.1':['rc4', 16], '1.2.840.113549.1.12.1.2':['rc4', 5], '1.2.840.113549.1.12.1.3':['3des', 24], '1.2.840.113549.1.12.1.4':['3des', 16], '1.2.840.113549.1.12.1.5':['rc2', 16], '1.2.840.113549.1.12.1.6':['rc2', 5] };
  const PRF = { '1.2.840.113549.2.7':'SHA-1', '1.2.840.113549.2.9':'SHA-256', '1.2.840.113549.2.10':'SHA-384', '1.2.840.113549.2.11':'SHA-512' };
  const AES = { '2.16.840.1.101.3.4.1.2':16, '2.16.840.1.101.3.4.1.22':24, '2.16.840.1.101.3.4.1.42':32 };
  function utf8(s){ return new TextEncoder().encode(s); }

  async function decifrar(alg, dados, senha){
    const id = oid(alg.filhos[0]), par = alg.filhos[1];
    if (PBE12[id]){
      const [c, kl] = PBE12[id], sal = bytes(par.filhos[0]), it = par.filhos[1] ? inteiro(par.filhos[1]) : 1, sb = bmp(senha);
      const key = await kdf12(sb, sal, 1, it, kl);
      if (c === 'rc4') return rc4(key, dados);
      const iv = await kdf12(sb, sal, 2, it, 8);
      return c === '3des' ? des3cbc(key, iv, dados) : rc2cbc(key, iv, dados, kl * 8);
    }
    if (id === '1.2.840.113549.1.5.13'){
      const kd = par.filhos[0], es = par.filhos[1];
      if (oid(kd.filhos[0]) !== '1.2.840.113549.1.5.12') throw new Error('formato');
      const kp = kd.filhos[1], sal = bytes(kp.filhos[0]), it = inteiro(kp.filhos[1]);
      const prfN = kp.filhos.find(f => f.tag === 0x30), prf = prfN ? PRF[oid(prfN.filhos[0])] : 'SHA-1';
      const eid = oid(es.filhos[0]), iv = bytes(es.filhos[1]);
      const kl = AES[eid] || (eid === '1.2.840.113549.3.7' ? 24 : 0); if (!kl || !prf) throw new Error('formato');
      const base = await subtle().importKey('raw', utf8(senha), 'PBKDF2', false, ['deriveBits']);
      const key = new Uint8Array(await subtle().deriveBits({ name:'PBKDF2', salt:sal, iterations:it, hash:prf }, base, kl * 8));
      if (!AES[eid]) return des3cbc(key, iv, dados);
      const k = await subtle().importKey('raw', key, 'AES-CBC', false, ['decrypt']);
      try { return new Uint8Array(await subtle().decrypt({ name:'AES-CBC', iv }, k, dados)); } catch (_){ throw new Error('senha'); }
    }
    throw new Error('formato');
  }

  async function confereMac(pfx, conteudo, senha){
    const mac = pfx.filhos[2]; if (!mac) return null;
    const di = mac.filhos[0], h = HASH[oid(di.filhos[0].filhos[0])]; if (!h) return null;
    const esperado = bytes(di.filhos[1]), sal = bytes(mac.filhos[1]), it = mac.filhos[2] ? inteiro(mac.filhos[2]) : 1;
    const tenta = async sb => { const k = await kdf12(sb, sal, 3, it, h[1], h);
      const ck = await subtle().importKey('raw', k, { name:'HMAC', hash:h[0] }, false, ['sign']);
      const r = new Uint8Array(await subtle().sign('HMAC', ck, conteudo)); return r.length === esperado.length && r.every((x, i) => x === esperado[i]); };
    if (await tenta(bmp(senha))) return true;
    if (!senha && await tenta(new Uint8Array(0))) return true;
    return false;
  }

  async function certsDoPfx(b, senha){
    const pfx = no(b, 0), ci = pfx.filhos[1];
    if (oid(ci.filhos[0]) !== '1.2.840.113549.1.7.1') throw new Error('formato');
    const conteudo = octetos(explicito(ci.filhos[1]));
    const mac = await confereMac(pfx, conteudo, senha);
    if (mac === false) throw new Error('senha');
    const certs = [], chaves = [];
    const lerBags = sc => no(sc, 0).filhos.forEach(bag => {
      const t = oid(bag.filhos[0]);
      if (t === '1.2.840.113549.1.12.10.1.3'){ const cb = explicito(bag.filhos[1]); if (oid(cb.filhos[0]) === '1.2.840.113549.1.9.22.1') certs.push(octetos(explicito(cb.filhos[1]))); }
      if (t === '1.2.840.113549.1.12.10.1.2') chaves.push(explicito(bag.filhos[1])); // chave protegida pela senha
      if (t === '1.2.840.113549.1.12.10.1.6') lerBags(octetos(explicito(bag.filhos[1]))); // safeContentsBag
    });
    for (const c of no(conteudo, 0).filhos){
      const t = oid(c.filhos[0]);
      if (t === '1.2.840.113549.1.7.1') lerBags(octetos(explicito(c.filhos[1])));
      else if (t === '1.2.840.113549.1.7.6'){
        const ed = explicito(c.filhos[1]), eci = ed.filhos[1], dados = eci.filhos[2];
        if (!dados) continue;
        const claro = await decifrar(eci.filhos[1], dados.tag & 0x20 ? octetos(dados) : bytes(dados), senha);
        try { lerBags(claro); } catch (_){ throw new Error('senha'); }
      }
    }
    // sem MAC (arquivo antigo): confere a senha abrindo a chave
    if (mac !== true && chaves.length){
      const k = chaves[0]; let ok = false;
      try { const claro = await decifrar(k.filhos[0], octetos(k.filhos[1]), senha); ok = no(claro, 0).tag === 0x30; } catch (_){}
      if (!ok) throw new Error('senha');
    }
    return certs;
  }

  function dePem(txt){
    const m = [...txt.matchAll(/-----BEGIN (?:X509 )?CERTIFICATE-----([\s\S]*?)-----END (?:X509 )?CERTIFICATE-----/g)];
    return m.map(x => { const s = atob(x[1].replace(/\s+/g, '')), r = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) r[i] = s.charCodeAt(i); return r; });
  }

  function escolher(lista){
    const certs = lista.map(d => { try { return lerX509(d); } catch (_){ return null; } }).filter(Boolean);
    if (!certs.length) return null;
    const folhas = certs.filter(c => !c.ca && !certs.some(o => o !== c && o.emissorTxt === c.titularTxt));
    const op = (folhas.length ? folhas : certs);
    return op.find(c => c.doc) || op.slice().sort((a, b) => a.ate - b.ate)[0];
  }

  async function ler(entrada, senha){
    const b = entrada instanceof Uint8Array ? entrada : new Uint8Array(entrada);
    let lista = [];
    const ini = new TextDecoder('latin1').decode(b.subarray(0, Math.min(b.length, 4000)));
    if (/-----BEGIN/.test(ini)) lista = dePem(new TextDecoder('latin1').decode(b));
    else {
      let raiz; try { raiz = no(b, 0); } catch (_){ throw Object.assign(new Error('Este arquivo não é um certificado digital (.pfx, .p12 ou .cer).'), { codigo:'formato' }); }
      const pfx = raiz.filhos && raiz.filhos[0] && raiz.filhos[0].tag === 0x02 && raiz.filhos[1] && raiz.filhos[1].tag === 0x30;
      if (pfx){
        if (!subtle()) throw Object.assign(new Error('Este navegador não consegue ler o certificado. Use o Chrome, Edge ou Firefox atualizado.'), { codigo:'navegador' });
        try { lista = await certsDoPfx(b, senha || ''); }
        catch (e){
          if (e.message === 'senha') throw Object.assign(new Error(senha ? 'Senha do certificado incorreta. Confira e tente de novo.' : 'Digite a senha do certificado.'), { codigo:'senha' });
          throw Object.assign(new Error('Não foi possível ler este certificado. Confira se é o arquivo .pfx/.p12 do certificado A1.'), { codigo:'formato' });
        }
      } else lista = [b];
    }
    const c = escolher(lista);
    if (!c) throw Object.assign(new Error('Não encontrei o certificado dentro deste arquivo.'), { codigo:'formato' });
    return { valido_ate:diaBR(c.ate), valido_de:diaBR(c.de), vence_em:c.ate.toISOString(), nome:c.nome, doc:c.doc || '', tipo_doc:c.doc.length === 11 ? 'cpf' : c.doc.length === 14 ? 'cnpj' : '', certificadora:certificadora(c.emissorCn, c.emissorO), emissor:c.emissorCn };
  }

  const API = { ler, _int:{ rc2cbc, des3cbc, kdf12, certificadora } };
  if (typeof window !== 'undefined') window.CERT_A1 = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})();
