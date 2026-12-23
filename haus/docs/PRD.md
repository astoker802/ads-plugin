# Haus - PRD (documento de requisitos do produto)

Versão 1.0. Sistema web e PWA para a gestão completa da Haus (estética automotiva).

## 1. Problema e objetivo

Hoje o atendimento acontece pelo WhatsApp e o controle de pátio, estoque e dinheiro é manual. Não dá para
responder com segurança: quanto custa cada serviço, quanto tempo cada um leva de verdade, quanto da agenda está
ocupada e qual o lucro por atividade.

O sistema precisa ser **simples o bastante para ser usado com uma mão, no celular, ao lado do carro**, e completo o
bastante para o administrador enxergar custo, tempo e lucro sem planilha.

### Metas

| Meta | Como medimos |
| - | - |
| Check-in de cliente já cadastrado em menos de 1 minuto | Tempo entre abrir o check-in e confirmar |
| Todo veículo com fotos de entrada e avarias registradas | % de ordens com fotos do "antes" |
| Custo de produtos por serviço conhecido | % de serviços com ficha de consumo |
| Tempo real de cada serviço medido | % de itens com início e fim marcados |
| Agenda sem conflito e visível | Ocupação diária no painel |

## 2. Pessoas e permissões

| Capacidade | Usuário | Gerente | Administrador |
| - | :-: | :-: | :-: |
| Check-in, ordens, fotos, entrega | sim | sim | sim |
| Agenda e clientes | sim | sim | sim |
| Ver serviços e estoque, fazer contagem | sim | sim | sim |
| Definir valor de serviço "sob consulta" | sim | sim | sim |
| Desconto na entrega | até o limite definido (padrão 0%) | sim | sim |
| Acréscimo, alterar preço, cancelar ordem | não | sim | sim |
| Cadastro de serviços, fichas de consumo, produtos | não | sim | sim |
| Notas de compra, despesas, financeiro, painel | não | sim | sim |
| Excluir compra | não | não | sim |
| Usuários, horários, capacidade, integrações | não | não | sim |

As regras são aplicadas no servidor; a interface apenas esconde o que o perfil não pode fazer.

## 3. Escopo funcional

### 3.1 Check-in (recebimento)
1. **Cliente**: busca única por nome, telefone ou placa (inteira ou parte, com ou sem traço). Sem cadastro, o atalho "Cadastrar novo cliente" já vem
   preenchido com o que foi digitado. Atalhos: conversas recentes do WhatsApp e cadastro por QR Code (o cliente
   aponta a câmera, preenche nome, telefone e placa, e o cadastro aparece sozinho na tela do atendente).
2. **Veículo e porte**: veículo é opcional; o porte (P, M, G) ajusta preço, tempo e consumo.
3. **Serviços**: seleção por toque, com preço do porte, tempo previsto e itens avulsos. Total sempre visível.
4. **Fotos e conferência**: fotos do "antes", avarias com descrição sugerida por IA (editável), observações,
   responsável e resumo. Confirmar abre a ordem de serviço já **em andamento**: o check-in é feito na hora em que
   o serviço começa, então não existe etapa de espera nem botão de iniciar.

Quem vem de um **agendamento** entra com cliente, veículo, porte e serviços preenchidos e cai direto na etapa de
fotos e conferência (dá para voltar e ajustar). Quem chega **sem agendar** é atendido na hora pelo mesmo fluxo.

### 3.2 Ordem de serviço
- Três marcos: entrada, pronto, entrega. Cronômetro do pátio com alerta quando passa do previsto.
- Os serviços são uma lista de tarefas: um toque marca como feito (e outro desmarca), registrando quem fez e em
  quanto tempo. Com tudo marcado, a ordem fica pronta sozinha. Também dá para entregar direto.
- A busca de ordens aceita nome, telefone, placa ou número da ordem.
- Serviços adicionais podem ser incluídos durante o atendimento; a conta é recalculada.

### 3.3 Entrega (checkout)
- Revisão do pedido, fotos do "depois", desconto ou acréscimo conforme a permissão (com motivo), forma de pagamento.
- Ao concluir: baixa dos produtos no estoque pela ficha de consumo, cálculo do custo e encerramento do tempo.
- A ordem vira um **documento público** (link único, imprimível em PDF) com serviços, valores, avarias e fotos,
  enviado ao cliente pelo WhatsApp em um toque.

### 3.4 Clientes
- Cadastro mínimo: nome, telefone e placa. Veículos opcionais, vários por cliente. Histórico de ordens.
- Origem do cadastro: balcão, QR Code, agendamento online ou WhatsApp.

### 3.5 Serviços
- Nome, categoria, tempo previsto, preço fixo por porte (M e G opcionais) ou "sob consulta".
- **Ficha de consumo**: quanto de cada produto uma execução consome. Mostra custo e margem do serviço.
- Sugestões de consumo: (a) da IA, como ponto de partida; (b) do próprio uso, comparando o consumo previsto com o
  que as contagens de estoque mostraram.

