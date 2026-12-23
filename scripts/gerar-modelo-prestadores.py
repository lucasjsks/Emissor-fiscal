# Gera modelos/importar-prestadores-nfse.xlsx (planilha modelo da importação de prestadores do Emissor de NFS-e). Rodar: python3 scripts/gerar-modelo-prestadores.py
import os
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.comments import Comment
NAVY='0A1630'; LIME='C6F432'; CINZA='E8ECF3'
wb=Workbook(); ws=wb.active; ws.title='Prestadores'
# (título, largura, grupo: 1 obrigatório, 2 importante, 3 opcional, comentário)
cab=[('CNPJ ou CPF *',22,1,'Obrigatório. Com CNPJ o NotaOne busca na Receita a razão social, o endereço e o regime.'),
('Razão social',38,2,'Em branco = vem da Receita (CNPJ). Para CPF, preencha o nome.'),
('Nome fantasia',24,3,None),
('Inscrição municipal',18,2,'A prefeitura costuma exigir. Pode completar depois na ficha da empresa.'),
('Regime tributário',30,2,'Escolha na lista. Em branco = vem da Receita (Simples/MEI/fora do Simples).'),
('ISS no Simples',34,3,'Só para Simples. Em branco = no DAS.'),
('Alíquota do Simples (%)',14,3,'Alíquota efetiva do DAS. Ex.: 6 ou 6,5'),
('Regime especial do ISS',28,3,'Em branco = Nenhum.'),
('E-mail',30,3,None),('Telefone',16,3,None),
('CEP',12,2,'Para CPF é obrigatório (o código IBGE da cidade vem pelo CEP).'),
('Rua',30,3,None),('Número',9,3,None),('Bairro',18,3,None),('Cidade',20,3,None),('UF',6,3,None),
('Código IBGE',12,3,'Em branco = vem pelo CEP.'),
('Código do serviço (6 dígitos)',16,3,'Código de tributação nacional (cTribNac). Ex.: 171901'),
('Alíquota do ISS (%)',12,3,'Ex.: 2 ou 5'),
('Descrição padrão do serviço',36,3,'Texto que já vem na nota. Ex.: Serviços de contabilidade'),
('NBS',13,3,'9 dígitos'),('CST IBS/CBS',11,3,'3 dígitos. Em branco = 000'),('cClassTrib',11,3,'6 dígitos. Em branco = 000001'),('cIndOp',11,3,'6 dígitos')]
thin=Side(style='thin',color='D5DAE3')
for i,(t,w,g,c) in enumerate(cab,1):
    cel=ws.cell(row=1,column=i,value=t)
    cor={1:LIME,2:NAVY,3:CINZA}[g]
    cel.font=Font(bold=True,color={1:NAVY,2:'FFFFFF',3:NAVY}[g],size=11)
    cel.fill=PatternFill('solid',fgColor=cor)
    cel.alignment=Alignment(horizontal='center',vertical='center',wrap_text=True)
    cel.border=Border(bottom=thin,right=thin)
    ws.column_dimensions[cel.column_letter].width=w
    if c: cel.comment=Comment(c,'NotaOne')
ws.row_dimensions[1].height=34
ws.freeze_panes='B2'
for col in ['A','D','J','K','M','Q','R','U','V','W','X']:
    for r in range(2,1001): ws[f'{col}{r}'].number_format='@'
def lista(rng, itens, titulo):
    dv=DataValidation(type='list',formula1='"'+','.join(itens)+'"',allow_blank=True,showErrorMessage=True,errorTitle=titulo,error='Escolha uma opção da lista.')
    ws.add_data_validation(dv); dv.add(rng)
lista('E2:E1000',['Simples Nacional','MEI','Simples - excesso de sublimite','Lucro Presumido','Lucro Real'],'Regime tributário')
lista('F2:F1000',['No DAS','ISS fora do DAS (guia da prefeitura)','Federais e ISS fora do DAS'],'ISS no Simples')
lista('H2:H1000',['Nenhum','Cooperativa','Estimativa','Microempresa municipal','Notário ou registrador','Profissional autônomo','Sociedade de profissionais'],'Regime especial do ISS')
lista('P2:P1000',['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'],'UF')
ws.auto_filter.ref='A1:X1'
h=wb.create_sheet('Como preencher'); h.column_dimensions['A'].width=115
L=[('Importar prestadores de serviços (empresas clientes) — NotaOne · Emissor de NFS-e','t'),('',None),
('1. Preencha a aba "Prestadores": uma linha por empresa.','p'),
('2. Só o CNPJ é obrigatório (coluna verde). Com ele o NotaOne busca na Receita a razão social, o endereço, a cidade e o regime (Simples, MEI ou fora do Simples).','p'),
('3. Colunas azuis: preencha se souber — o que vier na planilha vale mais do que a Receita. A inscrição municipal não vem da Receita.','p'),
('4. Para empresa com CPF: preencha também Razão social (nome), Regime tributário e CEP.','p'),
('5. Lucro Presumido e Lucro Real entram como regime normal, já com PIS 0,65%/COFINS 3% (Presumido) ou 1,65%/7,6% (Real).','p'),
('6. Colunas cinza são opcionais: deixam a nota de serviço já preenchida (código do serviço, alíquota do ISS, descrição, NBS, IBS/CBS).','p'),
('7. Não mude os nomes da primeira linha. CNPJ, CEP e telefone podem ir com ou sem pontos e traços.','p'),
('8. No NotaOne: Prestadores de serviços → ⤒ Importar planilha → escolha o arquivo → confira → Cadastrar.','p'),
('9. Empresas que já estão cadastradas não são alteradas. Linhas com problema aparecem na tela com o número da linha.','p'),
('10. Depois de cadastrar, envie o certificado: do escritório (procuração, em Empresa → Emissor de NFS-e) ou o A1 próprio de cada empresa.','p'),
('',None),('Exemplo (fictício):','b'),
('CNPJ: 11.222.333/0001-81 · Inscrição municipal: 1234567 · Regime: Simples Nacional · ISS no Simples: No DAS · Alíquota do Simples: 6 · Código do serviço: 171901 · Alíquota do ISS: 2 · Descrição: Serviços de contabilidade','p')]
for i,(t,k) in enumerate(L,1):
    c=h.cell(row=i,column=1,value=t); c.alignment=Alignment(wrap_text=True,vertical='center')
    if k=='t': c.font=Font(bold=True,size=15,color=NAVY); h.row_dimensions[i].height=26
    elif k=='b': c.font=Font(bold=True,color=NAVY)
wb.active=0
wb.save(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','modelos','importar-prestadores-nfse.xlsx'))
