import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import * as cdk from 'aws-cdk-lib/core';
import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpUserPoolAuthorizer } from 'aws-cdk-lib/aws-apigatewayv2-authorizers';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as budgets from 'aws-cdk-lib/aws-budgets';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as cwActions from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as lambdaEventSources from 'aws-cdk-lib/aws-lambda-event-sources';
import { NodejsFunction, type NodejsFunctionProps } from 'aws-cdk-lib/aws-lambda-nodejs';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as snsSubscriptions from 'aws-cdk-lib/aws-sns-subscriptions';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import { Construct } from 'constructs';
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment';
import * as cr from 'aws-cdk-lib/custom-resources';
import * as iam from 'aws-cdk-lib/aws-iam';


const ORDERS_USER_INDEX_NAME = 'userId-createdAt-index';
const EMBEDDING_MODEL_ID = 'cohere.embed-multilingual-v3';
const BEDROCK_CHAT_MODEL_ID = 'google.gemma-3-27b-it';


export class BackendStack extends cdk.Stack {
  public readonly httpApi: apigwv2.HttpApi;

  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const commonLambdaProps: Pick<
      NodejsFunctionProps,
      'handler' | 'runtime' | 'architecture' | 'memorySize' | 'timeout'
    > = {
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 512,
      timeout: cdk.Duration.seconds(10),
    };

    const createLogGroup = (logGroupId: string) =>
      new logs.LogGroup(this, logGroupId, {
        retention: logs.RetentionDays.TWO_WEEKS,
        removalPolicy: cdk.RemovalPolicy.DESTROY,
      });

    // 1. API Gateway (HTTP API)
    this.httpApi = new apigwv2.HttpApi(this, 'PedalHubHttpApi', {
      apiName: 'pedalhub-http-api',
      description: 'HTTP API Serverless do e-commerce PedalHub',
      corsPreflight: {
        allowOrigins: ['http://localhost:5173', 'http://localhost:4173'],
        allowMethods: [
          apigwv2.CorsHttpMethod.GET,
          apigwv2.CorsHttpMethod.POST,
          apigwv2.CorsHttpMethod.PUT,
          apigwv2.CorsHttpMethod.DELETE,
          apigwv2.CorsHttpMethod.OPTIONS,
        ],
        allowHeaders: ['Content-Type', 'Authorization'],
        maxAge: cdk.Duration.days(1),
      },
    });

