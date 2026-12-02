# Gera site/cnae-simples.js (ferramenta "Consulta CNAE + Anexos do Simples Nacional" da área dos contadores).
# Uso: python3 scripts/gerar-cnae-simples.py <CNAE_Subclasses_2_3.json> <mei.txt> > site/cnae-simples.js
#  - CNAE_Subclasses_2_3.json: subclasses da CNAE 2.3 (IBGE/Concla), github.com/PauloPatez/CNAE-2.3-json
#  - mei.txt: "OCUPAÇÃO;CNAE" por linha (ocupações permitidas ao MEI — gov.br / Anexo XI da Resolução CGSN 140/2018)
# O anexo é uma CLASSIFICAÇÃO PROVÁVEL feita por regras da LC 123/2006 (art. 17 e art. 18, §§ 5º-B a 5º-M);
# a lei não traz uma tabela oficial CNAE → anexo. Regras de exceção abaixo (por subclasse, classe, grupo ou divisão).
import json, sys, re

subs = {}
d = json.load(open(sys.argv[1], encoding='utf-8'))
for sv in d.values():
    for dd in sv['divisoes'].values():
        for gd in dd['grupos'].values():
            for c, cd in gd['classes'].items():
                if 'subclasses' not in cd:
                    k = c.replace('.', '').replace('-', '')  # classe sem subclasse: vira subclasse /00
                    subs[k[:4] + '-' + k[4] + '/00'] = cd['descricao']
                    continue
                for sc, sd in cd['subclasses'].items():
                    subs[sc] = sd['descricao']

mei = {}
for ln in open(sys.argv[2], encoding='utf-8'):
    ln = ln.strip()
    if not ln: continue
    oc, cn = ln.rsplit(';', 1)
    cn = cn.strip()
    if cn not in subs: raise SystemExit('CNAE do MEI fora da tabela: ' + ln)
    mei.setdefault(cn, []).append(oc.strip())

