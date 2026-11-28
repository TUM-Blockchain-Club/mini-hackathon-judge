import assert from 'node:assert/strict';
import test from 'node:test';
import { evidenceExcerpt, missingPasses } from '../judge/inspection';

test('duplicate observations cannot replace an omitted inspection or verification pass', () => {
  const refs = ['inventory', 'I01-1', 'I01-2', 'I02-1', 'I03-1', 'I05-2', 'V01-1', 'V02-1'];
  assert.deepEqual(missingPasses(refs.map(ref => ({ ref }))), ['I04', 'V03']);
  assert.deepEqual(missingPasses([...refs, 'I04-1', 'V03-2'].map(ref => ({ ref }))), []);
});

test('bounded evidence keeps the exit status and trailing test failure', () => {
  const text = 'exit 1\n' + 'test output\n'.repeat(300) + 'FAILED (failures=1)';
  const excerpt = evidenceExcerpt(text, 160);
  assert.equal(excerpt.length, 160);
  assert.ok(excerpt.startsWith('exit 1\n'));
  assert.ok(excerpt.endsWith('FAILED (failures=1)'));
  assert.equal(evidenceExcerpt('exit 0\nok', 160), 'exit 0\nok');
});
