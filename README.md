## 🌐 Acesse o projeto

- 🔗 **Loja Online (CloudFront HTTPS):** https://d248kl1fcf06mh.cloudfront.net/
- 📄 **Página Técnica (`/como-fiz.html`):** https://d248kl1fcf06mh.cloudfront.net/como-fiz.html

Esta aplicação está hospedada na **AWS**, utilizando o **Amazon S3 (privado com OAC) + Amazon CloudFront** para entrega global via HTTPS e back-end **100% Serverless orientado a eventos**, provisionado via **AWS Cloud Development Kit (AWS CDK)**.

---

#  PedalHub — E-commerce Headless Serverless na AWS

## Objetivo

O **PedalHub** é uma plataforma de e-commerce focada no nicho de ciclismo e mobilidade urbana, construída com arquitetura **Headless Commerce** e infraestrutura **Serverless** na AWS.

O objetivo deste projeto é demonstrar, de ponta a ponta, como desacoplar completamente a camada de apresentação (front-end) das regras de negócio, autenticação e persistência de dados em nuvem, aplicando as boas práticas de engenharia de software e arquitetura cloud:

- **Entrega segura e performática:** front-end estático armazenado em um bucket S3 100% privado (acessível apenas via **Origin Access Control**) e distribuído globalmente pelo **CloudFront**, que também atua como proxy HTTPS para `/api/*`.
- **Autenticação gerenciada:** login e cadastro via **Amazon Cognito** com fluxo **OAuth 2.0 Authorization Code + PKCE** no navegador e validação de tokens **JWT** diretamente no API Gateway.
- **Processamento assíncrono resiliente:** pedidos são recebidos pela API, depois são enfileirados no **Amazon SQS** e processados em segundo plano por uma função Lambda idempotente, com **Dead Letter Queue (DLQ)** monitorada pelo **CloudWatch Alarm** e alertas via **Amazon SNS**.
- **Infraestrutura como Código (IaC):** todos os recursos AWS são versionados e replicáveis usando **AWS CDK (TypeScript)**.

## Tecnologias usadas neste projeto

### Front-end
- **TypeScript** 
- **Vite** (build multi-página)
- **Bootstrap 5** (via CDN) e CSS customizado
- **OAuth 2.0 + PKCE** (integração com Amazon Cognito)

### Back-end & Infraestrutura AWS (IaC)
- **AWS CDK (TypeScript)** — provisionamento completo da stack
- **Amazon S3 + Amazon CloudFront (OAC)** — hospedagem privada, CDN e proxy `/api/*`
- **Amazon API Gateway (HTTP API)** — roteamento REST/HTTP e autorizador JWT
- **AWS Lambda (Node.js 22.x / ARM64 Graviton)** — 5 funções serverless padronizadas
- **Amazon Cognito** — User Pool, Managed Login e emissão de tokens JWT
- **Amazon DynamoDB (On-Demand)** — tabelas `Products`, `Carts` e `Orders`
- **Amazon SQS (Standard + DLQ)** — desacoplamento e resiliência no processamento de pedidos
- **Amazon CloudWatch + Amazon SNS** — logs, alarme de falhas na DLQ e notificações por e-mail

### CI
- **GitHub Actions** — validação contínua de tipos e build (`.github/workflows/ci.yml`)

## Pré-requisitos

Para executar o front-end localmente, você precisará de:

- **Node.js 22.x** (ou superior) e **npm**
- **Git**

Para implantar a infraestrutura na AWS, você precisará de:

- Conta na **AWS** com credenciais configuradas (`aws configure`)
- **AWS CLI v2** instalado
- **AWS CDK** (`npx cdk --version`) com bootstrap realizado na conta/região (`npx cdk bootstrap`)

Por fim, verifique as versões instaladas:

```bash
node --version
npm --version
aws --version
```

## Índice

