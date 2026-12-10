import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  Scale,
  Search,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  CRITICAL_TEMPS,
  FOURTEEN_ALLERGENS,
  workspaceData,
  type QuizScoreRecord,
} from '../data/dataLoader';
import type { BranchId, ManualSection, UserProfile } from '../types';

interface SafetyManualModuleProps {
  activeBranch: BranchId;
  activeProfile: UserProfile;
  quizScores: Record<string, QuizScoreRecord>;
  onRecordQuizScore: (record: QuizScoreRecord) => void;
}

type ManualTab = 'handbook' | 'quickref';

export function SafetyManualModule({
  activeBranch,
  activeProfile,
  quizScores,
  onRecordQuizScore,
}: SafetyManualModuleProps) {
  const manuals = workspaceData.hs.manuals;
  const qr = workspaceData.hs.quickRefByBranch[activeBranch];

  const [tab, setTab] = useState<ManualTab>('handbook');
  const [search, setSearch] = useState('');
  const [selectedSection, setSelectedSection] = useState<ManualSection | null>(null);
  const [quizActive, setQuizActive] = useState(false);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);

  const filteredManuals = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return manuals;
    return manuals.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.subtitle.toLowerCase().includes(q) ||
        m.code.toLowerCase().includes(q) ||
        m.chapters.some(
          (ch) =>
            ch.title.toLowerCase().includes(q) ||
            ch.summary.toLowerCase().includes(q) ||
            ch.steps.some((st) => st.toLowerCase().includes(q))
        )
    );
  }, [manuals, search]);

  const passedCount = Object.values(quizScores).filter((r) => r.passed).length;

  function openSection(sec: ManualSection) {
    setSelectedSection(sec);
    setQuizActive(false);
    setQuizAnswers({});
    setQuizSubmitted(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function submitQuiz() {
    if (!selectedSection) return;
    const questions = selectedSection.quiz.slice(0, 6);
    let correct = 0;
    questions.forEach((q, idx) => {
      if (quizAnswers[idx] === q.answer) correct += 1;
    });
    const pct = Math.round((correct / questions.length) * 100);
    const passed = pct >= selectedSection.passMark;
    setQuizSubmitted(true);
    onRecordQuizScore({
      sectionId: selectedSection.id,
      score: correct,
      total: questions.length,
      pct,
      passed,
      completedAt: new Date().toISOString(),
    });
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-[#2E6F56]">
            FSS CookSafe · Level 2 Catering &amp; Café Safety · {activeBranch}
          </div>
          <h1 className="text-2xl font-bold text-[#17221D] mt-0.5">
            Health &amp; Safety Staff Manual
          </h1>
          <p className="text-xs text-[#4C6158] mt-1">
            {manuals.length} official sections · {passedCount}/{manuals.length} quizzes passed by{' '}
            <strong>{activeProfile.name}</strong>.
          </p>
        </div>

        <div className="inline-flex bg-[#EAF2EE] p-1 rounded-xl border border-[#D5E2DC] self-start">
          <button
            type="button"
            onClick={() => {
              setTab('handbook');
              setSelectedSection(null);
            }}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'handbook' ? 'bg-[#17231E] text-white' : 'text-[#4C6158]'
            }`}
          >
            10-Section Handbook
          </button>
          <button
            type="button"
            onClick={() => setTab('quickref')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'quickref' ? 'bg-[#17231E] text-white' : 'text-[#4C6158]'
            }`}
          >
            Allergens &amp; Quick Ref
          </button>
        </div>
      </div>

      {/* QUICK REFERENCE TAB */}
      {tab === 'quickref' && (
        <div className="space-y-5">
          {/* Critical Temps */}
          <div className="card-stb p-5">
            <h2 className="text-sm font-bold text-[#17221D] mb-3">
              Scotland Critical Temperatures (CookSafe)
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {CRITICAL_TEMPS.map((t) => {
                const cls =
                  t.tone === 'danger'
                    ? 'bg-[#FCEBEC] border-[#C0322B]/30 text-[#C0322B]'
                    : t.tone === 'warn'
                      ? 'bg-[#FEF4E2] border-[#B86E08]/30 text-[#B86E08]'
                      : t.tone === 'pass'
                        ? 'bg-[#E6F5EE] border-[#147852]/30 text-[#147852]'
                        : 'bg-[#E8F2FA] border-[#225E8A]/30 text-[#225E8A]';
                return (
                  <div key={t.label} className={`rounded-xl border p-3.5 ${cls}`}>
                    <div className="text-[11px] font-bold uppercase tracking-wide">{t.label}</div>
                    <div className="text-xl font-extrabold mt-0.5">{t.value}</div>
                    <p className="text-xs opacity-90 mt-1">{t.detail}</p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 14 UK Legal Allergens */}
          <div className="card-stb p-5">
            <div className="flex items-start justify-between gap-2 mb-3">
              <div>
                <h2 className="text-sm font-bold text-[#17221D] flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-[#C0322B]" />
                  The 14 UK Legal Allergens
                </h2>
                <p className="text-xs text-[#4C6158] mt-0.5">
                  Never guess ingredients. Always verify the Allergen Folder and alert the kitchen before preparing allergy orders.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
              {FOURTEEN_ALLERGENS.map((allergen, i) => (
                <div
                  key={allergen}
                  className="rounded-xl bg-[#F4F8F6] border border-[#D5E2DC] px-3 py-2 text-xs font-semibold text-[#17221D] flex items-center gap-2"
                >
                  <span className="w-5 h-5 rounded-full bg-[#2E6F56] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                    {i + 1}
                  </span>
                  <span className="truncate">{allergen}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Emergency & Site Contacts */}
          <div className="card-stb p-5">
            <h2 className="text-sm font-bold text-[#17221D] mb-3">
              {activeBranch} Emergency &amp; Site Reference
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {[
                ['Premises', qr.premises],
                ['Designated First Aider', qr.firstAider],
                ['Fire Assembly Point', qr.fireAssembly],
                ['Utility Shut-offs', qr.shutoffs],
                ['Local EHO / Regulator', qr.localEho],
                ['Nearest A&E / NHS 24', qr.nearestAe],
                ['Gas Emergency', qr.gasEmergency],
              ].map(([label, val]) => (
                <div key={label} className="rounded-xl bg-[#F4F8F6] border border-[#D5E2DC] p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#2E6F56]">
                    {label}
                  </div>
                  <div className="font-medium text-[#17221D] mt-1">{val}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* HANDBOOK LIST VIEW */}
      {tab === 'handbook' && !selectedSection && (
        <div className="space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-[#748A80] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search any topic (e.g., HACCP, allergens, probe, handwashing, COSHH, fire)..."
              className="w-full pl-10 pr-4 py-3 rounded-2xl bg-white border border-[#D5E2DC] text-sm focus:outline-none focus:border-[#2E6F56] shadow-xs"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredManuals.map((sec) => {
              const scoreRec = quizScores[sec.id];
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => openSection(sec)}
                  className="card-stb p-5 text-left hover:border-[#2E6F56] transition group cursor-pointer flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#EAF2EE] text-[#2E6F56] text-[10px] font-bold uppercase tracking-wider">
                        {sec.code} · {sec.version}
                      </span>
                      {scoreRec?.passed ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E6F5EE] text-[#147852] text-[10px] font-bold">
                          <CheckCircle2 className="w-3 h-3" /> Passed ({scoreRec.pct}%)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#748A80]">
                          <Clock className="w-3 h-3" /> {sec.readMinutes} min
                        </span>
                      )}
                    </div>
                    <h2 className="text-base font-bold text-[#17221D] group-hover:text-[#2E6F56]">
                      {sec.title}
                    </h2>
                    <p className="text-xs text-[#4C6158] mt-1.5 line-clamp-2 leading-relaxed">
                      {sec.subtitle}
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-[#EAF2EE] flex items-center justify-between text-[11px] text-[#4C6158]">
                    <span>
                      {sec.chapters.length} chapters · {sec.quiz.length} quiz Qs
                    </span>
                    <span className="font-semibold text-[#2E6F56] inline-flex items-center gap-0.5">
                      Read section <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* SECTION READER & QUIZ VIEW */}
      {tab === 'handbook' && selectedSection && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setSelectedSection(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#D5E2DC] text-xs font-semibold text-[#17221D] hover:border-[#2E6F56] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" /> All 10 Sections
            </button>

            <button
              type="button"
              onClick={() => {
                setQuizActive((v) => !v);
                setQuizAnswers({});
                setQuizSubmitted(false);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2E6F56] hover:bg-[#235844] text-white text-xs font-bold shadow-sm cursor-pointer"
            >
              <Award className="w-4 h-4" />
              {quizActive ? 'Back to Chapters' : `Take Knowledge Check (${selectedSection.passMark}% Pass)`}
            </button>
          </div>

          {/* Section Hero */}
          <div className="pine-gradient rounded-2xl p-5 sm:p-6 text-white border border-[#2E4A3E]">
            <div className="text-[10px] font-bold uppercase tracking-widest text-[#B4DEC9]">
              {selectedSection.code} · {selectedSection.standard}
            </div>
            <h2 className="text-xl sm:text-2xl font-bold mt-1">{selectedSection.title}</h2>
            <p className="text-xs sm:text-sm text-[#C9E0D3] mt-1.5">{selectedSection.subtitle}</p>
          </div>

          {/* CHAPTERS */}
          {!quizActive && (
            <div className="space-y-4">
              {selectedSection.chapters.map((ch, idx) => (
                <article key={ch.id} className="card-stb p-5 sm:p-6 space-y-4">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#2E6F56]">
                      Chapter {idx + 1}
                    </div>
                    <h3 className="text-lg font-bold text-[#17221D] mt-0.5">{ch.title}</h3>
                    <p className="text-sm text-[#4C6158] mt-1.5 leading-relaxed">{ch.summary}</p>
                  </div>

                  {ch.specs.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      {ch.specs.map((sp) => (
                        <div
                          key={sp.label}
                          className="rounded-xl bg-[#F4F8F6] border border-[#D5E2DC] px-3 py-2.5"
                        >
                          <div className="text-[10px] font-bold uppercase tracking-wider text-[#3E6B58]">
                            {sp.label}
                          </div>
                          <div className="text-xs font-semibold text-[#17221D] mt-0.5">
                            {sp.value}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {ch.steps.length > 0 && (
                    <ol className="space-y-2.5">
                      {ch.steps.map((step, sIdx) => (
                        <li key={sIdx} className="flex items-start gap-3 text-sm text-[#17221D] leading-relaxed">
                          <span className="w-6 h-6 rounded-full bg-[#EAF2EE] text-[#2E6F56] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                            {sIdx + 1}
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>
                  )}

                  {ch.callout && (
                    <div
                      className={`rounded-xl p-4 border flex items-start gap-3 text-xs leading-relaxed ${
                        ch.callout.type === 'hazard'
                          ? 'bg-[#FCEBEC] border-[#C0322B]/30 text-[#17221D]'
                          : ch.callout.type === 'legal'
                            ? 'bg-[#E8F2FA] border-[#225E8A]/30 text-[#17221D]'
                            : 'bg-[#EAF2EE] border-[#2E6F56]/30 text-[#17221D]'
                      }`}
                    >
                      {ch.callout.type === 'hazard' ? (
                        <AlertTriangle className="w-4 h-4 text-[#C0322B] shrink-0 mt-0.5" />
                      ) : ch.callout.type === 'legal' ? (
                        <Scale className="w-4 h-4 text-[#225E8A] shrink-0 mt-0.5" />
                      ) : (
                        <Info className="w-4 h-4 text-[#2E6F56] shrink-0 mt-0.5" />
                      )}
                      <div>
                        <div className="font-bold text-[#17221D]">{ch.callout.title}</div>
                        <p className="text-[#4C6158] mt-0.5">{ch.callout.text}</p>
                      </div>
                    </div>
                  )}
                </article>
              ))}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setQuizActive(true);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#2E6F56] hover:bg-[#235844] text-white text-sm font-bold shadow-sm cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  Start {selectedSection.code} Knowledge Check
                </button>
              </div>
            </div>
          )}

          {/* KNOWLEDGE CHECK QUIZ */}
          {quizActive && (
            <div className="card-stb p-5 sm:p-6 space-y-5">
              <div className="flex items-center justify-between border-b border-[#EAF2EE] pb-3">
                <div>
                  <h3 className="text-base font-bold text-[#17221D] flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-[#2E6F56]" />
                    {selectedSection.code} Knowledge Check (6 Questions)
                  </h3>
                  <p className="text-xs text-[#4C6158] mt-0.5">
                    Pass mark: {selectedSection.passMark}% · Instant feedback provided on submission.
                  </p>
                </div>
              </div>

              {selectedSection.quiz.slice(0, 6).map((q, qIdx) => {
                const chosen = quizAnswers[qIdx];
                return (
                  <div key={qIdx} className="space-y-2 pb-4 border-b border-[#EAF2EE] last:border-0">
                    <div className="text-sm font-bold text-[#17221D]">
                      {qIdx + 1}. {q.q}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options.map((opt, oIdx) => {
                        const isSelected = chosen === oIdx;
                        const isCorrect = oIdx === q.answer;
                        let cls = 'border-[#D5E2DC] bg-white text-[#17221D] hover:border-[#2E6F56]';
                        if (quizSubmitted) {
                          if (isCorrect) cls = 'border-[#147852] bg-[#E6F5EE] text-[#147852] font-semibold';
                          else if (isSelected && !isCorrect)
                            cls = 'border-[#C0322B] bg-[#FCEBEC] text-[#C0322B]';
                        } else if (isSelected) {
                          cls = 'border-[#2E6F56] bg-[#EAF2EE] text-[#17221D] font-semibold';
                        }
                        return (
                          <button
                            key={oIdx}
                            type="button"
                            disabled={quizSubmitted}
                            onClick={() => setQuizAnswers({ ...quizAnswers, [qIdx]: oIdx })}
                            className={`text-left px-3.5 py-2.5 rounded-xl border text-xs transition cursor-pointer ${cls}`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    {quizSubmitted && (
                      <div className="text-xs text-[#4C6158] bg-[#F4F8F6] rounded-lg px-3 py-2 mt-1">
                        <strong>Explanation:</strong> {q.explain}
                      </div>
                    )}
                  </div>
                );
              })}

              {!quizSubmitted ? (
                <button
                  type="button"
                  disabled={Object.keys(quizAnswers).length < Math.min(6, selectedSection.quiz.length)}
                  onClick={submitQuiz}
                  className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#2E6F56] hover:bg-[#235844] disabled:opacity-50 text-white text-sm font-bold cursor-pointer"
                >
                  Submit Answers
                </button>
              ) : (
                (() => {
                  const rec = quizScores[selectedSection.id];
                  return (
                    <div
                      className={`rounded-2xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        rec?.passed
                          ? 'bg-[#E6F5EE] border-[#147852]/40 text-[#147852]'
                          : 'bg-[#FCEBEC] border-[#C0322B]/40 text-[#C0322B]'
                      }`}
                    >
                      <div>
                        <div className="text-base font-bold">
                          {rec?.passed ? 'Section Passed!' : 'Keep Reviewing — Try Again'}
                        </div>
                        <div className="text-xs mt-0.5">
                          Score: {rec?.score}/{rec?.total} ({rec?.pct}%) · Required: {selectedSection.passMark}%
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setQuizAnswers({});
                          setQuizSubmitted(false);
                        }}
                        className="px-4 py-2 rounded-xl bg-white text-[#17221D] border border-[#D5E2DC] text-xs font-bold cursor-pointer"
                      >
                        Retake Quiz
                      </button>
                    </div>
                  );
                })()
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
