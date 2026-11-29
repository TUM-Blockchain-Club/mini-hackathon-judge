'use client';
import { useRouter } from 'next/navigation';
import { LockKeyhole } from 'lucide-react';
import { ParticipantBoard } from './participant-board';
import { Activity, useCallback, useEffect, useRef, useState } from 'react';
import { LoginForm, problem, send } from './registration/forms';
import { TeamDirectory } from './registration/team-directory';
import { Submission } from './submission';
import type { SubmissionReceipt } from '@/lib/types';

type Desk = {
  state: 'open' | 'closed' | 'pending' | 'unavailable';
  deadline?: string;
  commitDeadline?: string;
  team: { id: string; name: string } | null;
  receipt: SubmissionReceipt | null;
};

export function SubmissionDesk({ board }: { board: boolean }) {
  const router = useRouter();
  const [desk, setDesk] = useState<Desk | null>(null),
    [error, setError] = useState(''),
    [signingOut, setSigningOut] = useState(false),
    [directoryFor, setDirectoryFor] = useState<string | null>(null);
  const sequence = useRef(0);
  const previousTeam = useRef<string | undefined>(undefined);
  const refresh = useCallback(async () => {
    const request = ++sequence.current;
    try {
      const info = await send<Desk>('/api/submissions', 'GET');
      if (request === sequence.current) {
        if (previousTeam.current && previousTeam.current !== info.team?.id) {
          setDirectoryFor(null);
        }
        previousTeam.current = info.team?.id;
        setDesk(info);
        setError('');
      }
    } catch (err) {
      if (request === sequence.current) {
        setError(problem(err));
        setDesk(null);
      }
    }
  }, []);
  useEffect(() => {
    void refresh();
    window.addEventListener('focus', refresh);
    return () => {
      sequence.current++;
      window.removeEventListener('focus', refresh);
    };
  }, [refresh]);
  useEffect(() => {
    const next = desk?.state === 'open' ? desk.deadline : undefined;
    if (!next) return;
    const ms = Math.min(
      2_147_000_000,
      Math.max(1000, Date.parse(next) - Date.now() + 500),
    );
    const timer = setTimeout(refresh, ms);
    return () => clearTimeout(timer);
  }, [desk, refresh]);
  useEffect(() => {
    if (board && desk && !desk.team) router.replace('/submit');
  }, [board, desk, router]);
  async function identified() {
    await refresh();
    router.replace('/board');
  }
  async function logout() {
    setSigningOut(true);
    try {
      await send('/api/team/logout', 'POST');
      previousTeam.current = undefined;
      setDirectoryFor(null);
      setDesk((info) => info && { ...info, team: null, receipt: null });
      router.replace('/submit');
      await refresh();
    } catch (err) {
      setError(problem(err));
    } finally {
      setSigningOut(false);
    }
  }
  const team = desk?.team;
  return (
    <section className={board ? 'board-shell' : 'reg-card submission-card'}>
      <div className="submission-team">
        {team ? (
          <>
            <strong>{team.name}</strong>
            <div className="submission-access-actions">
              <button
                type="button"
                className="submission-action"
                aria-expanded={directoryFor === team.id}
                onClick={() =>
                  setDirectoryFor(directoryFor === team.id ? null : team.id)
                }
              >
                Other teams
              </button>
              <button
                type="button"
                className="submission-action"
                onClick={logout}
                disabled={signingOut}
              >
                Log out
              </button>
            </div>
          </>
        ) : !board ? (
          <strong className="signup-locked" id="signup">
            <LockKeyhole size={19} aria-hidden="true" />
            New team signups are locked
          </strong>
        ) : (
          <span role="status">
            {error ? 'Team access unavailable' : 'Loading team access…'}
          </span>
        )}
      </div>
      {team && directoryFor === team.id && <TeamDirectory key={team.id} />}
      {!board && desk && !team && (
        <LoginForm onSuccess={identified} />
      )}
      {error && (
        <p className="reg-error" role="alert">
          {error}{' '}
          <button type="button" className="submission-action" onClick={refresh}>
            Retry
          </button>
        </p>
      )}
      {board && team && desk && (
        <ParticipantBoard
          deadline={desk.deadline}
          commitDeadline={desk.commitDeadline}
          state={desk.state}
          receipt={desk.receipt}
        />
      )}
      {desk && team && (
        <Activity mode={board ? 'hidden' : 'visible'}>
          <Submission
            key={team.id}
            state={desk.state}
            commitDeadline={desk.commitDeadline}
            teamId={team.id}
            teamName={team.name}
            receipt={desk.receipt}
            onSubmitted={(receipt) => {
              setDesk((info) =>
                info?.team?.id === team.id ? { ...info, receipt } : info,
              );
              void refresh();
            }}
            refresh={refresh}
          />
        </Activity>
      )}
    </section>
  );
}
