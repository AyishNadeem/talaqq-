import { useCallback, useEffect, useMemo, useState } from 'react';
import { DrillsView } from './components/DrillsView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FullCheckView } from './components/FullCheckView';
import { Header } from './components/Header';
import { LibraryView } from './components/LibraryView';
import { MushafView } from './components/MushafView';
import { PathView } from './components/PathView';
import { PracticeView } from './components/PracticeView';
import { ReviewView } from './components/ReviewView';
import { TajweedGuideView } from './components/TajweedGuideView';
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

  // Persist progress locally in browser storage
  useEffect(() => {
    saveStore(store);
  }, [store]);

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
      setStore((prev) => recordWeakWord(prev, params));
    },
    []
  );

  const handleResolveWeakWord = useCallback((key: string) => {
    setStore((prev) => resolveWeakWord(prev, key));
  }, []);

  const handleTogglePinSurah = useCallback((surahNumber: number) => {
    setStore((prev) => togglePinnedSurah(prev, surahNumber));
  }, []);

  const handleAwardXp = useCallback((xpEarned: number) => {
    setStore((prev) => addXpToStore(prev, xpEarned));
  }, []);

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
        setLessonCompleteInfo({
          title: activeLesson.title,
          xpEarned: activeLesson.xpReward + 10 + bonusXp,
        });
        return;
      }
      setStore(nextStore);
      setActiveAyah((prev) => prev + 1);
      return;
    }

    setStore(nextStore);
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

  const handleResetProgress = () => {
    setStore(createEmptyStore());
    setIsReviewSession(false);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F9F8F5] text-[#171916]">
      <Header
        activeTab={activeTab}
        dueCount={dueReviews.length}
        xp={store.xp}
        streakDays={store.streakDays}
        onNavigate={handleNavigateTab}
      />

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
        ) : (
          <ReviewView
            store={store}
            focusSection={reviewFocus}
            onStartDueSession={handleStartDueSession}
            onOpenVerse={(s, a) => handleOpenVerse(s, a, 'hidden')}
            onResolveWeakWord={handleResolveWeakWord}
            onChangeDailyGoal={(goal) =>
              setStore((prev) => ({
                ...prev,
                dailyGoal: goal,
                dailyXpGoal: goal * 10,
              }))
            }
            onResetProgress={handleResetProgress}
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
