# Gera modulos/servico/nfse-tabelas.js (sugestões do cadastro da empresa cliente no Emissor de NFS-e).
# Uso: python3 scripts/gerar-nfse-tabelas.py <pasta> > modulos/servico/nfse-tabelas.js
# <pasta> com: nfse-consulta/ (github.com/romanymelo/nfse-consulta: planilhas oficiais do Anexo VII e VIII em dados/oficial
# e o Anexo VIII normalizado em dados/processado) e ctn/ (github.com/transformax2205-droid/codigo-tributacao-nacional-nfse: ctribnac.json).
# Quando o Portal Nacional da NFS-e publicar nova versão dos anexos, troque as planilhas e gere de novo.
import openpyxl, json, csv, sys, re
base = sys.argv[1]
wb = openpyxl.load_workbook(base + '/nfse-consulta/dados/oficial/Anexo VIII - v1.02.00 (26-10-2026).xlsx', read_only=True, data_only=True)
ws = wb['tabela geral']
s = lambda v: '' if v is None else str(v).strip()
# combinações item × NBS × cIndOp × cClassTrib já normalizadas (células mescladas e continuações) — conferidas com a planilha oficial
P = list(csv.DictReader(open(base + '/nfse-consulta/dados/processado/anexo8_principal.csv', encoding='utf-8-sig'), delimiter=';'))
nbsDesc, rows, ncl, vis = {}, [], {}, set()
for r in P:
    nbsDesc[r['nbs']] = r['descricao_nbs']; ncl[r['cclasstrib']] = r['nome_cclasstrib']
    k = (r['item_lc116'], r['nbs'], r['indop'], r['cclasstrib'])
    if k not in vis: vis.add(k); rows.append(list(k))
# confere com a planilha: todo item e NBS da planilha oficial tem de estar no normalizado
of = set()
for i, r in enumerate(ws.iter_rows(values_only=True)):
    if i and s(r[2]): of.add(s(r[2]))
print('NBS na planilha:', len(of), 'no normalizado:', len(nbsDesc), 'faltando:', len(of - set(nbsDesc)), file=sys.stderr)
alt = {}
wb7 = openpyxl.load_workbook(base + '/nfse-consulta/dados/oficial/Anexo VII - v1.03.00 (NT 009).xlsx', read_only=True, data_only=True)
ind = []
for i, r in enumerate(wb7.worksheets[0].iter_rows(values_only=True)):
    if i == 0 or not s(r[0]): continue
    if s(r[7]) != 'S': continue  # só os que valem para NFS-e
    ind.append([s(r[0]), (s(r[1]) + ' — ' + s(r[2]))[:160]])
ctn = json.load(open(base + '/ctn/ctribnac.json'))
ctn = [[k, re.sub(r'\s+', ' ', v).strip()] for k, v in sorted(ctn.items())]
out = {'versao':'Anexo VIII v1.02.00 (26/10/2026) · Anexo VII v1.03.00 (NT 009)', 'ctn':ctn, 'indop':ind, 'cclass':sorted(ncl.items()), 'nbs':nbsDesc, 'a8':rows}
print(len(ctn), len(ind), len(ncl), len(rows), len(alt), file=sys.stderr)
items8 = {r[0].replace('.', '') for r in rows}
falta = [c for c, _ in ctn if c[:4] not in items8]
print('ctn sem item no anexo8:', len(falta), falta[:10], file=sys.stderr)
print('/* Tabelas da NFS-e Nacional usadas como sugestão no cadastro (gerado por tabgen/gerar.py; não editar à mão).\n   Fontes: Anexo VIII (item LC 116 × NBS × cIndOp × cClassTrib) e Anexo VII (cIndOp) do Portal Nacional da NFS-e;\n   códigos de tributação nacional (cTribNac) da lista de serviços nacional. Tabela de apoio: a decisão é do contador. */')
print('window.NFSE_TABELAS = ' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';')
