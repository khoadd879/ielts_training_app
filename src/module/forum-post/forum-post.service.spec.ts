import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { ForumPostService } from './forum-post.service';
import { ForumPostController } from './forum-post.controller';
import { DatabaseService } from '../../database/database.service';
import { CloudinaryService } from '../../cloudinary/cloudinary.service';
import { SystemConfigService } from '../system-config/system-config.service';
import { ForumModerationStatus } from '@prisma/client';

describe('ForumPostService.createForumPost — sync AI moderation', () => {
  let service: ForumPostService;

  const mockDb: any = {
    user: { findUnique: jest.fn() },
    forumThreads: { findUnique: jest.fn() },
    forumPost: {
      create: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
  };
  const mockCloudinary: any = { uploadFile: jest.fn() };
  const mockSystemConfig: any = { getModerationPolicy: jest.fn() };
  const mockConfig: any = { get: jest.fn() };

  const defaultPolicy = {
    autoApproveThreshold: 80,
    autoRejectThreshold: 20,
    blockedWords: ['casino', 'telegram'],
    reviewSlaHours: 24,
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockSystemConfig.getModerationPolicy.mockResolvedValue(defaultPolicy);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ForumPostService,
        { provide: DatabaseService, useValue: mockDb },
        { provide: CloudinaryService, useValue: mockCloudinary },
        { provide: SystemConfigService, useValue: mockSystemConfig },
        { provide: ConfigService, useValue: mockConfig },
      ],
    }).compile();
    service = module.get(ForumPostService);
  });

  it('tự động từ chối (AUTO_REJECTED) ngay khi vi phạm quick-check (quá ngắn / từ khóa cấm)', async () => {
    mockDb.user.findUnique.mockResolvedValueOnce({ idUser: 'user-1' });
    mockDb.forumThreads.findUnique.mockResolvedValueOnce({ title: 'IELTS Writing' });
    mockDb.forumPost.create.mockResolvedValueOnce({
      idForumPost: 'post-1',
      idForumThreads: 'thread-1',
      idUser: 'user-1',
      content: 'hello',
      file: null,
    });
    mockDb.forumPost.findUnique.mockResolvedValueOnce({
      idForumPost: 'post-1',
      idForumThreads: 'thread-1',
      idUser: 'user-1',
      content: 'hello',
      file: null,
      moderationStatus: ForumModerationStatus.AUTO_REJECTED,
      moderationScore: 5,
      moderationMeta: {
        confidence: 98,
        explanation: 'Bài viết bị từ chối bởi kiểm tra nhanh.',
        reasons: ['Nội dung quá ngắn hoặc trống.'],
        suggestedEdits: [],
        model: 'quick-check',
      },
      reviewedBy: null,
      reviewedAt: null,
      created_at: new Date(),
      updated_at: new Date(),
      user: { idUser: 'user-1', nameUser: 'u', avatar: null },
      forumThreads: { idForumThreads: 'thread-1', title: 'IELTS Writing' },
      forumComment: [],
      forumPostLikes: [],
      _count: { forumPostLikes: 0, forumComment: 0 },
    });

    const result = await service.createForumPost({
      idForumThreads: 'thread-1',
      idUser: 'user-1',
      content: 'hello',
    } as any);

    expect(mockDb.forumPost.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          moderationStatus: ForumModerationStatus.AUTO_REJECTED,
          moderationScore: 5,
        }),
      }),
    );
    expect(result.moderationStatus).toBe('auto_rejected');
    expect(result.status).toBe(201);
  });

  it('chuyển NEEDS_REVIEW khi không có GEMINI_API_KEY và nội dung hợp lệ', async () => {
    mockConfig.get.mockReturnValue(undefined);
    mockDb.user.findUnique.mockResolvedValueOnce({ idUser: 'user-1' });
    mockDb.forumThreads.findUnique.mockResolvedValueOnce({ title: 'IELTS Writing' });
    mockDb.forumPost.create.mockResolvedValueOnce({
      idForumPost: 'post-2',
      idForumThreads: 'thread-1',
      idUser: 'user-1',
      content: 'Chia sẻ kinh nghiệm luyện IELTS Writing Task 2 hiệu quả.',
      file: null,
    });
    mockDb.forumPost.findUnique.mockResolvedValueOnce({
      idForumPost: 'post-2',
      idForumThreads: 'thread-1',
      idUser: 'user-1',
      content: 'Chia sẻ kinh nghiệm luyện IELTS Writing Task 2 hiệu quả.',
      file: null,
      moderationStatus: ForumModerationStatus.NEEDS_REVIEW,
      moderationScore: 50,
      moderationMeta: {
        confidence: 40,
        explanation: 'AI moderation tạm thời chưa sẵn sàng, chuyển duyệt tay.',
        reasons: ['Không có cấu hình GEMINI_API_KEY trên server.'],
        suggestedEdits: [],
        model: 'fallback-no-key',
      },
      reviewedBy: null,
      reviewedAt: null,
      created_at: new Date(),
      updated_at: new Date(),
      user: { idUser: 'user-1', nameUser: 'u', avatar: null },
      forumThreads: { idForumThreads: 'thread-1', title: 'IELTS Writing' },
      forumComment: [],
      forumPostLikes: [],
      _count: { forumPostLikes: 0, forumComment: 0 },
    });

    const result = await service.createForumPost({
      idForumThreads: 'thread-1',
      idUser: 'user-1',
      content: 'Chia sẻ kinh nghiệm luyện IELTS Writing Task 2 hiệu quả.',
    } as any);

    expect(mockDb.forumPost.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          moderationStatus: ForumModerationStatus.NEEDS_REVIEW,
          moderationScore: 50,
        }),
      }),
    );
    expect(result.moderationStatus).toBe('needs_review');
    expect(result.status).toBe(201);
  });

  it('throws BadRequestException when removeForumPost receives empty idUser without calling Prisma', async () => {
    await expect(service.removeForumPost('post-1', '')).rejects.toThrow(
      BadRequestException,
    );
    expect(mockDb.user.findUnique).not.toHaveBeenCalled();
  });

  it('ForumPostController.remove falls back to authenticated req.user.userId when body idUser is omitted', async () => {
    const removeMock = jest
      .spyOn(service, 'removeForumPost')
      .mockResolvedValueOnce({ message: 'Forum post deleted successfully', status: 200 });
    const controller = new ForumPostController(service);

    await controller.remove(
      'post-1',
      { user: { userId: 'jwt-user-1' } } as any,
      undefined,
    );

    expect(removeMock).toHaveBeenCalledWith('post-1', 'jwt-user-1');
  });
});
