import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import { NeonService } from './neon.service';

interface MockCall {
  model: string;
  method: string;
  args: unknown;
}

function createMockPrisma() {
  const calls: MockCall[] = [];
  const grammarStore = new Map<string, { idGrammar: string; title: string }>([
    ['aaaa-aaaa', { idGrammar: 'aaaa-aaaa', title: 'Verb Tenses' }],
    ['bbbb-bbbb', { idGrammar: 'bbbb-bbbb', title: 'Articles' }],
  ]);
  const violations: unknown[] = [];
  const proficiencyUpdates: unknown[] = [];

  const prisma: any = {
    grammar: {
      findMany: async (args: any) => {
        calls.push({ model: 'grammar', method: 'findMany', args });
        const where = args?.where ?? {};
        let list = [...grammarStore.values()];
        if (where.idGrammar?.in) {
          list = list.filter((g) => where.idGrammar.in.includes(g.idGrammar));
        }
        // Honor orderBy to match Prisma behavior
        const orderBy = args?.orderBy;
        if (orderBy?.title) {
          const dir = orderBy.title === 'desc' ? -1 : 1;
          list.sort((a, b) => dir * a.title.localeCompare(b.title));
        }
        return list;
      },
    },
    userGrammarViolation: {
      create: async (args: any) => {
        calls.push({ model: 'userGrammarViolation', method: 'create', args });
        violations.push(args.data);
        return args.data;
      },
    },
    userGrammarProficiency: {
      upsert: async (args: any) => {
        calls.push({ model: 'userGrammarProficiency', method: 'upsert', args });
        proficiencyUpdates.push(args);
        return args;
      },
    },
    $disconnect: async () => {},
  };

  return { prisma, calls, grammarStore, violations, proficiencyUpdates };
}

function makeService(mock: ReturnType<typeof createMockPrisma>): NeonService {
  const svc = new NeonService('postgresql://mock');
  (svc as any).prisma = mock.prisma;
  return svc;
}

beforeEach(() => {
  // Module-level cache must be cleared between tests.
  // Use a fresh service and invalidate via the public method.
});

test('getGrammarList hits DB on first call, returns cached result on second call', async () => {
  const mock = createMockPrisma();
  const svc = makeService(mock);

  const first = await svc.getGrammarList();
  const second = await svc.getGrammarList();

  assert.equal(first.length, 2);
  assert.equal(second.length, 2);
  const grammarFindManyCalls = mock.calls.filter(
    (c) => c.model === 'grammar' && c.method === 'findMany',
  );
  assert.equal(grammarFindManyCalls.length, 1, 'DB should be hit only once (cache)');
});

test('getGrammarList returns grammars sorted by title', async () => {
  const mock = createMockPrisma();
  // Clear default store, add custom sort-test data
  mock.grammarStore.clear();
  mock.grammarStore.set('zzzz', { idGrammar: 'zzzz', title: 'Verb Tenses' });
  mock.grammarStore.set('aaaa', { idGrammar: 'aaaa', title: 'Articles' });
  mock.grammarStore.set('mmmm', { idGrammar: 'mmmm', title: 'Prepositions' });
  const svc = makeService(mock);
  svc.invalidateGrammarCache();

  const list = await svc.getGrammarList();
  assert.deepEqual(
    list.map((g) => g.title),
    ['Articles', 'Prepositions', 'Verb Tenses'],
  );
});

test('saveGrammarViolations creates violation + upserts proficiency for valid idGrammar', async () => {
  const mock = createMockPrisma();
  const svc = makeService(mock);

  await svc.saveGrammarViolations('user-1', 'WRITING', 'sub-1', [
    {
      idGrammar: 'aaaa-aaaa',
      userSentence: 'He go',
      correctedSentence: 'He goes',
      explanation: 'subject-verb',
    },
  ]);

  assert.equal(mock.violations.length, 1);
  assert.equal(mock.proficiencyUpdates.length, 1);
  const createCall = mock.violations[0] as any;
  assert.equal(createCall.idUser, 'user-1');
  assert.equal(createCall.source, 'WRITING');
  assert.equal(createCall.idGrammar, 'aaaa-aaaa');
  assert.equal(createCall.submissionId, 'sub-1');
});

test('saveGrammarViolations skips violation with unknown idGrammar', async () => {
  const mock = createMockPrisma();
  const svc = makeService(mock);

  await svc.saveGrammarViolations('user-1', 'WRITING', 'sub-1', [
    {
      idGrammar: 'ghost-id-not-in-db',
      userSentence: 'x',
      correctedSentence: 'y',
    },
  ]);

  assert.equal(mock.violations.length, 0, 'no violation should be created');
  assert.equal(mock.proficiencyUpdates.length, 0, 'no proficiency update');
});

