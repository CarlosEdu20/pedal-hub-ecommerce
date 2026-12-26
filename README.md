# PedalHub: Um e-commerce Headless Serverless na AWS

## 🌐 Acesse este projeto:

- 🔗 **URL da loja:** https://d248kl1fcf06mh.cloudfront.net/
- 📄 **Página da documentação técnica:** https://d248kl1fcf06mh.cloudfront.net/como-fiz.html

Este projeto está hospedado na AWS e utiliza-se o **Amazon S3 e Amazon CloudFront** para disponibilizar a aplicação via HTTPS. A parte do back-end utiliza uma arquitetura **Serverless orientada a eventos**, com recursos provisionados por código através do AWS CDK.

---

## Objetivo deste projeto

O **PedalHub** é uma plataforma de e-commerce voltada para o segmento de ciclismo e mobilidade urbana. Foi pensada e desenvolvida utilizando os conceitos principais de **Headless Commerce** e serviços **Serverless** na AWS.

O objetivo aqui foi montar uma loja completa na nuvem utilizando a AWS, separando o que o cliente vê da parte que cuida de login, pedidos e dados. Para isso, adotei as seguintes soluções:

- **Hospedagem e distribuição:** O front-end foi armazenado em um bucket S3 privado e só pode ser acessado pelo CloudFront através do Origin Access Control (OAC). O CloudFront também encaminha as requisições da API (`/api/*`) para o Amazon API Gateway.

- **Autenticação:** O login e o cadastro são gerenciados pelo Amazon Cognito, utilizando OAuth 2.0 Authorization Code com PKCE e validação de tokens JWT pelo API Gateway.

- **Processamento de pedidos:** As solicitações de pedidos são recebidas pela API e enviadas para uma fila no Amazon SQS. A partir daí, uma função Lambda realiza o processamento em segundo plano, com mecanismos de proteção para evitar registros duplicados e tratar falhas por meio de uma Dead-Letter Queue (DLQ).

- **Monitoramento:** O Amazon CloudWatch acompanha os logs e as falhas de processamento, enquanto o Amazon SNS envia notificações de falhas por e-mail.

- **Infraestrutura como Código (IaC):** Os recursos da AWS são definidos e provisionados utilizando AWS CDK com TypeScript, permitindo reproduzir o ambiente por código e automatizar o deploy do front-end no S3 com invalidação de cache no CloudFront.

- **SEO, GEO e geração estática (SSG):** Na hora do processo de build da aplicação, o catálogo é pré-renderizado na página inicial e são geradas páginas estáticas individuais por produto, acompanhadas de dados estruturados em JSON-LD validos pelo Schema.org e arquivos de descoberta (`robots.txt`, `sitemap.xml` e `llms.txt`), assim otimizando a indexação por buscadores e motores generativos sem depender de uma renderização em servidor (SSR).

---

## Tecnologias que são utilizadas:

### Front-end:

- **TypeScript**: A linguagem utilizada no desenvolvimento da aplicação.
- **Vite**: Uma ferramenta de build e desenvolvimento, com suporte a múltiplas páginas.
- **Bootstrap 5**: Um framework de componentes de interface, complementados por CSS customizado.
- **OAuth 2.0 + PKCE**: Uma integração com o sistema de autenticação do Amazon Cognito.

### Back-end e infraestrutura AWS

- **AWS CDK (TypeScript)**: Um kit de desenvolvimento que faz o provisionamento e gerenciamento da infraestrutura.
- **Amazon S3 + Amazon CloudFront (OAC)**: São serviços que fazem o uso de hospedagem privada, distribuição de conteúdo e encaminhamento das requisições da API.
- **Amazon API Gateway (HTTP API)**: Um serviço de gerenciamento das rotas da API e validação de tokens JWT.
- **AWS Lambda (Node.js 22.x / ARM64 Graviton)**: Um serviço de execução das funções responsáveis pelas operações do back-end.
- **Amazon Cognito**: Um serviço de gerenciamento de usuários, Managed Login e autenticação.
- **Amazon DynamoDB (On-Demand)**: Um serviço de banco de dados que armazena os produtos, carrinhos e pedidos.
- **Amazon SQS (Standard + DLQ)**: Um serviço de processamento assíncrono e tratamento de falhas na fila de pedidos.
- **Amazon CloudWatch + Amazon SNS**: São serviços que fazem o monitoramento, logs, alarmes e notificações.