    // 2. Bucket S3 privado para o front-end
    const frontendBucket = new s3.Bucket(this, 'FrontendBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    const apiDomain = cdk.Fn.select(2, cdk.Fn.split('/', this.httpApi.apiEndpoint));

    const apiOrigin = new origins.HttpOrigin(apiDomain, {
      protocolPolicy: cloudfront.OriginProtocolPolicy.HTTPS_ONLY,
    });

    // Cache curto para o catálogo público GET /api/products
    const productsCachePolicy = new cloudfront.CachePolicy(
      this,
      'ProductsCachePolicy',
      {
        cachePolicyName: 'pedalhub-products-cache-policy',
        comment: 'Cache curto (60s) para o catálogo público GET /api/products',
        minTtl: cdk.Duration.seconds(0),
        defaultTtl: cdk.Duration.seconds(60),
        maxTtl: cdk.Duration.minutes(5),
        headerBehavior: cloudfront.CacheHeaderBehavior.none(),
        cookieBehavior: cloudfront.CacheCookieBehavior.none(),
        queryStringBehavior: cloudfront.CacheQueryStringBehavior.none(),
        enableAcceptEncodingGzip: true,
        enableAcceptEncodingBrotli: true,
      }
    );

    // 3. CloudFront com OAC para o S3, cache curto em /api/products e proxy sem cache em /api/*
    const distribution = new cloudfront.Distribution(
      this,
      'PedalHubDistribution',
      {
        comment: 'CDN PedalHub (S3 OAC + Proxy HTTP API)',
        defaultRootObject: 'index.html',
        priceClass: cloudfront.PriceClass.PRICE_CLASS_100,
        defaultBehavior: {
          origin: origins.S3BucketOrigin.withOriginAccessControl(frontendBucket),
          viewerProtocolPolicy:
            cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
          responseHeadersPolicy:
            cloudfront.ResponseHeadersPolicy.SECURITY_HEADERS,
          compress: true,
        },
        additionalBehaviors: {
          '/api/products': {
            origin: apiOrigin,
            allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD_OPTIONS,
            viewerProtocolPolicy:
              cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
            cachePolicy: productsCachePolicy,
            compress: true,
          },
          '/api/*': {
            origin: apiOrigin,
            allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
            viewerProtocolPolicy:
              cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
            cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
            originRequestPolicy:
              cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
          },
        },
      }
    );

    // 4. Amazon Cognito (User Pool + Managed Login + App Client SPA com PKCE)
    const userPool = new cognito.UserPool(this, 'PedalHubUserPool', {
      userPoolName: 'pedalhub-users',
      selfSignUpEnabled: true,
      signInAliases: { email: true },
      autoVerify: { email: true },
      standardAttributes: {
        email: { required: true, mutable: true },
        fullname: { required: false, mutable: true },
      },
      passwordPolicy: {
        minLength: 8,
        requireLowercase: true,
        requireDigits: true,
        requireUppercase: false,
        requireSymbols: false,
      },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const userPoolDomain = userPool.addDomain('PedalHubCognitoDomain', {
      cognitoDomain: {
        domainPrefix: `pedalhub-${this.account}`,
      },
      managedLoginVersion: cognito.ManagedLoginVersion.NEWER_MANAGED_LOGIN,
    });

    const appUrls = [
      'http://localhost:5173',
      'http://localhost:5173/',
      'http://localhost:4173',
      'http://localhost:4173/',
      `https://${distribution.distributionDomainName}`,
      `https://${distribution.distributionDomainName}/`,
    ];

    const userPoolClient = userPool.addClient('PedalHubWebClient', {
      userPoolClientName: 'pedalhub-web-client',
      generateSecret: false,
      preventUserExistenceErrors: true,
      authFlows: {
        userSrp: true,
      },
      oAuth: {
        flows: {
          authorizationCodeGrant: true,
        },
        scopes: [
          cognito.OAuthScope.OPENID,
          cognito.OAuthScope.EMAIL,
          cognito.OAuthScope.PROFILE,
        ],
        callbackUrls: appUrls,
        logoutUrls: appUrls,
      },
    });

    const cognitoAuthorizer = new HttpUserPoolAuthorizer(
      'PedalHubCognitoAuthorizer',
      userPool,
      {
        userPoolClients: [userPoolClient],
      }
    );

    // 5. Catálogo de produtos (DynamoDB + Lambda pública)
    const productsTable = new dynamodb.Table(this, 'ProductsTable', {
      tableName: 'PedalHub-Products',
      partitionKey: {
        name: 'id',
        type: dynamodb.AttributeType.NUMBER,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const getProductsFn = new NodejsFunction(this, 'GetProductsFn', {
      ...commonLambdaProps,
      functionName: 'pedalhub-get-products',
      entry: path.join(__dirname, '../lambda/get-products.ts'),
      logGroup: createLogGroup('GetProductsLogGroup'),
      environment: {
        PRODUCTS_TABLE_NAME: productsTable.tableName,
      },
    });

    productsTable.grantReadData(getProductsFn);

    this.httpApi.addRoutes({
      path: '/api/products',
      methods: [apigwv2.HttpMethod.GET],
      integration: new HttpLambdaIntegration(
        'GetProductsIntegration',
        getProductsFn
      ),
    });

    // Busca semântica de produtos (índice vetorial em memória + Bedrock Embeddings + DynamoDB)
    const embeddingsJsonPath = path.join(__dirname, '../data/product-embeddings.json');

    const searchFn = new NodejsFunction(this, 'SearchFn', {
      ...commonLambdaProps,
      functionName: 'pedalhub-search',
      entry: path.join(__dirname, '../lambda/search.ts'),
      logGroup: createLogGroup('SearchLogGroup'),
      bundling: {
        commandHooks: {
          beforeBundling: () => [],
          beforeInstall: () => [],
          afterBundling: (_inputDir: string, outputDir: string) => [
            `node -e "const fs=require('fs');fs.copyFileSync(process.argv[1],process.argv[2]);" ${JSON.stringify(embeddingsJsonPath)} ${JSON.stringify(path.join(outputDir, 'product-embeddings.json'))}`,
          ],
        },
      },
      environment: {
        PRODUCTS_TABLE_NAME: productsTable.tableName,
        EMBEDDING_MODEL_ID,
      },
    });

    productsTable.grantReadData(searchFn);
    searchFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['bedrock:InvokeModel'],
        resources: [
          `arn:aws:bedrock:${this.region}::foundation-model/${EMBEDDING_MODEL_ID}`,
        ],
      })
    );

    const searchRoutes = this.httpApi.addRoutes({
      path: '/api/search',
      methods: [apigwv2.HttpMethod.GET],
      integration: new HttpLambdaIntegration('SearchIntegration', searchFn),
    });

    // Assistente RAG de produtos (busca híbrida + catálogo ao vivo + Bedrock Converse)
    const enrichedProductsJsonPath = path.join(
      __dirname,
      '../../public/data/products-enriched.json'
    );

    const chatFn = new NodejsFunction(this, 'ChatFn', {
      ...commonLambdaProps,
      timeout: cdk.Duration.seconds(20),
      functionName: 'pedalhub-chat',
      entry: path.join(__dirname, '../lambda/chat.ts'),
      logGroup: createLogGroup('ChatLogGroup'),
      bundling: {
        commandHooks: {
          beforeBundling: () => [],
          beforeInstall: () => [],
          afterBundling: (_inputDir: string, outputDir: string) => [
            `node -e "const fs=require('fs');fs.copyFileSync(process.argv[1],process.argv[2]);" ${JSON.stringify(embeddingsJsonPath)} ${JSON.stringify(path.join(outputDir, 'product-embeddings.json'))}`,
            `node -e "const fs=require('fs');fs.copyFileSync(process.argv[1],process.argv[2]);" ${JSON.stringify(enrichedProductsJsonPath)} ${JSON.stringify(path.join(outputDir, 'products-enriched.json'))}`,
          ],
        },
      },
      environment: {
        PRODUCTS_TABLE_NAME: productsTable.tableName,
        EMBEDDING_MODEL_ID,
        BEDROCK_CHAT_MODEL_ID,
      },
    });

    productsTable.grantReadData(chatFn);
    chatFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['bedrock:InvokeModel'],
        resources: [
          `arn:aws:bedrock:${this.region}::foundation-model/${EMBEDDING_MODEL_ID}`,
          `arn:aws:bedrock:${this.region}::foundation-model/${BEDROCK_CHAT_MODEL_ID}`,
        ],
      })
    );

