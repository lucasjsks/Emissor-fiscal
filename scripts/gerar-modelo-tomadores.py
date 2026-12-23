# Gera modelos/importar-tomadores-nfse.xlsx (planilha modelo da importação de tomadores do Emissor de NFS-e). Rodar: python3 scripts/gerar-modelo-tomadores.py
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.comments import Comment
NAVY='0A1630'; LIME='C6F432'
wb=Workbook(); ws=wb.active; ws.title='Tomadores'
cab=[('CPF ou CNPJ *',22,'Só números ou com pontos. Obrigatório.'),('Nome / razão social *',40,'Obrigatório.'),('Inscrição municipal',18,None),('E-mail',32,'A nota pode ser enviada para este e-mail.'),('WhatsApp',18,'Com DDD. Ex.: (21) 99999-0000'),('CEP',12,None),('Rua',34,None),('Número',10,None),('Bairro',20,None),('Cidade',22,None),('UF',6,'Sigla do estado, ex.: RJ')]
thin=Side(style='thin',color='D5DAE3')
for i,(t,w,c) in enumerate(cab,1):
    cel=ws.cell(row=1,column=i,value=t)
    cel.font=Font(bold=True,color='FFFFFF' if '*' not in t else NAVY,name='Calibri',size=11)
    cel.fill=PatternFill('solid',fgColor=LIME if '*' in t else NAVY)
    cel.alignment=Alignment(horizontal='center',vertical='center',wrap_text=True)
    cel.border=Border(bottom=thin,right=thin)
    ws.column_dimensions[cel.column_letter].width=w
    if c: cel.comment=Comment(c,'NotaOne')
ws.row_dimensions[1].height=30
ws.freeze_panes='A2'
for col in 'AEFH':  # texto, para não perder zero da frente
    for r in range(2,2001): ws[f'{col}{r}'].number_format='@'
dv=DataValidation(type='list',formula1='"AC,AL,AP,AM,BA,CE,DF,ES,GO,MA,MT,MS,MG,PA,PB,PR,PE,PI,RJ,RN,RS,RO,RR,SC,SP,SE,TO"',allow_blank=True,showErrorMessage=True,errorTitle='UF',error='Escolha a sigla do estado na lista.')
ws.add_data_validation(dv); dv.add('K2:K2000')
ws.auto_filter.ref='A1:K1'
# instruções
h=wb.create_sheet('Como preencher')
h.column_dimensions['A'].width=110
L=[('Importar tomadores de serviços — NotaOne · Emissor de NFS-e','t'),
('',None),
('1. Preencha a aba "Tomadores": uma linha por cliente (tomador do serviço).','p'),
('2. Só "CPF ou CNPJ" e "Nome / razão social" são obrigatórios (colunas em verde). As outras ajudam a preencher a nota sozinha.','p'),
('3. Não mude os nomes das colunas da primeira linha e não deixe linhas em branco no meio.','p'),
('4. CPF/CNPJ, CEP e WhatsApp podem ir com ou sem pontos e traços.','p'),
('5. Salve o arquivo e, no NotaOne, abra Tomadores de serviços → ⤒ Importar planilha → escolha o arquivo.','p'),
('6. Confira o resumo e clique em Importar. Quem já estiver cadastrado é atualizado; campo vazio na planilha não apaga o que já existe.','p'),
('7. Linhas com CPF/CNPJ inválido, sem nome ou repetidas aparecem na tela com o número da linha para corrigir.','p'),
('',None),
('Exemplo de preenchimento (não copie estes dados, são fictícios):','b'),
('CPF ou CNPJ: 11.222.333/0001-81   ·   Nome: Exemplo Comércio Ltda   ·   E-mail: financeiro@exemplo.com.br   ·   WhatsApp: (21) 99999-0000','p'),
('CEP: 20040-002   ·   Rua: Av. Rio Branco   ·   Número: 100   ·   Bairro: Centro   ·   Cidade: Rio de Janeiro   ·   UF: RJ','p'),
('',None),
('Também aceitamos o arquivo salvo como CSV (separado por ponto e vírgula), com as mesmas colunas.','p')]
for i,(t,k) in enumerate(L,1):
    c=h.cell(row=i,column=1,value=t); c.alignment=Alignment(wrap_text=True,vertical='center')
    if k=='t': c.font=Font(bold=True,size=15,color=NAVY); h.row_dimensions[i].height=26
    elif k=='b': c.font=Font(bold=True,color=NAVY)
wb.active=0
wb.save(__import__('os').path.join(__import__('os').path.dirname(__file__), '..', 'modelos', 'importar-tomadores-nfse.xlsx'))
