import * as sns from 'aws-cdk-lib/aws-sns';
import * as snsSubscriptions from 'aws-cdk-lib/aws-sns-subscriptions';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as cwActions from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as cdk from 'aws-cdk-lib/core';
import { Construct } from 'constructs';
import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import {NodejsFunction} from 'aws-cdk-lib/aws-lambda-nodejs';
import * as path from 'path';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import * as lambdaEventSources from 'aws-cdk-lib/aws-lambda-event-sources';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import { HttpUserPoolAuthorizer } from 'aws-cdk-lib/aws-apigatewayv2-authorizers';

export class BackendStack extends cdk.Stack {
  public readonly httpApi: apigwv2.HttpApi;

  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);


    // 1. API Gateway (HTTP API) 
    this.httpApi = new apigwv2.HttpApi(this, 'PedalHubHttpApi', {
      apiName: 'pedalhub-http-api',
      description: 'HTTP API Serverless do e-commerce PedalHub',
      corsPreflight: {
        allowOrigins: [
          'http://localhost:5173',
          'http://localhost:4173',
        ],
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

    // 2. Bucket S3 Privado para o front-end
    const frontendBucket = new s3.Bucket(this, 'FrontendBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    const apiDomain = cdk.Fn.select(
      2,
      cdk.Fn.split('/', this.httpApi.apiEndpoint)
    );

    const apiOrigin = new origins.HttpOrigin(apiDomain, {
      protocolPolicy: cloudfront.OriginProtocolPolicy.HTTPS_ONLY,
    });

    // 3. CloudFront com OAC para o S3 e proxy sem cache para /api/*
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
          compress: true,
        },
        additionalBehaviors: {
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

    // Domínio com Managed Login (mesmo padrão da tela do seu colega)
    const userPoolDomain = userPool.addDomain('PedalHubCognitoDomain', {
      cognitoDomain: {
        domainPrefix: `pedalhub-${this.account}`,
      },
      managedLoginVersion: cognito.ManagedLoginVersion.NEWER_MANAGED_LOGIN,
    });

    // App Client público (SPA + OAuth 2.0 Authorization Code + PKCE)
    const userPoolClient = userPool.addClient('PedalHubWebClient', {
      userPoolClientName: 'pedalhub-web-client',
      generateSecret: false,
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
        callbackUrls: [
          'http://localhost:5173',
          'http://localhost:5173/',
          'http://localhost:4173',
          'http://localhost:4173/',
          `https://${distribution.distributionDomainName}`,
          `https://${distribution.distributionDomainName}/`,
        ],
        logoutUrls: [
          'http://localhost:5173',
          'http://localhost:5173/',
          'http://localhost:4173',
          'http://localhost:4173/',
          `https://${distribution.distributionDomainName}`,
          `https://${distribution.distributionDomainName}/`,
        ],
      },
    });

    const cognitoAuthorizer = new HttpUserPoolAuthorizer(
      'PedalHubCognitoAuthorizer',
      userPool,
      {
        userPoolClients: [userPoolClient],
      }
    );

    // 4. DynamoDB para produtos
    const productsTable = new dynamodb.Table(this, 'ProductsTable', {
      tableName: 'PedalHub-Products',
      partitionKey: {
        name: 'id',
        type: dynamodb.AttributeType.NUMBER,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // 5. Lambda para buscar produtos
    const getProductsFn = new NodejsFunction(this, 'GetProductsFn', {
      functionName: 'pedalhub-get-products',
      entry: path.join(__dirname, '../lambda/get-products.ts'),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 512,
      timeout: cdk.Duration.seconds(10),
      environment: {
        PRODUCTS_TABLE_NAME: productsTable.tableName,
      },
    });
    this.httpApi.addRoutes({
  path: '/api/products',
  methods: [apigwv2.HttpMethod.GET],
  integration: new HttpLambdaIntegration(
    'GetProductsIntegration',
    getProductsFn
  ),
});

    // menor privilégio: apenas leitura na tabela de produtos
    productsTable.grantReadData(getProductsFn);

    

    const cartsTable = new dynamodb.Table(this, 'CartsTable', {
      tableName: 'PedalHub-Carts',
      partitionKey: {
        name: 'userId',
        type: dynamodb.AttributeType.STRING,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // Lambda — Cart (GET, PUT e DELETE /api/cart)
    const cartFn = new NodejsFunction(this, 'CartFn', {
      functionName: 'pedalhub-cart',
      entry: path.join(__dirname, '../lambda/cart.ts'),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 512,
      timeout: cdk.Duration.seconds(10),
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



    // SQS — Dead Letter Queue (DLQ) para pedidos com falha após 3 tentativas
    const orderDlq = new sqs.Queue(this, 'OrderDLQ', {
      queueName: 'pedalhub-order-dlq',
      retentionPeriod: cdk.Duration.days(14),
    });

    // SQS — Fila principal de pedidos (visibilityTimeout >= 6x timeout da ProcessOrder)
    const orderQueue = new sqs.Queue(this, 'OrderQueue', {
      queueName: 'pedalhub-order-queue',
      visibilityTimeout: cdk.Duration.seconds(60),
      deadLetterQueue: {
        queue: orderDlq,
        maxReceiveCount: 3,
      },
    });

    // Lambda — CreateOrder (valida payload e publica na OrderQueue)
    const createOrderFn = new NodejsFunction(this, 'CreateOrderFn', {
      functionName: 'pedalhub-create-order',
      entry: path.join(__dirname, '../lambda/create-order.ts'),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 512,
      timeout: cdk.Duration.seconds(10),
      environment: {
        ORDER_QUEUE_URL: orderQueue.queueUrl,
      },
    });

    // Menor privilégio: apenas permissão de envio para a OrderQueue
    orderQueue.grantSendMessages(createOrderFn);

    // Rota POST /api/orders no HTTP API Gateway
    this.httpApi.addRoutes({
      path: '/api/orders',
      methods: [apigwv2.HttpMethod.POST],
      integration: new HttpLambdaIntegration(
        'CreateOrderIntegration',
        createOrderFn
      ),
      authorizer: cognitoAuthorizer,
    });

    // DynamoDB — Tabela de Pedidos (On-Demand)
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
      indexName: 'userId-createdAt-index',
      partitionKey: {
        name: 'userId',
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: 'createdAt',
        type: dynamodb.AttributeType.STRING,
      },
    });



    // Lambda — ProcessOrder (consome a OrderQueue e grava na tabela Orders)
    const processOrderFn = new NodejsFunction(this, 'ProcessOrderFn', {
      functionName: 'pedalhub-process-order',
      entry: path.join(__dirname, '../lambda/process-order.ts'),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 512,
      timeout: cdk.Duration.seconds(10),
      environment: {
        ORDERS_TABLE_NAME: ordersTable.tableName,
      },
    });

    cartsTable.grantReadWriteData(processOrderFn);

    // Menor privilégio: apenas escrita na tabela Orders
    ordersTable.grantWriteData(processOrderFn);


    const getOrdersLambda = new NodejsFunction(this, 'GetOrdersFunction', {
      runtime: lambda.Runtime.NODEJS_20_X,
      entry: path.join(__dirname, '../lambda/get-orders.ts'),
      handler: 'handler',
      environment: {
        ORDERS_TABLE_NAME: ordersTable.tableName,
        ORDERS_USER_INDEX_NAME: 'userId-createdAt-index',
      },
    });

    ordersTable.grantReadData(getOrdersLambda);

    this.httpApi.addRoutes({
      path: '/api/orders',
      methods: [apigwv2.HttpMethod.GET],
      integration: new HttpLambdaIntegration(
        'GetOrdersIntegration',
        getOrdersLambda
      ),
      authorizer: cognitoAuthorizer,
    });

    // Trigger SQS -> Lambda com suporte a falhas parciais de lote
    processOrderFn.addEventSource(
      new lambdaEventSources.SqsEventSource(orderQueue, {
        batchSize: 10,
        reportBatchItemFailures: true,
      })
    );

    // SNS — Tópico de alertas operacionais
    const alertsTopic = new sns.Topic(this, 'AlertsTopic', {
      topicName: 'pedalhub-alerts-topic',
      displayName: 'PedalHub Alerts',
    });

    // Subscrição de e-mail via variável de ambiente 
    const alertEmail = process.env.ALERT_EMAIL;
    if (alertEmail) {
      alertsTopic.addSubscription(
        new snsSubscriptions.EmailSubscription(alertEmail)
      );
    }

    // CloudWatch Alarm — Dispara quando existir pelo menos 1 mensagem visível na DLQ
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

    

    // Outputs
   new cdk.CfnOutput(this, 'ApibaseUrl', {
      value: this.httpApi.apiEndpoint,
      description: 'URL base da API HTTP do e-commerce PedalHub',
    });

    new cdk.CfnOutput(this, 'ProductsTableName', {
      value: productsTable.tableName,
      description: 'Nome da tabela DynamoDB de produtos',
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

    new cdk.CfnOutput(this, 'OrdersTableName', {
      value: ordersTable.tableName,
      description: 'Nome da tabela DynamoDB de pedidos',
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