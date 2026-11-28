import { createHash } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { cloudLauncher, judgeModelId } from '@/judge/cloud';
import { db, InputError } from '@/lib/db';
import { failure } from '@/lib/http';
import { capture } from '@/lib/artifacts';
import { saveSubmission, freezeBatch } from '@/lib/fixture-store';

export const maxDuration = 120;
const runId = '7de0e007-eb85-4792-b822-82081b2e9dca';
const repository = 'https://github.com/ardatas/lightup-fee-comparison-rehearsal';
const expected = repository + '/commit/793942b4b41692fd7936f99be6c742d6f737da47';
const keys = createRemoteJWKSet(
  new URL('https://www.googleapis.com/oauth2/v3/certs'),
);
const audience = 'https://mini-hackathon-judge.vercel.app/api/fixture-control';
const builder = 'judge-build@tbc-mini-hackathon-judge.iam.gserviceaccount.com';

// A project operator can test the production dispatch path with a fixed fixture.
// This identity has no organizer capabilities and cannot start an event batch.
export async function POST(request: Request) {
  let stage = "auth";
  try {
    const token = request.headers
      .get('Authorization')
      ?.match(/^Bearer (\S+)$/)?.[1];
    if (!token) throw new InputError('Google operator identity required.', 401);
    const verified = await jwtVerify(token, keys, {
      issuer: 'https://accounts.google.com',
      audience,
      algorithms: ['RS256'],
    }).catch(() => null);
    if (
      verified?.payload.email !== builder ||
      verified.payload.email_verified !== true
    )
      throw new InputError('Invalid cloud operator identity.', 403);

    const action = new URL(request.url).searchParams.get('action');
    const sql = db();
    if (action === 'status') {
      const [exists] = await sql`SELECT to_regclass('fixture_7de0e007_judge_runs') IS NOT NULL AS present`;
      if (!exists.present) return Response.json({ present: false });
      const [run] = await sql`SELECT j.phase,j.worker,j.issue,j.points,j.scorecard,j.archive_source,j.archive_digest,
        j.rubric->'guide'->>'revision' AS guide_sha, j.model,j.snapshot,s.source,s.digest,
        e.started_at,j.until_at
        FROM fixture_7de0e007_judge_runs j JOIN fixture_7de0e007_submissions s ON s.id=j.submission_id
        CROSS JOIN fixture_7de0e007_event_settings e WHERE j.id=${runId}`;
      const evidence = await sql`SELECT ref,command,output FROM fixture_7de0e007_observations WHERE run_id=${runId} ORDER BY ref`;
      const [meter] = await sql`SELECT count(*) AS requests,sum(coalesce(settled_micros,ceiling_micros)) AS metered_micros FROM judge_token_charges WHERE run_id=${runId}`;
      return Response.json({ present:true, run, evidence, meter }, { headers: {'Cache-Control':'no-store'} });
    }
    if (action === 'cleanup') {
      await sql.begin(async tx => {
        const [exists] = await tx`SELECT to_regclass('fixture_7de0e007_judge_runs') IS NOT NULL AS present`;
        if (!exists.present) return;
        const active = await tx`SELECT id FROM fixture_7de0e007_judge_runs WHERE phase NOT IN ('complete','review') AND until_at>clock_timestamp() FOR UPDATE`;
        if (active.length) throw new InputError('Rehearsal still active.',409);
        await tx.unsafe('DROP TABLE fixture_7de0e007_observations, fixture_7de0e007_judge_runs, fixture_7de0e007_submissions, fixture_7de0e007_teams, fixture_7de0e007_event_settings');
      });
      return Response.json({removed:true});
    }
    if (action !== 'start') throw new InputError('Unknown rehearsal action.',400);
    if (Date.now() > Date.parse('2026-11-28T16:00:15.604244+00:00')) throw new InputError('Rehearsal dispatch expired.',410);
    stage = 'launcher';
    const launcher = await cloudLauncher();
    stage = 'guide';
    const guide = await launcher.approvedGuide();
    if (createHash('sha256').update(guide).digest('hex') !== 'd91b2b3c671a84b8f6cb325bd8e6bfb41858e8a7d56f305915986af2d85cbb40') throw new InputError('Unexpected rehearsal guide.',409);
    const form = new FormData();
    form.set('repository',repository);
    stage = 'capture';
    const data = await capture(form);
    if (data.source !== expected || data.hash !== '33d9b3fff65a1f316dde08cd47edfc61afbd45393bee8dc9bbead774fdfec166') throw new InputError('Sample commit changed.',409);
    const [team] = await sql.begin(async tx => {
      stage = 'create fixture tables';
      for (const name of ['event_settings','teams','submissions','judge_runs','observations']) {
        const table = 'fixture_7de0e007_' + name;
        await tx.unsafe('CREATE TABLE ' + table + ' (LIKE ' + name + ' INCLUDING ALL)');
        await tx.unsafe('ALTER TABLE ' + table + ' ENABLE ROW LEVEL SECURITY');
        await tx.unsafe('REVOKE ALL ON TABLE ' + table + ' FROM PUBLIC');
        const roles = await tx`SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated')`;
        for (const role of roles)
          await tx.unsafe('REVOKE ALL ON TABLE ' + table + ' FROM ' + role.rolname);
      }
      await tx`INSERT INTO fixture_7de0e007_event_settings(singleton) VALUES(true)`;
    stage = 'set run ID';
      await tx.unsafe("ALTER TABLE fixture_7de0e007_judge_runs ALTER COLUMN id SET DEFAULT '7de0e007-eb85-4792-b822-82081b2e9dca'::uuid");
      await tx`UPDATE fixture_7de0e007_event_settings SET deadline=clock_timestamp()+interval '1 hour' WHERE singleton`;
    stage = 'create fixture team';
      return tx`INSERT INTO fixture_7de0e007_teams(name,code_hash) VALUES ('Fee_Comparison_Fixture', 'synthetic-only') RETURNING id`;
    });
    stage = 'save sample';
    const receipt = await saveSubmission(team.id,'Pocket fee comparison','exchange-own',data,'Compare two synthetic exchanges for readers choosing a provider for a euro order.','Offline fee calculator and published reader table for two fictional providers.');
    // Move only the rehearsal intake clock forward to its commit cutoff.
    await sql.begin(async tx => {
      await tx`UPDATE fixture_7de0e007_submissions SET submitted_at=clock_timestamp()-interval '7 minutes' WHERE id=${receipt.id}`;
      await tx`UPDATE fixture_7de0e007_event_settings SET deadline=clock_timestamp()-interval '5 minutes 2 seconds' WHERE singleton`;
    });
    stage = 'freeze sample';
    const jobs = await freezeBatch(true,{model:judgeModelId,snapshot:launcher.snapshot,approvedGuide:guide});
    if (jobs.length !== 1 || jobs[0] !== runId) throw new InputError('Isolated fixture did not freeze.',409);
    stage = 'dispatch';
    const operation = await launcher.start(runId);
    return Response.json({runId,operation,source:data.source});
  } catch (err) {
    if (stage !== 'auth' && !(err instanceof InputError)) {
      const e=err as {code?:string;message?:string};
      return Response.json({stage,code:e.code,problem:e.code ? e.message?.slice(0,180) : 'Internal error'}, {status:503});
    }
    return failure(err);
  }
}