- [Etapa 1: Arquitetura e Estrutura do Projeto](#etapa-1-arquitetura-e-estrutura-do-projeto)
  - [1.1. Diagrama da Arquitetura](#11-diagrama-da-arquitetura)
  - [1.2. Separação de Fluxos (Estático, Síncrono, Assíncrono e Observabilidade)](#12-separação-de-fluxos-estático-síncrono-assíncrono-e-observabilidade)
  - [1.3. Estrutura de Pastas](#13-estrutura-de-pastas)
- [Etapa 2: Execução Local do Front-end](#etapa-2-execução-local-do-front-end)
  - [2.1. Clonando o repositório e instalando dependências](#21-clonando-o-repositório-e-instalando-dependências)
  - [2.2. Configurando as variáveis de ambiente](#22-configurando-as-variáveis-de-ambiente)
  - [2.3. Rodando em modo desenvolvimento e validação de build](#23-rodando-em-modo-desenvolvimento-e-validação-de-build)
- [Etapa 3: Provisionamento e Deploy na AWS](#etapa-3-provisionamento-e-deploy-na-aws)
  - [3.1. Deploy do Back-end com AWS CDK](#31-deploy-do-back-end-com-aws-cdk)
  - [3.2. Deploy do Front-end no S3 e Invalidação de Cache no CloudFront](#32-deploy-do-front-end-no-s3-e-invalidação-de-cache-no-cloudfront)
- [Etapa 4: Segurança, Engenharia e Contratos da API](#etapa-4-segurança-engenharia-e-contratos-da-api)
  - [4.1. Rotas da HTTP API](#41-rotas-da-http-api)
  - [4.2. Decisões de Segurança e Resiliência](#42-decisões-de-segurança-e-resiliência)
- [Etapa 5: Testes Práticos e Evidências na AWS](#etapa-5-testes-práticos-e-evidências-na-aws)
  - [5.1. Segurança de Infraestrutura (S3 Privado + Proteção JWT)](#51-segurança-de-infraestrutura-s3-privado--proteção-jwt)
  - [5.2. Comportamento de Cache no CloudFront](#52-comportamento-de-cache-no-cloudfront)
  - [5.3. Validação de Entrada e Hardening (HTTP 400)](#53-validação-de-entrada-e-hardening-http-400)
  - [5.4. Resiliência Assíncrona (SQS → Retries → DLQ → CloudWatch → SNS)](#54-resiliência-assíncrona-sqs--retries--dlq--cloudwatch--sns)
  - [5.5. Idempotência no Processamento de Pedidos](#55-idempotência-no-processamento-de-pedidos)
- [Etapa 6: Estimativa de Custos (FinOps)](#etapa-6-estimativa-de-custos-finops)
- [Evoluções Futuras e Conclusão](#evoluções-futuras-e-conclusão)

---

## Etapa 1: Arquitetura e estrutura do projeto

Nesta etapa está documentada a visão geral dos componentes provisionados na AWS, como os fluxos se comunicam e como o código-fonte está organizado entre front-end e infraestrutura.

### 1.1. Diagrama da arquitetura

<img width="3948" height="1664" alt="Diagrama Loja PedalHub AWS drawio" src="https://github.com/user-attachments/assets/e616a321-dd5c-41ca-b331-56150ff00888" />


### 1.2. Separação de fluxos (Estático, Síncrono, Assíncrono e Observabilidade)

| Fluxo | Caminho na Arquitetura | Responsabilidade |
| :--- | :--- | :--- |
| **Entrega Estática (CDN)** | `Cliente` → `CloudFront` → `S3 (OAC)` | Entrega global da aplicação sobre HTTPS com cache otimizado (`CACHING_OPTIMIZED`) a partir de um bucket 100% privado. |
| **Autenticação (Auth)** | `Cliente` ↔ `Amazon Cognito (Managed Login)` | Cadastro, login e logout via OAuth 2.0 + PKCE, retornando tokens JWT validados no API Gateway. |
| **Síncrono (Catálogo)** | `Cliente` → `CloudFront (/api/*)` → `HTTP API` → `pedalhub-get-products` → `DynamoDB (PedalHub-Products)` | Consulta pública e em tempo real do catálogo de produtos (`GET /api/products`) sem cache na borda (`CACHING_DISABLED`). |
| **Síncrono (Carrinho)** | `Cliente (JWT)` → `HTTP API` → `pedalhub-cart` → `DynamoDB (PedalHub-Carts)` | Leitura, atualização e limpeza do carrinho isolado por `claims.sub` (`GET`, `PUT`, `DELETE /api/cart`). |
| **Síncrono (Histórico)** | `Cliente (JWT)` → `HTTP API` → `pedalhub-get-orders` → `DynamoDB (PedalHub-Orders / GSI)` | Consulta dos pedidos do usuário ordenados do mais recente para o mais antigo via índice `userId-createdAt-index` (`GET /api/orders`). |
| **Assíncrono (Checkout)** | `Cliente (JWT)` → `HTTP API` → `pedalhub-create-order` → `SQS (OrderQueue)` ⇢ `pedalhub-process-order` → `DynamoDB (PedalHub-Orders)` | Valida o pedido, responde `202 Accepted` imediatamente e delega a persistência com escrita idempotente para o worker em segundo plano. |
| **Observabilidade (Falhas)** | `SQS (OrderQueue)` → *(3 falhas)* → `SQS (OrderDLQ)` → `CloudWatch Alarm` → `SNS (E-mail)` | Captura mensagens que falham após o limite de retentativas e dispara alerta operacional automático. |

### 1.3. Estrutura de pastas

```text
pedal-hub-ecommerce/
├── .docs/
│   ├── architecture.md            # Decisões arquiteturais e padrões de projeto
│   ├── spec.md                    # Requisitos funcionais e regras de negócio
│   └── arquitetura.png            # Diagrama da arquitetura AWS
├── .github/
│   └── workflows/
│       └── ci.yml                 # Pipeline de validação contínua (GitHub Actions)
├── backend/
│   ├── bin/                       # Ponto de entrada da aplicação AWS CDK
│   ├── lambda/
│   │   ├── get-products.ts        # GET /api/products (catálogo público)
│   │   ├── cart.ts                # GET/PUT/DELETE /api/cart (protegida por JWT)
│   │   ├── create-order.ts        # POST /api/orders (enfileira no SQS)
│   │   ├── process-order.ts       # Consumer SQS idempotente → DynamoDB
│   │   └── get-orders.ts          # GET /api/orders (consulta via GSI)
│   ├── lib/
│   │   └── backend-stack.ts       # Stack CDK completa (S3, CF, Cognito, API, Lambda, DDB, SQS, SNS)
│   ├── cdk.json                   # Configuração do AWS CDK
│   └── package.json               # Dependências do back-end e scripts CDK
├── public/
│   ├── images/
│   │   ├── banners/               # Banners e identidade visual
│   │   ├── icons/                 # favicon do site
│   │   └── products/              # Imagens dos produtos em WebP
│   ├── videos/
│   │   └── apresentacao.mp4       # Vídeo da apresentação técnica
│   └── favicon.svg                # Ícone da aplicação
├── src/
│   ├── api.ts                     # Cliente HTTP desacoplado (/api/*) e tratamento de erros
│   ├── auth.ts                    # Fluxo OAuth 2.0 + PKCE com Amazon Cognito
│   ├── dom.ts                     # Renderização segura do DOM (escapeHtml, cards, carrinho, pedidos)
│   ├── main.ts                    # Orquestrador de estado, sincronização sequencial e eventos
│   ├── style.css                  # Estilização customizada e variáveis CSS
│   └── types.ts                   # Contratos e interfaces estritas (TypeScript)
├── .env.example                   # Modelo de variáveis de ambiente do front-end
├── como-fiz.html                  # Página técnica com vídeo e relatório do projeto
├── index.html                     # Página principal da loja
├── package.json                   # Dependências e scripts do front-end
├── tsconfig.json                  # Configuração estrita do TypeScript
├── vite.config.ts                 # Configuração multi-página do Vite
└── README.md                      # Documentação principal do repositório
```

---

## Etapa 2: Execução local do Front-end

Nesta etapa, vamos configurar o ambiente local para rodar a interface do **PedalHub** conectada à API Gateway e ao Amazon Cognito provisionados na AWS.

### 2.1. Clonando o repositório e instalando dependências

Primeiro, faça o clone do repositório e acesse a pasta do projeto:

```bash
git clone [https://github.com/CarlosEdu20/pedal-hub-ecommerce.git](https://github.com/CarlosEdu20/pedal-hub-ecommerce.git)
cd pedal-hub-ecommerce
```

Em seguida, instale as dependências do front-end:

```bash
npm install
```

### 2.2. Configurando as variáveis de ambiente

O front-end não mantém URLs ou identificadores da AWS fixos no código-fonte. Para conectar a aplicação local ao seu back-end, crie o arquivo `.env` na raiz do projeto a partir do modelo `.env.example`:

```bash
cp .env.example .env
```

Preencha o `.env` com os valores gerados nos *Outputs* da stack do AWS CDK (detalhados na Etapa 3):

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

Com as variáveis já configuradas, inicie o servidor local do Vite:

```bash
npm run dev
```

A aplicação ficará disponível em **`http://localhost:5173`**, com *Hot Module Replacement* (HMR) e verificação de TypeScript em tempo real.


Antes de gerar uma nova versão para produção, valide a tipagem estrita (`strict: true`) sem emitir arquivos:

```bash
npx tsc --noEmit
```

Para gerar o bundle otimizado de produção na pasta `dist/`:

```bash
npm run build
```

Caso queira simular o comportamento exato do build de produção antes de publicar no S3:

```bash
npm run preview
```

O preview abrirá em **`http://localhost:4173`**.

---

## Etapa 3: Provisionamento e deploy na AWS

Toda a infraestrutura do **PedalHub** é provisionada em código usando **AWS CDK (TypeScript)** no arquivo `backend/lib/backend-stack.ts`. Assim, é possível subir um ambiente completo na AWS sem precisa entrar no console.

### 3.1. Deploy do back-end com AWS CDK

1. Acesse a pasta `backend/` e instale as dependências:

```bash
cd backend
npm install
```

2. Caso seja a primeira vez usando AWS CDK nessa conta/região, execute o *bootstrap* (cria os recursos auxiliares do CDK):

```bash
npx cdk bootstrap
```

3. Valide a tipagem TypeScript e confira no `diff` exatamente quais recursos serão criados ou alterados na AWS antes de aplicar:

```bash
npx tsc --noEmit
npx cdk diff
```

4. Execute o deploy da stack. Para ativar as notificações por e-mail do **Amazon SNS** quando alguma mensagem cair na **DLQ**, informe a variável `ALERT_EMAIL`:

```bash
ALERT_EMAIL="seu-email@exemplo.com" npx cdk deploy
```

Ao concluir o deploy, o CDK exibirá os **Outputs** da stack no terminal:

| Output | Utilidade |
| :--- | :--- |
| `CloudFrontUrl` | URL principal HTTPS da loja em produção |
| `DistributionId` | ID da distribuição CloudFront (usado na invalidação de cache) |
| `FrontendBucketName` | Nome do bucket S3 privado que hospeda o build do front-end |
| `ApiBaseUrl` | Endpoint direto da HTTP API (usado em desenvolvimento local) |
| `CognitoDomainUrl` / `CognitoClientId` | Configurações do Managed Login e OAuth 2.0 + PKCE para o `.env` |
| `ProductsTableName` / `CartsTableName` / `OrdersTableName` | Nomes das três tabelas DynamoDB provisionadas |
| `OrderQueueUrl` / `OrderDlqUrl` | URLs da fila SQS principal e da Dead Letter Queue |
| `AlertsTopicArn` | ARN do tópico SNS conectado ao alarme da DLQ |

> **Carga inicial do catálogo:** Em um ambiente recém-provisionado, a tabela `PedalHub-Products` inicia vazia.Com isso, popule os itens do catálogo na tabela (via script de *seed* ou console do DynamoDB) utilizando `id` numérico como chave de partição antes de testar a vitrine.

### 3.2. Deploy do front-end no S3 e invalidação de cache no CloudFront

Com o back-end publicado e o `.env` atualizado com os valores do Cognito, volte para a raiz do projeto para gerar e publicar o front-end.

1. Valide os tipos e gere os arquivos estáticos otimizados em `dist/`:

```bash
cd ..
npx tsc --noEmit && npm run build
```

2. Capture automaticamente o nome do bucket S3 e o ID da distribuição CloudFront a partir dos *Outputs* da stack:

```bash
BUCKET_NAME=$(aws cloudformation describe-stacks \
  --stack-name PedalHubBackendStack \
  --query "Stacks[0].Outputs[?OutputKey=='FrontendBucketName'].OutputValue" \
  --output text)

DIST_ID=$(aws cloudformation describe-stacks \
  --stack-name PedalHubBackendStack \
  --query "Stacks[0].Outputs[?OutputKey=='DistributionId'].OutputValue" \
  --output text)

echo "Bucket: $BUCKET_NAME | Distribution: $DIST_ID"
```

3. Sincronize o build com o bucket S3 privado e invalide o cache na borda do CloudFront:

```bash
aws s3 sync dist/ "s3://$BUCKET_NAME" --delete

aws cloudfront create-invalidation \
  --distribution-id "$DIST_ID" \
  --paths "/*"
```

* **`--delete` no S3:** remove automaticamente os bundles `.js`/`.css` antigos gerados com hash pelo Vite, evitando acúmulo de arquivos obsoletos no bucket.
* **Invalidação `/*` no CloudFront:** como o comportamento padrão usa `CACHING_OPTIMIZED`, invalidar o cache após o upload garante que os usuários recebam imediatamente o novo `index.html` e os novos assets em vez da versão em cache (a propagação costuma levar menos de 1 minuto).

---

## Etapa 4: Segurança, engenharia e contratos da API

Nesta etapa, detalhamos como a aplicação se comunica com o back-end por meio da **HTTP API** e quais escolhas de engenharia foram feitas para que o sistema seja seguro, rápido e preparado para lidar com falhas sem prejudicar a experiência de compra.

### 4.1. Como a API funciona na prática

Em produção, todas as chamadas passam primeiro pelo **Amazon CloudFront** (`https://d248kl1fcf06mh.cloudfront.net/api/...`) usando HTTPS. Como os dados de carrinho e pedidos mudam a todo instante, o cache fica desativado para essas rotas (`CACHING_DISABLED`) e o cabeçalho de autenticação (`Authorization`) é repassado diretamente para a API.

| Método | Rota | Acesso | Função responsável | O que ela faz |
| :--- | :--- | :--- | :--- | :--- |
| **GET** | `/api/products` | Público | `pedalhub-get-products` | Consulta o catálogo na tabela `PedalHub-Products` e devolve os produtos ordenados pelo ID (`200 OK`). |
| **GET** | `/api/cart` | Autenticado (JWT) | `pedalhub-cart` | Busca o carrinho salvo do usuário logado na tabela `PedalHub-Carts` (`200 OK`). |
| **PUT** | `/api/cart` | Autenticado (JWT) | `pedalhub-cart` | Valida e limpa os itens enviados (limite de 50 itens e quantidade entre 1 e 99) antes de salvar no carrinho (`200 OK` ou `400 Bad Request`). |
| **DELETE** | `/api/cart` | Autenticado (JWT) | `pedalhub-cart` | Apaga o carrinho do usuário autenticado (`200 OK`). |
| **POST** | `/api/orders` | Autenticado (JWT) | `pedalhub-create-order` | Valida o pedido, gera um código único (`orderId`) e envia a solicitação para a fila `pedalhub-order-queue` (`202 Accepted` ou `400 Bad Request`). |
| **GET** | `/api/orders` | Autenticado (JWT) | `pedalhub-get-orders` | Lista os últimos 50 pedidos do usuário, do mais recente para o mais antigo (`200 OK`). |

---

### 4.2. Decisões de arquitetura, segurança e resiliência

#### Proteção da infraestrutura e controle de acesso (IAM)
Para evitar exposições desnecessárias, o front-end não fica hospedado como um site público tradicional no S3. O bucket é totalmente fechado ao acesso externo, exige conexões criptografadas (HTTPS) e só pode ser lido pelo próprio CloudFront através do **Origin Access Control (OAC)**.

No back-end, aplicamos o **princípio do menor privilégio**: nenhuma função Lambda tem acesso total ao banco de dados ou à fila. Cada uma recebeu permissão apenas para o mínimo necessário ao seu trabalho:
- A função de produtos só pode **ler** a tabela de produtos.
- A função de carrinho só **lê e escreve** na tabela de carrinhos.
- A função de criação de pedidos apenas **envia mensagens** para a fila SQS, sem tocar no banco.
- A função que processa os pedidos apenas **grava** na tabela de pedidos.
- A função de histórico apenas **consulta** a tabela de pedidos e seu índice de busca.

Além disso, todas as cinco funções compartilham um padrão enxuto de computação: **Node.js 22.x** rodando em arquitetura **ARM64 (Graviton)**, com **512 MB** de memória e limite de **10 segundos** de execução. Essa padronização reduz custos na AWS e mantém o tempo de resposta rápido mesmo nas primeiras execuções (*cold starts*).

#### Autenticação e isolamento entre usuários
O fluxo de login usa **OAuth 2.0 com PKCE** integrado ao **Managed Login do Amazon Cognito**, o que dispensa guardar chaves secretas no navegador do usuário.

Nas rotas privadas, o API Gateway valida o token JWT antes mesmo de acionar a Lambda. Para impedir que um usuário mal-intencionado tente acessar ou alterar o carrinho de outra pessoa trocando parâmetros na requisição (falha conhecida como IDOR), o código nunca confia em um ID enviado pelo front-end: o identificador do dono da conta (`sub`) é extraído diretamente de dentro do token validado.

Também garantimos que respostas autenticadas nunca fiquem salvas em cache intermediário (`Cache-Control: no-store`) e que eventuais erros internos sejam registrados apenas nos logs do CloudWatch, devolvendo ao cliente apenas mensagens genéricas sem revelar nomes de tabelas ou detalhes internos da infraestrutura.

#### Validação rigorosa de dados e proteção no navegador
Nenhum dado enviado pelo cliente vai direto para o banco de dados. Tanto no carrinho quanto no fechamento de pedido, o back-end reconstrói os objetos aceitando apenas os campos esperados, conferindo tipos numéricos e respeitando limites de tamanho. Isso bloqueia tentativas de injeção de campos indevidos (*Mass Assignment*) e evita que mensagens corrompidas travem a fila de processamento (*Poison Pills*). Também isolamos a leitura do JSON para que erros de formatação devolvam `400 Bad Request` de forma limpa, sem gerar falhas internas (`500`).

No front-end, dois cuidados principais evitam falhas visuais e de segurança:
- **Prevenção contra XSS:** Todo conteúdo dinâmico exibido na tela passa pela função `escapeHtml` (centralizada em `src/dom.ts`), impedindo a execução de scripts maliciosos.
- **Controle de cliques rápidos:** Em `src/main.ts`, uma trava sequencial organiza a sincronização do carrinho para que vários cliques seguidos não disparem requisições fora de ordem que acabem sobrescrevendo o estado mais recente.

#### Tolerância a falhas e garantia contra pedidos duplicados
Como o checkout funciona de forma assíncrona, a fila SQS foi configurada para lidar bem com imprevistos: o tempo de visibilidade é de **60 segundos** (seis vezes maior que o limite da Lambda consumidora) e cada mensagem pode ser tentada até **3 vezes**. Com o recurso de falha parcial de lote ativado, se 1 pedido der erro dentro de um pacote de 10, apenas aquele pedido volta para a fila, sem reprocessar os outros 9 que já deram certo.

Como filas SQS padrão podem ocasionalmente entregar a mesma mensagem mais de uma vez, a função `pedalhub-process-order` usa uma trava condicional no DynamoDB (`attribute_not_exists(orderId)`). Se um pedido duplicado chegar, o banco recusa a segunda gravação e o código trata o aviso silenciosamente — evitando pedidos cobrados ou registrados em duplicidade.

Por fim, se uma mensagem continuar falhando após as 3 tentativas, ela não se perde: é enviada automaticamente para uma fila de contingência (**Dead-Letter Queue**) onde fica retida por 14 dias. Assim que isso acontece, um alarme no CloudWatch dispara uma notificação via **Amazon SNS** para alertar a equipe.


## Etapa 5: Estimativa de custos e FinOps

Para garantir previsibilidade financeira desde o primeiro dia, toda a infraestrutura do **PedalHub** foi mapeada na **AWS Pricing Calculator** na região **Leste dos EUA (`us-east-1` — N. Virginia)**. A escolha por uma arquitetura 100% *serverless* elimina gastos com servidores ociosos, já que os serviços escolhidos para essa arquitetura são sob demanda.

### 5.1. Cenário simulado 

A estimativa foi calculada para uma loja em fase de tração inicial, considerando os seguintes volumes de usuários mensais:
- **5.000** usuários ativos mensais (MAU) autenticados via Cognito;
- **50.000** requisições mensais na API e no CloudFront, com **10 GB** de tráfego de saída para a internet;
- **5.000** pedidos finalizados por mês (equivalente a **15.000** operações na fila SQS considerando envio, leitura e remoção);
- **1 GB** de armazenamento no S3 (front-end), **1 GB** no DynamoDB (tabelas e índice) e **1 GB** de logs no CloudWatch.

### 5.2. Resumo de custos por serviço

| Serviço AWS | Papel na arquitetura | Premissa principal | Custo inicial | Custo mensal |
| :--- | :--- | :--- | :---: | :---: |
| **Amazon CloudFront** | Entrega do site e proxy `/api/*` | 10 GB de saída + 50.000 req. HTTPS | US$ 0,00 | **US$ 0,90** |
| **Amazon CloudWatch** | Logs das Lambdas e alarme da DLQ | 1 GB de logs padrão + 1 alarme | US$ 0,00 | **US$ 0,60** |
| **Amazon DynamoDB** | Tabelas de catálogo, carrinho e pedidos | 1 GB (Standard) + itens médios de 1 KB | US$ 0,00 | **US$ 0,25** |
| **Amazon S3** | Arquivos estáticos do front-end (privado) | 1 GB (Standard) + 10.000 req. GET | US$ 0,00 | **US$ 0,03** |
| **Amazon SQS** | Fila de checkout assíncrono + DLQ | 15.000 solicitações (fila Standard) | US$ 0,00 | **US$ 0,01** |
| **Amazon API Gateway** | Roteamento da HTTP API | 50.000 req. HTTP (payload médio de 5 KB) | US$ 0,00 | **US$ 0,00** |
| **AWS Lambda** | 5 funções de back-end (ARM64/Graviton) | 50.000 invocações (512 MB) | US$ 0,00 | **US$ 0,00** |
| **Amazon Cognito** | Cadastro e login de clientes | 5.000 MAUs | US$ 0,00 | **US$ 0,00** |
| **Amazon SNS** | Alerta por e-mail em falhas da DLQ | 100 notificações/mês | US$ 0,00 | **US$ 0,00** |
| **Total estimado** | — | — | **US$ 0,00** | **US$ 1,79** |

> **Projeção anual:** mantendo esse volume de operação, o custo total estimado para 12 meses é de **US$ 21,48**, sem nenhum investimento inicial.

---

### 5.3. Por que essa arquitetura custa tão pouco?

Quatro decisões técnicas explicam a eficiência financeira do projeto:
- **Computação sob demanda com Graviton (ARM64):** as 5 funções Lambda rodam em processadores ARM64 (mais econômicos que x86) e permanecem integralmente cobertas pela camada gratuita permanente da AWS para esse volume.
- **HTTP API em vez de REST API:** no API Gateway, o modelo HTTP oferece menor latência e custa cerca de 70% menos que uma REST API tradicional quando o tráfego cresce.
- **Banco e fila sem capacidade ociosa:** o DynamoDB em modo sob demanda e a fila SQS Standard evitam pagar por instâncias de banco de dados ou brokers ligados 24 horas por dia.
- **Autenticação e alertas dentro das faixas gratuitas:** tanto os 5.000 usuários ativos no Cognito quanto os alertas de erro por e-mail via SNS ficam bem abaixo dos limites mensais sem cobrança.

### 5.4. Evidências da estimativa

- **Relatório oficial exportado (PDF):** [`docs/finops/aws-pricing-estimate.pdf`](docs/finops/aws-pricing-estimate.pdf)
- **Link interativo da simulação:** [Abrir estimativa na AWS Pricing Calculator](https://calculator.aws/#/estimate?id=d6000857633cb13779cb84028ed3f0adff371559)

*Observação: os valores refletem a simulação realizada em 04/12/2026 na região `us-east-1` e não incluem eventuais tributos aplicáveis. O valor final da fatura varia conforme o tráfego real em produção.*