    const chatRoutes = this.httpApi.addRoutes({
      path: '/api/chat',
      methods: [apigwv2.HttpMethod.POST],
      integration: new HttpLambdaIntegration('ChatIntegration', chatFn),
    });

    // 6. Carrinho isolado por usuário (DynamoDB + Lambda protegida por JWT)
    const cartsTable = new dynamodb.Table(this, 'CartsTable', {
      tableName: 'PedalHub-Carts',
      partitionKey: {
        name: 'userId',
        type: dynamodb.AttributeType.STRING,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const cartFn = new NodejsFunction(this, 'CartFn', {
      ...commonLambdaProps,
      functionName: 'pedalhub-cart',
      entry: path.join(__dirname, '../lambda/cart.ts'),
      logGroup: createLogGroup('CartLogGroup'),
      environment: {
        CARTS_TABLE_NAME: cartsTable.tableName,
      },
    });

    cartsTable.grantReadWriteData(cartFn);

    this.httpApi.addRoutes({
      path: '/api/cart',
      methods: [
        apigwv2.HttpMethod.GET,
        apigwv2.HttpMethod.PUT,
        apigwv2.HttpMethod.DELETE,
      ],
      integration: new HttpLambdaIntegration('CartIntegration', cartFn),
      authorizer: cognitoAuthorizer,
    });

    // 7. Processamento assíncrono e histórico de pedidos (SQS + DLQ + DynamoDB)
    const orderDlq = new sqs.Queue(this, 'OrderDLQ', {
      queueName: 'pedalhub-order-dlq',
      retentionPeriod: cdk.Duration.days(14),
      enforceSSL: true,
    });

    // visibilityTimeout >= 6x timeout da ProcessOrderFn
    const orderQueue = new sqs.Queue(this, 'OrderQueue', {
      queueName: 'pedalhub-order-queue',
      visibilityTimeout: cdk.Duration.seconds(60),
      enforceSSL: true,
      deadLetterQueue: {
        queue: orderDlq,
        maxReceiveCount: 3,
      },
    });

    const ordersTable = new dynamodb.Table(this, 'OrdersTable', {
      tableName: 'PedalHub-Orders',
      partitionKey: {
        name: 'orderId',
        type: dynamodb.AttributeType.STRING,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    ordersTable.addGlobalSecondaryIndex({
      indexName: ORDERS_USER_INDEX_NAME,
      partitionKey: {
        name: 'userId',
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: 'createdAt',
        type: dynamodb.AttributeType.STRING,
      },
    });

    const createOrderFn = new NodejsFunction(this, 'CreateOrderFn', {
      ...commonLambdaProps,
      functionName: 'pedalhub-create-order',
      entry: path.join(__dirname, '../lambda/create-order.ts'),
      logGroup: createLogGroup('CreateOrderLogGroup'),
      environment: {
        ORDER_QUEUE_URL: orderQueue.queueUrl,
        PRODUCTS_TABLE_NAME: productsTable.tableName,
      },
    });

    productsTable.grantReadData(createOrderFn);
    orderQueue.grantSendMessages(createOrderFn);

    this.httpApi.addRoutes({
      path: '/api/orders',
      methods: [apigwv2.HttpMethod.POST],
      integration: new HttpLambdaIntegration(
        'CreateOrderIntegration',
        createOrderFn
      ),
      authorizer: cognitoAuthorizer,
    });

    const processOrderFn = new NodejsFunction(this, 'ProcessOrderFn', {
      ...commonLambdaProps,
      functionName: 'pedalhub-process-order',
      entry: path.join(__dirname, '../lambda/process-order.ts'),
      logGroup: createLogGroup('ProcessOrderLogGroup'),
      environment: {
        ORDERS_TABLE_NAME: ordersTable.tableName,
        PRODUCTS_TABLE_NAME: productsTable.tableName,
      },
    });

    // Menor privilégio: escrita em Orders e apenas UpdateItem em Products (decremento de estoque)
    ordersTable.grantWriteData(processOrderFn);
    productsTable.grant(processOrderFn, 'dynamodb:UpdateItem');

    processOrderFn.addEventSource(
      new lambdaEventSources.SqsEventSource(orderQueue, {
        batchSize: 10,
        reportBatchItemFailures: true,
      })
    );

    const getOrdersFn = new NodejsFunction(this, 'GetOrdersFunction', {
      ...commonLambdaProps,
      functionName: 'pedalhub-get-orders',
      entry: path.join(__dirname, '../lambda/get-orders.ts'),
      logGroup: createLogGroup('GetOrdersLogGroup'),
      environment: {
        ORDERS_TABLE_NAME: ordersTable.tableName,
        ORDERS_USER_INDEX_NAME,
      },
    });

    ordersTable.grantReadData(getOrdersFn);

    this.httpApi.addRoutes({
      path: '/api/orders',
      methods: [apigwv2.HttpMethod.GET],
      integration: new HttpLambdaIntegration(
        'GetOrdersIntegration',
        getOrdersFn
      ),
      authorizer: cognitoAuthorizer,
    });

    // 8. Proteção contra rajadas / abuso (throttling no stage $default)
    const defaultStage = this.httpApi.defaultStage?.node.defaultChild as
      | apigwv2.CfnStage
      | undefined;

    if (defaultStage) {
      defaultStage.defaultRouteSettings = {
        throttlingRateLimit: 20,
        throttlingBurstLimit: 40,
      };
      defaultStage.routeSettings = {
        'POST /api/orders': {
          ThrottlingRateLimit: 5,
          ThrottlingBurstLimit: 10,
        },
        'GET /api/search': {
          ThrottlingRateLimit: 5,
          ThrottlingBurstLimit: 10,
        },
        'POST /api/chat': {
          ThrottlingRateLimit: 2,
          ThrottlingBurstLimit: 5,
        },
      };

      for (const route of [...searchRoutes, ...chatRoutes]) {
        const cfnRoute = route.node.defaultChild;
        if (cfnRoute instanceof cdk.CfnResource) {
          defaultStage.addResourceDependency(cfnRoute);
        }
      }
    }

    // 9. Observabilidade e FinOps (SNS + CloudWatch Alarm na DLQ + AWS Budget)
    const alertsTopic = new sns.Topic(this, 'AlertsTopic', {
      topicName: 'pedalhub-alerts-topic',
      displayName: 'PedalHub Alerts',
      enforceSSL: true,
    });

    const alertEmail = process.env.ALERT_EMAIL?.trim();
    if (alertEmail) {
      alertsTopic.addSubscription(new snsSubscriptions.EmailSubscription(alertEmail));
    }

    const dlqAlarm = new cloudwatch.Alarm(this, 'OrderDlqAlarm', {
      alarmName: 'pedalhub-order-dlq-not-empty',
      alarmDescription:
        'Alerta disparado quando um ou mais pedidos falham após max retries e entram na OrderDLQ.',
      metric: orderDlq.metricApproximateNumberOfMessagesVisible({
        period: cdk.Duration.minutes(1),
        statistic: 'Maximum',
      }),
      threshold: 1,
      evaluationPeriods: 1,
      comparisonOperator:
        cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });

    dlqAlarm.addAlarmAction(new cwActions.SnsAction(alertsTopic));

    new budgets.CfnBudget(this, 'MonthlyCostBudget', {
      budget: {
        budgetName: 'pedalhub-monthly-cost-budget',
        budgetType: 'COST',
        timeUnit: 'MONTHLY',
        budgetLimit: {
          amount: 5,
          unit: 'USD',
        },
      },
      notificationsWithSubscribers: alertEmail
        ? [
          {
            notification: {
              notificationType: 'ACTUAL',
              comparisonOperator: 'GREATER_THAN',
              threshold: 80,
              thresholdType: 'PERCENTAGE',
            },
            subscribers: [
              {
                subscriptionType: 'EMAIL',
                address: alertEmail,
              },
            ],
          },
          {
            notification: {
              notificationType: 'ACTUAL',
              comparisonOperator: 'GREATER_THAN',
              threshold: 100,
              thresholdType: 'PERCENTAGE',
            },
            subscribers: [
              {
                subscriptionType: 'EMAIL',
                address: alertEmail,
              },
            ],
          },
          {
            notification: {
              notificationType: 'FORECASTED',
              comparisonOperator: 'GREATER_THAN',
              threshold: 100,
              thresholdType: 'PERCENTAGE',
            },
            subscribers: [
              {
                subscriptionType: 'EMAIL',
                address: alertEmail,
              },
            ],
          },
        ]
        : undefined,
    });

    const productsJsonPath = path.join(__dirname, '../../public/data/products.json');

    const catalogHash = crypto.createHash('sha256')
      .update(fs.readFileSync(productsJsonPath))
      .digest('hex');

    // Função Lambda para seedar os produtos no DynamoDB
    const seedProductsFn = new NodejsFunction(this, 'SeedProductsFn', {
      ...commonLambdaProps,
      timeout: cdk.Duration.seconds(30),
      functionName: 'pedalhub-seed-products',
      entry: path.join(__dirname, '../lambda/seed-products-handler.ts'),
      logGroup: createLogGroup('SeedProductsLogGroup'),
      bundling: {
        commandHooks: {
          beforeBundling: () => [],
          beforeInstall: () => [],
          afterBundling: (_inputDir: string, outputDir: string) => [
            `node -e "const fs=require('fs');fs.copyFileSync(process.argv[1],process.argv[2]);" ${JSON.stringify(productsJsonPath)} ${JSON.stringify(path.join(outputDir, 'products.json'))}`,
          ],
        },
      },
      environment: {
        PRODUCTS_TABLE_NAME: productsTable.tableName,
      },
    });

    // Menor privilégio: apenas UpdateItem (if_not_exists preserva o estoque existente)
    productsTable.grant(seedProductsFn, 'dynamodb:UpdateItem');

    const seedProductsProvider = new cr.Provider(this, 'SeedProductsProvider', {
      onEventHandler: seedProductsFn,
      logGroup: createLogGroup('SeedProductsProviderLogGroup'),
    });

    const seedProductsResource = new cdk.CustomResource(this, 'SeedProductsResource', {
      serviceToken: seedProductsProvider.serviceToken,
      properties: {
        CatalogHash: catalogHash,
        TableName: productsTable.tableName,
      },
    });

    const frontendDeployment = new s3deploy.BucketDeployment(this, 'FrontendDeployment', {
      sources: [s3deploy.Source.asset(path.join(__dirname, '../../dist'))],
      memoryLimit: 512,
      destinationBucket: frontendBucket,
      distribution,
      distributionPaths: ['/*'],
      logGroup: createLogGroup('FrontendDeploymentLogGroup'),
    });

    // Garante que a invalidação /* (incluindo /api/products) rode após o seed
    frontendDeployment.node.addDependency(seedProductsResource);


    // 10. Outputs
    new cdk.CfnOutput(this, 'ApiBaseUrl', {
      value: this.httpApi.apiEndpoint,
      description: 'URL base da API HTTP do e-commerce PedalHub',
    });

    new cdk.CfnOutput(this, 'ProductsTableName', {
      value: productsTable.tableName,
      description: 'Nome da tabela DynamoDB de produtos',
    });

    new cdk.CfnOutput(this, 'CartsTableName', {
      value: cartsTable.tableName,
      description: 'Nome da tabela DynamoDB de carrinhos',
    });

    new cdk.CfnOutput(this, 'OrdersTableName', {
      value: ordersTable.tableName,
      description: 'Nome da tabela DynamoDB de pedidos',
    });

    new cdk.CfnOutput(this, 'FrontendBucketName', {
      value: frontendBucket.bucketName,
      description: 'Nome do bucket S3 privado do front-end',
    });

    new cdk.CfnOutput(this, 'CloudFrontUrl', {
      value: `https://${distribution.distributionDomainName}`,
      description: 'URL principal do PedalHub via CloudFront',
    });

    new cdk.CfnOutput(this, 'DistributionId', {
      value: distribution.distributionId,
      description: 'ID da distribuição CloudFront (para invalidação de cache)',
    });

    new cdk.CfnOutput(this, 'OrderQueueUrl', {
      value: orderQueue.queueUrl,
      description: 'URL da fila SQS principal de pedidos',
    });

    new cdk.CfnOutput(this, 'OrderDlqUrl', {
      value: orderDlq.queueUrl,
      description: 'URL da Dead Letter Queue (DLQ) de pedidos',
    });

    new cdk.CfnOutput(this, 'AlertsTopicArn', {
      value: alertsTopic.topicArn,
      description: 'ARN do tópico SNS para alertas da DLQ',
    });

    new cdk.CfnOutput(this, 'CognitoUserPoolId', {
      value: userPool.userPoolId,
      description: 'ID do User Pool do Cognito',
    });

    new cdk.CfnOutput(this, 'CognitoClientId', {
      value: userPoolClient.userPoolClientId,
      description: 'Client ID público do front-end PedalHub',
    });

    new cdk.CfnOutput(this, 'CognitoDomainUrl', {
      value: `https://${userPoolDomain.domainName}.auth.${this.region}.amazoncognito.com`,
      description: 'URL base do Managed Login do Cognito',
    });
  }
}