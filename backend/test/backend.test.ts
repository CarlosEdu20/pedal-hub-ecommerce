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
});