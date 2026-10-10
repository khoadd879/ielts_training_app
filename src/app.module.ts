import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { UsersModule } from './module/users/users.module';
import { DatabaseModule } from './database/database.module';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthModule } from './auth/auth.module';
import { APP_GUARD } from '@nestjs/core';
import { JwtAuthGuard } from './auth/passport/jwt-auth.guard';
import { MailerModule } from '@nestjs-modules/mailer';
import { VocabularyModule } from './module/vocabulary/vocabulary.module';
import { ClozeModule } from './module/cloze/cloze.module';
import { VocabPoolModule } from './module/vocab-pool/vocab-pool.module';
import { WeaknessModule } from './module/weakness/weakness.module';

import { CloudinaryModule } from './cloudinary/cloudinary.module';
import { TestModule } from './module/test/test.module';
import { TopicModule } from './module/topic/topic.module';
import { PartModule } from './module/part/part.module';
import { PassageModule } from './module/passage/passage.module';
import { QuestionGroupModule } from './module/question-group/question-group.module';
import { QuestionModule } from './module/question/question.module';
import { UserAnswerModule } from './module/user-answer/user-answer.module';
import { UserTestResultModule } from './module/user-test-result/user-test-result.module';
import { CacheModule } from '@nestjs/cache-manager';
import { WritingTaskModule } from './module/writing-task/writing-task.module';
import { UserWritingSubmissionModule } from './module/user-writing-submission/user-writing-submission.module';

import { ForumThreadsModule } from './module/forum-threads/forum-threads.module';
import { ForumPostModule } from './module/forum-post/forum-post.module';
import { ForumCommentModule } from './module/forum-comment/forum-comment.module';
import { ForumPostLikesModule } from './module/forum-post-likes/forum-post-likes.module';
import { ForumCommentLikesModule } from './module/forum-comment-likes/forum-comment-likes.module';
import { GrammarModule } from './module/grammar/grammar.module';
import { GrammarCategoriesModule } from './module/grammar-categories/grammar-categories.module';

import { ReviewStreakModule } from './module/review-streak/review-streak.module';
import { StreakServiceModule } from './module/streak-service/streak-service.module';
import { StatisticsModule } from './module/statistics/statistics.module';
import { ChatBotModule } from './module/chat-bot/chat-bot.module';
import { RecommendTestModule } from './module/recommend-test/recommend-test.module';
import { SpeakingTaskModule } from './module/speaking-task/speaking-task.module';
import { SpeakingQuestionModule } from './module/speaking-question/speaking-question.module';
import { UserSpeakingSubmissionModule } from './module/user-speaking-submission/user-speaking-submission.module';
import { DashboardModule } from './module/dashboard/dashboard.module';
import { PdfExamModule } from './module/pdf-exam/pdf-exam.module';
import { RabbitMQModule } from './rabbitmq/rabbitmq.module';
import { CreditsModule } from './module/credits/credits.module';
import { TeacherReviewModule } from './module/teacher-review/teacher-review.module';
import { SystemConfigModule } from './module/system-config/system-config.module';
import { AuditLogModule } from './module/audit-log/audit-log.module';
import { StudyPlannerModule } from './module/study-planner/study-planner.module';
import { QuestionTypePerformanceModule } from './module/question-type-performance/question-type-performance.module';
import { GrammarTrackingModule } from './module/grammar-tracking/grammar-tracking.module';
import { PaymentModule } from './module/payment/payment.module';
import { SubscriptionModule } from './module/subscription/subscription.module';
import { NotificationsModule } from './module/notifications/notifications.module';

import * as redisStore from 'cache-manager-redis-store';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';

@Module({
  imports: [
    // BE-2: register scheduler so @Cron handlers in cronjob.ts actually run.
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 100,
      },
    ]),
    UsersModule,
    DatabaseModule,
    ConfigModule.forRoot({ isGlobal: true }),
    AuthModule,
    VocabularyModule,
    ClozeModule,
    VocabPoolModule,
    WeaknessModule,
    CloudinaryModule,
    TestModule,
    PdfExamModule,
    TopicModule,
    MailerModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        transport: {
          host: 'smtp.gmail.com',
          port: 587,
          auth: {
            user: configService.get<string>('MAILER_USER'),
            pass: configService.get<string>('MAILER_PASSWORD'),
          },
        },
        defaults: {
          from: '"No Reply" <no-reply@localhost>',
        },
      }),
      inject: [ConfigService],
    }),
    PartModule,
    PassageModule,
    QuestionGroupModule,
    QuestionModule,
    UserAnswerModule,
    UserTestResultModule,
    CacheModule.registerAsync({
      isGlobal: true,
      useFactory: () => ({
        store: redisStore as any,
        url: process.env.REDIS_URL,
        ttl: 86400, // 1 day
      }),
    }),
    WritingTaskModule,
    UserWritingSubmissionModule,
    ForumThreadsModule,
    ForumPostModule,
    ForumCommentModule,
    ForumPostLikesModule,
    ForumCommentLikesModule,
    GrammarModule,
    GrammarCategoriesModule,

    ReviewStreakModule,

    StreakServiceModule,

    StatisticsModule,

    ChatBotModule,

    RecommendTestModule,

    SpeakingTaskModule,

    SpeakingQuestionModule,

    UserSpeakingSubmissionModule,

    CreditsModule,

    TeacherReviewModule,

    SystemConfigModule,

    AuditLogModule,

    RabbitMQModule,
    DashboardModule,
    StudyPlannerModule,
    QuestionTypePerformanceModule,
    GrammarTrackingModule,
    PaymentModule,
    SubscriptionModule,
    NotificationsModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
