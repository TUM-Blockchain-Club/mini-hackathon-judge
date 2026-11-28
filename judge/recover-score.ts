import { randomUUID } from 'node:crypto';
import { db, InputError } from '../lib/db';
import { grade, type Evidence } from './model';

// The sandbox has finished. Reuse its observations and the frozen scorecard rules.
export async function recoverScore(id: string) {
  const sql = db();
  const owner = 'score-retry-' + randomUUID();
  const [run] = await sql`UPDATE judge_runs j SET phase='scoring',worker=${owner},
    until_at=clock_timestamp()+interval '4 minutes'
    FROM submissions s WHERE j.id=${id} AND s.id=j.submission_id AND j.phase='review'
    AND j.points IS NULL AND j.scorecard IS NULL AND j.jury_review IS NULL
    AND j.worker IS NOT NULL AND j.issue LIKE 'Final scoring:%'
    RETURNING j.rubric,j.model,j.snapshot,j.until_at,s.focus,s.own_topic`;
  if (!run)
    throw new InputError('Only an interrupted final scorecard can be retried from saved evidence.', 409);
  try {
    const evidence = await sql<Evidence[]>`SELECT ref,command,output FROM observations
      WHERE run_id=${id} ORDER BY ref`;
    const { points, output } = await grade({
      id, owner, model: run.model, snapshot: run.snapshot, focus: run.focus,
      participantTopic: run.own_topic, criteria: run.rubric.criteria, guide: run.rubric.guide,
      until: +run.until_at,
    }, evidence, 'recovery');
    const saved = await sql`UPDATE judge_runs SET points=${points},scorecard=${sql.json(output)},
      phase='complete',issue=NULL WHERE id=${id} AND worker=${owner} AND phase='scoring'
      AND until_at>clock_timestamp() RETURNING id`;
    if (!saved.length) throw new InputError('Scoring retry expired.', 409);
    return points;
  } catch (error) {
    const detail = error instanceof InputError ? error.message : error instanceof Error ? error.name : 'Unknown error';
    await sql`UPDATE judge_runs SET phase='review',issue=${'Final scoring: ' + detail}
      WHERE id=${id} AND worker=${owner} AND phase='scoring'`;
    throw error;
  }
}
