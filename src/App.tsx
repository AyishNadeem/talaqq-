import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { DrillsView } from './components/DrillsView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FullCheckView } from './components/FullCheckView';
import { GroupsView } from './components/GroupsView';
import { Header } from './components/Header';
import { LibraryView } from './components/LibraryView';
import { MushafView } from './components/MushafView';
import { PathView } from './components/PathView';
import { PracticeView } from './components/PracticeView';
import { ReviewView } from './components/ReviewView';
import { TajweedGuideView } from './components/TajweedGuideView';
import {
  clearCloudStore,
  loadCloudStore,
  mergeStores,
  reviewDocId,
  syncReviewRecord,
  syncUserProgress,
  syncWeakWordRecord,
  weakWordDocId,
} from './lib/cloudSync';
import { auth, googleProvider } from './lib/firebase';
import {
  listUserGroups,
  syncMemberProgressToGroups,
  type JoinedGroupLink,
} from './lib/groupsSync';
import { fetchSurahBundle, fetchSurahList } from './lib/quranApi';
import {
  addXpToStore,
  createEmptyStore,
  getActiveWeakWords,
  getDueReviews,
  loadStore,
  markLessonCompleted,
  recordVerseGrade,
  recordWeakWord,
  resolveWeakWord,
  saveStore,
  togglePinnedSurah,
} from './lib/srs';
import type {
  AppTab,
  FullCheckTarget,
  HifzStore,
  LessonNode,
  RecallGrade,
  RecallMode,
  SurahBundle,
  SurahMeta,
} from './types/hifz';

