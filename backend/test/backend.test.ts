import * as cdk from 'aws-cdk-lib/core';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { BackendStack } from '../lib/backend-stack';

describe('BackendStack (CDK Assertions)', () => {
    let template: Template;

    beforeAll(() => {
        delete process.env.ALERT_EMAIL;
        const app = new cdk.App();
        const stack = new BackendStack(app, 'PedalHubTestStack');
        template = Template.fromStack(stack);
    });

    it('provisiona o bucket S3 privado com criptografia e bloqueio de acesso público', () => {
        template.hasResourceProperties('AWS::S3::Bucket', {
            PublicAccessBlockConfiguration: {
                BlockPublicAcls: true,
                BlockPublicPolicy: true,
                IgnorePublicAcls: true,
                RestrictPublicBuckets: true,
            },
            BucketEncryption: {
                ServerSideEncryptionConfiguration: Match.arrayWith([
                    Match.objectLike({
                        ServerSideEncryptionByDefault: { SSEAlgorithm: 'AES256' },
                    }),
                ]),
            },
        });
    });

    it('configura o CloudFront com OAC, HTTPS obrigatório e proxy /api/*', () => {
        template.resourceCountIs('AWS::CloudFront::OriginAccessControl', 1);

        template.hasResourceProperties('AWS::CloudFront::Distribution', {
            DistributionConfig: Match.objectLike({
                DefaultRootObject: 'index.html',
                PriceClass: 'PriceClass_100',
                DefaultCacheBehavior: Match.objectLike({
                    ViewerProtocolPolicy: 'redirect-to-https',
                    // Managed-SecurityHeadersPolicy (ResponseHeadersPolicy.SECURITY_HEADERS)
                    ResponseHeadersPolicyId: '67f7725c-6f97-4210-82d7-5512b31e9d03',
                }),
                CacheBehaviors: Match.arrayWith([
                    Match.objectLike({
                        PathPattern: '/api/*',
                        ViewerProtocolPolicy: 'redirect-to-https',
                    }),
                ]),
            }),
        });
    });

    it('cria as 3 tabelas DynamoDB em modo PAY_PER_REQUEST e o GSI de histórico de pedidos', () => {
        template.resourceCountIs('AWS::DynamoDB::Table', 3);

        template.hasResourceProperties('AWS::DynamoDB::Table', {
            TableName: 'PedalHub-Products',
            BillingMode: 'PAY_PER_REQUEST',
            KeySchema: [{ AttributeName: 'id', KeyType: 'HASH' }],
        });

        template.hasResourceProperties('AWS::DynamoDB::Table', {
            TableName: 'PedalHub-Carts',
            BillingMode: 'PAY_PER_REQUEST',
            KeySchema: [{ AttributeName: 'userId', KeyType: 'HASH' }],
        });

        template.hasResourceProperties('AWS::DynamoDB::Table', {
            TableName: 'PedalHub-Orders',
            BillingMode: 'PAY_PER_REQUEST',
            KeySchema: [{ AttributeName: 'orderId', KeyType: 'HASH' }],
            GlobalSecondaryIndexes: Match.arrayWith([
                Match.objectLike({
                    IndexName: 'userId-createdAt-index',
                    KeySchema: [
                        { AttributeName: 'userId', KeyType: 'HASH' },
                        { AttributeName: 'createdAt', KeyType: 'RANGE' },
                    ],
                }),
            ]),
        });
    });

    it('configura a fila SQS com DLQ (maxReceiveCount 3) e ReportBatchItemFailures na Lambda consumidora', () => {
        template.hasResourceProperties('AWS::SQS::Queue', {
            QueueName: 'pedalhub-order-dlq',
            MessageRetentionPeriod: 1209600,
        });

        template.hasResourceProperties('AWS::SQS::Queue', {
            QueueName: 'pedalhub-order-queue',
            VisibilityTimeout: 60,
            RedrivePolicy: Match.objectLike({
                maxReceiveCount: 3,
            }),
        });

        // enforceSSL nas duas filas (negação de transporte não TLS)
        const queuePolicies = template.findResources('AWS::SQS::QueuePolicy');
        expect(Object.keys(queuePolicies)).toHaveLength(2);
        for (const policy of Object.values(queuePolicies)) {
            expect(policy.Properties?.PolicyDocument?.Statement).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({
                        Effect: 'Deny',
                        Condition: { Bool: { 'aws:SecureTransport': 'false' } },
                    }),
                ])
            );
        }

        template.hasResourceProperties('AWS::Lambda::EventSourceMapping', {
            BatchSize: 10,
            FunctionResponseTypes: ['ReportBatchItemFailures'],
        });
    });

    it('padroniza as 5 Lambdas em Node.js 22.x ARM64 e valida variáveis + IAM da create-order', () => {
        const expectedFunctions = [
            'pedalhub-get-products',
            'pedalhub-cart',
            'pedalhub-create-order',
            'pedalhub-process-order',
            'pedalhub-get-orders',
        ];

        for (const functionName of expectedFunctions) {
            template.hasResourceProperties('AWS::Lambda::Function', {
                FunctionName: functionName,
                Runtime: 'nodejs22.x',
                Architectures: ['arm64'],
                MemorySize: 512,
                Timeout: 10,
            });
        }

        template.hasResourceProperties('AWS::Lambda::Function', {
            FunctionName: 'pedalhub-create-order',
            Environment: {
                Variables: Match.objectLike({
                    ORDER_QUEUE_URL: Match.anyValue(),
                    PRODUCTS_TABLE_NAME: Match.anyValue(),
                }),
            },
        });

        // Garante que a create-order tem leitura na ProductsTable e envio para o SQS
        template.hasResourceProperties('AWS::IAM::Policy', {
            PolicyDocument: {
                Statement: Match.arrayWith([
                    Match.objectLike({
                        Effect: 'Allow',
                        Action: Match.arrayWith(['dynamodb:BatchGetItem', 'dynamodb:GetItem']),
                    }),
                    Match.objectLike({
                        Effect: 'Allow',
                        Action: Match.arrayWith(['sqs:SendMessage']),
                    }),
                ]),
            },
        });
    });

    it('configura as variáveis e o menor privilégio da process-order para atualizar estoque', () => {
        template.hasResourceProperties('AWS::Lambda::Function', {
            FunctionName: 'pedalhub-process-order',
            Environment: {
                Variables: Match.objectLike({
                    ORDERS_TABLE_NAME: Match.anyValue(),
                    PRODUCTS_TABLE_NAME: Match.anyValue(),
                }),
            },
        });

        template.hasResourceProperties('AWS::IAM::Policy', {
            Roles: [{ Ref: Match.stringLikeRegexp('^ProcessOrderFnServiceRole') }],
            PolicyDocument: {
                Statement: Match.arrayWith([
                    Match.objectLike({
                        Effect: 'Allow',
                        Action: 'dynamodb:UpdateItem',
                        Resource: [
                            {
                                'Fn::GetAtt': [
                                    Match.stringLikeRegexp('^ProductsTable'),
                                    'Arn',
                                ],
                            },
                        ],
                    }),
                ]),
            },
        });
    });

    it('mantém /api/products pública e protege carrinho e pedidos com JWT do Cognito', () => {
        template.hasResourceProperties('AWS::Cognito::UserPool', {
            UserPoolName: 'pedalhub-users',
        });

        template.hasResourceProperties('AWS::Cognito::UserPoolClient', {
            ClientName: 'pedalhub-web-client',
            GenerateSecret: false,
            PreventUserExistenceErrors: 'ENABLED',
            AllowedOAuthFlows: ['code'],
        });

        template.hasResourceProperties('AWS::ApiGatewayV2::Authorizer', {
            AuthorizerType: 'JWT',
        });

        template.hasResourceProperties('AWS::ApiGatewayV2::Route', {
            RouteKey: 'GET /api/products',
            AuthorizationType: 'NONE',
        });

        const protectedRoutes = [
            'GET /api/cart',
            'PUT /api/cart',
            'DELETE /api/cart',
            'POST /api/orders',
            'GET /api/orders',
        ];

        for (const routeKey of protectedRoutes) {
            template.hasResourceProperties('AWS::ApiGatewayV2::Route', {
                RouteKey: routeKey,
                AuthorizationType: 'JWT',
            });
        }
    });

    it('configura o alarme do CloudWatch na DLQ integrado ao tópico SNS', () => {
        template.hasResourceProperties('AWS::SNS::Topic', {
            TopicName: 'pedalhub-alerts-topic',
        });

        // enforceSSL no tópico SNS (negação de publicação sem TLS)
        template.hasResourceProperties('AWS::SNS::TopicPolicy', {
            PolicyDocument: {
                Statement: Match.arrayWith([
                    Match.objectLike({
                        Effect: 'Deny',
                        Condition: { Bool: { 'aws:SecureTransport': 'false' } },
                    }),
                ]),
            },
        });

        template.hasResourceProperties('AWS::CloudWatch::Alarm', {
            AlarmName: 'pedalhub-order-dlq-not-empty',
            MetricName: 'ApproximateNumberOfMessagesVisible',
            Threshold: 1,
            EvaluationPeriods: 1,
            ComparisonOperator: 'GreaterThanOrEqualToThreshold',
            TreatMissingData: 'notBreaching',
            AlarmActions: Match.arrayWith([{ Ref: Match.stringLikeRegexp('^AlertsTopic') }]),
        });
    });

    it('configura CachePolicy de TTL curto (60s) no CloudFront para /api/products', () => {
        template.hasResourceProperties('AWS::CloudFront::CachePolicy', {
            CachePolicyConfig: Match.objectLike({
                Name: 'pedalhub-products-cache-policy',
                MinTTL: 0,
                DefaultTTL: 60,
                MaxTTL: 300,
            }),
        });

        template.hasResourceProperties('AWS::CloudFront::Distribution', {
            DistributionConfig: Match.objectLike({
                CacheBehaviors: Match.arrayWith([
                    Match.objectLike({
                        PathPattern: '/api/products',
                        AllowedMethods: ['GET', 'HEAD', 'OPTIONS'],
                        ViewerProtocolPolicy: 'redirect-to-https',
                        CachePolicyId: {
                            Ref: Match.stringLikeRegexp('^ProductsCachePolicy'),
                        },
                        OriginRequestPolicyId: Match.absent(),
                    }),
                    Match.objectLike({
                        PathPattern: '/api/*',
                        OriginRequestPolicyId:
                            'b689b0a8-53d0-40ab-baf2-68738e2966ac',
                    }),
                ]),
            }),
        });
    });

    it('configura throttling no stage $default e limite mais restrito em POST /api/orders', () => {
        template.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
            StageName: '$default',
            DefaultRouteSettings: {
                ThrottlingRateLimit: 20,
                ThrottlingBurstLimit: 40,
            },
            RouteSettings: {
                'POST /api/orders': {
                    ThrottlingRateLimit: 5,
                    ThrottlingBurstLimit: 10,
                },
            },
        });
    });

    it('cria 10 LogGroups dedicados com retenção de 14 dias e os vincula às Lambdas', () => {
        template.resourceCountIs('AWS::Logs::LogGroup', 10);

        const logGroups = template.findResources('AWS::Logs::LogGroup');
        for (const resource of Object.values(logGroups)) {
            expect(resource.Properties?.RetentionInDays).toBe(14);
        }

        const expectedLogGroupPrefixes = [
            { fn: 'pedalhub-get-products', prefix: '^GetProductsLogGroup' },
            { fn: 'pedalhub-cart', prefix: '^CartLogGroup' },
            { fn: 'pedalhub-create-order', prefix: '^CreateOrderLogGroup' },
            { fn: 'pedalhub-process-order', prefix: '^ProcessOrderLogGroup' },
            { fn: 'pedalhub-get-orders', prefix: '^GetOrdersLogGroup' },
            { fn: 'pedalhub-seed-products', prefix: '^SeedProductsLogGroup' },
        ];

        for (const { fn, prefix } of expectedLogGroupPrefixes) {
            template.hasResourceProperties('AWS::Lambda::Function', {
                FunctionName: fn,
                LoggingConfig: Match.objectLike({
                    LogGroup: { Ref: Match.stringLikeRegexp(prefix) },
                }),
            });
        }
    });

    it('configura o AWS Budget mensal para até US$ 5 para controle de custos (FinOps)', () => {
        template.hasResourceProperties('AWS::Budgets::Budget', {
            Budget: Match.objectLike({
                BudgetName: 'pedalhub-monthly-cost-budget',
                BudgetType: 'COST',
                TimeUnit: 'MONTHLY',
                BudgetLimit: {
                    Amount: 5,
                    Unit: 'USD',
                },
            }),
        });
    });

    it('configura seed automático idempotente e BucketDeployment com invalidação no CloudFront', () => {
        template.hasResourceProperties('AWS::Lambda::Function', {
            FunctionName: 'pedalhub-seed-products',
            Runtime: 'nodejs22.x',
            Architectures: ['arm64'],
            Timeout: 30,
            Environment: {
                Variables: Match.objectLike({
                    PRODUCTS_TABLE_NAME: Match.anyValue(),
                }),
            },
        });


        template.hasResourceProperties('AWS::IAM::Policy', {
            Roles: [{ Ref: Match.stringLikeRegexp('^SeedProductsFnServiceRole') }],
            PolicyDocument: {
                Statement: Match.arrayWith([
                    Match.objectLike({
                        Effect: 'Allow',
                        Action: 'dynamodb:UpdateItem',
                        Resource: [
                            {
                                'Fn::GetAtt': [
                                    Match.stringLikeRegexp('^ProductsTable'),
                                    'Arn',
                                ],
                            },
                        ],
                    }),
                ]),
            },
        });

        template.hasResourceProperties('AWS::CloudFormation::CustomResource', {
            CatalogHash: Match.stringLikeRegexp('^[a-f0-9]{64}$'),
        });

        template.hasResourceProperties('Custom::CDKBucketDeployment', {
            DestinationBucketName: {
                Ref: Match.stringLikeRegexp('^FrontendBucket'),
            },
            DistributionId: {
                Ref: Match.stringLikeRegexp('^PedalHubDistribution'),
            },
            DistributionPaths: Match.arrayWith(['/*']),
        });

        // memoryLimit: 512 na Lambda do BucketDeployment para o bundle dist/
        template.hasResourceProperties('AWS::Lambda::Function', {
            MemorySize: 512,
            Timeout: 900,
            LoggingConfig: {
                LogGroup: {
                    Ref: Match.stringLikeRegexp('^FrontendDeploymentLogGroup'),
                },
            },
        });


    });

});