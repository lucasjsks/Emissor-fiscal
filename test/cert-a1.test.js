// Leitor do certificado digital (modulos/servico/cert-a1.js) — certificados de teste gerados com o openssl
// (CN "DISTRIBUIDORA NORTE LTDA:19131243000197", emitido por "AC SAFEWEB RFB v5", senha Senha@123;
//  cpf.pfx: e-CPF com o CPF só no campo interno 2.16.76.1.3.1, sem MAC, senha 1234)
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const sb = { window:{}, TextDecoder, TextEncoder, atob, crypto:globalThis.crypto };
sb.globalThis = sb;
vm.runInNewContext(readFileSync(new URL('../modulos/servico/cert-a1.js', import.meta.url), 'utf8'), sb);
const C = sb.window.CERT_A1;
const arq = n => new Uint8Array(readFileSync(new URL('./fixtures/cert/' + n, import.meta.url)));

for (const [f, senha, nome] of [['moderno.pfx', 'Senha@123', 'AES-256 (padrão atual)'], ['legado.pfx', 'Senha@123', 'RC2-40 + 3DES (antigo)'], ['des.pfx', 'Senha@123', '3DES'], ['u.cer', '', '.cer sem senha'], ['u.pem', '', '.pem sem senha']]){
  test('lê o certificado: ' + nome, async () => {
    const r = await C.ler(arq(f), senha);
    assert.equal(r.valido_ate, '2027-10-14');
    assert.equal(r.doc, '19131243000197');
    assert.equal(r.tipo_doc, 'cnpj');
    assert.equal(r.nome, 'DISTRIBUIDORA NORTE LTDA');
    assert.equal(r.certificadora, 'Safeweb');
  });
}

test('e-CPF com o CPF no campo interno, sem MAC', async () => {
  const r = await C.ler(arq('cpf.pfx'), '1234');
  assert.equal(r.doc, '52998224725'); assert.equal(r.tipo_doc, 'cpf'); assert.equal(r.nome, 'MARIA SOUZA'); assert.equal(r.valido_ate, '2027-01-07');
});

test('senha errada ou vazia é recusada', async () => {
  for (const [f, s] of [['moderno.pfx', 'errada'], ['legado.pfx', 'x'], ['cpf.pfx', '4321'], ['legado.pfx', '']])
    await assert.rejects(C.ler(arq(f), s), e => e.codigo === 'senha');
});

test('arquivo que não é certificado', async () => {
  await assert.rejects(C.ler(new TextEncoder().encode('não sou certificado'), ''), e => e.codigo === 'formato');
});

test('nome da certificadora', () => {
  const n = C._int.certificadora;
  assert.equal(n('AC Certisign RFB G5'), 'Certisign'); assert.equal(n('AC SERASA RFB v5'), 'Serasa');
  assert.equal(n('AC SOLUTI Multipla v5'), 'Soluti'); assert.equal(n('AC VALID RFB v5'), 'Valid');
});
