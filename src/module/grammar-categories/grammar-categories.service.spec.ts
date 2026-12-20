import { Test, TestingModule } from '@nestjs/testing';
import { ProficiencyLevel } from '@prisma/client';
import { GrammarCategoriesService } from './grammar-categories.service';
import { DatabaseService } from 'src/database/database.service';

describe('GrammarCategoriesService.findAll', () => {
  let service: GrammarCategoriesService;

  const mockDb: any = {
    grammarCategory: {
      findMany: jest.fn(),
    },
    userGrammarProficiency: {
      findMany: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GrammarCategoriesService,
        { provide: DatabaseService, useValue: mockDb },
      ],
    }).compile();

    service = module.get(GrammarCategoriesService);
  });

  it('computes completedCount from STRONG and MASTERED proficiencies alongside _count.grammars', async () => {
    mockDb.grammarCategory.findMany.mockResolvedValueOnce([
      {
        idGrammarCategory: 'cat-sys',
        name: 'Tenses',
        idUser: null,
        _count: { grammars: 3 },
        grammars: [
          { idGrammar: 'g1' },
          { idGrammar: 'g2' },
          { idGrammar: 'g3' },
        ],
      },
      {
        idGrammarCategory: 'cat-empty',
        name: 'Empty',
        idUser: 'user-1',
        _count: { grammars: 0 },
        grammars: [],
      },
    ]);
    mockDb.userGrammarProficiency.findMany.mockResolvedValueOnce([
      { idGrammar: 'g1' },
      { idGrammar: 'g3' },
    ]);

    const res = await service.findAll('user-1');

    expect(mockDb.userGrammarProficiency.findMany).toHaveBeenCalledWith({
      where: {
        idUser: 'user-1',
        idGrammar: { in: ['g1', 'g2', 'g3'] },
        proficiency: {
          in: [ProficiencyLevel.STRONG, ProficiencyLevel.MASTERED],
        },
      },
      select: { idGrammar: true },
    });
    expect(res.data[0].completedCount).toBe(2);
    expect(res.data[0]._count.grammars).toBe(3);
    expect(res.data[1].completedCount).toBe(0);
  });

  it('skips proficiency query when categories contain no grammars', async () => {
    mockDb.grammarCategory.findMany.mockResolvedValueOnce([
      {
        idGrammarCategory: 'cat-empty',
        name: 'Empty',
        idUser: null,
        _count: { grammars: 0 },
        grammars: [],
      },
    ]);

    const res = await service.findAll('user-1');

    expect(mockDb.userGrammarProficiency.findMany).not.toHaveBeenCalled();
    expect(res.data[0].completedCount).toBe(0);
  });
});
