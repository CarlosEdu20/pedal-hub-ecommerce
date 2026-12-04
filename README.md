## 🌐 Acesse o projeto

- 🔗 **Loja Online (CloudFront HTTPS):** https://d248kl1fcf06mh.cloudfront.net/
- 📄 **Página Técnica (`/como-fiz.html`):** https://d248kl1fcf06mh.cloudfront.net/como-fiz.html

A aplicação está hospedada na **AWS**, utilizando **Amazon S3 (privado com OAC) + Amazon CloudFront** para entrega global via HTTPS e back-end **100% Serverless orientado a eventos**, provisionado via **AWS CDK**.

---

#  PedalHub — E-commerce Headless Serverless na AWS

## Objetivo

O **PedalHub** é uma plataforma de e-commerce focada no nicho de ciclismo e mobilidade urbana, construída com arquitetura **Headless Commerce** e infraestrutura **Serverless** na AWS.

O objetivo do projeto é demonstrar, de ponta a ponta, como desacoplar completamente a camada de apresentação (front-end) das regras de negócio, autenticação e persistência de dados em nuvem, aplicando boas práticas de engenharia de software e arquitetura cloud:

- **Entrega segura e performática:** front-end estático armazenado em um bucket S3 100% privado (acessível apenas via **Origin Access Control**) e distribuído globalmente pelo **CloudFront**, que também atua como proxy HTTPS para `/api/*`.
- **Autenticação gerenciada:** login e cadastro via **Amazon Cognito** com fluxo **OAuth 2.0 Authorization Code + PKCE** no navegador e validação de tokens **JWT** diretamente no API Gateway.
- **Processamento assíncrono resiliente:** pedidos são recebidos pela API, enfileirados no **Amazon SQS** e processados em segundo plano por uma função Lambda idempotente, com **Dead Letter Queue (DLQ)** monitorada por **CloudWatch Alarm** e alertas via **Amazon SNS**.
- **Infraestrutura como Código (IaC):** todos os recursos AWS são versionados e replicáveis usando **AWS CDK (TypeScript)**.

## Tecnologias usadas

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
- **Amazon DynamoDB (On-Demand)** — tabelas `Products`, `Carts` e `Orders` (com GSI)
- **Amazon SQS (Standard + DLQ)** — desacoplamento e resiliência no processamento de pedidos
- **Amazon CloudWatch + Amazon SNS** — logs, alarme de falhas na DLQ e notificações por e-mail

### Qualidade e Automação
- **GitHub Actions** — validação contínua de tipos e build (`.github/workflows/ci.yml`)

## Pré-requisitos

Para executar o front-end localmente, você precisará de:

- **Node.js 22.x** (ou superior) e **npm**
- **Git**

Para implantar a infraestrutura na AWS (opcional, caso deseje subir seu próprio ambiente):

- Conta na **AWS** com credenciais configuradas (`aws configure`)
- **AWS CLI v2** instalado
- **AWS CDK** (`npx cdk --version`) com bootstrap realizado na conta/região (`npx cdk bootstrap`)

Verifique as versões instaladas:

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

### 1.3. Estrutura de Pastas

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

Nesta etapa, vamos configurar o ambiente local para rodar a interface do **PedalHub** conectada à API e ao Amazon Cognito provisionados na AWS.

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

> **Importante:** O arquivo `.env` está listado no `.gitignore` para evitar o versionamento de configurações específicas de cada ambiente. Apenas o `.env.example` permanece no repositório como referência.

### 2.3. Rodando em modo desenvolvimento e validação de build

Com as variáveis configuradas, inicie o servidor local do Vite:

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

## Etapa 3: Provisionamento e Deploy na AWS

Toda a infraestrutura do **PedalHub** é declarada em código usando **AWS CDK (TypeScript)** no arquivo `backend/lib/backend-stack.ts`. Com isso, é possível subir um ambiente completo e idêntico na AWS com poucos comandos.

### 3.1. Deploy do Back-end com AWS CDK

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

