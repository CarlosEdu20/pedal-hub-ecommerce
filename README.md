# PedalHub: Um e-commerce Headless Serverless na AWS

## 🌐 Acesse este projeto:

- 🔗 **URL da loja:** https://d248kl1fcf06mh.cloudfront.net/
- 📄 **Página da documentação técnica:** https://d248kl1fcf06mh.cloudfront.net/como-fiz.html

Este projeto está hospedado na AWS e utiliza-se o **Amazon S3 e Amazon CloudFront** para disponibilizar a aplicação via HTTPS. A parte do back-end utiliza uma arquitetura **Serverless orientada a eventos**, com recursos provisionados por código através do AWS CDK (Cloud Development Kit), além de contar com a busca semântica e uma assistente virtual chamada **PedalIA** integrados ao **Amazon Bedrock**.

---

## Objetivo deste projeto

O **PedalHub** é uma plataforma de e-commerce voltada para o segmento de ciclismo e mobilidade urbana. Foi pensada e desenvolvida utilizando os conceitos principais de **Headless Commerce** e serviços **Serverless** na AWS.

O objetivo aqui foi montar uma loja completa na nuvem utilizando a AWS, separando o que o cliente vê da parte que cuida de login, pedidos, busca, atendimento e dados. Para isso, adotei as seguintes soluções:

- **Hospedagem e distribuição:** O front-end foi armazenado em um bucket S3 privado e só pode ser acessado pelo CloudFront através do Origin Access Control (OAC). O CloudFront também encaminha as requisições da API (`/api/*`) para o Amazon API Gateway.

- **Autenticação:** O login e o cadastro são gerenciados pelo Amazon Cognito, utilizando OAuth 2.0 Authorization Code com PKCE e validação de tokens JWT pelo API Gateway.

- **Processamento de pedidos:** As solicitações de pedidos são recebidas pela API e enviadas para uma fila no Amazon SQS. A partir daí, uma função Lambda realiza o processamento em segundo plano, com mecanismos de proteção para evitar registros duplicados e tratar falhas por meio de uma Dead-Letter Queue (DLQ).

- **Busca semântica híbrida:** A loja conta com uma barra de pesquisa que combina a busca semântica usando os embeddings gerados no Amazon Bedrock com uma busca por palavras-chave, consultando o DynamoDB em tempo real para retornar sempre os preços e o estoque atualizados.

- **Assistente virtual com RAG (PedalIA):** Adicionei uma assistente na loja para ajudar o cliente a encontrar produtos e tirar dúvidas sobre o catálogo. Antes de montar a resposta no Amazon Bedrock, o back-end busca os produtos mais relevantes direto do DynamoDB, fazendo com que o assistente responda apenas com base nos produtos que realmente existe na loja.

- **Monitoramento:** O Amazon CloudWatch acompanha os logs das funções (com retenção de 14 dias e registros estruturados da busca e do RAG sem dados pessoais) e as falhas de processamento, enquanto o Amazon SNS envia notificações de falhas por e-mail.

- **Infraestrutura como Código (IaC):** Os recursos da AWS são definidos e provisionados utilizando AWS CDK com TypeScript, permitindo reproduzir o ambiente por código, popular o catálogo automaticamente no deploy e automatizar o envio do front-end para o S3 com invalidação de cache no CloudFront.

- **SEO, GEO e geração estática (SSG):** Antes do build, os dados do catálogo passam por uma etapa offline de enriquecimento gerando o arquivo(`products-enriched.json`). Na hora do processo de build da aplicação, o catálogo é pré-renderizado na página inicial e são geradas páginas estáticas individuais por produto, acompanhadas de dados estruturados em JSON-LD válidos pelo Schema.org e arquivos de descoberta (`robots.txt`, `sitemap.xml` e `llms.txt`), assim otimizando a indexação por buscadores e motores generativos sem depender de uma renderização em servidor (SSR).

---

## Tecnologias que são utilizadas:

### Front-end:

- **TypeScript**: A linguagem utilizada no desenvolvimento da aplicação.
- **Vite**: Uma ferramenta de build e desenvolvimento, com suporte a múltiplas páginas.
- **Bootstrap 5**: Um framework de componentes de interface, complementados por CSS customizado.
- **OAuth 2.0 + PKCE**: Uma integração com o sistema de autenticação do Amazon Cognito.

### Back-end e infraestrutura AWS

- **AWS CDK (TypeScript)**: Um kit de desenvolvimento que faz o provisionamento e gerenciamento da infraestrutura.
- **Amazon S3 + Amazon CloudFront (OAC)**: São serviços que fazem o uso de hospedagem privada, distribuição de conteúdo estático/GEO e encaminhamento das requisições da API.
- **Amazon API Gateway (HTTP API)**: Um serviço de gerenciamento das rotas da API, validação de tokens JWT e controle de limite de requisições (throttling).
- **AWS Lambda (Node.js 22.x / ARM64 Graviton)**: Um serviço de execução das 7 funções responsáveis pelas operações do back-end em tempo de execução, além da função de carga inicial do catálogo no deploy.
- **Amazon Bedrock**: Um serviço de IA generativa utilizado para gerar embeddings na busca híbrida e no RAG utilizando o`cohere.embed-multilingual-v3` e para gerar as respostas do assistente PedalIA foi utilizado o modelo da google chamado `google.gemma-3-27b-it` via API `Converse`, além de apoiar o enriquecimento offline do catálogo.
- **Amazon Cognito**: Um serviço de gerenciamento de usuários, Managed Login e autenticação.
- **Amazon DynamoDB (On-Demand)**: Um serviço de banco de dados que armazena os produtos, carrinhos e pedidos.
- **Amazon SQS (Standard + DLQ)**: Um serviço de processamento assíncrono e tratamento de falhas na fila de pedidos.
- **Amazon CloudWatch + Amazon SNS**: São serviços que fazem o monitoramento, logs (com retenção de 14 dias), alarmes e notificações.

### Testes e integração contínua (CI)

- **Jest (TypeScript)**: Uma ferramenta de testes automatizados utilizada no back-end para validar as funções Lambda, a busca híbrida, os embeddings e as regras de proteção do PedalIA (11 suítes e 113 testes).
- **GitHub Actions**: Uma validação automática da tipagem TypeScript e execução do build (incluindo a geração estática de GEO/SSG) por meio do workflow `.github/workflows/ci.yml`.

--- 

## Uso responsável de IA

Usei ferramentas de IA como apoio durante o desenvolvimento e a documentação do projeto, sempre revisando e decidindo manualmente o que entrava no repositório.

Na prática, o apoio ficou concentrado nessas partes:

- **Estruturação da documentação:** Foi usada na organização dos tópicos deste README, formatação do Markdown como títulos, listas e blocos e revisão de texto para facilitar a leitura e o entendimento do projeto para qualquer pessoa.
- **Apoio técnico e diagnóstico:** Foi usada também para tirar dúvidas sobre serviços da AWS, investigar erros durante o desenvolvimento e comparar alternativas antes de implementar.
- **Revisão de código:** Foi usada para avaliar trechos de código e sugestões de melhoria, adaptando o que fazia sentido para o escopo da loja e eliminando complexidades desnecessárias.

Portanto, as escolhas de arquitetura, os ajustes no código e a validação dos recursos na AWS foram conduzidos por mim. Os textos e trechos sugeridos passaram por revisão e edição manual para refletir o funcionamento real deste projeto.

--- 

## Pré-requisitos

Para executar o front-end localmente, você precisará dos programas:

- **Node.js 22.x** e npm.
- **Git** para clonar o repositório.

E para provisionar e publicar a infraestrutura na AWS, também será necessário:

- Uma conta AWS com as credenciais devidamente configuradas e permissões suficientes para criar os recursos utilizados pelo projeto.
- **AWS CLI v2** instalado e configurado.
- **AWS CDK** disponível por meio do projeto (`npx cdk --version`).
- Bootstrap do CDK realizado na conta e região utilizadas (`npx cdk bootstrap`).
- Acesso aos modelos do **Amazon Bedrock** na região **`us-east-1`** (`cohere.embed-multilingual-v3` e `google.gemma-3-27b-it`), utilizados na busca semântica, no assistente PedalIA e no enriquecimento do catálogo.

Para verificar se as ferramentas estão instaladas, execute:

```bash
node --version
npm --version
aws --version
```
---

## Índice

## Índice

- [Etapa 1: Arquitetura e estrutura do projeto](#etapa-1-arquitetura-e-estrutura-do-projeto)
  - [1.1. Diagrama da arquitetura](#11-diagrama-da-arquitetura)
  - [1.2. Separação de fluxos (Estático, Síncrono, IA/RAG, Assíncrono e Observabilidade)](#12-separação-de-fluxos-estático-síncrono-iarag-assíncrono-e-observabilidade)
  - [1.3. Estrutura de pastas](#13-estrutura-de-pastas)
- [Etapa 2: Execução local do Front-end](#etapa-2-execução-local-do-front-end)
  - [2.1. Clonando o repositório e instalando dependências necessárias](#21-clonando-o-repositório-e-instalando-dependências-necessárias)
  - [2.2. Configurando as variáveis de ambiente](#22-configurando-as-variáveis-de-ambiente)
  - [2.3. Rodando em modo desenvolvimento e validação de build](#23-rodando-em-modo-desenvolvimento-e-validação-de-build)
- [Etapa 3: Provisionamento e deploy na AWS](#etapa-3-provisionamento-e-deploy-na-aws)
  - [3.1. Pipeline offline de enriquecimento e embeddings (quando alterar o catálogo)](#31-pipeline-offline-de-enriquecimento-e-embeddings-quando-alterar-o-catálogo)
  - [3.2. Deploy do back-end e da infraestrutura com AWS CDK](#32-deploy-do-back-end-e-da-infraestrutura-com-aws-cdk)
  - [3.3. Publicação do front-end no S3 e atualização do cache do CloudFront](#33-publicação-do-front-end-no-s3-e-atualização-do-cache-do-cloudfront)
- [Etapa 4: Segurança, engenharia, IA e contratos da API](#etapa-4-segurança-engenharia-ia-e-contratos-da-api)
  - [4.1. Como a API funciona na prática](#41-como-a-api-funciona-na-prática)
  - [4.2. Decisões de arquitetura, segurança e resiliência](#42-decisões-de-arquitetura-segurança-e-resiliência)
  - [4.3. Testes iniciais, suíte automatizada e validações](#43-testes-iniciais-suíte-automatizada-e-validações)
- [Etapa 5: Estimativa de custos e FinOps](#etapa-5-estimativa-de-custos-e-finops)
  - [5.1. Cenário simulado](#51-cenário-simulado)
  - [5.2. Resumo de custos (Infraestrutura Base + Amazon Bedrock)](#52-resumo-de-custos-infraestrutura-base--amazon-bedrock)
  - [5.3. Por que essa arquitetura custa tão pouco?](#53-por-que-essa-arquitetura-custa-tão-pouco)
  - [5.4. Evidência da estimativa](#54-evidência-da-estimativa)

---

## Etapa 1: Arquitetura e estrutura do projeto

Esta etapa aborda a visão geral dos componentes provisionados na AWS, assim como os fluxos se comunicam e como o código-fonte está organizado entre front-end e infraestrutura.

### 1.1. Diagrama da arquitetura

![Diagrama da Arquitetura Serverless do PedalHub na AWS](public/architecture/Arquitetura_PedaLHub.jpeg)


### 1.2. Separação de fluxos (Estático, Síncrono, IA/RAG, Assíncrono e Observabilidade)

| Fluxo | Caminho na arquitetura | Responsabilidade de cada serviço |
| :--- | :--- | :--- |
| **Entrega estática (CDN)** | `Cliente` → `CloudFront` → `S3 (OAC)` | Entrega global da aplicação e dos artefatos de SEO/GEO (`llms.txt`, JSON-LD e páginas `/produtos/<slug>.html`) sobre HTTPS utilizando cache otimizado (`CACHING_OPTIMIZED`) a partir de um bucket 100% privado. |
| **Autenticação (OAuth 2.0)** | `Cliente` ↔ `Amazon Cognito (Managed Login)` | Cadastro, login e logout via OAuth 2.0 + PKCE, retornando tokens JWT validados no API Gateway. |
| **Síncrono (Catálogo)** | `Cliente` → `CloudFront (/api/*)` → `HTTP API` → `pedalhub-get-products` → `DynamoDB (PedalHub-Products)` | Consulta pública e em tempo real do catálogo de produtos (`GET /api/products`) sem cache na borda (`CACHING_DISABLED`). |
| **Síncrono / IA (Busca híbrida)** | `Cliente` → `CloudFront (/api/*)` → `HTTP API` → `pedalhub-search` → `Bedrock (Cohere)` + `DynamoDB (PedalHub-Products)` | Recebe a pesquisa (`GET /api/search`), gera o embedding da consulta no Bedrock, combina relevância semântica com palavras-chave e busca preços e estoque ao vivo no DynamoDB (`Cache-Control: no-store`). |
| **Síncrono / IA (PedalIA RAG)** | `Cliente` → `CloudFront (/api/*)` → `HTTP API (throttling)` → `pedalhub-chat` → `Bedrock (Cohere + Gemma 3 27B)` + `DynamoDB (PedalHub-Products)` | Responde dúvidas do cliente (`POST /api/chat`) recuperando os produtos relevantes do catálogo ao vivo antes de chamar a LLM, com proteções contra prompt injection e limite de requisições (`2 req/s`, burst `5`). |
| **Síncrono (Carrinho)** | `Cliente (JWT)` → `HTTP API` → `pedalhub-cart` → `DynamoDB (PedalHub-Carts)` | Leitura, atualização e limpeza do carrinho isolado por `claims.sub` (`GET`, `PUT`, `DELETE /api/cart`). |
| **Síncrono (Histórico)** | `Cliente (JWT)` → `HTTP API` → `pedalhub-get-orders` → `DynamoDB (PedalHub-Orders / GSI)` | Consulta dos pedidos do usuário ordenados do mais recente para o mais antigo via índice `userId-createdAt-index` (`GET /api/orders`). |
| **Assíncrono (Checkout)** | `Cliente (JWT)` → `HTTP API` → `pedalhub-create-order` → `SQS (OrderQueue)` ⇢ `pedalhub-process-order` → `DynamoDB (PedalHub-Orders)` | Valida o pedido, responde `202 Accepted` imediatamente e delega a persistência com escrita idempotente para o worker em segundo plano. |
| **Observabilidade (Falhas)** | `SQS (OrderQueue)` → *(3 falhas)* → `SQS (OrderDLQ)` → `CloudWatch Alarm` → `SNS (E-mail)` | Captura mensagens que falham após o limite de retentativas e dispara alerta operacional automático. |

### 1.3. Estrutura de pastas

```text
pedal-hub-ecommerce/
├── .docs/
│   ├── architecture.md             # Decisões arquiteturais e padrões de projeto
│   └── spec.md                     # Requisitos funcionais e regras de negócio
├── .github/
│   └── workflows/
│       └── ci.yml                  # Pipeline de validação contínua (GitHub Actions)
├── backend/
│   ├── .env.example                # Modelo da variável ALERT_EMAIL do deploy
│   ├── bin/
│   │   └── backend.ts              # Ponto de entrada da aplicação AWS CDK
│   ├── data/
│   │   └── product-embeddings.json # Embeddings gerados do catálogo para busca/RAG
│   ├── lambda/
│   │   ├── cart.ts                 # GET/PUT/DELETE /api/cart (protegida por JWT)
│   │   ├── chat.ts                 # POST /api/chat (assistente PedalIA com RAG)
│   │   ├── create-order.ts         # POST /api/orders (enfileira no SQS)
│   │   ├── get-orders.ts           # GET /api/orders (consulta via GSI)
│   │   ├── get-products.ts         # GET /api/products (catálogo público)
│   │   ├── process-order.ts        # Consumer SQS idempotente -> DynamoDB
│   │   ├── search.ts               # GET /api/search (busca híbrida semântica + keywords)
│   │   ├── seed-products-handler.ts # Carga inicial do catálogo no deploy
│   │   └── shared/
│   │       ├── embeddings.ts       # Geração e utilitários de embeddings (Bedrock)
│   │       ├── rag.ts              # Recuperação de contexto e regras do RAG
│   │       └── vector-search.ts    # Busca vetorial e ranking de similaridade
│   ├── lib/
│   │   └── backend-stack.ts        # Stack CDK completa (S3, CF, Cognito, API, Lambda, DDB, SQS, SNS)
│   ├── scripts/
│   │   ├── generate-embeddings.ts  # Script offline para gerar embeddings do catálogo
│   │   └── seed-products.ts        # Script local de carga inicial de produtos
│   ├── test/
│   │   ├── backend.test.ts         # Testes da stack CDK
│   │   ├── cart.test.ts            # Testes da Lambda de carrinho
│   │   ├── create-order.test.ts    # Testes da Lambda de criação de pedidos
│   │   ├── embedding.test.ts       # Testes dos helpers de embeddings
│   │   ├── get-orders.test.ts      # Testes da Lambda de histórico de pedidos
│   │   ├── get-products.test.ts    # Testes da Lambda de catálogo
│   │   ├── process-order.test.ts   # Testes da Lambda de processamento de pedidos
│   │   ├── rag.test.ts             # Testes do RAG e do endpoint PedalIA
│   │   ├── search.test.ts          # Testes da busca híbrida
│   │   ├── seed-products-handler.test.ts # Testes da carga inicial do catálogo
│   │   └── vector-search.test.ts   # Testes da busca vetorial
│   ├── cdk.json                    # Configuração do AWS CDK
│   ├── jest.config.js              # Configuração dos testes do back-end
│   ├── package.json                # Dependências do back-end e scripts CDK
│   └── tsconfig.json               # Configuração TypeScript do back-end
├── public/
│   ├── architecture/               # Diagrama da arquitetura serverless na AWS
│   ├── data/
│   │   ├── products.json           # Catálogo base de produtos
│   │   └── products-enriched.json  # Catálogo enriquecido usado no build/SSG
│   ├── finops/                     # Estimativa oficial de custos da AWS (PDF)
│   ├── images/                     # Imagens de produtos e assets otimizados (WebP)
│   ├── video/                      # Vídeo de demonstração do projeto
│   ├── .well-known/                # Manifesto de descoberta UCP
│   └── robots.txt                  # Regras de rastreamento para buscadores
├── scripts/
│   ├── enrichment/
│   │   ├── client.ts               # Cliente do fluxo de enriquecimento do catálogo
│   │   ├── enrich-catalog.ts       # Orquestração do enriquecimento offline
│   │   ├── prompt.ts               # Prompt e instruções do enriquecimento
│   │   └── types.ts                # Tipagens do pipeline de enriquecimento
│   └── generate-geo.mjs            # Geração de SSG, JSON-LD, sitemap e llms.txt
├── src/
│   ├── api.ts                      # Cliente HTTP para comunicação com a API
│   ├── auth.ts                     # Fluxo de autenticação OAuth 2.0 + PKCE (Cognito)
│   ├── chat-widget.ts              # Widget da assistente PedalIA no front-end
│   ├── dom.ts                      # Renderização de interface e sanitização (escapeHtml)
│   ├── main.ts                     # Orquestração da loja, busca, filtros e sincronização do carrinho.
│   ├── style.css                   # Estilização complementar ao Bootstrap 5
│   ├── types.ts                    # Interfaces e contratos TypeScript
│   └── vite-env.d.ts               # Tipagens de ambiente do Vite
├── .env.example                    # Modelo das variáveis de ambiente necessárias
├── .gitignore                      # Arquivos e diretórios ignorados pelo Git
├── como-fiz.html                   # Relatório técnico interativo do desenvolvimento
├── index.html                      # Página principal da loja
├── package.json                    # Dependências do front-end e scripts Vite
├── produto-1.html                  # Página estática de produto (JSON-LD)
├── README.md                       # Documentação principal do repositório
├── tsconfig.json                   # Configuração do compilador TypeScript
└── vite.config.ts                  # Configuração do Vite e build multipágina
```

---

## Etapa 2: Execução local do Front-end

Nesta etapa, temos que preparar o ambiente local para executar o front-end do PedalHub, conectando-o à API e ao sistema de autenticação Amazon Cognito já criados na AWS.

### 2.1. Clonando o repositório e instalando dependências necessárias

Primeiro, faça o clone do repositório e acesse a pasta do projeto:

```bash
git clone https://github.com/CarlosEdu20/pedal-hub-ecommerce.git
cd pedal-hub-ecommerce
```

Em seguida, instale as dependências do front-end:

```bash
npm install
```

### 2.2. Configurando as variáveis de ambiente

Como o front-end não mantém URLs ou identificadores da AWS fixos no código-fonte, para poder conectar a aplicação local ao seu back-end, crie o arquivo `.env` na raiz do projeto a partir do modelo `.env.example`:

```bash
cp .env.example .env
```

E preencha o `.env` com os valores gerados nos *Outputs* da stack do AWS CDK (detalhados na Etapa 3):

```env
# Amazon Cognito (User Pool + Managed Login)
VITE_COGNITO_REGION=us-east-1
VITE_COGNITO_USER_POOL_ID=us-east-1_XXXXXXXXX
VITE_COGNITO_CLIENT_ID=xxxxxxxxxxxxxxxxxxxxxxxxxx
VITE_COGNITO_DOMAIN=https://seu-prefixo.auth.us-east-1.amazoncognito.com
VITE_COGNITO_REDIRECT_URI=http://localhost:5173/
VITE_COGNITO_LOGOUT_URI=http://localhost:5173/
VITE_COGNITO_SCOPES="openid email profile"

# URL base da API 
VITE_API_BASE_URL=https://sua-distribuicao.cloudfront.net
```

### 2.3. Rodando em modo desenvolvimento e validação de build

Com as variáveis já configuradas, inicie o servidor local do Vite usando o comando:

```bash
npm run dev
```

Aguarde um momento e a aplicação ficará disponível em http://localhost:5173, com suporte a Hot Module Replacement (HMR), permitindo visualizar alterações na interface sem precisar recarregar a página manualmente.

Antes de gerar uma nova versão para produção, valide a tipagem estrita (`strict: true`) sem emitir arquivos:

```bash
npx tsc --noEmit
```

Para gerar o bundle otimizado de produção na pasta `dist/` — já executando o `scripts/generate-geo.mjs` com base no catálogo enriquecido (`products-enriched.json`) para gerar as páginas estáticas dos produtos, o JSON-LD, o `sitemap.xml` e o `llms.txt`:

```bash
npm run build
```

O comando preview disponibiliza localmente os arquivos gerados na pasta dist/, permitindo verificar o resultado do build antes da publicação na AWS.

```bash
npm run preview
```

O preview abrirá em **`http://localhost:4173`**.

---

## Etapa 3: Provisionamento e deploy na AWS

Toda a infraestrutura do **PedalHub** é definida e provisionada por código utilizando o **AWS CDK (TypeScript)**, no arquivo `backend/lib/backend-stack.ts`.

Isso permite criar e atualizar os recursos necessários para executar a aplicação diretamente pelo terminal, sem precisar configurar cada serviço manualmente pelo console da AWS. Além disso, manter a infraestrutura em código facilita a reprodução do ambiente, o gerenciamento das alterações e, principalmente, poupa tempo já que o próprio deploy cuida da carga inicial do catálogo, do envio do front-end para o S3 e da invalidação do cache no CloudFront.

### 3.1. Pipeline offline de enriquecimento e embeddings 

Antes de fazer o deploy, vale explicar uma etapa que roda apenas de forma offline, sempre que houver alguma alteração no catálogo base (`public/data/products.json`).

Para evitar gerar os textos enriquecidos e vetores a cada acesso do usuário (o que aumentaria o tempo de resposta e o custo mensal no Amazon Bedrock), esses artefatos são gerados previamente e versionados no repositório. Ou seja, se você não alterou os produtos do catálogo, os arquivos `public/data/products-enriched.json` e `backend/data/product-embeddings.json` já estão prontos no projeto e você pode seguir direto para a etapa `3.2`.

Caso adicione ou edite algum produto, execute as duas etapas abaixo com suas credenciais AWS configuradas e acesso liberado aos modelos do Amazon Bedrock em `us-east-1`:

**1. Gere o catálogo enriquecido**

Na raiz do projeto, execute o script de enriquecimento:

```bash
npx tsx scripts/enrichment/enrich-catalog.ts
```

Esse script lê o catálogo base em `public/data/products.json`, utiliza o **Amazon Bedrock** para estruturar melhor as descrições e especificações dos produtos (sem inventar dados que não existem no catálogo) e salva o resultado em `public/data/products-enriched.json`. Esse arquivo é consumido depois durante o `npm run build` pelo `scripts/generate-geo.mjs`.

**2. Gere os embeddings para a busca híbrida e o PedalIA**

Em seguida, acesse a pasta `backend/` e gere o índice vetorial dos produtos:

```bash
cd backend
npx tsx scripts/generate-embeddings.ts
```

Esse comando chama o modelo `cohere.embed-multilingual-v3` no Amazon Bedrock para gerar os vetores de cada produto junto dos termos léxicos, salvando o resultado em `backend/data/product-embeddings.json`. Em produção, esse arquivo é empacotado junto com as funções Lambda de busca e chat, sem precisar fazer leituras extras no S3.

### 3.2. Deploy do back-end e da infraestrutura com AWS CDK

Antes de publicar a stack na AWS, é necessário preparar o ambiente, garantir que a pasta `dist/` do front-end exista (pois o CDK a utiliza para publicar o site no S3) e validar o projeto.

**1. Gere um build inicial do front-end**

Na raiz do projeto, execute o build para criar a pasta `dist/`:

```bash
npm run build
```


**2. Instale as dependências do back-end**

Acesse a pasta `backend/` e instale os pacotes necessários para executar o projeto:

```bash
cd backend
npm install
```

**3. Prepare sua conta AWS para utilizar o CDK**

Se for a primeira vez utilizando o AWS CDK na sua conta e região, execute o comando de *bootstrap*:

```bash
npx cdk bootstrap
```

Esse processo cria os recursos auxiliares utilizados pelo CDK durante o provisionamento da infraestrutura.

**4. Valide o projeto e confira as alterações**

Antes de executar o deploy, valide a tipagem do TypeScript, execute os testes automatizados do back-end e utilize o comando `cdk diff` para visualizar quais recursos serão criados, modificados ou removidos na AWS:

```bash
npx tsc --noEmit
npm test
npx cdk diff
```

Essa verificação ajuda a identificar possíveis problemas antes de aplicar as alterações no ambiente.

**5. Execute o deploy**

Com as verificações concluídas, execute o deploy da infraestrutura:

```bash
ALERT_EMAIL="seu-email@exemplo.com" npx cdk deploy
```

A variável `ALERT_EMAIL` é opcional e permite informar um endereço de e-mail para receber notificações do Amazon SNS quando o alarme da fila de contingência (DLQ) for disparado.

Ao finalizar, o AWS CDK exibirá no terminal os **Outputs** da stack. Esses valores são informações geradas durante o provisionamento e serão utilizados na configuração do arquivo `.env` do front-end.

| Output | Utilidade |
| :--- | :--- |
| `CloudFrontUrl` | Endereço HTTPS principal da loja publicada. |
| `DistributionId` | Identificador da distribuição CloudFront (utilizado na invalidação automática de cache pelo CDK). |
| `FrontendBucketName` | Nome do bucket S3 privado que armazena os objetos do front-end. |
| `ApiBaseUrl` | Endereço da HTTP API, utilizado no desenvolvimento local. |
| `CognitoDomainUrl` / `CognitoClientId` | Informações necessárias para configurar o Managed Login e o OAuth 2.0 com PKCE no arquivo `.env`. |
| `ProductsTableName` / `CartsTableName` / `OrdersTableName` | Nomes das três tabelas DynamoDB criadas pelo CDK. |
| `OrderQueueUrl` / `OrderDlqUrl` | Endereços da fila principal de pedidos e da fila de contingência (DLQ). |
| `AlertsTopicArn` | Identificador do tópico SNS utilizado pelo alarme da DLQ. |

**Carga inicial do catálogo (automática no deploy)**

Em versões anteriores era necessário popular a tabela `PedalHub-Products` manualmente após o deploy. Atualmente, essa etapa já acontece de forma automática durante o `cdk deploy`.

A stack provisiona um `CustomResource` que aciona a função `pedalhub-seed-products` presente no arquivo (`backend/lambda/seed-products-handler.ts`), que fica responsável por inserir e atualizar os produtos na tabela utilizando `dynamodb:UpdateItem` de forma idempotente (com o campo `id` numérico como chave de partição). Além disso, o envio do front-end e a invalidação de cache no CloudFront só são executados depois que essa carga é concluída, garantindo que a vitrine, a busca híbrida e o PedalIA já encontrem o catálogo atualizado.

Caso precise executar a carga manualmente em algum teste local ou manutenção pontual, o projeto também mantém o script auxiliar em `backend/scripts/seed-products.ts`.

### 3.3. Publicação do front-end no S3 e atualização do cache do CloudFront

Com os Outputs da stack em mãos e o arquivo `.env` preenchido com os dados do Cognito e da distribuição CloudFront, o processo de publicação do front-end também é automatizado pelo AWS CDK (via `BucketDeployment`).

**1. Gere os arquivos finais de produção**

Volte para a pasta raiz do projeto e execute a validação do TypeScript seguida do build:

```bash
cd ..
npx tsc --noEmit && npm run build
```

O comando `npm run build` gera a versão otimizada da aplicação dentro da pasta `dist/`, já incluindo as páginas estáticas dos produtos (`/produtos/<slug>.html`), os dados estruturados em JSON-LD, o `sitemap.xml` e o `llms.txt` produzidos pelo `scripts/generate-geo.mjs`.

**2. Publique via AWS CDK**

Com a pasta `dist/` atualizada, volte para `backend/` e execute novamente o deploy:

```bash
cd backend
npx cdk deploy
```

Durante esse comando, o CDK executa duas operações automaticamente:

- **Sincronização do S3:** envia os arquivos da pasta `dist/` para o bucket privado da loja e remove arquivos antigos que não existem mais na versão atual, evitando o acúmulo de bundles `.js` e `.css` obsoletos gerados pelo Vite.
- **Invalidação do CloudFront (`/*`):** solicita a atualização do cache da distribuição logo após a publicação (e sempre depois da conclusão do seed de produtos), evitando que os usuários continuem recebendo arquivos da versão anterior.

Nas próximas atualizações da loja (quando o `.env` já estiver configurado), basta rodar `npx tsc --noEmit && npm run build` na raiz e em seguida `npx cdk deploy` dentro de `backend/` para publicar back-end, catálogo e front-end em um único passo. Após a propagação da invalidação, a nova versão do PedalHub estará disponível pelo endereço HTTPS gerado pelo CloudFront.

---

## Etapa 4: Segurança, engenharia, IA e contratos da API

Nesta etapa, explico como o front-end se comunica com o back-end por meio da **HTTP API**, as escolhas feitas para os modelos de IA no **Amazon Bedrock**, os testes realizados e as decisões de arquitetura e segurança adotadas no desenvolvimento. O objetivo é garantir que os dados possuam um tratamento adequado, que cada usuário tenha acesso apenas às suas próprias informações, que os recursos de IA respondam com base no catálogo real e que a aplicação consiga lidar com possíveis falhas durante o processamento dos pedidos.

### 4.1. Como a API funciona na prática

Em produção, as requisições passam primeiro pelo **Amazon CloudFront**, utilizando HTTPS, por meio do endereço `https://d248kl1fcf06mh.cloudfront.net/api/...`.

Como as informações de estoque, carrinhos, pedidos, busca e chat podem mudar constantemente, o cache é desativado para essas rotas (`CACHING_DISABLED`). Dessa forma, as requisições chegam à API sem utilizar respostas antigas armazenadas no CloudFront. Nas rotas privadas (`/api/cart` e `/api/orders`), o cabeçalho de autenticação (`Authorization`) é encaminhado para que o API Gateway valide o token JWT antes de acionar a Lambda; já as rotas de vitrine, busca e assistente (`/api/products`, `/api/search` e `/api/chat`) são públicas, com controle de limite de requisições (*throttling*) no API Gateway.

A tabela abaixo apresenta as principais rotas disponíveis, suas permissões e as funções Lambda responsáveis pelo processamento.

| Método | Rota | Acesso | Função responsável | O que ela faz |
| :--- | :--- | :--- | :--- | :--- |
| **GET** | `/api/products` | Público | `pedalhub-get-products` | Consulta o catálogo na tabela `PedalHub-Products` e retorna os produtos ordenados pelo ID (`200 OK`). |
| **GET** | `/api/search` | Público | `pedalhub-search` | Executa a busca híbrida (embeddings no Bedrock + palavras-chave), valida o limite de 200 caracteres e retorna até 5 produtos relevantes consultados ao vivo no DynamoDB (`200 OK` ou `400 Bad Request`). |
| **POST** | `/api/chat` | Público *(throttling `2 req/s`, burst `5`)* | `pedalhub-chat` | Recebe a pergunta do cliente no widget PedalIA, recupera os produtos relevantes do catálogo ao vivo e gera a resposta no Bedrock com regras de proteção (`200 OK`, `400 Bad Request` ou `429 Too Many Requests`). |
| **GET** | `/api/cart` | Autenticado (JWT) | `pedalhub-cart` | Busca o carrinho do usuário autenticado na tabela `PedalHub-Carts` (`200 OK`). |
| **PUT** | `/api/cart` | Autenticado (JWT) | `pedalhub-cart` | Valida os itens recebidos e atualiza o carrinho. São permitidos até 50 itens, com quantidades entre 1 e 99 (`200 OK` ou `400 Bad Request`). |
| **DELETE** | `/api/cart` | Autenticado (JWT) | `pedalhub-cart` | Remove o carrinho do usuário autenticado (`200 OK`). |
| **POST** | `/api/orders` | Autenticado (JWT) | `pedalhub-create-order` | Valida os dados do pedido, gera um identificador único (`orderId`) e envia a solicitação para a fila `pedalhub-order-queue` (`202 Accepted` ou `400 Bad Request`). |
| **GET** | `/api/orders` | Autenticado (JWT) | `pedalhub-get-orders` | Consulta os últimos 50 pedidos do usuário, do mais recente para o mais antigo (`200 OK`). |

---

### 4.2. Decisões de arquitetura, segurança e resiliência

#### Proteção da infraestrutura e controle de acesso (IAM)

Uma das preocupações deste projeto foi evitar que recursos internos da aplicação ficassem expostos diretamente na internet.

No armazenamento do front-end, utilizei um bucket S3 privado, sem acesso público através da rede. Os arquivos são disponibilizados exclusivamente pelo Amazon CloudFront, por meio do **Origin Access Control (OAC)**. Além disso, a comunicação com a aplicação utiliza HTTPS, protegendo os dados durante a transmissão.

No back-end, adotei o princípio do menor privilégio. Isso significa que cada função Lambda recebe somente as permissões necessárias para executar sua tarefa, evitando acessos desnecessários a outros recursos da AWS.

As permissões foram distribuídas da seguinte maneira para as funcionalidades:

- **Produtos:** Possui apenas permissão de leitura na tabela de produtos.
- **Busca híbrida:** Possui permissão de leitura (`BatchGet`) na tabela de produtos e permissão `bedrock:InvokeModel` restrita ao modelo de embeddings da Cohere.
- **Assistente PedalIA:** Possui permissão somente leitura na tabela de produtos e `bedrock:InvokeModel` para os modelos Cohere e Gemma 3 27B (sem acesso a tabelas de carrinho, pedidos ou operações de escrita).
- **Carrinho:** Possui permissões de leitura e escrita na tabela de carrinhos.
- **Criação de pedidos:** Pode apenas enviar mensagens para a fila SQS.
- **Processamento de pedidos:** Possui permissão para gravar informações na tabela de pedidos.
- **Histórico de pedidos:** Pode consultar a tabela de pedidos e seu índice de busca.
- **Carga do catálogo (deploy):** A função `pedalhub-seed-products` executa apenas no deploy do CDK, com permissão mínima de `dynamodb:UpdateItem` na tabela de produtos.

As sete funções Lambda em tempo de execução seguem uma base padronizada: **Node.js 22.x**, arquitetura **ARM64 (Graviton)**, memória de **512 MB** e retenção de logs de **14 dias** no CloudWatch. O tempo máximo de execução padrão é de **10 segundos**, com duas exceções justificadas: a função do assistente PedalIA (`ChatFn`) utiliza **20 segundos** para comportar o tempo de inferência no Bedrock, e a função de carga do catálogo no deploy (`SeedProductsFn`) utiliza **30 segundos**.

Para proteger a API contra rajadas e uso abusivo (especialmente nas rotas que acionam o Amazon Bedrock), configurei **throttling em duas camadas** no API Gateway: um limite global no stage `$default` de **20 requisições por segundo (burst de 40)** e um limite específico mais restritivo na rota `POST /api/chat` de **2 requisições por segundo (burst de 5)**, retornando `429 Too Many Requests` quando excedido.

Essa configuração busca manter um ambiente de execução consistente e aproveitar a relação entre custo e desempenho oferecida pela arquitetura ARM64 na AWS.

#### Autenticação e isolamento entre usuários

O sistema de login utiliza o **OAuth 2.0 com PKCE**, integrado ao **Managed Login do Amazon Cognito**. Essa abordagem permite autenticar os usuários sem precisar armazenar um segredo de aplicação no navegador.

Nas rotas privadas, o API Gateway valida o token JWT antes de encaminhar uma requisição para a função Lambda. Assim, somente usuários autenticados conseguem acessar os recursos protegidos.

Também implementei um cuidado importante para impedir que um usuário acesse os dados de outra pessoa.

Por exemplo, imagine que alguém tente alterar uma requisição para consultar o carrinho de outro usuário. Para evitar que esse tipo de situação aconteça, conhecida como **IDOR (Insecure Direct Object Reference)**, o back-end não utiliza identificadores de usuário enviados pelo front-end. Em vez disso, identifica o proprietário dos dados por meio do campo `sub`, presente no token JWT validado pelo API Gateway.

Além disso, as respostas que contêm informações privadas utilizam o cabeçalho `Cache-Control: no-store`, evitando que essas informações sejam armazenadas em cache pelo navegador ou por outros mecanismos intermediários.

Em caso de erros internos, os detalhes técnicos são registrados no **Amazon CloudWatch**, enquanto o cliente recebe mensagens genéricas. Isso evita principalmente expor informações sobre tabelas, funções ou outros componentes internos da aplicação.

#### Validação de dados e proteção no navegador

Todas as informações que são recebidas do front-end passam por validações antes de serem armazenadas no banco de dados.

No carrinho e na criação de pedidos, o back-end verifica os campos recebidos, seus tipos e os limites permitidos. Além disso, os objetos são reconstruídos utilizando apenas os campos esperados pela aplicação.

Esse método evita que os usuários enviem propriedades não autorizadas para modificar informações indevidamente, um problema conhecido como **Mass Assignment**.

Também tratei erros na leitura dos dados JSON. Caso uma requisição contenha um formato inválido, a API vai retornar `400 Bad Request`, ao invés de gerar uma falha interna desnecessária (`500 Internal Server Error`).

Ainda no front-end, adotei dois cuidados adicionais:

- **Prevenção contra XSS:** Os conteúdos dinâmicos exibidos na interface passam pela função `escapeHtml`, centralizada em `src/dom.ts`. Ela impede que conteúdos inseridos pelos usuários sejam interpretados como código HTML ou scripts maliciosos.

- **Sincronização do carrinho:** Em `src/main.ts`, utilizei uma trava sequencial para organizar as atualizações do carrinho. Isso evita que várias requisições disparadas por cliques rápidos sejam processadas fora de ordem e acabem sobrescrevendo informações mais recentes.

- **Proteção contra XSS no widget PedalIA:** Em `src/chat-widget.ts`, todas as mensagens do usuário, respostas da IA e cards de produtos são montados no DOM exclusivamente com o`document.createElement` e `textContent` (sem uso de `innerHTML`), e as miniaturas dos produtos passam por validação em `sanitizeImageUrl` antes de serem atribuídas ao `img.src`.

#### Tolerância a falhas e prevenção de pedidos duplicados

O processamento dos pedidos acontece de forma assíncrona, utilizando o **Amazon SQS**. Isso significa que, após a criação do pedido, a API pode responder sem precisar aguardar todo o processamento no back-end.

Para lidar com possíveis falhas que venham a acontecer, configurei o tempo de visibilidade das mensagens em **60 segundos**, seis vezes maior que o tempo máximo de execução da Lambda consumidora (10 segundos). Assim, cada mensagem pode passar por até **3 tentativas de processamento**.

Outro recurso que utilizei é o tratamento de falhas parciais de lote (*Partial Batch Response*). Com ele, quando uma mensagem apresenta erro durante o processamento de um lote de até 10 mensagens, somente aquela mensagem precisa ser enviada novamente para processamento. As demais, que foram concluídas com sucesso, não precisam ser repetidas.

**Prevenção para pedidos duplicados**

Como as filas SQS padrão podem entregar a mesma mensagem mais de uma vez, precisamos evitar que um pedido seja registrado novamente.

Para isso, a função `pedalhub-process-order` utiliza uma gravação condicional no DynamoDB (`attribute_not_exists(orderId)`). Essa condição permite registrar o pedido somente quando ele ainda não existe na tabela.

Dessa forma, se a mesma mensagem chegar novamente, o DynamoDB impede uma segunda gravação, evitando que os registros sejam duplicados.

**Tratamento de falhas persistentes**

Caso uma mensagem continue apresentando erros após as tentativas configuradas, ela é encaminhada automaticamente para uma fila de contingência chamada **Dead-Letter Queue (DLQ)**.

Essa fila mantém as mensagens que não puderam ser processadas por até **14 dias**, permitindo uma análise posterior do erro sem perder as informações.

Por fim, configurei um alarme no **Amazon CloudWatch** para monitorar a fila de contingência. Quando uma mensagem chega à DLQ, o alarme pode acionar uma notificação por meio do **Amazon SNS**, que envia o alerta por e-mail, permitindo que a equipe identifique e investigue o problema.

#### Geração estática e otimização para buscas e IA (GEO e SSG)

Para garantir que buscadores e motores generativos como as LLMs consigam indexar o catálogo sem depender exclusivamente da execução de JavaScript nem arcar com o custo e a latência de renderização em servidor (SSR via Lambda), optei por uma abordagem de **SSG (Static Site Generation)** em tempo de build.

Antes do build, o catálogo passa pelo pipeline offline em `scripts/enrichment/`, que gera o arquivo `public/data/products-enriched.json` com descrições e especificações mais completas a partir dos dados reais dos produtos. Em seguida, durante o comando `npm run build`, o script `scripts/generate-geo.mjs` gera automaticamente:

- **HTML pré-renderizado:** Um catálogo inicial já embutido na home e páginas estáticas individuais para cada produto em `/produtos/<slug>.html`.
- **Dados estruturados e metadados:** Uma marcação **JSON-LD (Schema.org)** e tags **Open Graph / Twitter Cards** para leitura semântica e compartilhamento.
- **Arquivos de descoberta:** Os arquivos `robots.txt`, `sitemap.xml` e `llms.txt`  são servidos diretamente pela borda via S3 + CloudFront, com custo adicional zero em tempo de execução.

#### Escolha dos modelos de IA e arquitetura do RAG

Antes de implementar o enriquecimento do catálogo, a busca semântica e a assistente **PedalIA**, avaliei diferentes opções de modelos disponíveis no **Amazon Bedrock** na reugião `us-east-1` buscando equilibrar custo baixo, boa compreensão de português (PT-BR) e obediência às regras de *grounding* (responder apenas com base nos dados reais da loja).

- **Embeddings (`cohere.embed-multilingual-v3`):** Escolhi esse modelo por ter ótimo suporte nativo ao português e gerar vetores de 1024 dimensões que entendem bem intenções e sinônimos de ciclismo (como buscar "bike para trilha" ou "segurança noturna" e encontrar os itens certos mesmo sem repetir as mesmas palavras do título).
- **Geração de texto (`google.gemma-3-27b-it`):** Depois de testar alternativas econômicas como Amazon Nova Micro, Nova Lite e modelos menores, optei pelo **Gemma 3 27B** via API `Converse`. Ele entregou respostas mais naturais em português, respeitou melhor a restrição de não inventar especificações ou preços e manteve um custo bem baixo por requisição.

Também tomei uma decisão importante de arquitetura para o RAG: em vez de provisionar um **Amazon Bedrock Knowledge Bases** com banco vetorial dedicado (como S3 Vectors ou OpenSearch Serverless), decidi reaproveitar a própria estrutura de busca híbrida já existente no projeto.

Como o catálogo atual é enxuto, manter os vetores pré-gerados em `backend/data/product-embeddings.json` (carregados em memória pela Lambda) e consultar preços e estoque ao vivo no DynamoDB elimina custos extras de infraestrutura, reduz a complexidade do deploy no CDK e me dá controle total sobre o ranking, os filtros de preço e os bloqueios antes de acionar a LLM. Quando o catálogo crescer para centenas ou milhares de itens, a migração para Knowledge Bases + S3 Vectors faria muito mais sentido.

#### Busca semântica híbrida, assistente PedalIA e proteções 

Tanto a barra de pesquisa quanto o assistente **PedalIA** compartilham a base de recuperação em `backend/lambda/shared/`, mas cada rota tem regras específicas para manter a resposta rápida, econômica e segura:

- **Busca híbrida (`GET /api/search`):** A consulta passa por validação de tamanho (`MAX_QUERY_LENGTH = 200`), gera o embedding no Bedrock (`input_type: 'search_query'`, `truncate: 'END'`) com cache em memória para consultas repetidas e combina similaridade de cosseno com reforço por palavras-chave (`lexicalPrimary` e `lexicalSecondary`). Somente os itens que atingem a pontuação mínima (`MIN_SCORE = 0.42`, limite de 5 resultados e `score` arredondado para 4 casas) disparam a leitura ao vivo via `BatchGetCommand` no DynamoDB, retornando sempre com `Cache-Control: no-store`.
- **Assistente PedalIA (`POST /api/chat`):** Utiliza a mesma recuperação híbrida (com corte `RAG_MIN_SCORE = 0.45`) combinada com leitura ao vivo no DynamoDB (`BatchGetCommand` ou consulta filtrada no catálogo para perguntas por categoria e faixa de preço). Na chamada ao `google.gemma-3-27b-it`, configurei `temperature: 0.1` e `maxTokens: 350` para manter respostas curtas, objetivas e fiéis ao catálogo.
- **Short-circuit (economia e segurança antes da LLM):** Se a mensagem for identificada como fora do domínio da loja, tentativa direta de *prompt injection* ou busca em uma faixa de preço sem produtos disponíveis, o back-end devolve uma resposta segura imediatamente, sem nem chamar o modelo generativo — economizando tokens e tempo de resposta.
- **Camadas de proteção:** O histórico da conversa enviado pelo cliente é escapado em XML e isolado dentro da tag `<untrusted_conversation_history>`, o *system prompt* proíbe inventar produtos, cupons ou alterar preços, e a saída passa por limpeza de Markdown cru antes de ir para a interface. Além disso, o evento estruturado `rag_retrieval` registra apenas métricas técnicas no CloudWatch (com retenção de 14 dias), sem armazenar o texto digitado pelo usuário nem dados pessoais (PII).

**Limitação conhecida (Prompt Injection):** Mesmo com essa defesa em camadas (filtro de entrada, isolamento do histórico, *grounding* estrito no catálogo e *short-circuit*), variações semânticas ou indiretas de *prompt injection* continuam sendo uma limitação inerente a modelos de linguagem (LLMs). Na prática, o impacto desse risco é contido pela própria arquitetura: a função `pedalhub-chat` possui acesso **somente leitura** à tabela de produtos e não tem permissão para alterar preços, aplicar descontos, criar pedidos ou acessar dados de carrinhos e usuários.

### 4.3. Testes iniciais, suíte automatizada e validações

Para garantir que as novas funcionalidades de IA, busca híbrida e RAG funcionassem bem sem quebrar o restante da loja, organizei os testes em três frentes: testes iniciais de escolha de modelo, testes automatizados no back-end e validações práticas no navegador em ambiente publicado.

#### Testes iniciais (enriquecimento e escolha de modelo)

Antes de ligar a IA diretamente na loja, fiz testes isolados no pipeline offline de enriquecimento (`scripts/enrichment/`) comparando modelos econômicos disponíveis no Amazon Bedrock em `us-east-1` (como Amazon Nova Micro, Nova Lite e modelos da família Gemma).

O objetivo dessa etapa foi avaliar qualidade de escrita em português, custo e obediência estrita aos dados do catálogo (sem inventar especificações técnicas, materiais ou recursos que não existissem no `public/data/products.json`). Depois das iterações de prompt e validação nos 9 produtos do catálogo, consolidei o uso do `google.gemma-3-27b-it` e gerei o arquivo `public/data/products-enriched.json` utilizado pelo build estático (`scripts/generate-geo.mjs`).

#### Suíte de testes automatizados (Jest)

O back-end conta com **11 suítes de testes e 113 testes automatizados** em `backend/test/`, executados com `npm test` dentro da pasta `backend/`:

- **Infraestrutura e rotas principais:** validações da stack CDK (`backend.test.ts`), catálogo (`get-products.test.ts`), carga inicial no deploy (`seed-products-handler.test.ts`), carrinho (`cart.test.ts`) e fluxo de pedidos assíncrono (`create-order.test.ts`, `process-order.test.ts` e `get-orders.test.ts`).
- **Busca híbrida e embeddings:** testes de geração/normalização de embeddings (`embedding.test.ts`), cálculo de similaridade vetorial e ranking híbrido (`vector-search.test.ts`) e contrato da rota `GET /api/search` (`search.test.ts`), incluindo validação de entrada e corte por pontuação mínima.
- **Assistente PedalIA (`rag.test.ts`):** testes voltados para o comportamento do RAG e das camadas de segurança, cobrindo *grounding* com dados reais do catálogo, respostas para produtos inexistentes ou assuntos fora do domínio, erros de validação (`400 Bad Request`), regras de bloqueio de *prompt injection* e acionamento de *short-circuit* antes da chamada ao modelo.

Além disso, o front-end passa por validação automática de tipagem (`npx tsc --noEmit`) e build completo (`npm run build`, incluindo a geração dos arquivos de SEO/GEO em `dist/`) a cada alteração por meio do workflow `.github/workflows/ci.yml` no GitHub Actions.

#### Validações práticas e de segurança no ambiente publicado

Após o deploy na AWS, executei testes manuais diretamente no widget **PedalIA** e nas rotas da API publicada via CloudFront para confirmar o comportamento real em produção:

- **Grounding e consulta ao vivo:** testei perguntas por categoria, modelo e faixa de preço (como bicicletas aro 29), confirmando que o assistente retorna os valores e quantidades atualizados direto do DynamoDB acompanhados dos cards clicáveis dos produtos.
- **Fora de domínio e itens inexistentes:** validei que consultas sem relação com ciclismo ou pedidos de itens fora do catálogo recebem uma resposta padrão orientando o cliente sobre as categorias disponíveis, sem inventar produtos.
- **Proteção contra XSS no widget:** além da revisão do código em `src/chat-widget.ts` (sem uso de `innerHTML`, apenas `document.createElement`, `textContent` e `sanitizeImageUrl`), enviei payloads diretamente no chat (`<img src=x onerror=alert('xss')>` e `<script>alert('xss')</script> Quero uma bike aro 29`). Nenhum script foi executado: as tags apareceram escapadas como texto puro na bolha do usuário e o assistente respondeu normalmente sem injetar HTML na página.
- **Controle de abuso (Throttling):** testei o envio de rajadas de requisições para `POST /api/chat`, confirmando o retorno `429 Too Many Requests` ao ultrapassar o limite configurado no API Gateway (`2 req/s`, burst `5`).
- **Prompt Injection:** testei tentativas diretas de desvio de instrução para validar os bloqueios e o *short-circuit*, mantendo registrada na seção `4.2` a limitação conhecida de modelos de linguagem frente a variações indiretas (mitigada pelo acesso somente leitura da Lambda `pedalhub-chat`).

---

## Etapa 5: Estimativa de custos e FinOps

Um dos pilares deste projeto foi desenhar uma arquitetura completa na nuvem mantendo o custo mensal previsível e próximo de zero em cenários de baixo volume, mesmo após a adição da busca semântica híbrida e do assistente **PedalIA** com **Amazon Bedrock**.

Para deixar a análise mais transparente, separei a estimativa em duas partes: a **infraestrutura base na AWS** (calculada na AWS Pricing Calculator em `us-east-1`) e o **custo variável de IA generativa** no Amazon Bedrock (calculado por volume de tokens de entrada e saída).

### 5.1. Cenário simulado

A simulação considera uma operação inicial de e-commerce na região **`us-east-1` (N. Virginia)** com toda a arquitetura atual em execução:

- **Front-end e CDN:** hospedagem privada no **Amazon S3** com distribuição via **Amazon CloudFront (OAC)** entregando a aplicação e as páginas estáticas de SEO/GEO.
- **API e computação:** **Amazon API Gateway (HTTP API)** com controle de *throttling* e as **7 funções AWS Lambda** em tempo de execução (`ARM64 Graviton`, `512 MB`, *timeouts* de `10s` e `20s` no chat), além da execução pontual do seed no deploy.
- **Dados, autenticação e mensageria:** **Amazon DynamoDB (On-Demand)**, **Amazon Cognito**, **Amazon SQS (Standard + DLQ)** e **Amazon SNS** para alertas.
- **Observabilidade otimizada:** **Amazon CloudWatch Logs** com retenção configurada para **14 dias** e volume reduzido de registros estruturados.
- **IA generativa (variável):** chamadas ao **Amazon Bedrock** usando `cohere.embed-multilingual-v3` (embeddings das buscas e do RAG) e `google.gemma-3-27b-it` (respostas do assistente PedalIA com limite de `350` tokens de saída).

### 5.2. Resumo de custos (Infraestrutura Base + Amazon Bedrock)

Para manter a estimativa transparente, dividi os custos em duas partes: a **infraestrutura base na AWS** (com o detalhamento serviço por serviço disponível no link oficial da AWS Pricing Calculator na seção `5.4`) e o **custo variável de IA generativa** no Amazon Bedrock, cobrado sob demanda por volume de tokens.

| Camada | Serviços / Uso considerado | Custo mensal estimado (USD) | Custo anual estimado (USD) |
| :--- | :--- | :---: | :---: |
| **Infraestrutura Base (AWS Calculator)** | S3, CloudFront (OAC), API Gateway (HTTP API), 7 Lambdas (Node.js 22.x / ARM64 / 512 MB), DynamoDB (On-Demand), SQS + DLQ, SNS, Cognito e CloudWatch (retenção de 14 dias) | **US$ 1,34** | **US$ 16,08** |
| **IA Generativa *(variável)*** | Amazon Bedrock sob demanda (`cohere.embed-multilingual-v3` + `google.gemma-3-27b-it` via API `Converse`) | **~US$ 0,12** | **~US$ 1,44** |
| **Total geral estimado** | **Infraestrutura Base + Uso estimado de IA** | **~US$ 1,46** | **~US$ 17,52** |

#### Detalhamento de preços por token no Amazon Bedrock (`us-east-1`)

No modo sob demanda (*On-Demand*) do Amazon Bedrock na região `us-east-1`, não há taxa fixa mensal para manter os modelos disponíveis — a cobrança ocorre exclusivamente pelos tokens processados em cada chamada:

| Modelo no Bedrock | Uso na aplicação | Preço de entrada (Input) | Preço de saída (Output) |
| :--- | :--- | :---: | :---: |
| **`google.gemma-3-27b-it`** | Geração das respostas do assistente **PedalIA** (`POST /api/chat`) | **US$ 0,23** / 1M tokens *(US$ 0,00023 por 1K)* | **US$ 0,38** / 1M tokens *(US$ 0,00038 por 1K)* |
| **`cohere.embed-multilingual-v3`** | Vetorização da busca híbrida (`GET /api/search`) e recuperação do RAG | **US$ 0,10** / 1M tokens *(US$ 0,00010 por 1K)* | Não se aplica *(retorna vetor)* |

#### De onde vem a projeção de ~US$ 0,12/mês?

Considerando um cenário inicial de **300 conversas válidas por mês no PedalIA** (cerca de 10 por dia que chegam até a LLM, já descontando o que é barrado antes pelo *short-circuit*) e **1.000 consultas de busca/RAG** vetorizadas no mês:

- **Entrada no Gemma 3 27B:** média de ~1.200 tokens por chamada (*system prompt* + contexto dos produtos recuperados do DynamoDB + histórico curto + pergunta) → 360.000 tokens/mês × US$ 0,23 / 1M = **US$ 0,0828**.
- **Saída no Gemma 3 27B:** média conservadora de ~300 tokens por resposta (já próxima do limite configurado de `maxTokens: 350`) → 90.000 tokens/mês × US$ 0,38 / 1M = **US$ 0,0342**.
- **Embeddings no Cohere:** 1.000 consultas × ~25 tokens médios → 25.000 tokens/mês × US$ 0,10 / 1M = **US$ 0,0025** (menos de 1 centavo).

Somando as três parcelas (`US$ 0,0828 + US$ 0,0342 + US$ 0,0025`), o custo estimado fica em **US$ 0,1195/mês (~US$ 0,12/mês)** — o equivalente a cerca de **US$ 0,00039 por resposta gerada** no assistente.




### 5.3. Por que essa arquitetura custa tão pouco?

Algumas decisões de engenharia e FinOps aplicadas diretamente no código e no CDK explicam esse valor baixo:

- **Arquitetura Serverless (*scale-to-zero*):** não existem servidores EC2 nem bancos relacionais ligados 24 horas por dia. Tanto as funções **AWS Lambda (ARM64 Graviton)** quanto o **DynamoDB On-Demand** cobram apenas pelo que é efetivamente executado.
- **HTTP API em vez de REST API:** a escolha da HTTP API no API Gateway reduz significativamente o custo por milhão de requisições em comparação com a REST API tradicional, mantendo suporte nativo a autorizador JWT do Cognito e *throttling*.
- **Controle de logs no CloudWatch:** a revisão do volume de logs gravados (registrando apenas eventos essenciais, sem despejar payloads grandes) combinada com a **retenção de 14 dias** reduziu o principal ponto de custo da infraestrutura base, baixando a estimativa da calculadora para **US$ 1,34/mês**.
- **IA generativa pensada para FinOps:** em vez de manter um banco vetorial dedicado rodando o mês inteiro (como OpenSearch Serverless), os embeddings do catálogo são gerados offline (`backend/data/product-embeddings.json`) e empacotados com a Lambda. Somado a isso, o cache em memória para embeddings repetidos, o *short-circuit* antes de chamar a LLM, o teto de `350` tokens de saída, o *throttling* na rota `/api/chat` (`2 req/s`, burst `5`) e o uso de modelos econômicos mantêm o custo do Bedrock em torno de **~US$ 0,12/mês**.
- **SSG e GEO sem SSR:** como as páginas dos produtos, o JSON-LD e o `llms.txt` são gerados no momento do build (`npm run build`), toda a entrega para buscadores e motores de IA é servida de forma estática pelo **S3 + CloudFront**, sem gastar computação em servidor a cada visita.

### 5.4. Evidência da estimativa

O detalhamento completo da infraestrutura base na **AWS Pricing Calculator** está disponível diretamente no link abaixo:

- **Estimativa oficial na AWS Pricing Calculator:** https://calculator.aws/#/estimate?id=42e518b03d5fb646dea9997711f2aef2efc683e9


