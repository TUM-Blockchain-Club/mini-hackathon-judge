import { failure } from '@/lib/http';
import { sameOrigin, throttle } from '@/lib/auth';
import { InputError } from '@/lib/db';
import {
  authenticateTeam,
  currentTeam,
  otherTeams,
  setTeamCookie,
  signOutTeam,
} from '@/lib/rosters';
export async function GET(
  _: Request,
  { params }: RouteContext<'/api/team/[action]'>,
) {
  try {
    const { action } = await params;
    if (action !== 'me' && action !== 'directory')
      throw new InputError('Not found.', 404);
    const team = await currentTeam();
    if (!team) throw new InputError('Log in to view your team.', 401);
    return Response.json(action === 'me' ? team : await otherTeams(team.id), {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (err) {
    return failure(err);
  }
}
export async function POST(
  req: Request,
  { params }: RouteContext<'/api/team/[action]'>,
) {
  try {
    sameOrigin(req);
    const { action } = await params;
    if (action === 'logout') {
      await signOutTeam();
      return Response.json({ ok: true });
    }
    if (action === 'register')
      throw new InputError('New team signups are locked.', 403);
    if (action !== 'login') throw new InputError('Not found.', 404);
    await throttle(req, 'team-login', 40);
    const body = await req.json();
    await setTeamCookie(await authenticateTeam(body));
    return Response.json({ ok: true });
  } catch (err) {
    return failure(err);
  }
}