> **Atenção:** Após o primeiro deploy com `ALERT_EMAIL`, a AWS enviará um e-mail de confirmação (*AWS Notification - Subscription Confirmation*). É necessário clicar no link de confirmação para começar a receber os alertas do alarme `pedalhub-order-dlq-not-empty`. Em deploys futuros, mantenha a variável `ALERT_EMAIL` informada para que o CloudFormation preserve a subscrição.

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

> **Carga inicial do catálogo:** Em um ambiente recém-provisionado, a tabela `PedalHub-Products` inicia vazia. Popule os itens do catálogo na tabela (via script de *seed* ou console do DynamoDB) utilizando `id` numérico como chave de partição antes de testar a vitrine.

### 3.2. Deploy do Front-end no S3 e Invalidação de Cache no CloudFront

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

> **Encerramento do ambiente (FinOps):** Por se tratar de um projeto de demonstração/portfólio, todos os recursos da stack utilizam `RemovalPolicy.DESTROY`. Para remover toda a infraestrutura da conta AWS ao final dos testes, basta executar `npx cdk destroy` dentro da pasta `backend/`.


---

## Etapa 4: Segurança, Engenharia e Contratos da API

Esta etapa documenta os endpoints expostos pela **HTTP API** (acessados via proxy `/api/*` do CloudFront) e as decisões técnicas adotadas para garantir segurança, previsibilidade e tolerância a falhas.

### 4.1. Rotas da HTTP API

Todas as requisições em produção trafegam sobre HTTPS pelo domínio do CloudFront (`https://d248kl1fcf06mh.cloudfront.net/api/...`), com cache desabilitado (`CACHING_DISABLED`) e repasse do cabeçalho `Authorization`.