function AppInner() {
  const [activeTab, setActiveTab] = useState<AppTab>('path');
  const [reviewFocus, setReviewFocus] = useState<'due' | 'tricky'>('due');
  const [inLessonView, setInLessonView] = useState(false);
  const [fullCheckTarget, setFullCheckTarget] = useState<FullCheckTarget | null>(null);
  const [activeLesson, setActiveLesson] = useState<LessonNode | null>(null);
  const [lessonCompleteInfo, setLessonCompleteInfo] = useState<{
    title: string;
    xpEarned: number;
  } | null>(null);

  const [store, setStore] = useState<HifzStore>(loadStore);
  const storeRef = useRef<HifzStore>(store);
  storeRef.current = store;

  // Firebase Auth & Cloud Sync state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const cloudMetaRef = useRef<{
    uid: string | null;
    docExists: boolean;
    reviewIds: Set<string>;
    weakWordIds: Set<string>;
  }>({
    uid: null,
    docExists: false,
    reviewIds: new Set(),
    weakWordIds: new Set(),
  });
  const syncTimerRef = useRef<number | null>(null);
  const joinedGroupsRef = useRef<JoinedGroupLink[]>([]);

  const handleGroupsChanged = useCallback((groups: JoinedGroupLink[]) => {
    joinedGroupsRef.current = groups;
  }, []);

  const [surahs, setSurahs] = useState<SurahMeta[]>([]);
  const [surahsLoading, setSurahsLoading] = useState(true);
  const [surahsError, setSurahsError] = useState<string | null>(null);

  const [activeSurah, setActiveSurah] = useState(1);
  const [activeAyah, setActiveAyah] = useState(1);
  const [reciterId, setReciterId] = useState('ar.alafasy');
  const [recallMode, setRecallMode] = useState<RecallMode>('read');
  const [isReviewSession, setIsReviewSession] = useState(false);

  const [bundle, setBundle] = useState<SurahBundle | null>(null);
  const [bundleLoading, setBundleLoading] = useState(false);
  const [bundleError, setBundleError] = useState<string | null>(null);

  // Always save locally immediately (offline-first)
  useEffect(() => {
    saveStore(store);
  }, [store]);

  useEffect(() => {
    if (!syncNotice) return;
    const t = window.setTimeout(() => setSyncNotice(null), 3200);
    return () => window.clearTimeout(t);
  }, [syncNotice]);

  // Helper to schedule debounced summary sync when signed in
  const scheduleSummarySync = useCallback((nextStore: HifzStore) => {
    const activeUser = auth.currentUser;
    if (!activeUser || !activeUser.emailVerified) return;
    if (cloudMetaRef.current.uid !== activeUser.uid) return;

    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
    }
    syncTimerRef.current = window.setTimeout(async () => {
      syncTimerRef.current = null;
      const meta = cloudMetaRef.current;
      if (!auth.currentUser || meta.uid !== auth.currentUser.uid) return;
      setSyncing(true);
      try {
        await syncUserProgress(meta.uid, nextStore, meta.docExists);
        meta.docExists = true;
        const memberName =
          auth.currentUser.displayName?.split(' ')[0] ||
          auth.currentUser.email?.split('@')[0] ||
          'Learner';
        if (joinedGroupsRef.current.length > 0) {
          await syncMemberProgressToGroups(
            meta.uid,
            memberName,
            nextStore,
            joinedGroupsRef.current
          );
        }
      } catch {
        setSyncNotice('Could not sync to cloud right now. Progress is saved on this device.');
      } finally {
        setSyncing(false);
      }
    }, 1200);
  }, []);

  const syncSingleReview = useCallback(async (refKey: string, nextStore: HifzStore) => {
    const activeUser = auth.currentUser;
    const rec = nextStore.reviews[refKey];
    if (!activeUser || !activeUser.emailVerified || !rec) return;
    const meta = cloudMetaRef.current;
    if (meta.uid !== activeUser.uid) return;
    try {
      if (!meta.docExists) {
        await syncUserProgress(meta.uid, nextStore, false);
        meta.docExists = true;
      }
      const id = reviewDocId(refKey);
      const exists = meta.reviewIds.has(id);
      await syncReviewRecord(meta.uid, rec, exists);
      meta.reviewIds.add(id);
    } catch {
      // Logged in handleFirestoreError; local copy remains intact
    }
  }, []);

  const syncSingleWeakWord = useCallback(async (wordKey: string, nextStore: HifzStore) => {
    const activeUser = auth.currentUser;
    const rec = nextStore.weakWords[wordKey];
    if (!activeUser || !activeUser.emailVerified || !rec) return;
    const meta = cloudMetaRef.current;
    if (meta.uid !== activeUser.uid) return;
    try {
      if (!meta.docExists) {
        await syncUserProgress(meta.uid, nextStore, false);
        meta.docExists = true;
      }
      const id = weakWordDocId(wordKey);
      const exists = meta.weakWordIds.has(id);
      await syncWeakWordRecord(meta.uid, rec, exists);
      meta.weakWordIds.add(id);
    } catch {
      // Logged in handleFirestoreError; local copy remains intact
    }
  }, []);

  // Auth listener & initial cloud merge
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        cloudMetaRef.current = {
          uid: null,
          docExists: false,
          reviewIds: new Set(),
          weakWordIds: new Set(),
        };
        joinedGroupsRef.current = [];
        return;
      }

      if (!nextUser.emailVerified) {
        setSyncNotice('Please verify your Google email to enable cloud sync.');
        return;
      }

      setSyncing(true);
      try {
        const cloud = await loadCloudStore(nextUser.uid);
        cloudMetaRef.current = {
          uid: nextUser.uid,
          docExists: cloud.exists,
          reviewIds: cloud.reviewIds,
          weakWordIds: cloud.weakWordIds,
        };

        const merged = mergeStores(storeRef.current, cloud.store);
        setStore(merged);

        // Ensure cloud summary doc exists & reflects merged state
        await syncUserProgress(nextUser.uid, merged, cloud.exists);
        cloudMetaRef.current.docExists = true;

        // Upload any local-only reviews/weakWords not yet in cloud
        for (const rec of Object.values(merged.reviews)) {
          const id = reviewDocId(rec.reference);
          if (!cloudMetaRef.current.reviewIds.has(id)) {
            await syncReviewRecord(nextUser.uid, rec, false);
            cloudMetaRef.current.reviewIds.add(id);
          }
        }
        for (const w of Object.values(merged.weakWords)) {
          const id = weakWordDocId(w.key);
          if (!cloudMetaRef.current.weakWordIds.has(id)) {
            await syncWeakWordRecord(nextUser.uid, w, false);
            cloudMetaRef.current.weakWordIds.add(id);
          }
        }
        const userGroups = await listUserGroups(nextUser.uid).catch(() => []);
        joinedGroupsRef.current = userGroups;
        setSyncNotice('Progress synced across devices.');
      } catch {
        setSyncNotice('Signed in, but cloud sync hit an error. Local progress is safe.');
      } finally {
        setSyncing(false);
      }
    });

    return () => {
      unsub();
      if (syncTimerRef.current !== null) window.clearTimeout(syncTimerRef.current);
    };
  }, []);

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setSyncNotice('Could not sign in right now. Please try again.');
      }
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      setSyncNotice('Signed out. Progress stays saved on this device.');
    } catch {
      setSyncNotice('Could not sign out right now.');
    }
  };

  const loadSurahs = useCallback(async () => {
    setSurahsLoading(true);
    setSurahsError(null);
    try {
      const list = await fetchSurahList();
      setSurahs(list);
    } catch (err) {
      setSurahsError(
        err instanceof Error ? err.message : 'Unable to load chapters.'
      );
    } finally {
      setSurahsLoading(false);
    }
  }, []);

  const loadBundle = useCallback(async (surahNum: number, reciter: string) => {
    setBundleLoading(true);
    setBundleError(null);
    try {
      const data = await fetchSurahBundle(surahNum, reciter);
      setBundle(data);
    } catch (err) {
      setBundleError(
        err instanceof Error ? err.message : 'Unable to load this chapter.'
      );
    } finally {
      setBundleLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSurahs();
  }, [loadSurahs]);

  const neededSurah = fullCheckTarget ? fullCheckTarget.surahNumber : activeSurah;

  useEffect(() => {
    if (inLessonView || fullCheckTarget) {
      loadBundle(neededSurah, reciterId);
    }
  }, [inLessonView, fullCheckTarget, neededSurah, reciterId, loadBundle]);

  const dueReviews = useMemo(() => getDueReviews(store), [store]);
  const activeWeakWords = useMemo(() => getActiveWeakWords(store), [store]);

  const currentRef = `${activeSurah}:${activeAyah}`;
  const currentRecord = store.reviews[currentRef];

  const handleOpenLesson = (lesson: LessonNode) => {
    setFullCheckTarget(null);
    setActiveLesson(lesson);
    setLessonCompleteInfo(null);
    setIsReviewSession(false);
    setActiveSurah(lesson.surahNumber);
    setActiveAyah(lesson.fromAyah);
    setRecallMode('read');
    setInLessonView(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenVerse = (surahNum: number, ayahNum: number, mode: RecallMode = 'read') => {
    setFullCheckTarget(null);
    setActiveLesson(null);
    setLessonCompleteInfo(null);
    setIsReviewSession(false);
    setActiveSurah(surahNum);
    setActiveAyah(ayahNum);
    setRecallMode(mode);
    setInLessonView(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartFullCheck = (target: FullCheckTarget) => {
    setInLessonView(false);
    setLessonCompleteInfo(null);
    setActiveSurah(target.surahNumber);
    setFullCheckTarget(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartDueSession = () => {
    const nextDue = dueReviews[0];
    if (!nextDue) return;
    setFullCheckTarget(null);
    setActiveLesson(null);
    setLessonCompleteInfo(null);
    setIsReviewSession(true);
    setRecallMode('hidden');
    setActiveSurah(nextDue.surahNumber);
    setActiveAyah(nextDue.numberInSurah);
    setInLessonView(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRecordWeakWord = useCallback(
    (params: {
      surahNumber: number;
      ayahNumber: number;
      surahEnglishName: string;
      wordIndex: number;
      arabicWord: string;
      errorType: string;
    }) => {
      const key = `${params.surahNumber}:${params.ayahNumber}:${params.wordIndex}`;
      setStore((prev) => {
        const next = recordWeakWord(prev, params);
        void syncSingleWeakWord(key, next);
        return next;
      });
    },
    [syncSingleWeakWord]
  );

  const handleResolveWeakWord = useCallback(
    (key: string) => {
      setStore((prev) => {
        const next = resolveWeakWord(prev, key);
        void syncSingleWeakWord(key, next);
        scheduleSummarySync(next);
        return next;
      });
    },
    [syncSingleWeakWord, scheduleSummarySync]
  );

  const handleTogglePinSurah = useCallback(
    (surahNumber: number) => {
      setStore((prev) => {
        const next = togglePinnedSurah(prev, surahNumber);
        scheduleSummarySync(next);
        return next;
      });
    },
    [scheduleSummarySync]
  );

  const handleAwardXp = useCallback(
    (xpEarned: number) => {
      setStore((prev) => {
        const next = addXpToStore(prev, xpEarned);
        scheduleSummarySync(next);
        return next;
      });
    },
    [scheduleSummarySync]
  );

  const handleGradeVerse = (grade: RecallGrade, bonusXp = 0) => {
    const surahName =
      bundle?.meta.englishName ??
      surahs.find((s) => s.number === activeSurah)?.englishName ??
      `Chapter ${activeSurah}`;

    let nextStore = recordVerseGrade(store, {
      reference: currentRef,
      surahNumber: activeSurah,
      numberInSurah: activeAyah,
      surahEnglishName: surahName,
      grade,
      bonusXp,
    });

    if (isReviewSession) {
      setStore(nextStore);
      void syncSingleReview(currentRef, nextStore);
      scheduleSummarySync(nextStore);
      const remaining = getDueReviews(nextStore).filter(
        (r) => r.reference !== currentRef
      );
      if (remaining.length > 0) {
        setActiveSurah(remaining[0].surahNumber);
        setActiveAyah(remaining[0].numberInSurah);
        setRecallMode('hidden');
      } else {
        setIsReviewSession(false);
        setInLessonView(false);
        setActiveTab('review');
      }
      return;
    }

    if (activeLesson && grade !== 'missed') {
      if (activeAyah >= activeLesson.toAyah) {
        nextStore = markLessonCompleted(
          nextStore,
          activeLesson.id,
          activeLesson.xpReward
        );
        setStore(nextStore);
        void syncSingleReview(currentRef, nextStore);
        scheduleSummarySync(nextStore);
        setLessonCompleteInfo({
          title: activeLesson.title,
          xpEarned: activeLesson.xpReward + 10 + bonusXp,
        });
        return;
      }
      setStore(nextStore);
      void syncSingleReview(currentRef, nextStore);
      scheduleSummarySync(nextStore);
      setActiveAyah((prev) => prev + 1);
      return;
    }

    setStore(nextStore);
    void syncSingleReview(currentRef, nextStore);
    scheduleSummarySync(nextStore);
    if (grade === 'good' && bundle && activeAyah < bundle.meta.numberOfAyahs) {
      setActiveAyah((prev) => prev + 1);
    }
  };

  const handleNavigateTab = (tab: AppTab) => {
    setInLessonView(false);
    setFullCheckTarget(null);
    setLessonCompleteInfo(null);
    setReviewFocus('due');
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePracticeExample = (reference: string) => {
    const [s, a] = reference.split(':').map(Number);
    if (Number.isFinite(s) && Number.isFinite(a)) {
      handleOpenVerse(s, a, 'read');
    }
  };

  const handleResetProgress = async () => {
    const empty = createEmptyStore();
    setStore(empty);
    setIsReviewSession(false);
    if (auth.currentUser && cloudMetaRef.current.docExists) {
      const uid = auth.currentUser.uid;
      try {
        await clearCloudStore(uid);
        cloudMetaRef.current.docExists = false;
        cloudMetaRef.current.reviewIds.clear();
        cloudMetaRef.current.weakWordIds.clear();
      } catch {
        setSyncNotice('Local progress cleared. Cloud reset failed.');
      }
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F9F8F5] text-[#171916]">
      <Header
        activeTab={activeTab}
        dueCount={dueReviews.length}
        xp={store.xp}
        streakDays={store.streakDays}
        user={user}
        authReady={authReady}
        syncing={syncing}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        onNavigate={handleNavigateTab}
      />

      {syncNotice && (
        <div className="border-b border-[#C8DFD3] bg-[#F2F8F5] px-4 py-2 text-center text-xs font-medium text-[#155B3A]">
          {syncNotice}
        </div>
      )}

      <main className="flex-1">
        {fullCheckTarget ? (
          <FullCheckView
            target={fullCheckTarget}
            bundle={bundle?.meta.number === fullCheckTarget.surahNumber ? bundle : null}
            loading={bundleLoading || bundle?.meta.number !== fullCheckTarget.surahNumber}
            error={bundleError}
            isPinned={store.pinnedSurahs.includes(fullCheckTarget.surahNumber)}
            onTogglePin={handleTogglePinSurah}
            onRecordWeakWord={handleRecordWeakWord}
            onAwardXp={handleAwardXp}
            onRetry={() => loadBundle(fullCheckTarget.surahNumber, reciterId)}
            onBack={() => {
              setFullCheckTarget(null);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        ) : inLessonView ? (
          <PracticeView
            surahs={surahs}
            bundle={bundle}
            loading={bundleLoading}
            error={bundleError}
            activeAyah={activeAyah}
            activeLesson={activeLesson}
            reciterId={reciterId}
            recallMode={recallMode}
            verseRecord={currentRecord}
            isReviewSession={isReviewSession}
            dueRemaining={dueReviews.length}
            lessonCompleteInfo={lessonCompleteInfo}
            isPinned={store.pinnedSurahs.includes(activeSurah)}
            weakWords={activeWeakWords}
            onTogglePin={handleTogglePinSurah}
            onRecordWeakWord={handleRecordWeakWord}
            onStartFullCheck={handleStartFullCheck}
            onBackToPath={() => {
              setInLessonView(false);
              setLessonCompleteInfo(null);
              setActiveTab('path');
            }}
            onSelectVerse={(s, a) => {
              setActiveSurah(s);
              setActiveAyah(a);
            }}
            onChangeReciter={setReciterId}
            onChangeRecallMode={setRecallMode}
            onGradeVerse={handleGradeVerse}
            onExitReviewSession={() => {
              setIsReviewSession(false);
              setInLessonView(false);
              setActiveTab('review');
            }}
            onRetry={() => loadBundle(activeSurah, reciterId)}
          />
        ) : activeTab === 'path' ? (
          <PathView
            store={store}
            surahs={surahs}
            dueCount={dueReviews.length}
            weakWordCount={activeWeakWords.length}
            onStartLesson={handleOpenLesson}
            onStartReview={handleStartDueSession}
            onStartTrickyWords={() => {
              setReviewFocus('tricky');
              setActiveTab('review');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onPracticeSurah={(num) => handleOpenVerse(num, 1, 'read')}
            onStartFullCheck={handleStartFullCheck}
            onTogglePin={handleTogglePinSurah}
            onOpenTajweed={() => handleNavigateTab('tajweed')}
            onOpenLibrary={() => handleNavigateTab('library')}
          />
        ) : activeTab === 'mushaf' ? (
          <MushafView
            surahs={surahs}
            reciterId={reciterId}
            onPracticeVerse={(s, a) => handleOpenVerse(s, a, 'read')}
            onOpenTajweed={() => handleNavigateTab('tajweed')}
          />
        ) : activeTab === 'drills' ? (
          <DrillsView
            surahs={surahs}
            pinnedSurahs={store.pinnedSurahs}
            reciterId={reciterId}
            weakWords={activeWeakWords}
            onAwardXp={handleAwardXp}
            onRecordWeakWord={handleRecordWeakWord}
          />
        ) : activeTab === 'tajweed' ? (
          <TajweedGuideView onPracticeExample={handlePracticeExample} />
        ) : activeTab === 'library' ? (
          <LibraryView
            surahs={surahs}
            loading={surahsLoading}
            error={surahsError}
            store={store}
            onPracticeSurah={(num) => handleOpenVerse(num, 1, 'read')}
            onStartFullCheck={handleStartFullCheck}
            onTogglePin={handleTogglePinSurah}
            onRetry={loadSurahs}
          />
        ) : activeTab === 'groups' ? (
          <GroupsView
            user={user}
            store={store}
            onSignIn={handleSignIn}
            onGroupsChanged={handleGroupsChanged}
          />
        ) : (
          <ReviewView
            store={store}
            focusSection={reviewFocus}
            onStartDueSession={handleStartDueSession}
            onOpenVerse={(s, a) => handleOpenVerse(s, a, 'hidden')}
            onResolveWeakWord={handleResolveWeakWord}
            onChangeDailyGoal={(goal) =>
              setStore((prev) => {
                const next = {
                  ...prev,
                  dailyGoal: goal,
                  dailyXpGoal: goal * 10,
                };
                scheduleSummarySync(next);
                return next;
              })
            }
            onResetProgress={() => {
              void handleResetProgress();
            }}
          />
        )}
      </main>

      <footer className="mt-auto border-t border-[#E4E0D6] bg-[#F3F1EC]/50">
        <div className="mx-auto flex max-w-5xl flex-col gap-2 px-4 py-5 text-xs text-[#787A72] sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p>
            <span className="font-display text-sm font-bold text-[#1D7A4E]">Talaqqā</span>
            {' · '}
            Open-source Qur&apos;an memorization &amp; Tajweed
          </p>
          <p>
            Text &amp; Tajweed via{' '}
            <a
              href="https://alquran.cloud/api"
              target="_blank"
              rel="noreferrer"
              className="text-[#1D7A4E] hover:underline"
            >
              Al-Quran Cloud
            </a>
            {' · '}
            Voice check: Browser Arabic speech &amp; optional{' '}
            <a
              href="https://tilawa.dev/"
              target="_blank"
              rel="noreferrer"
              className="text-[#1D7A4E] hover:underline"
            >
              tilawa.dev
            </a>
          </p>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppInner />
    </ErrorBoundary>
  );
}
