// @vitest-environment jsdom
import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MarkdownContent } from '@/components/markdown/MarkdownContent';
import { buildQuestionSnapshots } from '@/domain/test/snapshots';
import { testDefinitionSchema } from '@/domain/test/schema';
import type { QuestionSnapshot } from '@/domain/questions/shared';
import { QuestionAnswerInput, QuestionPrompt } from '@/features/exam/QuestionView';
import { readSample } from '../helpers/samples';

const definition = testDefinitionSchema.parse(readSample('technical'));
const snapshots = buildQuestionSnapshots(definition, () => 0.42);

function snapshotOf(type: QuestionSnapshot['type']): QuestionSnapshot {
  const snapshot = snapshots.find((item) => item.type === type);
  if (!snapshot) throw new Error(`Missing ${type} snapshot`);
  return snapshot;
}

function Harness({
  question,
  onChange,
}: {
  question: QuestionSnapshot;
  onChange: (answer: unknown) => void;
}) {
  const [answer, setAnswer] = useState<unknown>(null);
  return (
    <QuestionAnswerInput
      question={question}
      answer={answer}
      onChange={(value) => {
        setAnswer(value);
        onChange(value);
      }}
    />
  );
}

describe('question renderers', () => {
  it('renders single-choice options and reports the selected option id', () => {
    const question = snapshotOf('single_choice');
    if (question.type !== 'single_choice') throw new Error('Wrong type');
    const onChange = vi.fn();
    render(<Harness question={question} onChange={onChange} />);
    const options = screen.getAllByRole('radio');
    expect(options).toHaveLength(question.options.length);
    const correct = question.options.find((option) => option.id === question.correctOptionId);
    if (!correct) throw new Error('Missing correct option');
    fireEvent.click(screen.getByRole('radio', { name: new RegExp(correct.text.replace(/`/g, ''), 'i') }));
    expect(onChange).toHaveBeenLastCalledWith({ optionId: correct.id });
  });

  it('reports multiple-choice selections as they are toggled', () => {
    const question = snapshotOf('multiple_choice');
    if (question.type !== 'multiple_choice') throw new Error('Wrong type');
    const onChange = vi.fn();
    render(<Harness question={question} onChange={onChange} />);
    fireEvent.click(screen.getByRole('checkbox', { name: /Atomicity/i }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Durability/i }));
    expect(onChange).toHaveBeenLastCalledWith({ optionIds: ['atomicity', 'durability'] });
    fireEvent.click(screen.getByRole('checkbox', { name: /Atomicity/i }));
    expect(onChange).toHaveBeenLastCalledWith({ optionIds: ['durability'] });
  });

  it('reports true or false as a boolean value', () => {
    const question = snapshotOf('true_false');
    if (question.type !== 'true_false') throw new Error('Wrong type');
    const onChange = vi.fn();
    render(<Harness question={question} onChange={onChange} />);
    fireEvent.click(screen.getByRole('radio', { name: 'False' }));
    expect(onChange).toHaveBeenLastCalledWith({ value: false });
    fireEvent.click(screen.getByRole('radio', { name: 'True' }));
    expect(onChange).toHaveBeenLastCalledWith({ value: true });
  });

  it('renders assertion-reason statements and reports the chosen option', () => {
    const question = snapshotOf('assertion_reason');
    if (question.type !== 'assertion_reason') throw new Error('Wrong type');
    const onChange = vi.fn();
    render(
      <>
        <QuestionPrompt question={question} />
        <Harness question={question} onChange={onChange} />
      </>,
    );
    expect(screen.getByText('Assertion')).toBeInTheDocument();
    expect(screen.getByText('Reason')).toBeInTheDocument();
    const assertionBlock = screen.getByText('Assertion').parentElement;
    expect(assertionBlock?.querySelector('code')?.textContent).toBe('SELECT');
    expect(assertionBlock?.textContent).toContain('An index can make a');
    expect(assertionBlock?.textContent).toContain('query faster.');
    const target = question.options.find((option) => option.id === question.correctOptionId);
    if (!target) throw new Error('Missing correct option');
    fireEvent.click(
      screen.getByRole('radio', { name: new RegExp(target.text.slice(0, 20), 'i') }),
    );
    expect(onChange).toHaveBeenLastCalledWith({ optionId: target.id });
  });

  it('reports matches as a left-to-right map', () => {
    const question = snapshotOf('match_the_following');
    if (question.type !== 'match_the_following') throw new Error('Wrong type');
    const onChange = vi.fn();
    render(<Harness question={question} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Match for s200'), { target: { value: 'ok' } });
    fireEvent.change(screen.getByLabelText('Match for s301'), { target: { value: 'moved' } });
    expect(onChange).toHaveBeenLastCalledWith({
      pairs: { s200: 'ok', s301: 'moved' },
    });
    fireEvent.change(screen.getByLabelText('Match for s301'), { target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith({ pairs: { s200: 'ok' } });
  });

  it('reorders items with keyboard-accessible move buttons', () => {
    const question = snapshotOf('ordering');
    if (question.type !== 'ordering') throw new Error('Wrong type');
    const onChange = vi.fn();
    render(<Harness question={question} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Move download up' }));
    expect(onChange).toHaveBeenLastCalledWith({
      order: ['download', 'request', 'hydrate', 'interact'],
    });
    fireEvent.click(screen.getByRole('button', { name: 'Move hydrate down' }));
    expect(onChange).toHaveBeenLastCalledWith({
      order: ['download', 'request', 'interact', 'hydrate'],
    });
  });
});

describe('rich question content', () => {
  it('renders Markdown tables, math, highlighted code, images, and Hindi text', () => {
    const content = [
      '| Concept | Value |',
      '| --- | --- |',
      '| Speed | $O(\\log n)$ |',
      '',
      '```ts',
      'const answer = 42;',
      '```',
      '',
      'हिन्दी में प्रश्न पाठ।',
      '',
      '![diagram](data:image/png;base64,iVBORw0KGgo=)',
    ].join('\n');
    const { container } = render(<MarkdownContent content={content} />);
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(container.querySelector('.katex')).not.toBeNull();
    expect(container.querySelector('pre code')).not.toBeNull();
    expect(screen.getByText('हिन्दी में प्रश्न पाठ।')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'diagram' })).toBeInTheDocument();
  });

  it('never renders raw HTML from imported content', () => {
    const { container } = render(
      <MarkdownContent content={'<script>alert(1)</script><b>not bold</b>'} />,
    );
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
    expect(container.textContent).toBe('');
  });
});