### 3.6 Estoque e compras
- Envio da nota de compra: XML da NF-e (leitura exata), PDF ou foto (leitura por IA). O sistema propõe os itens,
  converte embalagens para unidade base (ml, g, un), casa com produtos existentes e pede conferência antes de gravar.
- Custo médio ponderado, valor em estoque, consumo de 30 dias, previsão de duração e aviso de estoque baixo.
- Contagem de estoque gera ajuste e alimenta as sugestões de consumo.
- Comparação de preços: busca de ofertas equivalentes em lojas online, da mais barata para a mais cara, e atalhos
  de busca já ordenados por menor preço.

### 3.7 Financeiro
- Despesas por categoria. Receita vem das ordens entregues; custo de produtos vem do consumo.
- Lucro = receita - produtos consumidos - despesas. Recebimentos por forma de pagamento.

### 3.8 Agenda

- Cada horário mostra o veículo agendado (placa, modelo, cor e porte), o cliente e os serviços; a semana mostra
  quantos carros há em cada dia. Ao agendar para um cliente com mais de um veículo, escolhe-se qual.
- Horário de atendimento por dia da semana, intervalo, número de veículos simultâneos.
- Horários livres calculados pela duração dos serviços escolhidos (com o porte) dentro do horário de atendimento.
- Canais de agendamento: equipe (app), **link público** e **assistente no WhatsApp**. Em todos, o cliente pode não
  escolher serviço e apenas ver os dias livres.
- Feed iCalendar para Google Agenda, Apple e Outlook.

### 3.9 Painel do administrador
- Ocupação da agenda (por dia e no período), ordens, ticket médio, permanência e execução médias.
- Por serviço: quantidade, receita, custo, lucro, margem, tempo previsto x tempo real.
- Equipe: quem está livre ou em atendimento, serviços feitos, tempo em serviço e receita gerada.

## 4. Requisitos não funcionais

- **PWA adaptativo**: barra inferior e botão central de check-in no celular; menu lateral no computador e tablet
  deitado. Instalável, com atalhos e câmera nativa. Alvos de toque de pelo menos 44 px.
- **Identidade e leitura**: cores e logo da HAUS DETAIL, tema claro e escuro, letras grandes com ajuste de tamanho,
  contraste AA, foco visível e rótulo em todo botão de ícone. Formulários em linha (rótulo à esquerda, campo à direita).
- **Desempenho**: fotos reduzidas no aparelho antes do envio; telas principais atualizam sozinhas.
- **Segurança**: senhas com scrypt, sessão em cookie httpOnly, permissão validada no servidor, limite de tentativas
  de login, assinatura do webhook do WhatsApp, links públicos com token aleatório.
- **Privacidade (LGPD)**: só nome, telefone e placa; fotos e documentos acessíveis apenas por link não adivinhável.
- **Operação simples**: um processo Node e um arquivo SQLite; backup é copiar a pasta de dados.

## 5. Integrações

| Integração | Uso | Sem a integração |
| - | - | - |
| WhatsApp Business Platform (Cloud API) | Contatos recebidos viram cadastro; assistente de agendamento | Links wa.me, link de agendamento e QR de autocadastro funcionam normalmente |
| IA (Claude) | Avarias, leitura de notas em PDF/foto, sugestão de consumo, busca de preços | Preenchimento manual; XML de NF-e continua automático |
| iCalendar | Agenda no celular da equipe | Agenda dentro do app |

## 6. Fora do escopo da versão 1 (próximas etapas)

1. **Totem no local**: as páginas `/cadastro` e `/agendar` já funcionam em modo quiosque; falta fila de espera e
   painel "seu carro está pronto".
2. Lembrete automático de agendamento e aviso de "veículo pronto" pelo número da Haus (exige modelos de mensagem
   aprovados pela Meta).
3. Pagamento integrado (Pix com confirmação automática) e emissão de NFS-e.
4. Pacotes, planos mensais e fidelidade.
5. Comissão por colaborador e escala de trabalho.
6. Uso sem internet com sincronização posterior.

## 7. Etapas de entrega

| Etapa | Entrega | Situação |
| - | - | - |
| 1 | PRD, modelo de dados e arquitetura | concluída |
| 2 | Base: login, perfis, cadastros (clientes, veículos, serviços) | concluída |
| 3 | Check-in, ordem de serviço, tempos, fotos, entrega, documento | concluída |
| 4 | Agenda, link público, assistente do WhatsApp, iCalendar | concluída |
| 5 | Estoque, notas, fichas de consumo, comparação de preços | concluída |
| 6 | Financeiro e painel | concluída |
| 7 | PWA, responsividade, testes de ponta a ponta, polimento | concluída |
| 8 | Implantação, conexão do WhatsApp da Haus e chave de IA | depende de acessos da Haus |
