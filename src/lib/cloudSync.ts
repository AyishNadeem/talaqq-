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
  writeBatch,
} from 'firebase/firestore';
import { getTodayKey, getWeekKey, MAX_STREAK_FREEZES } from './srs';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { HifzStore, ReviewRecord, WeakWordRecord } from '../types/hifz';

const DATE_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

function clampInt(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function clampNum(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

function safeDateKey(val: string | null | undefined, allowEmpty: boolean): string {
  if (!val) return allowEmpty ? '' : getTodayKey();
  return DATE_RE.test(val) ? val : allowEmpty ? '' : getTodayKey();
}

export function reviewDocId(reference: string): string {
  return reference.replace(':', '_');
}

export function weakWordDocId(key: string): string {
  return key.replace(/:/g, '_');
}

function buildProgressPayload(uid: string, store: HifzStore) {
  const pinnedSurahs = Array.from(
    new Set(
      store.pinnedSurahs
        .map((n) => clampInt(n, 1, 114))
        .filter((n) => n >= 1 && n <= 114)
    )
  ).slice(0, 114);

  const completedLessonIds = Array.from(
    new Set(
      Object.keys(store.completedLessons).filter(
        (id) => id.length >= 1 && id.length <= 64
      )
    )
  ).slice(0, 60);

  return {
    ownerId: uid,
    xp: clampInt(store.xp, 0, 10000000),
    todayXp: clampInt(store.todayXp, 0, 100000),
    dailyXpGoal: clampInt(store.dailyXpGoal, 10, 500),
    weeklyXp: clampInt(store.weeklyXp, 0, 1000000),
    weekKey: /^[0-9]{4}-W[0-9]{2}$/.test(store.weekKey) ? store.weekKey : getWeekKey(),
    streakDays: clampInt(store.streakDays, 0, 50000),
    streakFreezes: clampInt(store.streakFreezes, 0, MAX_STREAK_FREEZES),
    lastFreezeDate: safeDateKey(store.lastFreezeDate, true),
    lastPracticeDate: safeDateKey(store.lastPracticeDate, true),
    todayCount: clampInt(store.todayCount, 0, 10000),
    todayDate: safeDateKey(store.todayDate, false),
    dailyGoal: clampInt(store.dailyGoal, 1, 100),
    totalReviews: clampInt(store.totalReviews, 0, 10000000),
    pinnedSurahs,
    completedLessonIds,
  };
}

export interface LoadedCloudData {
  exists: boolean;
  store: Partial<HifzStore>;
  reviewIds: Set<string>;
  weakWordIds: Set<string>;
}

export async function loadCloudStore(uid: string): Promise<LoadedCloudData> {
  const userPath = `users/${uid}`;
  let exists = false;
  const store: Partial<HifzStore> = {};
  const reviewIds = new Set<string>();
  const weakWordIds = new Set<string>();

  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists()) {
      exists = true;
      const d = snap.data();
      const today = getTodayKey();
      const sameDay = d.todayDate === today;

      const completedLessons: HifzStore['completedLessons'] = {};
      if (Array.isArray(d.completedLessonIds)) {
        for (const id of d.completedLessonIds) {
          if (typeof id === 'string') {
            completedLessons[id] = { completedAt: Date.now(), bestScore: 100 };
          }
        }
      }

      const currentWeek = getWeekKey();
      const sameWeek = d.weekKey === currentWeek;
      store.xp = typeof d.xp === 'number' ? d.xp : 0;
      store.todayXp = sameDay && typeof d.todayXp === 'number' ? d.todayXp : 0;
      store.dailyXpGoal = typeof d.dailyXpGoal === 'number' ? d.dailyXpGoal : 50;
      store.weeklyXp = sameWeek && typeof d.weeklyXp === 'number' ? d.weeklyXp : 0;
      store.weekKey = currentWeek;
      store.streakDays = typeof d.streakDays === 'number' ? d.streakDays : 0;
      store.streakFreezes =
        typeof d.streakFreezes === 'number'
          ? clampInt(d.streakFreezes, 0, MAX_STREAK_FREEZES)
          : 1;
      store.lastFreezeDate =
        typeof d.lastFreezeDate === 'string' && d.lastFreezeDate.length > 0
          ? d.lastFreezeDate
          : null;
      store.lastPracticeDate =
        typeof d.lastPracticeDate === 'string' && d.lastPracticeDate.length > 0
          ? d.lastPracticeDate
          : null;
      store.todayCount = sameDay && typeof d.todayCount === 'number' ? d.todayCount : 0;
      store.todayDate = today;
      store.dailyGoal = typeof d.dailyGoal === 'number' ? d.dailyGoal : 5;
      store.totalReviews = typeof d.totalReviews === 'number' ? d.totalReviews : 0;
      store.pinnedSurahs = Array.isArray(d.pinnedSurahs) ? d.pinnedSurahs : [];
      store.completedLessons = completedLessons;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  if (exists) {
    const reviewsPath = `users/${uid}/reviews`;
    try {
      const q = query(
        collection(db, reviewsPath),
        where('ownerId', '==', uid),
        limit(500)
      );
      const snap = await getDocs(q);
      const reviews: Record<string, ReviewRecord> = {};
      snap.forEach((docSnap) => {
        reviewIds.add(docSnap.id);
        const d = docSnap.data();
        if (typeof d.reference === 'string') {
          reviews[d.reference] = {
            reference: d.reference,
            surahNumber: Number(d.surahNumber),
            numberInSurah: Number(d.numberInSurah),
            surahEnglishName: String(d.surahEnglishName ?? ''),
            intervalDays: Number(d.intervalDays ?? 0),
            ease: Number(d.ease ?? 2.3),
            repetitions: Number(d.repetitions ?? 0),
            nextDueAt: Number(d.nextDueAt ?? 0),
            lastReviewedAt: Number(d.lastReviewedAt ?? 0),
            lapses: Number(d.lapses ?? 0),
            mastered: Boolean(d.mastered),
          };
        }
      });
      store.reviews = reviews;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, reviewsPath);
    }

    const weakPath = `users/${uid}/weakWords`;
    try {
      const q = query(
        collection(db, weakPath),
        where('ownerId', '==', uid),
        limit(300)
      );
      const snap = await getDocs(q);
      const weakWords: Record<string, WeakWordRecord> = {};
      snap.forEach((docSnap) => {
        weakWordIds.add(docSnap.id);
        const d = docSnap.data();
        if (typeof d.key === 'string') {
          weakWords[d.key] = {
            key: d.key,
            reference: String(d.reference ?? ''),
            surahNumber: Number(d.surahNumber),
            ayahNumber: Number(d.ayahNumber),
            surahEnglishName: String(d.surahEnglishName ?? ''),
            wordIndex: Number(d.wordIndex ?? 0),
            arabicWord: String(d.arabicWord ?? ''),
            errorCount: Number(d.errorCount ?? 1),
            lastErrorType: String(d.lastErrorType ?? ''),
            lastSeenAt: Number(d.lastSeenAt ?? 0),
            resolved: Boolean(d.resolved),
          };
        }
      });
      store.weakWords = weakWords;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, weakPath);
    }
  }

  return { exists, store, reviewIds, weakWordIds };
}

