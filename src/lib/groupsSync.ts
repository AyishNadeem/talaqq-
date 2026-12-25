import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { getEffectiveWeeklyXp, getWeekKey } from './srs';
import type { HifzStore } from '../types/hifz';

export interface JoinedGroupLink {
  groupId: string;
  groupName: string;
}

export interface GroupMemberRow {
  ownerId: string;
  groupId: string;
  displayName: string;
  xp: number;
  streakDays: number;
  todayXp: number;
  weeklyXp: number;
  weekKey: string;
  versesPracticed: number;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateInviteCode(): string {
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

function safeDisplayName(raw: string | null | undefined): string {
  const cleaned = (raw ?? '').trim().slice(0, 40);
  return cleaned || 'Learner';
}

function clampInt(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, Math.round(val)));
}

export async function listUserGroups(uid: string): Promise<JoinedGroupLink[]> {
  const path = `users/${uid}/groups`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(20)
    );
    const snap = await getDocs(q);
    const list: JoinedGroupLink[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      if (typeof d.groupId === 'string' && typeof d.groupName === 'string') {
        list.push({ groupId: d.groupId, groupName: d.groupName });
      }
    });
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createStudyGroup(params: {
  uid: string;
  displayName: string;
  groupName: string;
  store: HifzStore;
}): Promise<JoinedGroupLink> {
  const name = params.groupName.trim().slice(0, 60);
  if (name.length < 2) {
    throw new Error('Please enter a group name (at least 2 characters).');
  }
  const code = generateInviteCode();
  const groupPath = `groups/${code}`;

  try {
    await setDoc(doc(db, 'groups', code), {
      groupId: code,
      name,
      creatorId: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, groupPath);
  }

  await joinMemberDoc(code, params.uid, params.displayName, params.store);
  await saveUserGroupLink(params.uid, code, name);
  return { groupId: code, groupName: name };
}

export async function joinStudyGroupByCode(params: {
  uid: string;
  displayName: string;
  rawCode: string;
  store: HifzStore;
}): Promise<JoinedGroupLink> {
  const code = params.rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== 6) {
    throw new Error('Invite codes are 6 letters or numbers (for example, NUR428).');
  }

  const groupPath = `groups/${code}`;
  let groupName = '';
  try {
    const snap = await getDoc(doc(db, 'groups', code));
    if (!snap.exists()) {
      throw new Error(`No group found with code "${code}". Check the code and try again.`);
    }
    groupName = String(snap.data().name ?? code).slice(0, 60);
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('No group found')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.GET, groupPath);
  }

  await joinMemberDoc(code, params.uid, params.displayName, params.store);
  await saveUserGroupLink(params.uid, code, groupName);
  return { groupId: code, groupName };
}

async function joinMemberDoc(
  groupId: string,
  uid: string,
  displayName: string,
  store: HifzStore
): Promise<void> {
  const memberPath = `groups/${groupId}/members/${uid}`;
  const versesPracticed = clampInt(Object.keys(store.reviews).length, 0, 7000);
  const name = safeDisplayName(displayName);
  const currentWeek = getWeekKey();
  const stats = {
    displayName: name,
    xp: clampInt(store.xp, 0, 10000000),
    streakDays: clampInt(store.streakDays, 0, 50000),
    todayXp: clampInt(store.todayXp, 0, 100000),
    weeklyXp: clampInt(getEffectiveWeeklyXp(store), 0, 1000000),
    weekKey: currentWeek,
    versesPracticed,
  };

  try {
    const existing = await getDoc(doc(db, 'groups', groupId, 'members', uid));
    if (!existing.exists()) {
      await setDoc(doc(db, 'groups', groupId, 'members', uid), {
        ownerId: uid,
        groupId,
        ...stats,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'groups', groupId, 'members', uid), {
        ...stats,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, memberPath);
  }
}

async function saveUserGroupLink(
  uid: string,
  groupId: string,
  groupName: string
): Promise<void> {
  const linkPath = `users/${uid}/groups/${groupId}`;
  try {
    const existing = await getDoc(doc(db, 'users', uid, 'groups', groupId));
    if (!existing.exists()) {
      await setDoc(doc(db, 'users', uid, 'groups', groupId), {
        ownerId: uid,
        groupId,
        groupName: groupName.slice(0, 60),
        joinedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, linkPath);
  }
}

export async function fetchGroupMembers(groupId: string): Promise<GroupMemberRow[]> {
  const path = `groups/${groupId}/members`;
  try {
    const q = query(
      collection(db, path),
      where('groupId', '==', groupId),
      limit(50)
    );
    const snap = await getDocs(q);
    const currentWeek = getWeekKey();
    const rows: GroupMemberRow[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      const rowWeek = typeof d.weekKey === 'string' ? d.weekKey : '';
      const weeklyXp = rowWeek === currentWeek ? Number(d.weeklyXp ?? 0) : 0;
      rows.push({
        ownerId: String(d.ownerId ?? docSnap.id),
        groupId: String(d.groupId ?? groupId),
        displayName: String(d.displayName ?? 'Learner'),
        xp: Number(d.xp ?? 0),
        streakDays: Number(d.streakDays ?? 0),
        todayXp: Number(d.todayXp ?? 0),
        weeklyXp,
        weekKey: rowWeek,
        versesPracticed: Number(d.versesPracticed ?? 0),
      });
    });
    return rows.sort((a, b) => b.xp - a.xp);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function syncMemberProgressToGroups(
  uid: string,
  displayName: string,
  store: HifzStore,
  groups: JoinedGroupLink[]
): Promise<void> {
  if (groups.length === 0) return;
  await Promise.all(
    groups.map((g) => joinMemberDoc(g.groupId, uid, displayName, store).catch(() => undefined))
  );
}

export async function leaveStudyGroup(uid: string, groupId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'groups', groupId, 'members', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `groups/${groupId}/members/${uid}`);
  }
  try {
    await deleteDoc(doc(db, 'users', uid, 'groups', groupId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/groups/${groupId}`);
  }
}
