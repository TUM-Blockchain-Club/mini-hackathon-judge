import { teamNameInput } from './registration';
import {
  officialRubric,
  officialVersion,
  officialPoints,
  pitchCriteria,
} from '../judge/official';
import { trackGuide } from '../judge/guide';
import { standings, type TieDecision } from './standings';
import type { SubmissionReceipt, TeamRow } from './types';
import { db, InputError } from './db';
import { teamHash, newTeamCode } from './auth';
import { commitCutoff, focuses, ownTopicLimit } from './event';
import { cutoffArchive, type capture } from './artifacts';
import { rubricSchema, type Rubric } from '../judge/rubric';

export async function saveSubmission(
  team: string,
  title: string,
  focus: string,
  data: Awaited<ReturnType<typeof capture>>,
  ownTopicInput?: FormDataEntryValue | null,
  description: string | null = null,
): Promise<SubmissionReceipt> {
  if (!title.trim() || title.length > 100 || !Object.hasOwn(focuses, focus))
    throw new InputError('Enter a project title and select your focus.');
  let ownTopic: string | null = null;
  if (focus.endsWith('-own')) {
    ownTopic = typeof ownTopicInput === 'string' ? ownTopicInput.trim() : '';
    if (!ownTopic || ownTopic.length > ownTopicLimit || ownTopic.includes('\0'))
      throw new InputError(
        `Describe your team’s focus in up to ${ownTopicLimit} characters.`,
      );
  }
  return db().begin(async (tx) => {
    const [e] =
      await tx`SELECT deadline,started_at FROM fixture_d2f3cd84_event_settings WHERE singleton FOR SHARE`;
    if (!e.deadline || e.started_at)
      throw new InputError('Submissions are closed.', 409);
    const [s] =
      await tx`WITH stamp AS MATERIALIZED (SELECT clock_timestamp() AS accepted_at)
      INSERT INTO fixture_d2f3cd84_submissions(team_id,title,description,focus,own_topic,source,filename,content,digest,submitted_at)
      SELECT ${team},${title.trim()},${description},${focus},${ownTopic},${data.source},${data.filename},${data.bytes},${data.hash},accepted_at FROM stamp, fixture_d2f3cd84_event_settings
      WHERE singleton AND accepted_at <= deadline RETURNING id,submitted_at,digest,late`;
    if (!s) throw new InputError('The deadline has passed.', 409);
    return {
      id: s.id,
      date: s.submitted_at.toISOString(),
      digest: s.digest,
      late: s.late,
      title: title.trim(),
      description,
      commitUrl: data.source.startsWith('https://github.com/') ? data.source : null,
      focus,
      ownTopic,
    };
  });
}
export async function freezeBatch(
  officialOnly = false,
  target?: { model: string; snapshot: string; approvedGuide?: string },
) {
  return db().begin(async (tx) => {
    const [e] =
      await tx`SELECT *, clock_timestamp() AS stamp FROM fixture_d2f3cd84_event_settings WHERE singleton FOR UPDATE`;
    const model = target?.model ?? process.env.JUDGE_MODEL;
    const snapshot = target?.snapshot ?? process.env.JUDGE_SNAPSHOT_ID;
    if (target && e.started_at && e.snapshot !== snapshot)
      throw new InputError(
        'The frozen batch requires its original Cloud Run image.',
        409,
      );
    if (!e.started_at) {
      if (!e.deadline || +e.stamp <= +commitCutoff(e.deadline))
        throw new InputError(
          'Judging opens after the repository commit cutoff.',
          409,
        );
      if (!model || !snapshot || !process.env.GEMINI_API_KEY?.trim())
        throw new InputError(
          'Configure the OpenAI project key in GEMINI_API_KEY and the sandbox before starting.',
          503,
        );
      if (officialOnly && !target?.approvedGuide)
        throw new InputError('The approved private guide is required to start judging.', 503);
      if (target?.approvedGuide) {
        e.guide = target.approvedGuide;
        e.rubric = officialRubric;
        await tx`UPDATE fixture_d2f3cd84_event_settings SET guide=${target.approvedGuide},rubric=${tx.json(officialRubric)} WHERE singleton`;
      }
      const rubric = e.rubric ? rubricSchema.parse(e.rubric) : officialRubric;
      const official = rubric.version === officialVersion;
      if (officialOnly && !official)
        throw new InputError(
          'Official judging requires the approved event rubric.',
          409,
        );
      if (official && !e.guide)
        throw new InputError(
          'The approved judging guide is unavailable.',
          409,
        );
      const subs =
        await tx`SELECT DISTINCT ON(team_id) id,focus,source FROM fixture_d2f3cd84_submissions WHERE submitted_at <= ${e.deadline}::timestamptz OR late ORDER BY team_id,submitted_at DESC,id DESC`;
      if (!subs.length)
        throw new InputError('No submissions are available to judge.', 409);
      const cutoff = commitCutoff(e.deadline);
      // Bound simultaneous downloads. Persist each archive before taking the next.
      const pending = subs.values();
      async function freezeRepositories() {
        for (const s of pending) {
          let artifact = null;
          let issue: string | null = null;
          let judgedSource: string | null = null;
          if (s.source.startsWith('https://github.com/')) {
            try {
              artifact = await cutoffArchive(s.source, cutoff);
              judgedSource = artifact?.source ?? s.source;
            } catch (err) {
              issue = err instanceof InputError ? err.message : 'Could not resolve the repository at the commit cutoff.';
            }
          }
          const rules = official ? officialRubric.common : [...rubric.common, ...(rubric.focuses[s.focus] ?? [])];
          const guide = official ? trackGuide(e.guide, s.focus) : undefined;
          if (guide) {
            guide.instructions += `\nEvent timing for this batch overrides any example times above. Submission deadline: ${e.deadline.toISOString()}. Default-branch commit cutoff (inclusive): ${cutoff.toISOString()}. The server enforces submission eligibility. Score the project on rubric criteria only.`;
          }
          await tx`INSERT INTO fixture_d2f3cd84_judge_runs(submission_id,until_at,rubric,model,snapshot,phase,issue,archive_source,archive_digest,archive_content)
            VALUES(${s.id},${e.stamp},${tx.json({ version: rubric.version, criteria: rules, ...(guide ? { guide } : {}) })},${model!},${snapshot!},
              ${issue ? 'review' : 'queued'},${issue},${judgedSource},${artifact?.hash ?? null},${artifact?.bytes ?? null})`;
        }
      }
      await Promise.all(Array.from({ length: Math.min(subs.length, 3) }, freezeRepositories));
      await tx`UPDATE fixture_d2f3cd84_judge_runs SET until_at=statement_timestamp()+interval '15 minutes' WHERE submission_id IN ${tx(subs.map(s => s.id))}`;
      await tx`UPDATE fixture_d2f3cd84_event_settings SET started_at=${e.stamp},model=${model!},snapshot=${snapshot!} WHERE singleton`;
    }
    const jobs =
      await tx`SELECT id FROM fixture_d2f3cd84_judge_runs WHERE worker IS NULL AND phase='queued' AND until_at>clock_timestamp()`;
    return jobs.map((j) => String(j.id));
  });
}