# ---- regras (a primeira que casar vale): chave = prefixo dos dígitos (2 = divisão, 3 = grupo, 4 = classe, 7 = subclasse)
# anexo: I, II, III, IV, R (= III ou V pelo Fator R), X (= impeditivo ao Simples), N (= não se aplica), ? (= depende/confira)
L = '§ 5º-'
R = [
 # impeditivas — LC 123, art. 17
 ('64', 'X', 'Atividade financeira/de crédito: vedada ao Simples (LC 123, art. 17, I).'),
 ('65', 'X', 'Seguros, previdência e planos de saúde exigem forma jurídica incompatível com o Simples.'),
 ('6611', 'X', 'Administração de bolsas e mercados: vedada ao Simples.'),
 ('6612', 'X', 'Corretoras de títulos e valores: vedada ao Simples (art. 17, I).'),
 ('6613', 'X', 'Administração de cartões de crédito: vedada ao Simples (art. 17, I).'),
 ('6630', 'X', 'Gestão de recursos (asset management): vedada ao Simples (art. 17, I).'),
 ('6622', 'III', 'Corretagem de seguros: Anexo III (art. 18, ' + L + 'B, XVII).'),
 ('66', 'R', 'Intermediação de negócios: Anexo V, ou III com Fator R ≥ 28% (' + L + 'I, VII).'),
 ('351', 'X', 'Geração, transmissão, distribuição ou comércio de energia elétrica: vedada (art. 17, VII).'),
 ('2910', 'X', 'Fabricação de automóveis: vedada ao Simples (art. 17, VIII).'),
 ('3091', 'X', 'Fabricação de motocicletas: vedada ao Simples (art. 17, VIII).'),
 ('1220401', 'X', 'Fabricação de cigarros: vedada (art. 17, X, a).'),
 ('1220402', 'X', 'Fabricação de cigarrilhas e charutos: vedada (art. 17, X, a).'),
 ('1220403', 'X', 'Fabricação de filtros para cigarros: vedada (art. 17, X, a).'),
 ('2550', 'X', 'Fabricação de armas e munições: vedada (art. 17, X, a).'),
 ('2092401', 'X', 'Fabricação de pólvoras e explosivos: vedada (art. 17, X, a).'),
 ('4636202', 'X', 'Comércio atacadista de cigarros: vedado (art. 17, X, a).'),
 ('111', '?', 'Bebidas alcoólicas: permitido só para micro e pequenas cervejarias, vinícolas, produtores de licores e destilarias (art. 17, X, c) — Anexo II; nos demais casos é vedado.'),
 ('4635402', '?', 'Atacado de cerveja/chope: permitido só a micro e pequenas cervejarias (art. 17, X, c) — Anexo I; nos demais casos é vedado.'),
 ('4635403', '?', 'Atacado de bebidas fermentadas: permitido só a micro e pequenos produtores (art. 17, X, c) — Anexo I; nos demais casos é vedado.'),
 ('4635499', '?', 'Atacado de bebidas: se forem alcoólicas, só para micro e pequenos produtores (art. 17, X, c) — Anexo I.'),
 ('7820', 'X', 'Locação de mão de obra temporária: vedada (art. 17, XII).'),
 ('7830', 'X', 'Fornecimento e gestão de recursos humanos para terceiros (cessão de mão de obra): vedada (art. 17, XII).'),
 ('4110', 'X', 'Incorporação de empreendimentos imobiliários: vedada (art. 17, XIV).'),
 ('6810203', 'X', 'Loteamento de imóveis próprios: vedado (art. 17, XIV).'),
 ('6810202', 'X', 'Aluguel de imóveis próprios: vedado (art. 17, XV).'),
 ('6810201', '?', 'Compra e venda de imóveis próprios: confira com o contador (receita de venda de imóvel; loteamento/incorporação são vedados).'),
 ('4922', 'X', 'Transporte intermunicipal/interestadual de passageiros: vedado, salvo fluvial, urbano/metropolitano ou fretamento contínuo de estudantes e trabalhadores (art. 17, VI).'),
 ('4912401', 'X', 'Transporte ferroviário intermunicipal/interestadual de passageiros: vedado (art. 17, VI).'),
 ('4912402', 'III', 'Transporte ferroviário de passageiros municipal/metropolitano: Anexo III.'),
 ('4929904', '?', 'Fretamento intermunicipal/interestadual: permitido só no fretamento contínuo de estudantes ou trabalhadores (art. 17, VI) — Anexo III; turismo é vedado.'),
 ('5011402', 'X', 'Transporte marítimo de passageiros (cabotagem): vedado (art. 17, VI).'),
 ('5111', 'X', 'Transporte aéreo regular de passageiros: vedado (art. 17, VI).'),
 ('5112', '?', 'Transporte aéreo não regular: confira — intermunicipal/interestadual de passageiros é vedado (art. 17, VI).'),
 ('84', 'N', 'Administração pública: não se aplica (não é empresa).'),
 ('94', 'N', 'Associações e entidades sem fins lucrativos: não optam pelo Simples Nacional.'),
 ('99', 'N', 'Organismos internacionais: não se aplica.'),
 # Anexo IV — art. 18, § 5º-C
 ('4321', '?', 'Instalações elétricas: Anexo IV quando for obra de construção civil; serviço avulso de instalação/manutenção pode ser Anexo III (' + L + 'B, IX). Confira.'),
 ('4322', '?', 'Instalações hidráulicas/ar-condicionado: Anexo IV quando for obra de construção civil; serviço avulso de instalação/manutenção pode ser Anexo III (' + L + 'B, IX). Confira.'),
 ('4329', '?', 'Outras instalações: Anexo IV quando for obra de construção civil; serviço avulso de instalação/manutenção pode ser Anexo III (' + L + 'B, IX). Confira.'),
 ('41', 'IV', 'Construção de imóveis: Anexo IV (' + L + 'C, I) — o INSS patronal (CPP) é pago à parte.'),
 ('42', 'IV', 'Obras de engenharia: Anexo IV (' + L + 'C, I) — o INSS patronal (CPP) é pago à parte.'),
 ('43', 'IV', 'Serviços de construção: Anexo IV (' + L + 'C, I) — o INSS patronal (CPP) é pago à parte.'),
 ('7410202', 'IV', 'Decoração de interiores: Anexo IV (' + L + 'C, I) — CPP à parte.'),
 ('8130', 'IV', 'Paisagismo: Anexo IV (' + L + 'C, I) — CPP à parte.'),
 ('8011', 'IV', 'Vigilância e segurança: Anexo IV (' + L + 'C, VI) — CPP à parte.'),
 ('8012', 'IV', 'Transporte de valores (vigilância): Anexo IV (' + L + 'C, VI) — CPP à parte.'),
 ('8020001', 'IV', 'Monitoramento de sistemas de segurança: Anexo IV (vigilância, ' + L + 'C, VI) — CPP à parte.'),
 ('811', 'IV', 'Serviços de limpeza e conservação: Anexo IV (' + L + 'C, VI) — CPP à parte.'),
 ('812', 'IV', 'Limpeza e conservação: Anexo IV (' + L + 'C, VI) — CPP à parte.'),
 ('6911701', 'IV', 'Serviços advocatícios: Anexo IV (' + L + 'C, VII) — CPP à parte.'),
 # Fator R — art. 18, §§ 5º-I, 5º-J e 5º-M (Anexo V; Anexo III se folha/receita ≥ 28%)
 ('6911', 'R', 'Atividades jurídicas (exceto advocacia): Anexo V, ou III com Fator R (' + L + 'I, XII).'),
 ('6920602', 'R', 'Consultoria e auditoria contábil/tributária: Anexo V, ou III com Fator R (' + L + 'I, IX).'),
 ('6920601', 'III', 'Escritório de contabilidade: Anexo III (' + L + 'B, XIV), sem Fator R.'),
 ('62', 'R', 'Programas de computador, consultoria e suporte em TI: Anexo V, ou III com Fator R (' + L + 'D e ' + L + 'I; ' + L + 'M).'),
 ('6319', 'R', 'Portais e provedores de conteúdo (páginas eletrônicas): Anexo V, ou III com Fator R (' + L + 'D, VI; ' + L + 'M).'),
 ('6391', 'R', 'Agências de notícias (jornalismo): Anexo V, ou III com Fator R (' + L + 'I, X).'),
 ('6821', 'R', 'Corretagem de imóveis (intermediação): Anexo V, ou III com Fator R (' + L + 'I, VII).'),
 ('6822', 'R', 'Administração de imóveis de terceiros: Anexo V, ou III com Fator R (' + L + 'D, I; ' + L + 'M).'),
 ('7020', 'R', 'Consultoria em gestão empresarial: Anexo V, ou III com Fator R (' + L + 'I, IX).'),
 ('7111', 'R', 'Arquitetura: Anexo V, ou III com Fator R (' + L + 'B, XVIII; ' + L + 'M).'),
 ('711', 'R', 'Engenharia, medição, cartografia, topografia e perícia técnica: Anexo V, ou III com Fator R (' + L + 'I, VI e VIII).'),
 ('712', 'R', 'Testes e análises técnicas: Anexo V, ou III com Fator R (' + L + 'I, VI).'),
 ('72', 'R', 'Pesquisa e desenvolvimento: Anexo V, ou III com Fator R (' + L + 'I, VI).'),
 ('731', 'R', 'Publicidade: Anexo V, ou III com Fator R (' + L + 'I, X).'),
 ('732', 'R', 'Pesquisa de mercado e opinião: Anexo V, ou III com Fator R (' + L + 'I, VI).'),
 ('741', 'R', 'Design: Anexo V, ou III com Fator R (' + L + 'I, VI).'),
 ('7490101', 'R', 'Tradução e interpretação: Anexo V, ou III com Fator R (' + L + 'I, V).'),
 ('7490103', 'R', 'Agronomia e consultoria agropecuária: Anexo V, ou III com Fator R (' + L + 'I, VI).'),
 ('7490104', 'R', 'Intermediação e agenciamento de serviços: Anexo V, ou III com Fator R (' + L + 'I, VII e XI).'),
 ('7490105', 'R', 'Agenciamento de profissionais artísticos/esportivos: Anexo V, ou III com Fator R (' + L + 'I, XI).'),
 ('7490199', 'R', 'Atividades profissionais, científicas e técnicas: Anexo V, ou III com Fator R (' + L + 'I, XII).'),
 ('75', 'R', 'Medicina veterinária: Anexo V, ou III com Fator R (' + L + 'I, II).'),
 ('5250801', 'R', 'Comissaria de despachos: Anexo V, ou III com Fator R (' + L + 'I, V).'),
 ('5250802', 'R', 'Despachante aduaneiro: Anexo V, ou III com Fator R (' + L + 'I, V).'),
 ('5250803', 'R', 'Agenciamento de cargas: Anexo V, ou III com Fator R (' + L + 'I, XI).'),
 ('8299704', 'R', 'Leiloeiros: Anexo V, ou III com Fator R (' + L + 'I, VIII).'),
 ('8299706', 'III', 'Casas lotéricas: Anexo III (' + L + 'B, V).'),
 ('461', 'R', 'Representantes comerciais e agentes do comércio: Anexo V, ou III com Fator R (' + L + 'I, VII).'),
 ('4512901', 'R', 'Representantes comerciais de veículos: Anexo V, ou III com Fator R (' + L + 'I, VII).'),
 ('4530706', 'R', 'Representantes comerciais de peças: Anexo V, ou III com Fator R (' + L + 'I, VII).'),
 ('4542101', 'R', 'Representantes comerciais de motocicletas: Anexo V, ou III com Fator R (' + L + 'I, VII).'),
 ('3250706', 'R', 'Prótese dentária: Anexo V, ou III com Fator R (' + L + 'B, XX; ' + L + 'M).'),
 ('3250709', 'R', 'Laboratório óptico (prótese): Anexo V, ou III com Fator R (' + L + 'D, XIV; ' + L + 'M).'),
 ('9313', 'R', 'Academias de atividade física: Anexo V, ou III com Fator R (' + L + 'D, III; ' + L + 'M).'),
 ('8591', 'R', 'Escolas de esportes: Anexo V, ou III com Fator R (' + L + 'D, III; ' + L + 'M).'),
 ('8592901', 'R', 'Ensino de dança: Anexo V, ou III com Fator R (' + L + 'D, II; ' + L + 'M).'),
 ('9002701', 'R', 'Artistas plásticos, escritores e criação artística (atividade intelectual): Anexo V, ou III com Fator R (' + L + 'I, XII).'),
 ('8650004', 'R', 'Fisioterapia: Anexo V, ou III com Fator R (' + L + 'B, XVI; ' + L + 'M).'),
 ('8650099', 'R', 'Atividades de profissionais da saúde: Anexo V, ou III com Fator R (' + L + 'I, XII).'),
 ('865', 'R', 'Enfermagem, nutrição, psicologia, terapia ocupacional e fonoaudiologia: Anexo V, ou III com Fator R (' + L + 'B, XIX e XXI; ' + L + 'M).'),
 ('8630504', 'R', 'Odontologia: Anexo V, ou III com Fator R (' + L + 'B, XX; ' + L + 'M).'),
 ('86', 'R', 'Medicina, laboratórios, diagnóstico por imagem e demais serviços de saúde: Anexo V, ou III com Fator R (' + L + 'B, XIX e XXI; ' + L + 'D, XII e XIII; ' + L + 'M).'),
 ('853', '?', 'Ensino superior: não está entre as escolas do Anexo III (' + L + 'B, I) — em regra Anexo III; confira com o contador.'),
 # Anexo III (fixo) e regras que só mudam a explicação
 ('85', 'III', 'Ensino: Anexo III (' + L + 'B, I).'),
 ('7911', 'III', 'Agência de viagens: Anexo III (' + L + 'B, III).'),
 ('7912', 'III', 'Operadores turísticos: Anexo III (' + L + 'B, III).'),
 ('5310', 'III', 'Agência de correios (franqueada): Anexo III (' + L + 'B, II).'),
 ('4921', 'III', 'Transporte coletivo urbano/metropolitano: Anexo III (' + L + 'B, XIII).'),
 ('4923', 'III', 'Táxi e transporte por aplicativo (municipal): Anexo III.'),
 ('4930', 'III', 'Transporte de cargas: Anexo III; no intermunicipal/interestadual o ISS sai e entra o ICMS (' + L + 'E).'),
 ('50', 'III', 'Transporte aquaviário de cargas/passageiros (fluvial permitido): Anexo III (' + L + 'E).'),
 ('5120', 'III', 'Transporte aéreo de cargas: Anexo III com ICMS no lugar do ISS (' + L + 'E).'),
 ('61', 'III', 'Telecomunicações: Anexo III com ICMS no lugar do ISS (' + L + 'E).'),
 ('59', 'III', 'Produção audiovisual e cinematográfica: Anexo III (' + L + 'B, XV).'),
 ('9001', 'III', 'Apresentações artísticas e culturais: Anexo III (' + L + 'B, XV).'),
 ('77', 'III', 'Locação de bens móveis: Anexo III, sem a parcela do ISS.'),
 ('4520', 'III', 'Manutenção e reparação de veículos: Anexo III (' + L + 'B, IX).'),
 ('4543', 'III', 'Manutenção e reparação de motocicletas: Anexo III (' + L + 'B, IX).'),
 ('33', 'III', 'Manutenção, reparação e instalação de máquinas: Anexo III (' + L + 'B, IX).'),
 ('95', 'III', 'Reparação e manutenção: Anexo III (' + L + 'B, IX).'),
 ('2539', 'II', 'Usinagem, solda e tratamento de metais: Anexo II quando industrializa; como serviço por encomenda, Anexo III (' + L + 'B, IX).'),
 ('56', 'I', 'Alimentação (restaurantes, bares, lanchonetes): Anexo I.'),
 ('5590', 'III', 'Hospedagem: Anexo III.'),
 ('58', 'III', 'Edição: Anexo III (edição integrada à impressão é indústria — Anexo II).'),
 ('582', 'II', 'Edição integrada à impressão: Anexo II.'),
 ('3831', 'II', 'Recuperação de materiais (reciclagem): Anexo II.'),
 ('3832', 'II', 'Recuperação de materiais plásticos: Anexo II.'),
 ('3839', 'II', 'Recuperação de materiais: Anexo II.'),
 ('3520', 'II', 'Produção/distribuição de gás: Anexo II.'),
 ('3530', 'II', 'Produção de vapor: Anexo II.'),
 ('016', 'III', 'Serviços de apoio à agropecuária: Anexo III.'),
 ('017', 'III', 'Caça e serviços relacionados: Anexo III.'),
 ('023', 'III', 'Serviços de apoio à produção florestal: Anexo III.'),
 ('09', 'III', 'Serviços de apoio à extração mineral: Anexo III.'),
]
def regra(cod):
    dg = re.sub(r'\D', '', cod)
    for p, a, n in R:
        if dg.startswith(p): return a, n
    dv = int(dg[:2])
    if dv <= 3: return 'I', 'Produção rural (venda da produção própria): em regra Anexo I — confira com o contador.'
    if dv <= 8: return 'II', 'Extração mineral: Anexo II.'
    if dv <= 33: return 'II', 'Indústria: Anexo II.'
    if 45 <= dv <= 47: return 'I', 'Comércio: Anexo I.'
    return 'III', 'Serviços não listados nos Anexos IV e V: Anexo III (' + L + 'F).'

out = []
for cod in sorted(subs, key=lambda c: re.sub(r'\D', '', c)):
    a, n = regra(cod)
    out.append([re.sub(r'\D', '', cod), subs[cod], a, n])
dados = {'versao': 'CNAE 2.3 · LC 123/2006 · ocupações do MEI (gov.br / Res. CGSN 140, Anexo XI)', 'cnae': out,
         'mei': {re.sub(r'\D', '', k): v for k, v in mei.items()}}
print('// Gerado por scripts/gerar-cnae-simples.py — não editar à mão.')
print('window.CNAE_SIMPLES = ' + json.dumps(dados, ensure_ascii=False, separators=(',', ':')) + ';')