| Método | Rota | Autenticação | Função Lambda | Comportamento e Retorno |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/products` | Pública | `pedalhub-get-products` | Lê o catálogo na tabela `PedalHub-Products` e retorna os itens ordenados por `id` (`200 OK`). |
| `GET` | `/api/cart` | JWT (Cognito) | `pedalhub-cart` | Busca o carrinho do usuário autenticado (`claims.sub`) em `PedalHub-Carts` (`200 OK`). |
| `PUT` | `/api/cart` | JWT (Cognito) | `pedalhub-cart` | Valida e sanitiza a lista de itens (máx. 50 itens, quantidade 1–99) e persiste em `PedalHub-Carts` (`200 OK` / `400 Bad Request`). |
| `DELETE` | `/api/cart` | JWT (Cognito) | `pedalhub-cart` | Remove o registro do carrinho do usuário autenticado (`200 OK`). |
| `POST` | `/api/orders` | JWT (Cognito) | `pedalhub-create-order` | Valida e sanitiza o pedido, gera `orderId` e envia a mensagem para a fila `pedalhub-order-queue` (`202 Accepted` / `400 Bad Request`). |
| `GET` | `/api/orders` | JWT (Cognito) | `pedalhub-get-orders` | Consulta até 50 pedidos do usuário via GSI `userId-createdAt-index`, do mais recente ao mais antigo (`200 OK`). |

> **Observação sobre o checkout assíncrono:** `POST /api/orders` responde imediatamente com **`202 Accepted`** assim que o pedido é aceito na fila SQS, sem prender o cliente aguardando a gravação final. Em paralelo, a função `pedalhub-process-order` consome a fila em lotes (`batchSize: 10`) e grava o pedido em `PedalHub-Orders`.

---

### 4.2. Decisões de Segurança e Resiliência

#### Infraestrutura, Rede e Menor Privilégio (IAM)
- **Bucket S3 100% privado com OAC:** o front-end não utiliza *Static Website Hosting* público. O bucket aplica `BlockPublicAccess.BLOCK_ALL`, `enforceSSL: true` e criptografia gerenciada (`S3_MANAGED`), permitindo leitura exclusivamente pela distribuição CloudFront via **Origin Access Control (OAC)**.
- **Princípio do Menor Privilégio no IAM:** cada função Lambda recebe somente a permissão estrita para o recurso que manipula:
  - `pedalhub-get-products`: apenas leitura em `PedalHub-Products`.
  - `pedalhub-cart`: leitura/escrita apenas em `PedalHub-Carts`.
  - `pedalhub-create-order`: apenas envio de mensagens (`SendMessage`) para `pedalhub-order-queue`.
  - `pedalhub-process-order`: apenas escrita em `PedalHub-Orders` (sem acesso ao carrinho).
  - `pedalhub-get-orders`: apenas leitura em `PedalHub-Orders` (incluindo o GSI).
- **Padronização de Compute e FinOps:** todas as 5 Lambdas compartilham a mesma configuração base (`Node.js 22.x`, arquitetura `ARM_64` Graviton, `512 MB` de memória e timeout de `10s`), equilibrando tempo de *cold start*, custo reduzido e governança.

#### Autenticação, Isolamento de Dados e Defesa em Profundidade
- **OAuth 2.0 + PKCE no front-end:** o login é delegado ao **Managed Login** do Amazon Cognito sem armazenar *client secret* no navegador (`generateSecret: false`).
- **Proteção contra IDOR:** as rotas privadas exigem token JWT validado pelo `HttpUserPoolAuthorizer` no API Gateway. O identificador do dono do recurso (`userId`) é extraído exclusivamente de `requestContext.authorizer.jwt.claims.sub`, impedindo que um usuário acesse ou altere o carrinho ou os pedidos de terceiros.
- **Cabeçalhos e ocultação de detalhes internos:** todas as rotas autenticadas respondem com `Cache-Control: no-store`. Falhas de configuração ou exceções internas são registradas apenas no CloudWatch (`console.error`), retornando mensagens genéricas ao cliente sem expor nomes de tabelas ou variáveis de ambiente.

#### Validação de Entrada, Sanitização e Front-end
- **Prevenção de *Mass Assignment* e *Poison Pills*:** tanto no carrinho (`cart.ts`) quanto no pedido (`create-order.ts` e `process-order.ts`), os payloads recebidos não são gravados crus. Os handlers reconstroem os objetos apenas com os campos permitidos, validam tipos numéricos (`Number.isFinite`, `Number.isInteger`) e aplicam limites de tamanho de strings e quantidade de itens.
- **Separação correta de erros `400` vs. `500`:** o `JSON.parse` e as checagens de formato ficam isolados para que requisições malformadas devolvam `400 Bad Request` em vez de derrubar a função com `500 Internal Server Error`.
- **Proteção contra XSS e *Race Conditions* no front-end:** o módulo `src/dom.ts` centraliza a função `escapeHtml` aplicada em todos os dados dinâmicos renderizados no DOM. Em `src/main.ts`, o controle sequencial (`isSyncingCart` / `hasPendingCartSync`) evita que cliques rápidos disparem requisições fora de ordem e sobrescrevam o estado mais recente do carrinho.

#### Resiliência Assíncrona e Idempotência
- **Processamento tolerante a falhas no SQS:** a `OrderQueue` opera com `visibilityTimeout` de `60s` (6x o timeout da Lambda consumidora), `maxReceiveCount: 3` e `reportBatchItemFailures: true`, garantindo que uma única mensagem com erro em um lote não force o reprocessamento das mensagens válidas.
- **Escrita idempotente no DynamoDB:** como filas **SQS Standard** garantem entrega *at-least-once*, a `pedalhub-process-order` utiliza `ConditionExpression: 'attribute_not_exists(orderId)'` no `PutCommand`. Se uma entrega duplicada ocorrer, a exceção `ConditionalCheckFailedException` é capturada e descartada com segurança, sem sobrescrever o pedido e sem gerar falso alarme na DLQ.
- **Observabilidade ativa:** qualquer mensagem que falhe após as 3 tentativas é encaminhada para a `pedalhub-order-dlq` (retenção de 14 dias), acionando o alarme `pedalhub-order-dlq-not-empty` no CloudWatch e disparando notificação automática via **Amazon SNS**.
