# Haus - gestão completa

Sistema web e PWA da Haus: check-in e ordens de serviço com fotos e tempos, agenda (app, link público e
WhatsApp), estoque por nota de compra, custo e consumo por serviço, financeiro e painel do administrador.

- Requisitos e etapas: [docs/PRD.md](docs/PRD.md)
- Tecnologia: Node 22, Hono, SQLite (um arquivo), React, Vite, Tailwind, PWA

## Rodar

```bash
npm install
cp .env.example .env      # ajuste a senha do administrador
npm run build
npm start                 # http://localhost:3000
```

Desenvolvimento (API e interface com recarga): `npm run dev` e abra http://localhost:5173.
Dados de demonstração em um banco vazio: `npm run seed`. Testes: `npm test`.

No primeiro acesso o sistema cria o administrador com `ADMIN_EMAIL` e `ADMIN_PASSWORD` (sem essas variáveis:
`admin@haus.local` / `haus1234`, troque em Ajustes) e um catálogo inicial de serviços que você edita à vontade.

## Colocar no ar

Qualquer serviço que rode um contêiner com disco persistente serve (Railway, Fly.io, Render, uma VPS).

```bash
docker build -t haus .
docker run -d -p 3000:3000 -v haus-data:/app/data --env-file .env haus
```

- Monte um volume em `/app/data`: ali ficam o banco (`haus.db`) e as fotos. Backup é copiar essa pasta.
- Use HTTPS (obrigatório para instalar o PWA e abrir a câmera) e defina `PUBLIC_URL`.
- No celular: abra o endereço e use "Adicionar à tela inicial".

## Demonstração navegável (e Netlify)

```bash
npm run build:demo   # gera dist-demo/
```

`dist-demo` é um site estático em que o mesmo servidor roda dentro do navegador (SQLite em memória, pasta `demo/`),
com dados de exemplo criados na hora. Serve para navegar e apresentar: entra como administrador, aceita qualquer
senha, não chama IA nem WhatsApp e **perde tudo ao recarregar**.

O `netlify.toml` publica essa demonstração: no Netlify, "Add new site > Import an existing project", escolha este
repositório e confirme. O Netlify hospeda arquivos estáticos e funções, não um servidor com disco; por isso o sistema
real (banco, fotos, login, webhook do WhatsApp) vai em um serviço com contêiner e volume, como descrito acima.

## Aparência e acessibilidade

- Cores da HAUS DETAIL (preto, grafite, laranja `#ff6a1a`, azul `#2b74ff`) e a logo de três barras. Os tokens ficam
  no topo de `src/index.css`.
- Tema claro e escuro: segue o aparelho, com botão de troca no menu e opção fixa em Ajustes.
- Letras grandes por padrão e ajuste de tamanho do texto (normal, grande, maior) em Ajustes, guardado por aparelho.
- Formulários em linha: rótulo à esquerda, campo à direita, uma linha por campo (classe `form` + componente `Field`).

## Integrações

### IA
Defina `ANTHROPIC_API_KEY`. Liga: descrição de avarias pela foto, leitura de notas em PDF ou foto, sugestão de
consumo por serviço e busca de ofertas. O modelo usado exige retenção de dados de 30 dias na conta da API.
Sem a chave, tudo continua funcionando com preenchimento manual, e o XML da NF-e segue sendo lido automaticamente.

### WhatsApp Business
A integração usa a **WhatsApp Business Platform (Cloud API)** da Meta. Se hoje a Haus usa só o aplicativo
WhatsApp Business no celular, o número precisa ser conectado à plataforma (a Meta permite manter o aplicativo
e a API no mesmo número, no modo de coexistência).

1. Em developers.facebook.com, crie um app do tipo Business e adicione o produto WhatsApp.
2. Conecte o número da Haus e gere um token permanente (usuário do sistema).
3. Preencha `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET` e escolha um `WHATSAPP_VERIFY_TOKEN`.
4. No app da Meta, configure o webhook `https://SEU-DOMINIO/webhooks/whatsapp` com o mesmo token de verificação
   e assine o campo `messages`.

Com isso: quem escreve para a Haus aparece em "Conversas recentes" no check-in (um toque para cadastrar), e o
assistente responde com serviços, dias e horários livres e cria o agendamento. O cliente pode pedir para falar
com a equipe a qualquer momento, e o assistente pode ser desligado em Ajustes. Você testa a conversa sem
conectar nada em Ajustes > Testar o assistente do WhatsApp.

Sobre o QR Code: o QR pessoal do WhatsApp de um cliente não revela o telefone dele, então o fluxo é o inverso:
o cliente lê o QR da Haus (tela de check-in) e se cadastra em segundos; o cadastro aparece sozinho para o atendente.

### Agenda no celular
Ajustes > Links e integrações > copie o endereço iCalendar e adicione no Google Agenda ("Adicionar por URL").

## Estrutura

```
server/        API, regras de negócio e banco
  lib/agenda   horários livres, capacidade e duração por porte
  lib/stock    custo médio, baixa por ordem, contagem e sugestão de consumo
  lib/nfe      leitura do XML da NF-e e casamento com produtos
  lib/ai       avarias, notas, ficha de consumo e preços
  lib/whatsapp webhook e assistente de agendamento
src/           interface (React)
docs/PRD.md    requisitos
```

Os tokens visuais (cores, raios, fonte) ficam no topo de `src/index.css`.