### Integração contínua (CI)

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

Para verificar se as ferramentas estão instaladas, execute:

```bash
node --version
npm --version
aws --version
```
---

## Índice

- [Etapa 1: Arquitetura e estrutura do projeto](#etapa-1-arquitetura-e-estrutura-do-projeto)
  - [1.1. Diagrama da arquitetura](#11-diagrama-da-arquitetura)
  - [1.2. Separação de fluxos (Estático, Síncrono, Assíncrono e Observabilidade)](#12-separação-de-fluxos-estático-síncrono-assíncrono-e-observabilidade)
  - [1.3. Estrutura de pastas](#13-estrutura-de-pastas)
- [Etapa 2: Execução local do Front-end](#etapa-2-execução-local-do-front-end)
  - [2.1. Clonando o repositório e instalando dependências](#21-clonando-o-repositório-e-instalando-dependências-necessárias)
  - [2.2. Configurando as variáveis de ambiente](#22-configurando-as-variáveis-de-ambiente)
  - [2.3. Rodando em modo desenvolvimento e validação de build](#23-rodando-em-modo-desenvolvimento-e-validação-de-build)
- [Etapa 3: Provisionamento e Deploy na AWS](#etapa-3-provisionamento-e-deploy-na-aws)
  - [3.1. Deploy do Back-end com AWS CDK](#31-deploy-do-back-end-com-aws-cdk)
  - [3.2. Deploy do Front-end no S3 e atualização do cache do CloudFront](#32-deploy-do-front-end-no-s3-e-atualização-do-cache-do-cloudfront)
- [Etapa 4: Segurança, engenharia e contratos da API](#etapa-4-segurança-engenharia-e-contratos-da-api)
  - [4.1. Como a API funciona na prática](#41-como-a-api-funciona-na-prática)
  - [4.2. Decisões de arquitetura, segurança e resiliência](#42-decisões-de-arquitetura-segurança-e-resiliência)
- [Etapa 5: Estimativa de custos e FinOps](#etapa-5-estimativa-de-custos-e-finops)
  - [5.1. Cenário simulado](#51-cenário-simulado)
  - [5.2. Resumo de custos por serviço](#52-resumo-de-custos-por-serviço)
  - [5.3. Por que essa arquitetura custa tão pouco?](#53-por-que-essa-arquitetura-custa-tão-pouco)
  - [5.4. Evidências da estimativa](#54-evidências-da-estimativa)

---

## Etapa 1: Arquitetura e estrutura do projeto

Esta etapa aborda a visão geral dos componentes provisionados na AWS, assim como os fluxos se comunicam e como o código-fonte está organizado entre front-end e infraestrutura.

### 1.1. Diagrama da arquitetura

<img width="3948" height="1664" alt="Diagrama Loja PedalHub AWS drawio" src="https://github.com/user-attachments/assets/e616a321-dd5c-41ca-b331-56150ff00888" />


### 1.2. Separação de fluxos (Estático, Síncrono, Assíncrono e Observabilidade)

| Fluxo | Caminho na arquitetura | Responsabilidade de cada serviço |
| :--- | :--- | :--- |
| **Entrega estática (CDN)** | `Cliente` → `CloudFront` → `S3 (OAC)` | Entrega global da aplicação sobre HTTPS utilizando um cache otimizado (`CACHING_OPTIMIZED`) a partir de um bucket 100% privado. |
| **Autenticação (OAuth 2.0)** | `Cliente` ↔ `Amazon Cognito (Managed Login)` | Cadastro, login e logout via OAuth 2.0 + PKCE, retornando tokens JWT validados no API Gateway. |
| **Síncrono (Catálogo)** | `Cliente` → `CloudFront (/api/*)` → `HTTP API` → `pedalhub-get-products` → `DynamoDB (PedalHub-Products)` | Consulta pública e em tempo real do catálogo de produtos (`GET /api/products`) sem cache na borda (`CACHING_DISABLED`). |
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
│   ├── bin/                        # Ponto de entrada da aplicação AWS CDK
│   ├── lambda/
│   │   ├── get-products.ts         # GET /api/products (catálogo público)
│   │   ├── cart.ts                 # GET/PUT/DELETE /api/cart (protegida por JWT)
│   │   ├── create-order.ts         # POST /api/orders (enfileira no SQS)
│   │   ├── process-order.ts        # Consumer SQS idempotente -> DynamoDB
│   │   └── get-orders.ts           # GET /api/orders (consulta via GSI)
│   ├── lib/
│   │   └── backend-stack.ts        # Stack CDK completa (S3, CF, Cognito, API, Lambda, DDB, SQS, SNS)
│   ├── cdk.json                    # Configuração do AWS CDK
│   └── package.json                # Dependências do back-end e scripts CDK
├── public/
│   ├── architecture/               # Diagrama da arquitetura serverless na AWS
│   ├── data/                       # Dados estáticos e catálogo base (JSON)
│   ├── finops/                     # Estimativa oficial de custos da AWS (PDF)
│   ├── images/                     # Imagens de produtos e assets otimizados (WebP)
│   └── video/                      # Vídeo de demonstração do projeto
├── src/
│   ├── api.ts                      # Cliente HTTP para comunicação com a API
│   ├── auth.ts                     # Fluxo de autenticação OAuth 2.0 + PKCE (Cognito)
│   ├── dom.ts                      # Renderização de interface e sanitização (escapeHtml)
│   ├── main.ts                     # Orquestração da loja, filtros e sincronização do carrinho
│   ├── style.css                   # Estilização complementar ao Bootstrap 5
│   ├── types.ts                    # Interfaces e contratos TypeScript
│   └── vite-env.d.ts               # Tipagens de ambiente do Vite
├── .env.example                    # Modelo das variáveis de ambiente necessárias
├── .gitignore                      # Arquivos e diretórios ignorados pelo Git
├── como-fiz.html                   # Relatório técnico interativo do desenvolvimento
├── index.html                      # Página principal da loja
├── package.json                    # Dependências do front-end e scripts Vite
├── README.md                       # Documentação principal do repositório
└── tsconfig.json                   # Configuração do compilador TypeScript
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

Para gerar o bundle otimizado de produção na pasta `dist/`:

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

Toda a infraestrutura do **PedalHub** é definida e provisionada por código utilizando **AWS CDK (TypeScript)**, no arquivo `backend/lib/backend-stack.ts`.

Isso permite criar e atualizar os recursos necessários para executar a aplicação diretamente pelo terminal, sem precisar configurar cada serviço manualmente pelo console da AWS. Além disso, manter a infraestrutura em código facilita a reprodução do ambiente, gerenciamento das alterações e principalmente poupa tempo.

### 3.1. Deploy do back-end com AWS CDK

Antes de publicar o back-end, é necessário preparar o ambiente e verificar se a infraestrutura está pronta para ser provisionada.

**1. Instale as dependências necessárias**

Acesse a pasta `backend/` e instale os pacotes necessários para executar este projeto:

```bash
cd backend
npm install
```

**2. Prepare sua conta AWS para utilizar o CDK**

Se for a primeira vez utilizando o AWS CDK na sua conta e região, execute o comando de *bootstrap*:

```bash
npx cdk bootstrap
```

Esse processo cria os recursos auxiliares utilizados pelo CDK durante o provisionamento da infraestrutura.

**3. Valide o projeto e confira as alterações**

Antes de executar o deploy, valide a tipagem do TypeScript e utilize o comando `cdk diff` para visualizar quais recursos serão criados, modificados ou removidos na AWS:

```bash
npx tsc --noEmit
npx cdk diff
```

Essa verificação ajuda a identificar possíveis problemas antes de aplicar as alterações no ambiente.

**4. Execute o deploy**

Com as verificações concluídas, execute o deploy da infraestrutura:

```bash
ALERT_EMAIL="seu-email@exemplo.com" npx cdk deploy
```

A variável `ALERT_EMAIL` é opcional e permite informar um endereço de e-mail para receber notificações do Amazon SNS quando o alarme da fila de contingência (DLQ) for disparado.

Ao finalizar, o AWS CDK exibirá no terminal os **Outputs** da stack. E esses valores são informações geradas durante o provisionamento e serão utilizados nas próximas etapas, principalmente na configuração do front-end.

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

**Carga inicial do catálogo**

Em um ambiente recém-criado, a tabela `PedalHub-Products` começa vazia. Por isso, antes de testar a vitrine, é necessário inserir os produtos do catálogo.

Essa carga inicial pode ser feita por meio de um script de *seed* ou diretamente pelo console do DynamoDB. Os registros devem utilizar o campo `id` numérico como chave de partição, conforme definido na estrutura da tabela.

### 3.2. Deploy do front-end no S3 e atualização do cache do CloudFront

Depois de publicar o back-end, é necessário configurar o arquivo `.env` com os valores gerados pelo Cognito e preparar a versão de produção do front-end.

O processo consiste em gerar os arquivos estáticos da aplicação, enviá-los para o bucket S3 e atualizar o cache do CloudFront para disponibilizar a nova versão da loja.

**1. Gere os arquivos de produção**

Volte para a pasta raiz do projeto e execute a validação do TypeScript seguida da compilação:

```bash
cd ..
npx tsc --noEmit && npm run build
```

O comando `npm run build` gera uma versão otimizada da aplicação dentro da pasta `dist/`. E esses são os arquivos que serão publicados na AWS.

**2. Obtenha os dados da infraestrutura**

Para evitar a necessidade de copiar manualmente os nomes dos recursos, utilizamos a AWS CLI para consultar os Outputs da stack criada anteriormente.

Execute os comandos abaixo:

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

O primeiro comando recupera o nome do bucket S3, enquanto o segundo obtém o identificador da distribuição CloudFront. Os valores são armazenados em variáveis para facilitar os próximos comandos.

**3. Publique os arquivos e atualize o cache**

Com os dados da infraestrutura disponíveis, envie os arquivos gerados para o S3 e solicite a invalidação do cache do CloudFront:

```bash
aws s3 sync dist/ "s3://$BUCKET_NAME" --delete

aws cloudfront create-invalidation \
  --distribution-id "$DIST_ID" \
  --paths "/*"
```

Esses comandos vão executar duas operações importantes:

- **Sincronização do S3 (`--delete`):** envia os arquivos da pasta `dist/` para o bucket e remove arquivos antigos que não existem mais na versão atual. Isso evita o acúmulo de arquivos obsoletos, como bundles `.js` e `.css` gerados pelo Vite.

- **Invalidação do CloudFront (`/*`):** solicita que o cache da distribuição seja atualizado. Com isso, evita que os usuários continuem recebendo arquivos da versão anterior da aplicação após uma publicação.

Após a conclusão da invalidação e a propagação das alterações, a nova versão do PedalHub estará disponível pelo endereço HTTPS gerado pelo CloudFront.

---

## Etapa 4: Segurança, engenharia e contratos da API

Nesta etapa, explico como o front-end se comunica com o back-end por meio da **HTTP API**, além das decisões de arquitetura e segurança adotadas no desenvolvimento. O objetivo é garantir que os dados possuam um tratamento adequado, que cada usuário tenha acesso apenas às suas próprias informações e que a aplicação consiga lidar com possíveis falhas durante o processamento dos pedidos.

### 4.1. Como a API funciona na prática

Em produção, as requisições passam primeiro pelo **Amazon CloudFront**, utilizando HTTPS, por meio do endereço `https://d248kl1fcf06mh.cloudfront.net/api/...`.

Como as informações de carrinhos e pedidos podem mudar frequentemente, o cache é desativado para essas rotas (`CACHING_DISABLED`). Dessa forma, as requisições chegam à API sem utilizar respostas antigas armazenadas no CloudFront. O cabeçalho de autenticação (`Authorization`) também é encaminhado para que o API Gateway possa validar os tokens dos usuários.

A tabela abaixo apresenta as principais rotas disponíveis, suas permissões e as funções Lambda responsáveis pelo processamento.

| Método | Rota | Acesso | Função responsável | O que ela faz |
| :--- | :--- | :--- | :--- | :--- |
| **GET** | `/api/products` | Público | `pedalhub-get-products` | Consulta o catálogo na tabela `PedalHub-Products` e retorna os produtos ordenados pelo ID (`200 OK`). |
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

- **Produtos:** possui apenas permissão de leitura na tabela de produtos.
- **Carrinho:** possui permissões de leitura e escrita na tabela de carrinhos.
- **Criação de pedidos:** pode apenas enviar mensagens para a fila SQS.
- **Processamento de pedidos:** possui permissão para gravar informações na tabela de pedidos.
- **Histórico de pedidos:** pode consultar a tabela de pedidos e seu índice de busca.

As cinco funções Lambda seguem uma configuração padronizada: **Node.js 22.x**, arquitetura **ARM64 (Graviton)**, memória de **512 MB** e tempo máximo de execução de **10 segundos**.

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

Durante o comando `npm run build`, o script como o nome de `scripts/generate-geo.mjs` gera automaticamente:

- **HTML pré-renderizado:** Um catálogo inicial já embutido na home e páginas estáticas individuais para cada produto em `/produtos/<slug>.html`.
- **Dados estruturados e metadados:** Uma marcação **JSON-LD (Schema.org)** e tags **Open Graph / Twitter Cards** para leitura semântica e compartilhamento.
- **Arquivos de descoberta:** Os arquivos `robots.txt`, `sitemap.xml` e `llms.txt`  são servidos diretamente pela borda via S3 + CloudFront, com custo adicional zero em tempo de execução.

---

## Etapa 5: Estimativa de custos e FinOps

Para garantir a previsibilidade financeira desde o primeiro dia, toda a infraestrutura do **PedalHub** foi mapeada na **AWS Pricing Calculator** usando a região **Leste dos EUA (`us-east-1` — N. Virginia)**. A escolha por uma arquitetura 100% *serverless* elimina gastos com servidores ociosos, já que os serviços escolhidos para essa arquitetura são sob demanda.

### 5.1. Cenário simulado 

A estimativa foi calculada para uma loja em fase de tração inicial, considerando os seguintes volumes mensais:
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

São cinco decisões técnicas que explicam a eficiência financeira do projeto:

- **Computação sob demanda com Graviton (ARM64):** As 5 funções Lambda rodam em processadores ARM64 (mais econômicos que x86) e isso faz com que permaneçam integralmente cobertas pela camada gratuita da AWS para esse volume.

- **HTTP API em vez de REST API:** No API Gateway, o modelo HTTP oferece menor latência e custa cerca de 70% menos que uma REST API tradicional quando o tráfego cresce.

- **Banco e fila sem capacidade ociosa:** O DynamoDB em modo sob demanda e a fila SQS Standard evitam pagar por instâncias de banco de dados ou brokers ligados 24 horas por dia.

- **Autenticação e alertas dentro das faixas gratuitas:** Tanto os 5.000 usuários ativos no Cognito quanto os alertas de erro por e-mail via SNS ficam bem abaixo dos limites mensais sem cobrança.

- **GEO e catálogo pré-renderizado via SSG (custo zero de SSR):** A geração das páginas estáticas de produtos (`/produtos/<slug>.html`), JSON-LD e `llms.txt` acontece em tempo de build. Com isso, usuários, crawlers e LLMs são atendidos diretamente pela borda (S3 + CloudFront), sem precisar criar uma nova Lambda de renderização e mantendo as invalidações automáticas dentro da faixa gratuita do CloudFront (1.000 caminhos/mês).

### 5.4. Evidências da estimativa

- **Link interativo da simulação:** [Abrir estimativa na AWS Pricing Calculator](https://calculator.aws/#/estimate?id=d6000857633cb13779cb84028ed3f0adff371559)


