import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Flame,
  LogIn,
  RefreshCw,
  UserMinus,
  Users,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  createStudyGroup,
  fetchGroupMembers,
  joinStudyGroupByCode,
  leaveStudyGroup,
  listUserGroups,
  type GroupMemberRow,
  type JoinedGroupLink,
} from '../lib/groupsSync';
import type { HifzStore } from '../types/hifz';

interface GroupsViewProps {
  user: User | null;
  store: HifzStore;
  onSignIn: () => void;
  onGroupsChanged: (groups: JoinedGroupLink[]) => void;
}

export function GroupsView({
  user,
  store,
  onSignIn,
  onGroupsChanged,
}: GroupsViewProps) {
  const [groups, setGroups] = useState<JoinedGroupLink[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [members, setMembers] = useState<GroupMemberRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const [newGroupName, setNewGroupName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [boardView, setBoardView] = useState<'week' | 'all'>('week');

  const displayName = user?.displayName?.split(' ')[0] || user?.email?.split('@')[0] || 'Learner';

  const loadMembers = useCallback(async (groupId: string) => {
    setRefreshing(true);
    setError(null);
    try {
      const list = await fetchGroupMembers(groupId);
      setMembers(list);
    } catch {
      setError('Could not load group progress right now.');
    } finally {
      setRefreshing(false);
    }
  }, []);

  const loadGroups = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const list = await listUserGroups(user.uid);
      setGroups(list);
      onGroupsChanged(list);
      const nextSelected =
        selectedGroupId && list.some((g) => g.groupId === selectedGroupId)
          ? selectedGroupId
          : list[0]?.groupId ?? null;
      setSelectedGroupId(nextSelected);
      if (nextSelected) {
        await loadMembers(nextSelected);
      } else {
        setMembers([]);
      }
    } catch {
      setError('Could not load your study groups.');
    } finally {
      setLoading(false);
    }
  }, [user, selectedGroupId, loadMembers, onGroupsChanged]);

  useEffect(() => {
    if (user && user.emailVerified) {
      void loadGroups();
    } else {
      setGroups([]);
      setMembers([]);
      setSelectedGroupId(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, user?.emailVerified]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSubmitting(true);
    setError(null);
    setStatusNote(null);
    try {
      const created = await createStudyGroup({
        uid: user.uid,
        displayName,
        groupName: newGroupName,
        store,
      });
      setNewGroupName('');
      const next = [...groups, created];
      setGroups(next);
      onGroupsChanged(next);
      setSelectedGroupId(created.groupId);
      setStatusNote(`Created "${created.groupName}". Share code ${created.groupId} with family or friends.`);
      await loadMembers(created.groupId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create group.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSubmitting(true);
    setError(null);
    setStatusNote(null);
    try {
      const joined = await joinStudyGroupByCode({
        uid: user.uid,
        displayName,
        rawCode: joinCode,
        store,
      });
      setJoinCode('');
      const exists = groups.some((g) => g.groupId === joined.groupId);
      const next = exists ? groups : [...groups, joined];
      setGroups(next);
      onGroupsChanged(next);
      setSelectedGroupId(joined.groupId);
      setStatusNote(`Joined "${joined.groupName}"!`);
      await loadMembers(joined.groupId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join group.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLeave = async (groupId: string) => {
    if (!user) return;
    setSubmitting(true);
    setError(null);
    try {
      await leaveStudyGroup(user.uid, groupId);
      const next = groups.filter((g) => g.groupId !== groupId);
      setGroups(next);
      onGroupsChanged(next);
      const nextId = next[0]?.groupId ?? null;
      setSelectedGroupId(nextId);
      if (nextId) await loadMembers(nextId);
      else setMembers([]);
      setStatusNote('Left the group.');
    } catch {
      setError('Could not leave the group right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => undefined);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const selectedGroup = groups.find((g) => g.groupId === selectedGroupId) ?? null;

  const displayedMembers = [...members].sort((a, b) =>
    boardView === 'week' ? b.weeklyXp - a.weeklyXp || b.xp - a.xp : b.xp - a.xp
  );
  const weeklyGroupXp = members.reduce((sum, m) => sum + m.weeklyXp, 0);
  const topWeeklyMember = [...members].sort((a, b) => b.weeklyXp - a.weeklyXp)[0] ?? null;
  const longestStreakMember = [...members].sort((a, b) => b.streakDays - a.streakDays)[0] ?? null;

  return (
    <section className="mx-auto max-w-4xl px-4 pb-24 pt-8 sm:px-6 lg:px-8">
      <div className="border-b border-[#DDD8CE] pb-6">
        <p className="text-xs font-semibold text-[#1D7A4E]">Family &amp; Study Circles</p>
        <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-[#171916] sm:text-4xl">
          Memorize together.
        </h1>
        <p className="mt-1.5 max-w-xl text-sm text-[#585A54]">
          Share a private 6-character code with family, friends, or your study group to see daily streaks, XP, and verses practiced side by side.
        </p>
      </div>

      {!user ? (
        <div className="mt-8 rounded-2xl border-2 border-[#E4E0D6] border-b-[4px] bg-[#FFFFFF] p-10 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EAF5EF] text-[#1D7A4E]">
            <Users className="h-7 w-7" />
          </div>
          <h2 className="mt-4 font-display text-2xl font-bold text-[#171916]">
            Sign in to join a group
          </h2>
          <p className="mx-auto mt-2 max-w-sm text-sm text-[#5A5D56]">
            Only your first name, streak, XP, and verses practiced are shared with people inside your group — never your email.
          </p>
          <button
            type="button"
            onClick={onSignIn}
            className="mt-6 inline-flex min-h-[48px] items-center gap-2 rounded-xl border-b-[4px] border-[#155B3A] bg-[#1D7A4E] px-6 py-2.5 text-sm font-bold text-white cursor-pointer hover:bg-[#16643F]"
          >
            <LogIn className="h-4 w-4" />
            Sign in with Google
          </button>
        </div>
      ) : (
        <div className="mt-6 space-y-6">
          {statusNote && (
            <p className="rounded-xl border border-[#C8DFD3] bg-[#F2F8F5] px-4 py-2.5 text-xs font-medium text-[#155B3A]">
              {statusNote}
            </p>
          )}
          {error && (
            <p className="rounded-xl border border-[#C84336]/30 bg-[#FDF2F2] px-4 py-2.5 text-xs text-[#992F24]">
              {error}
            </p>
          )}

          {/* Create or Join Cards */}
          <div className="grid gap-4 sm:grid-cols-2">
            <form
              onSubmit={handleCreate}
              className="rounded-2xl border-2 border-[#E4E0D6] border-b-[4px] bg-[#FFFFFF] p-5"
            >
              <h2 className="text-sm font-bold text-[#171916]">Create a group</h2>
              <p className="mt-0.5 text-xs text-[#787A72]">
                Start a circle and share the invite code.
              </p>
              <div className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  maxLength={60}
                  placeholder="e.g. Family Hifz Circle"
                  className="min-h-[42px] flex-1 rounded-xl border-2 border-[#E4E0D6] bg-[#F9F8F5] px-3 text-sm text-[#171916] focus:border-[#1D7A4E] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={submitting || newGroupName.trim().length < 2}
                  className="min-h-[42px] rounded-xl border-b-[3px] border-[#155B3A] bg-[#1D7A4E] px-4 text-xs font-bold text-white cursor-pointer disabled:opacity-45"
                >
                  Create
                </button>
              </div>
            </form>

            <form
              onSubmit={handleJoin}
              className="rounded-2xl border-2 border-[#E4E0D6] border-b-[4px] bg-[#FFFFFF] p-5"
            >
              <h2 className="text-sm font-bold text-[#171916]">Join with a code</h2>
              <p className="mt-0.5 text-xs text-[#787A72]">
                Enter the 6-character code someone shared.
              </p>
              <div className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  maxLength={6}
                  placeholder="NUR428"
                  className="min-h-[42px] flex-1 rounded-xl border-2 border-[#E4E0D6] bg-[#F9F8F5] px-3 font-mono text-sm uppercase tracking-widest text-[#171916] focus:border-[#1D7A4E] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={submitting || joinCode.trim().length < 6}
                  className="min-h-[42px] rounded-xl border-2 border-[#1D7A4E] bg-[#EAF5EF] px-4 text-xs font-bold text-[#1D7A4E] cursor-pointer hover:bg-[#DCEFE5] disabled:opacity-45"
                >
                  Join
                </button>
              </div>
            </form>
          </div>

          {/* Group Selector & Shared Progress Board */}
          {loading ? (
            <div className="rounded-2xl border-2 border-[#E4E0D6] bg-[#FFFFFF] p-12 text-center">
              <p className="text-sm text-[#5A5D56]">Loading your groups…</p>
            </div>
          ) : groups.length === 0 ? (
            <div className="rounded-2xl border-2 border-[#E4E0D6] bg-[#FFFFFF] p-10 text-center">
              <p className="font-display text-xl text-[#171916]">
                No groups yet
              </p>
              <p className="mt-1 text-xs text-[#5A5D56]">
                Create one above or enter a friend&apos;s 6-character code to get started.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {groups.length > 1 && (
                <div className="flex flex-wrap gap-2">
                  {groups.map((g) => (
                    <button
                      key={g.groupId}
                      type="button"
                      onClick={() => {
                        setSelectedGroupId(g.groupId);
                        void loadMembers(g.groupId);
                      }}
                      className={`min-h-[38px] rounded-xl border-2 px-3.5 py-1 text-xs font-semibold cursor-pointer ${
                        selectedGroupId === g.groupId
                          ? 'border-[#1D7A4E] bg-[#EAF5EF] text-[#1D7A4E]'
                          : 'border-[#E4E0D6] bg-[#FFFFFF] text-[#5A5D56]'
                      }`}
                    >
                      {g.groupName}
                    </button>
                  ))}
                </div>
              )}

              {selectedGroup && (
                <section className="rounded-2xl border-2 border-[#E4E0D6] border-b-[4px] bg-[#FFFFFF] p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F0EDE5] pb-4">
                    <div>
                      <h2 className="font-display text-2xl font-bold text-[#171916]">
                        {selectedGroup.groupName}
                      </h2>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#5A5D56]">
                        <span>Invite code:</span>
                        <span className="rounded-md bg-[#F3F1EC] px-2 py-0.5 font-mono font-semibold tracking-wider text-[#171916]">
                          {selectedGroup.groupId}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyCode(selectedGroup.groupId)}
                          className="inline-flex items-center gap-1 font-semibold text-[#1D7A4E] cursor-pointer hover:underline"
                        >
                          {copiedCode ? (
                            <>
                              <Check className="h-3.5 w-3.5" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              Copy
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void loadMembers(selectedGroup.groupId)}
                        disabled={refreshing}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-[#DDD8CE] bg-[#F9F8F5] px-3 py-1 text-xs font-semibold text-[#5A5D56] cursor-pointer hover:text-[#171916]"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                        Refresh
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleLeave(selectedGroup.groupId)}
                        disabled={submitting}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-[#DDD8CE] bg-[#FFFFFF] px-3 py-1 text-xs font-medium text-[#787A72] cursor-pointer hover:border-[#C84336]/40 hover:text-[#C84336]"
                      >
                        <UserMinus className="h-3.5 w-3.5" />
                        Leave
                      </button>
                    </div>
                  </div>

                  {/* Weekly Group Highlights Strip */}
                  {members.length > 0 && (
                    <div className="mt-4 grid gap-3 border-b border-[#F0EDE5] pb-4 sm:grid-cols-3">
                      <div className="rounded-xl bg-[#F9F8F5] px-4 py-3">
                        <p className="text-[11px] font-medium text-[#787A72]">
                          Group this week
                        </p>
                        <p className="mt-0.5 font-mono text-lg font-bold text-[#1D7A4E] tabular-nums">
                          {weeklyGroupXp} XP
                        </p>
                      </div>
                      <div className="rounded-xl bg-[#F9F8F5] px-4 py-3">
                        <p className="text-[11px] font-medium text-[#787A72]">
                          Top this week
                        </p>
                        <p className="mt-0.5 truncate text-sm font-bold text-[#171916]">
                          {topWeeklyMember && topWeeklyMember.weeklyXp > 0
                            ? `${topWeeklyMember.displayName} · ${topWeeklyMember.weeklyXp} XP`
                            : 'Start practicing'}
                        </p>
                      </div>
                      <div className="rounded-xl bg-[#F9F8F5] px-4 py-3">
                        <p className="text-[11px] font-medium text-[#787A72]">
                          Longest streak
                        </p>
                        <p className="mt-0.5 truncate text-sm font-bold text-[#B55414]">
                          {longestStreakMember && longestStreakMember.streakDays > 0
                            ? `${longestStreakMember.displayName} · ${longestStreakMember.streakDays}d`
                            : 'No streaks yet'}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* This Week / All Time Toggle */}
                  <div className="mt-4 flex items-center justify-between gap-3">
                    <p className="text-xs font-medium text-[#5A5D56]">
                      {boardView === 'week'
                        ? 'Ranked by XP earned since Monday'
                        : 'Ranked by total lifetime XP'}
                    </p>
                    <div className="inline-flex rounded-xl bg-[#EFECE6] p-0.5">
                      <button
                        type="button"
                        onClick={() => setBoardView('week')}
                        className={`rounded-[10px] px-3 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                          boardView === 'week'
                            ? 'bg-[#FFFFFF] text-[#1D7A4E] shadow-xs'
                            : 'text-[#5A5D56] hover:text-[#171916]'
                        }`}
                      >
                        This week
                      </button>
                      <button
                        type="button"
                        onClick={() => setBoardView('all')}
                        className={`rounded-[10px] px-3 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                          boardView === 'all'
                            ? 'bg-[#FFFFFF] text-[#1D7A4E] shadow-xs'
                            : 'text-[#5A5D56] hover:text-[#171916]'
                        }`}
                      >
                        All time
                      </button>
                    </div>
                  </div>

                  {/* Shared Progress List */}
                  <div className="mt-3 divide-y divide-[#F0EDE5]">
                    {displayedMembers.map((m, idx) => {
                      const isMe = m.ownerId === user.uid;
                      return (
                        <div
                          key={m.ownerId}
                          className={`flex flex-wrap items-center justify-between gap-3 py-3.5 ${
                            isMe ? 'rounded-xl bg-[#F2F8F5] px-3 -mx-3' : ''
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="w-6 text-center font-mono text-xs font-semibold text-[#787A72] tabular-nums">
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold text-[#171916]">
                                {m.displayName}
                                {isMe && (
                                  <span className="ml-1.5 text-xs font-normal text-[#1D7A4E]">
                                    (you)
                                  </span>
                                )}
                              </p>
                              <p className="text-xs text-[#787A72] tabular-nums">
                                {m.versesPracticed} verses practiced · +{m.todayXp} XP today
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-4 text-xs font-semibold tabular-nums">
                            <span className="inline-flex items-center gap-1 text-[#D9681A]">
                              <Flame className="h-3.5 w-3.5" />
                              {m.streakDays}d
                            </span>
                            <span className="text-[#1D7A4E]">
                              {boardView === 'week' ? `${m.weeklyXp} XP` : `${m.xp} XP`}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
