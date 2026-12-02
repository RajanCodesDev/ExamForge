import { scoreQuestion } from '@/domain/questions';
import type {
  AnswerStatus,
  QuestionResponse,
  QuestionSnapshot,
} from '@/domain/questions/shared';
import { roundMarks } from '@/domain/questions/shared';

export interface QuestionResult {
  questionId: string;
  position: number;
  type: QuestionSnapshot['type'];
  sectionId: string;
  sectionTitle: string;
  tags: string[];
  maxMarks: number;
  status: AnswerStatus;
  marksAwarded: number;
  isPartial: boolean;
  selectedAnswer: QuestionResponse;
}

export interface SectionStat {
  sectionId: string;
  title: string;
  total: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  score: number;
  maxScore: number;
}

export interface TopicStat {
  topic: string;
  total: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  score: number;
  maxScore: number;
}

export interface AttemptResultComputation {
  totalScore: number;
  maxScore: number;
  percentage: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  accuracy: number;
  timeTakenSeconds: number;
  questionResults: QuestionResult[];
  sectionStats: SectionStat[];
  topicStats: TopicStat[];
}

interface MutableStat {
  total: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  score: number;
  maxScore: number;
}

function emptyStat(): MutableStat {
  return { total: 0, correct: 0, incorrect: 0, unanswered: 0, score: 0, maxScore: 0 };
}

function applyOutcome(stat: MutableStat, result: QuestionResult): void {
  stat.total += 1;
  stat.maxScore += result.maxMarks;
  stat.score += result.marksAwarded;
  if (result.status === 'correct') stat.correct += 1;
  else if (result.status === 'incorrect') stat.incorrect += 1;
  else stat.unanswered += 1;
}

function finalise(stat: MutableStat): MutableStat {
  return {
    ...stat,
    score: roundMarks(stat.score),
    maxScore: roundMarks(stat.maxScore),
  };
}

export function aggregateAttemptResult(
  snapshots: readonly QuestionSnapshot[],
  responses: Readonly<Record<string, unknown>>,
  timeTaken: number,
): AttemptResultComputation {
  const questionResults: QuestionResult[] = [];
  const sections = new Map<string, MutableStat & { title: string }>();
  const topics = new Map<string, MutableStat>();
  let correctCount = 0;
  let incorrectCount = 0;
  let unansweredCount = 0;
  let totalScore = 0;
  let maxScore = 0;

  for (const snapshot of snapshots) {
    const response = responses[snapshot.id];
    const outcome = scoreQuestion(
      snapshot,
      response,
      snapshot.resolvedNegativeMarks,
      snapshot.resolvedScoring,
    );

    const result: QuestionResult = {
      questionId: snapshot.id,
      position: snapshot.position,
      type: snapshot.type,
      sectionId: snapshot.sectionId,
      sectionTitle: snapshot.sectionTitle,
      tags: snapshot.tags,
      maxMarks: snapshot.marks,
      status: outcome.status,
      marksAwarded: outcome.marksAwarded,
      isPartial: outcome.isPartial,
      selectedAnswer: (response ?? null) as QuestionResponse,
    };
    questionResults.push(result);

    totalScore += outcome.marksAwarded;
    maxScore += snapshot.marks;
    if (outcome.status === 'correct') correctCount += 1;
    else if (outcome.status === 'incorrect') incorrectCount += 1;
    else unansweredCount += 1;

    const section = sections.get(snapshot.sectionId) ?? {
      ...emptyStat(),
      title: snapshot.sectionTitle,
    };
    applyOutcome(section, result);
    sections.set(snapshot.sectionId, section);

    const topicNames = [...new Set(snapshot.tags.length > 0 ? snapshot.tags : ['General'])];
    for (const topic of topicNames) {
      const stat = topics.get(topic) ?? emptyStat();
      applyOutcome(stat, result);
      topics.set(topic, stat);
    }
  }

  const attempted = correctCount + incorrectCount;
  const percentage = maxScore > 0 ? roundMarks((totalScore / maxScore) * 100) : 0;
  const accuracy = attempted > 0 ? roundMarks((correctCount / attempted) * 100) : 0;

  return {
    totalScore: roundMarks(totalScore),
    maxScore: roundMarks(maxScore),
    percentage,
    correctCount,
    incorrectCount,
    unansweredCount,
    accuracy,
    timeTakenSeconds: Math.max(0, Math.floor(timeTaken)),
    questionResults,
    sectionStats: [...sections.entries()]
      .map(([sectionId, stat]) => ({
        sectionId,
        title: stat.title,
        ...finalise(stat),
      }))
      .sort((a, b) => a.sectionId.localeCompare(b.sectionId)),
    topicStats: [...topics.entries()]
      .map(([topic, stat]) => ({ topic, ...finalise(stat) }))
      .sort((a, b) => b.total - a.total || a.topic.localeCompare(b.topic)),
  };
}

export function isPassed(percentage: number, totalScore: number, passingMarks: number): boolean {
  return passingMarks > 0 ? totalScore >= passingMarks : percentage >= 40;
}