export function mergeStores(local: HifzStore, cloud: Partial<HifzStore>): HifzStore {
  const today = getTodayKey();
  const reviews: Record<string, ReviewRecord> = { ...(cloud.reviews ?? {}) };
  for (const [ref, localRec] of Object.entries(local.reviews)) {
    const cloudRec = reviews[ref];
    if (!cloudRec || localRec.lastReviewedAt >= cloudRec.lastReviewedAt) {
      reviews[ref] = localRec;
    }
  }

  const weakWords: Record<string, WeakWordRecord> = { ...(cloud.weakWords ?? {}) };
  for (const [key, localW] of Object.entries(local.weakWords)) {
    const cloudW = weakWords[key];
    if (!cloudW || localW.lastSeenAt >= cloudW.lastSeenAt) {
      weakWords[key] = localW;
    }
  }

  const completedLessons: HifzStore['completedLessons'] = {
    ...(cloud.completedLessons ?? {}),
    ...local.completedLessons,
  };

  const pinnedSurahs = Array.from(
    new Set([...(cloud.pinnedSurahs ?? []), ...local.pinnedSurahs])
  ).slice(0, 114);

  const lastPracticeDate =
    [local.lastPracticeDate, cloud.lastPracticeDate]
      .filter((d): d is string => Boolean(d))
      .sort()
      .pop() ?? null;

  const currentWeek = getWeekKey();
  const lastFreezeDate =
    [local.lastFreezeDate, cloud.lastFreezeDate]
      .filter((d): d is string => Boolean(d))
      .sort()
      .pop() ?? null;

  return {
    reviews,
    completedLessons,
    weakWords,
    pinnedSurahs,
    xp: Math.max(local.xp, cloud.xp ?? 0),
    todayXp: Math.max(
      local.todayDate === today ? local.todayXp : 0,
      cloud.todayDate === today ? (cloud.todayXp ?? 0) : 0
    ),
    dailyXpGoal: local.dailyXpGoal || cloud.dailyXpGoal || 50,
    weeklyXp: Math.max(
      local.weekKey === currentWeek ? local.weeklyXp : 0,
      cloud.weekKey === currentWeek ? (cloud.weeklyXp ?? 0) : 0
    ),
    weekKey: currentWeek,
    streakDays: Math.max(local.streakDays, cloud.streakDays ?? 0),
    streakFreezes: Math.max(
      0,
      Math.min(MAX_STREAK_FREEZES, Math.max(local.streakFreezes, cloud.streakFreezes ?? 0))
    ),
    lastFreezeDate,
    lastPracticeDate,
    todayCount: Math.max(
      local.todayDate === today ? local.todayCount : 0,
      cloud.todayDate === today ? (cloud.todayCount ?? 0) : 0
    ),
    todayDate: today,
    dailyGoal: local.dailyGoal || cloud.dailyGoal || 5,
    totalReviews: Math.max(local.totalReviews, cloud.totalReviews ?? 0),
  };
}