test('saveGrammarViolations handles mix of valid and invalid idGrammars', async () => {
  const mock = createMockPrisma();
  const svc = makeService(mock);

  await svc.saveGrammarViolations('user-1', 'SPEAKING', 'sub-2', [
    { idGrammar: 'aaaa-aaaa', userSentence: 'a', correctedSentence: 'A' },
    { idGrammar: 'ghost-1', userSentence: 'b', correctedSentence: 'B' },
    { idGrammar: 'bbbb-bbbb', userSentence: 'c', correctedSentence: 'C' },
    { idGrammar: '', userSentence: 'd', correctedSentence: 'D' },
  ]);

  assert.equal(mock.violations.length, 2, 'only 2 valid rows should be inserted');
  const createdIds = mock.violations.map((v: any) => v.idGrammar);
  assert.deepEqual(createdIds.sort(), ['aaaa-aaaa', 'bbbb-bbbb']);
});

test('saveGrammarViolations with empty array makes no DB calls', async () => {
  const mock = createMockPrisma();
  const svc = makeService(mock);

  await svc.saveGrammarViolations('user-1', 'WRITING', 'sub-3', []);

  const violationCalls = mock.calls.filter((c) => c.model === 'userGrammarViolation');
  assert.equal(violationCalls.length, 0);
});

test('saveGrammarViolations calls findMany once with all unique ids (batched verify)', async () => {
  const mock = createMockPrisma();
  const svc = makeService(mock);

  await svc.saveGrammarViolations('user-1', 'WRITING', 'sub-4', [
    { idGrammar: 'aaaa-aaaa', userSentence: 'a', correctedSentence: 'A' },
    { idGrammar: 'aaaa-aaaa', userSentence: 'b', correctedSentence: 'B' },
    { idGrammar: 'bbbb-bbbb', userSentence: 'c', correctedSentence: 'C' },
  ]);

  const verifyCalls = mock.calls.filter(
    (c) => c.model === 'grammar' && c.method === 'findMany',
  );
  // 1 call for getGrammarList cache priming? No - saveGrammarViolations doesn't touch cache.
  // Expect exactly 1 findMany call (the verify pass).
  assert.equal(verifyCalls.length, 1);
  const args = verifyCalls[0].args as any;
  assert.deepEqual(args.where.idGrammar.in.sort(), ['aaaa-aaaa', 'bbbb-bbbb']);
});

test('a stale or duplicate grading job cannot overwrite the current Writing result', async () => {
  const mock = createMockPrisma();
  const submission = {
    idWritingSubmission: 'submission',
    submissionText: 'Final essay',
    gradingRevision: 'current',
    aiGradingStatus: 'PENDING',
    aiOverallScore: 0,
  };
  mock.prisma.userWritingSubmission = {
    updateMany: async ({ where, data }: { where: Partial<typeof submission>; data: Partial<typeof submission> }) => {
      if ((Object.keys(where) as (keyof typeof submission)[]).some((key) => where[key] !== submission[key])) return { count: 0 };
      Object.assign(submission, data);
      return { count: 1 };
    },
  };
  const service = makeService(mock);
  const grade = { aiGradingStatus: 'COMPLETED' as const, aiOverallScore: 7, aiDetailedFeedback: {}, gradedAt: new Date() };
  assert.equal(await service.updateWritingSubmission('submission', 'Draft', undefined, grade), false);
  assert.equal(await service.updateWritingSubmission('submission', 'Final essay', 'old', grade), false);
  assert.equal(await service.updateWritingSubmission('submission', 'Final essay', 'current', grade), true);
  assert.equal(await service.updateWritingSubmission('submission', 'Final essay', 'current', { ...grade, aiOverallScore: 3 }), false);
  assert.equal(submission.aiOverallScore, 7);
});

test('Speaking terminal writes are guarded by revision and pending state', async () => {
  const mock = createMockPrisma();
  const writes: unknown[] = [];
  mock.prisma.userSpeakingSubmission = {
    updateMany: async (args: unknown) => { writes.push(args); return { count: 1 }; },
  };
  const grade = { aiGradingStatus: 'COMPLETED' as const, aiOverallScore: 7, aiDetailedFeedback: {}, gradedAt: new Date() };
  assert.equal(await makeService(mock).updateSpeakingSubmission('sub', 'revision', grade), true);
  assert.deepEqual(writes, [{
    where: { idSpeakingSubmission: 'sub', gradingRevision: 'revision', aiGradingStatus: 'PENDING' },
    data: grade,
  }]);
});

test('Speaking aggregation leaves in-progress attempts untouched', async () => {
  const mock = createMockPrisma();
  mock.prisma.userSpeakingSubmission = {
    findUnique: async () => ({ idTestResult: 'result' }),
    findMany: async () => { throw new Error('read before attempt lock'); },
  };
  mock.prisma.$transaction = async (callback: (tx: unknown) => Promise<void>) =>
    callback({
      $queryRaw: async (parts: TemplateStringsArray) => {
        assert.match(parts.join(''), /'FINISHED'/);
        assert.match(parts.join(''), /FOR UPDATE/);
        return [];
      },
    });
  await makeService(mock).aggregateSpeakingTestResultIfReady('sub');
});
