import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { testDefinitionSchema, type TestDefinition } from '@/domain/test/schema';
import { createAppServices, type AppServices } from '@/services';
import { createMemoryDriver } from '../helpers/sqlite';
import { readSample } from '../helpers/samples';

interface Measurement {
  questions: number;
  inspectMs: number;
  importMs: number;
  startMs: number;
  openMs: number;
  saveAnswerMs: number;
  submitMs: number;
}

function buildLargeDefinition(questionCount: number): TestDefinition {
  const base = testDefinitionSchema.parse(readSample('general'));
  const template = base.sections[0]?.questions[0];
  if (!template || template.type !== 'single_choice') {
    throw new Error('The sample needs a single-choice template');
  }

  const questions = Array.from({ length: questionCount }, (_, index) => ({
    ...structuredClone(template),
    id: `perf-${questionCount}-q-${index + 1}`,
    prompt: `Question ${index + 1}: choose the correct option for this performance paper.`,
    marks: 1,
    negativeMarks: 0,
    tags: ['performance'],
  }));

  return {
    ...base,
    id: `perf-paper-${questionCount}`,
    version: 1,
    title: `Performance Paper ${questionCount}`,
    description: `Generated paper with ${questionCount} single-choice questions.`,
    durationSeconds: 3_600,
    passingMarks: 0,
    totalMarks: questionCount,
    negativeMarking: { enabled: false, marks: 0 },
    sections: [
      {
        id: 'perf-section',
        title: 'Performance section',
        description: 'Generated questions used only by the performance harness.',
        questions,
      },
    ],
  };
}

async function measure(
  services: AppServices,
  adminId: string,
  questionCount: number,
): Promise<Measurement> {
  const definition = buildLargeDefinition(questionCount);
  const text = JSON.stringify(definition);

  const inspectStart = performance.now();
  const inspection = await services.testLibrary.inspect(text);
  const inspectMs = performance.now() - inspectStart;
  expect(inspection.ok).toBe(true);

  const importStart = performance.now();
  const imported = await services.testLibrary.import(text, adminId);
  const importMs = performance.now() - importStart;
  expect(imported.status).toBe('imported');

  const startStart = performance.now();
  const started = await services.exam.startOrResume(adminId, imported.testId);
  const startMs = performance.now() - startStart;

  const openStart = performance.now();
  const attempt = await services.exam.getAttempt(adminId, started.attemptId);
  const openMs = performance.now() - openStart;
  expect(attempt.questions).toHaveLength(questionCount);

  const first = attempt.questions[0];
  if (!first || first.type !== 'single_choice') {
    throw new Error('The generated paper needs a single-choice first question');
  }

  const saveStart = performance.now();
  await services.exam.saveAnswer({
    userId: adminId,
    attemptId: started.attemptId,
    sourceQuestionId: first.id,
    answer: { optionId: first.correctOptionId },
    isMarked: false,
    isVisited: true,
    currentQuestionIndex: 0,
  });
  const saveAnswerMs = performance.now() - saveStart;

  const submitStart = performance.now();
  const result = await services.exam.submit(adminId, started.attemptId, 'manual');
  const submitMs = performance.now() - submitStart;
  expect(result.questionResults).toHaveLength(questionCount);

  return {
    questions: questionCount,
    inspectMs: Math.round(inspectMs),
    importMs: Math.round(importMs),
    startMs: Math.round(startMs),
    openMs: Math.round(openMs),
    saveAnswerMs: Math.round(saveAnswerMs),
    submitMs: Math.round(submitMs),
  };
}

describe('large test performance sanity', () => {
  it('imports, starts, opens, saves, and scores 100/500/1000 questions', async () => {
    const driver = await createMemoryDriver();
    const services = await createAppServices(driver);
    const admin = await services.auth.register({
      username: 'perf.admin',
      email: 'perf.admin@example.test',
      password: 'PerfPass123!',
      confirmPassword: 'PerfPass123!',
    });

    const measurements: Measurement[] = [];
    for (const count of [100, 500, 1_000]) {
      const measurement = await measure(services, admin.id, count);
      measurements.push(measurement);
      console.info(
        `${count} questions: inspect ${measurement.inspectMs}ms, import ${measurement.importMs}ms, ` +
          `start ${measurement.startMs}ms, open ${measurement.openMs}ms, save ${measurement.saveAnswerMs}ms, ` +
          `submit ${measurement.submitMs}ms`,
      );

      // Generous upper bounds catch pathological regressions without making the
      // harness sensitive to normal CI variance.
      expect(measurement.inspectMs).toBeLessThan(30_000);
      expect(measurement.importMs).toBeLessThan(60_000);
      expect(measurement.startMs).toBeLessThan(30_000);
      expect(measurement.openMs).toBeLessThan(30_000);
      expect(measurement.submitMs).toBeLessThan(60_000);
    }

    const outputDir = path.resolve(process.cwd(), 'test-results');
    mkdirSync(outputDir, { recursive: true });
    writeFileSync(
      path.join(outputDir, 'perf-large-tests.json'),
      `${JSON.stringify({ measuredAt: new Date().toISOString(), measurements }, null, 2)}\n`,
    );
  });
});
