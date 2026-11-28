import { InputError } from '../lib/db';
import { digest } from '../lib/artifacts';
export const eventGuideRevision = 'd91b2b3c671a84b8f6cb325bd8e6bfb41858e8a7d56f305915986af2d85cbb40';
const sections = {
  exchange: ['### 2.1', '### 2.2', 'EX-'],
  wallet: ['### 2.2', '### 2.3', 'WA-'],
  tax: ['### 2.3', '## 3.', 'TX-'],
} as const;
function part(text: string, from: string, to: string) {
  const start = text.indexOf('\n' + from),
    end = text.indexOf('\n' + to, start + 1);
  if (start < 0 || end <= start)
    throw new InputError('The guide is missing section ' + from + '.');
  return text.slice(start, end);
}
export function trackGuide(raw: string, focus: string) {
  const text = raw.replaceAll('\r\n', '\n');
  const key = focus.split('-')[0] as keyof typeof sections;
  if (!Object.hasOwn(sections, key))
    throw new InputError('Unknown judging track.');
  const [from, to, prefix] = sections[key];
  const track = part(text, from, to);
  const common = part(text, '## 1.', '### 2.1');
  const evidence = part(text, '## 3.', '## 4.');
  const sectionsText = common + track + evidence;
  const ids = [
    ...sectionsText.matchAll(/^\| ((?:R0-\d+|(?:EX|WA|TX)-[ABC]\d+)) \|/gm),
  ].map((m) => m[1]);
  if (
    new Set(ids).size !== ids.length ||
    !Array.from({ length: 8 }, (_, i) => 'R0-' + (i + 1)).every((id) =>
      ids.includes(id),
    ) ||
    !ids.some((id) => id.startsWith(prefix))
  )
    throw new InputError('Missing requirement tables in judging guide.');
  // Keep retired rows in the private document for its revision history only.
  const instructions = sectionsText.split('\n').filter((line) => !/^\| [A-Z0-9-]+ \| \[Retired\]/.test(line)).join('\n');
  const activeIds = ids.filter((id) => instructions.includes('| ' + id + ' |'));
  return { instructions, ids: activeIds, revision: digest(raw) };
}
export function validateGuide(raw: unknown) {
  if (
    typeof raw !== 'string' ||
    raw.length > 150000 ||
    !raw.includes('Internal Judging Guide')
  )
    throw new InputError('Choose the internal judging guide Markdown file.');
  for (const k of Object.keys(sections)) trackGuide(raw, k);
  return raw;
}
