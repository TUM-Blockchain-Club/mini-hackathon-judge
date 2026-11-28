import test from 'node:test';
import assert from 'node:assert/strict';
import { draftRubric, rubricSchema, scoreCard } from '../judge/rubric';
import { capture, cutoffArchive } from '../lib/artifacts';

test('the nine focuses and three own-topic options share the 50-point scale and reject duplicate criteria', () => {
  const r = rubricSchema.parse(draftRubric);
  assert.equal(Object.keys(r.focuses).length, 12);
  const bad = structuredClone(r);
  bad.common[1].id = bad.common[0].id;
  assert.equal(rubricSchema.safeParse(bad).success, false);
  delete bad.focuses['tax-A'];
  assert.equal(rubricSchema.safeParse(bad).success, false);
});
test('scores are computed only from complete bounded rows with recorded evidence', () => {
  const criteria = [...draftRubric.common, ...draftRubric.focuses['tax-A']];
  const rows = criteria.map((c) => ({
    id: c.id,
    points: c.max - 1,
    reason: 'Partial match',
    evidence: [{ ref: 'r1', location: 'results.csv line 4' }],
  }));
  const refs = new Set(['r1']);
  assert.equal(scoreCard(criteria, { rows }, refs), 46);
  assert.throws(() => scoreCard(criteria, { rows: rows.slice(1) }, refs));
  assert.throws(() =>
    scoreCard(criteria, { rows: [rows[0], ...rows.slice(0, 3)] }, refs),
  );
  assert.throws(() =>
    scoreCard(
      criteria,
      { rows: [{ ...rows[0], points: 51 }, ...rows.slice(1)] },
      refs,
    ),
  );
  assert.throws(() => scoreCard(criteria, { rows }, new Set()));
});
test('accepts only public GitHub repository submissions', async (t) => {
  const form = new FormData();
  for (const url of ['https://example.com/a/b', 'https://github.com/../b', 'https://github.com/a/b/tree/main']) {
    form.set('repository', url);
    await assert.rejects(capture(form), /repository link/);
  }
  form.set('repository', 'https://github.com/example/project');
  form.set('file', new File(['example'], 'proof.txt'));
  await assert.rejects(capture(form), /repository link/);
  form.delete('file');
  const download = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 404 }));
  await assert.rejects(capture(form), /public/);
  download.mock.mockImplementation(async () => new Response('invalid archive'));
  await assert.rejects(capture(form), /archive/);
});

test('judging excludes commits after the inclusive Berlin cutoff and never falls back to HEAD', async (t) => {
  const source = 'https://github.com/example/project/commit/' + '1'.repeat(40);
  const cutoff = new Date('2026-11-28T17:05:00+01:00');
  let commits: unknown[] = [];
  const calls = t.mock.method(globalThis, 'fetch', async (input: string) => {
    assert.equal(new URL(input).searchParams.get('until'), '2026-11-28T16:05:00.000Z');
    return Response.json(commits);
  });
  await assert.rejects(cutoffArchive(source, cutoff), /No eligible commit/);
  commits = [{ sha: '1'.repeat(40), commit: { committer: { date: '2026-11-28T16:05:01Z' } } }];
  await assert.rejects(cutoffArchive(source, cutoff), /unverifiable/);
  commits = [{ sha: '1'.repeat(40), commit: { committer: { date: cutoff.toISOString() } } }];
  assert.equal(await cutoffArchive(source, cutoff), null);
  assert.equal(calls.mock.callCount(), 3);
});

test('calibrated credit agrees with the finding, effort checklist and applicability', async () => {
  const { checkCriterionConsistency } = await import('../judge/official');
  const evidence = [{ ref: 'V01-1', location: 'example.txt' }];
  const card = {
    correctnessFinding: 'changes_reader_conclusion' as const,
    efficiencyApplicable: true, juryQuestions: ['Show the result.'],
    rows: ['S1', 'S2', 'S3', 'S4'].map((id, i) => ({
      id, points: [0, 5, 15, 2.5][i], reason: 'Evidence reviewed', evidence,
    })),
    checks: [{ id: 'R0-7', checked: 'Effort', result: 'Update trigger', effect: 'Partial',
      label: 'independently verified' as const, credit: 'half' as const, violation: false, evidence }],
  };
  checkCriterionConsistency(card);
  assert.throws(() => checkCriterionConsistency({ ...card, correctnessFinding: 'partially_supported' }), /S1/);
  assert.throws(() => checkCriterionConsistency({ ...card, efficiencyApplicable: false }), /S4/);
  card.rows[3].points = 0;
  assert.throws(() => checkCriterionConsistency(card), /S4/);
  checkCriterionConsistency({ ...card, efficiencyApplicable: false,
    checks: [{ ...card.checks[0], label: 'not applicable', credit: 'not applicable' }] });
});