export async function syncUserProgress(
  uid: string,
  store: HifzStore,
  existsInCloud: boolean
): Promise<void> {
  const path = `users/${uid}`;
  const payload = buildProgressPayload(uid, store);
  try {
    if (!existsInCloud) {
      await setDoc(doc(db, 'users', uid), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { ownerId: _ignored, ...mutableFields } = payload;
      await updateDoc(doc(db, 'users', uid), {
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(
      err,
      existsInCloud ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function syncReviewRecord(
  uid: string,
  rec: ReviewRecord,
  existsInCloud: boolean
): Promise<void> {
  const docId = reviewDocId(rec.reference);
  const path = `users/${uid}/reviews/${docId}`;
  const mutable = {
    surahEnglishName: rec.surahEnglishName.slice(0, 80) || `Chapter ${rec.surahNumber}`,
    intervalDays: clampNum(rec.intervalDays, 0, 3650),
    ease: clampNum(rec.ease, 1.0, 5.0),
    repetitions: clampInt(rec.repetitions, 0, 100000),
    nextDueAt: Math.max(0, Number(rec.nextDueAt) || 0),
    lastReviewedAt: Math.max(0, Number(rec.lastReviewedAt) || 0),
    lapses: clampInt(rec.lapses, 0, 100000),
    mastered: Boolean(rec.mastered),
  };
  try {
    if (!existsInCloud) {
      await setDoc(doc(db, 'users', uid, 'reviews', docId), {
        ownerId: uid,
        reference: rec.reference,
        surahNumber: clampInt(rec.surahNumber, 1, 114),
        numberInSurah: clampInt(rec.numberInSurah, 1, 286),
        ...mutable,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'users', uid, 'reviews', docId), {
        ...mutable,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(
      err,
      existsInCloud ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function syncWeakWordRecord(
  uid: string,
  w: WeakWordRecord,
  existsInCloud: boolean
): Promise<void> {
  const docId = weakWordDocId(w.key);
  const path = `users/${uid}/weakWords/${docId}`;
  const mutable = {
    arabicWord: w.arabicWord.slice(0, 120),
    errorCount: clampInt(w.errorCount, 1, 100000),
    lastErrorType: (w.lastErrorType || 'Flagged').slice(0, 80),
    lastSeenAt: Math.max(0, Number(w.lastSeenAt) || Date.now()),
    resolved: Boolean(w.resolved),
  };
  try {
    if (!existsInCloud) {
      await setDoc(doc(db, 'users', uid, 'weakWords', docId), {
        ownerId: uid,
        key: w.key,
        reference: w.reference,
        surahNumber: clampInt(w.surahNumber, 1, 114),
        ayahNumber: clampInt(w.ayahNumber, 1, 286),
        surahEnglishName: w.surahEnglishName.slice(0, 80) || `Chapter ${w.surahNumber}`,
        wordIndex: clampInt(w.wordIndex, 0, 500),
        ...mutable,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'users', uid, 'weakWords', docId), {
        ...mutable,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(
      err,
      existsInCloud ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function clearCloudStore(uid: string): Promise<void> {
  const reviewsPath = `users/${uid}/reviews`;
  const weakPath = `users/${uid}/weakWords`;
  try {
    const [revSnap, weakSnap] = await Promise.all([
      getDocs(query(collection(db, reviewsPath), where('ownerId', '==', uid), limit(500))),
      getDocs(query(collection(db, weakPath), where('ownerId', '==', uid), limit(300))),
    ]);
    const batch = writeBatch(db);
    revSnap.forEach((d) => batch.delete(d.ref));
    weakSnap.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    await deleteDoc(doc(db, 'users', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}`);
  }
}
