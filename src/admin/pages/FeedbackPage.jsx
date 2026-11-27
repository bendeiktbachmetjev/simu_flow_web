// Feedback — what people say about the sessions they attended (spec room-attendance.md §10.2).
// Every number comes from useFeedback() (metrics/feedbackDetails.js); this file only lays them out.
// Comments are plain text typed by people: they are rendered as text (never as markup) and keep
// their line breaks.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, ListChecks, MessageSquareText, Star, TrendingUp } from 'lucide-react';
import {
  BusyRegion,
  Card,
  CardHeader,
  ChartCard,
  DataNotes,
  DataTable,
  EmptyState,
  ErrorBanner,
  FilterBar,
  KpiTile,
  Meter,
  PageHeader,
  PrintAppendix,
  PrintHeader,
} from '../ui';
import TimeColumns from '../charts/TimeColumns.jsx';
import { useAnalytics, useFeedback, usePeriod } from '../context/AnalyticsContext.jsx';
import { DEFINITIONS } from '../data/definitions.js';
import { csvFilename } from '../export/csv.js';
import { fmt } from '../format.js';

const SECTION = 'feedback';
const KIND_LABEL = { class: 'Class', event: 'Event' };
const RING = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-[#78003F]/40';
const QUIET = 'text-xs font-medium text-[#414141]/70';
const COMMENT_BOX = 'text-sm font-medium text-[#414141] whitespace-pre-wrap break-words';

// "Sepsis course · Event · 24 Nov 2026, 09:00". The type is left out when the name already says
// it ("Year 3 class · 26 Nov 2026, 10:00", "Class · …"): several lessons of a year share a day,
// so the start time is always shown.
const saysKind = (name, kind) => name === KIND_LABEL[kind] || (kind === 'class' && /\bclass$/i.test(name));
const sessionLine = (name, kind, startMs) =>
  [name, saysKind(name, kind) ? null : KIND_LABEL[kind], fmt.dateTime(startMs)].filter(Boolean).join(' · ');

const plural = (n, one, many) => `${fmt.int(n)} ${n === 1 ? one : many}`;
const stars = (value) => (value === null || value === undefined ? fmt.empty : `${fmt.decimal(value)} / 5`);

const lastDayInside = (endExclusive) =>
  new Date(Number(endExclusive.slice(0, 4)), Number(endExclusive.slice(5, 7)) - 1, Number(endExclusive.slice(8, 10)) - 1);
const spanText = (period) => {
  if (!period) return 'in this period';
  const from = fmt.date(period.from);
  const to = fmt.date(lastDayInside(period.isFuture ? period.to : period.effTo));
  return from === to ? `on ${from}` : `between ${from} and ${to}`;
};

const NOTES = [
  'Answers are anonymous: no name is stored with them. In a small session the answers may still be recognisable.',
  'A session’s feedback belongs to the period in which the session started.',
  'People can answer from the end of a session until 14 days after it, so recent sessions keep growing.',
  'People asked = students, residents and guests who checked in to a session that has ended. Teachers and admins are not asked.',
];

const CSV_SESSIONS = [
  { key: 'date', header: 'date', type: 'datetime' },
  { key: 'session', header: 'session', type: 'text' },
  { key: 'kind', header: 'kind', type: 'text' },
  { key: 'people_asked', header: 'people_asked', type: 'int' },
  { key: 'responses', header: 'responses', type: 'int' },
  { key: 'answers', header: 'answers', type: 'int' },
  { key: 'avg_rating', header: 'avg_rating', type: 'num' },
  { key: 'comments', header: 'comments', type: 'int' },
];

const CSV_COMMENTS = [
  { key: 'date', header: 'session_start', type: 'datetime' },
  { key: 'session', header: 'session', type: 'text' },
  { key: 'kind', header: 'kind', type: 'text' },
  { key: 'comment', header: 'comment', type: 'text' },
];

const SERIES_COLUMNS = [
  { key: 'month', header: 'Month', type: 'text', sortValue: (row) => row.key },
  { key: 'avgRating', header: 'Average', type: 'decimal' },
  { key: 'answers', header: 'Answers', type: 'int' },
  { key: 'responses', header: 'Responses', type: 'int' },
];

// ---------------------------------------------------------------------------

function QuestionList({ questions }) {
  return (
    <ul className="divide-y divide-[#DCDCDC]/50">
      {questions.map((q) => (
        <li key={q.id} className="py-3 grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-2 items-center">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#414141]">
              {q.textEn || q.textLt}
              {q.retired && (
                <span className="ml-2 align-middle inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#DCDCDC]/40 text-[#414141]/70">
                  no longer asked
                </span>
              )}
            </p>
            {q.textLt && q.textEn && <p className="mt-0.5 text-xs font-medium text-[#414141]/55">{q.textLt}</p>}
          </div>
          <div className="text-right">
            <p className="text-sm font-extrabold tabular-nums text-[#414141]">{stars(q.avgRating)}</p>
            <p className="text-[11px] font-medium text-[#414141]/60">{plural(q.answers, 'answer', 'answers')}</p>
          </div>
          <Meter
            className="col-span-2"
            size="sm"
            value={q.avgRating === null ? 0 : q.avgRating / 5}
            ariaLabel={`${q.textEn || q.textLt}: ${stars(q.avgRating)}`}
          />
        </li>
      ))}
    </ul>
  );
}

function SessionDetails({ session }) {
  const boxRef = useRef(null);
  // The table scrolls on its own, so the details may open out of sight: bring them into view.
  useEffect(() => {
    boxRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [session.key]);
  return (
    <div ref={boxRef} className="mt-4 rounded-[16px] border border-[#DCDCDC]/60 p-4" aria-live="polite">
      <p className="text-sm font-bold text-[#414141]">{sessionLine(session.name, session.kind, session.startMs)}</p>
      <p className={`mt-1 ${QUIET}`}>
        {plural(session.responses, 'response', 'responses')} of {plural(session.peopleAsked, 'person', 'people')} asked ·
        average {stars(session.avgRating)}
      </p>
      {session.questions.length > 0 ? (
        <div className="mt-2">
          <QuestionList questions={session.questions} />
        </div>
      ) : (
        <p className={`mt-3 ${QUIET}`}>No answers for this session yet.</p>
      )}
      {session.commentList.length > 0 && (
        <div className="mt-3">
          <p className="text-[11px] font-extrabold tracking-[0.08em] uppercase text-[#414141]/60">
            Comments ({fmt.int(session.commentList.length)})
          </p>
          <ul className="mt-2 space-y-2">
            {session.commentList.map((text, index) => (
              <li key={index} className={`${COMMENT_BOX} rounded-[12px] bg-[#DCDCDC]/20 px-3 py-2`}>
                {text}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function SessionsCard({ sessions, period }) {
  const [openKey, setOpenKey] = useState(null);
  const open = sessions.find((row) => row.key === openKey) || null;

  const columns = useMemo(
    () => [
      {
        key: 'name',
        header: 'Session',
        type: 'text',
        render: (row) => (
          <button
            type="button"
            onClick={() => setOpenKey((key) => (key === row.key ? null : row.key))}
            aria-expanded={row.key === openKey}
            className={`inline-flex items-start gap-1 text-left font-semibold text-[#78003F] hover:text-[#E64164] rounded-[4px] ${RING}`}
          >
            {row.key === openKey ? (
              <ChevronDown className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronRight className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            )}
            <span className="min-w-[120px]">{row.name}</span>
          </button>
        ),
      },
      { key: 'kindLabel', header: 'Type', type: 'text' },
      { key: 'startMs', header: 'Date', type: 'date', render: (row) => <span className="whitespace-nowrap">{fmt.dateTime(row.startMs)}</span> },
      { key: 'peopleAsked', header: 'People asked', type: 'int' },
      { key: 'responses', header: 'Responses', type: 'int' },
      { key: 'avgRating', header: 'Rating', type: 'text', sortValue: (row) => row.avgRating, render: (row) => stars(row.avgRating) },
    ],
    [openKey]
  );
  const rows = useMemo(() => sessions.map((row) => ({ ...row, kindLabel: KIND_LABEL[row.kind] })), [sessions]);

  return (
    <Card padding="lg" className="min-w-0">
      <CardHeader title="Sessions" icon={ListChecks} hintKey="feedbackSessions" />
      {sessions.length === 0 ? (
        <EmptyState size="sm" icon={ListChecks} title={`No ended sessions with people to ask ${spanText(period)}`} action="widen" />
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={rows}
            defaultSort={{ key: 'startMs', dir: 'desc' }}
            caption="Sessions"
            maxHeight={480}
          />
          {open && <SessionDetails session={open} />}
        </>
      )}
    </Card>
  );
}

function CommentsCard({ comments, period }) {
  return (
    <Card padding="lg" className="min-w-0">
      <CardHeader title="Comments" icon={MessageSquareText} hintKey="feedbackComments" />
      {comments.length === 0 ? (
        <p className={QUIET}>No comments {spanText(period)}.</p>
      ) : (
        <>
          <p className="mb-3 text-sm font-semibold text-[#414141]/80">{plural(comments.length, 'comment', 'comments')}</p>
          <ul className="space-y-3 max-h-[640px] overflow-y-auto pr-1 print:max-h-none print:overflow-visible">
            {comments.map((row) => (
              <li key={row.key} className="rounded-[16px] border border-[#DCDCDC]/60 px-4 py-3">
                <p className="text-[11px] font-semibold text-[#414141]/60">
                  {sessionLine(row.sessionName, row.kind, row.startMs)}
                </p>
                <p className={`mt-1 ${COMMENT_BOX}`}>{row.text}</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------

export default function FeedbackPage() {
  const { status, error, isRefetching, isStale, lastUpdated, refresh } = useAnalytics();
  const { period } = usePeriod();
  const { data, compareLabel, delta } = useFeedback();

  const firstLoad = !data;
  const available = Boolean(data?.available);
  const totals = available ? data.totals : null;
  const hasSessions = Boolean(totals && totals.sessions > 0);
  const hasAnswers = Boolean(totals && totals.answers > 0);

  const exportTables = useMemo(() => {
    if (!available) return [];
    return [
      {
        label: 'Sessions',
        filename: () => csvFilename(SECTION, 'feedback_sessions', period),
        columns: CSV_SESSIONS,
        getRows: () =>
          data.sessions.map((row) => ({
            date: row.startMs,
            session: row.name,
            kind: KIND_LABEL[row.kind],
            people_asked: row.peopleAsked,
            responses: row.responses,
            answers: row.answers,
            avg_rating: row.avgRating,
            comments: row.comments,
          })),
      },
      {
        label: 'Comments',
        filename: () => csvFilename(SECTION, 'feedback_comments', period),
        columns: CSV_COMMENTS,
        getRows: () =>
          data.comments.map((row) => ({
            date: row.startMs,
            session: row.sessionName,
            kind: KIND_LABEL[row.kind],
            comment: row.text,
          })),
      },
    ];
  }, [available, data, period]);

  const seriesTable = useMemo(
    () =>
      available
        ? {
            columns: SERIES_COLUMNS,
            rows: data.series
              .filter((row) => !row.isFuture)
              .map((row) => ({ key: row.key, month: fmt.month(row.key), avgRating: row.value, answers: row.answers, responses: row.responses })),
          }
        : null,
    [available, data]
  );

  const ratingDelta = (pick, kind = 'pct', options) =>
    available ? delta((d) => (d.available ? pick(d.totals) : null), kind, options) : undefined;

  return (
    <div>
      <PrintHeader section={SECTION} />
      <PageHeader
        title="Feedback"
        question="What people say about the sessions they attended."
        note={DEFINITIONS.feedbackSource.short}
      />
      <FilterBar exportTables={exportTables} />

      {status === 'error' ? (
        <ErrorBanner error={error} onRetry={refresh} />
      ) : !firstLoad && !available ? (
        <Card padding="lg">
          <EmptyState
            icon={Star}
            title="No data: the feedback could not be loaded."
            hint="The rest of the admin area works as usual. Try again later."
          />
        </Card>
      ) : (
        <>
          {isStale && error && (
            <ErrorBanner className="mb-6 print:hidden" error={error} staleAt={lastUpdated} onRetry={refresh} />
          )}
          <BusyRegion busy={isRefetching}>
            <h2 className="sr-only">Key numbers</h2>
            <div className="grid grid-cols-2 gap-3 md:gap-6 xl:grid-cols-4 print:grid-cols-4 print:gap-2">
              <KpiTile
                label="Responses"
                value={totals?.responses ?? null}
                format="int"
                sub={totals ? plural(totals.comments, 'comment', 'comments') : null}
                delta={ratingDelta((t) => t.responses)}
                compareLabel={compareLabel}
                firstLoad={firstLoad}
              />
              <KpiTile
                label="Average rating"
                value={totals?.avgRating ?? null}
                format="decimal"
                unit="/ 5"
                sub={totals ? plural(totals.answers, 'answer', 'answers') : null}
                // makeDelta gives the plain difference (kind 'abs', one decimal: "+0.2") for any
                // previous value under 10, so a 1–5 rating never shows a percentage; changes from
                // 0.05 stars on count (the default 0.5 would hide 4.2 → 4.4).
                delta={ratingDelta((t) => t.avgRating, 'pct', { flatBelow: 0.05 })}
                compareLabel={compareLabel}
                hintKey="feedbackAverage"
                firstLoad={firstLoad}
              />
              <KpiTile
                label="Response rate"
                value={totals?.responseRate ?? null}
                format="pct"
                sub={totals ? `${fmt.int(totals.responses)} of ${plural(totals.peopleAsked, 'person', 'people')} asked` : null}
                delta={ratingDelta((t) => t.responseRate, 'pp')}
                compareLabel={compareLabel}
                meter={totals?.responseRate == null ? null : totals.responseRate / 100}
                hintKey="feedbackRate"
                firstLoad={firstLoad}
              />
              <KpiTile
                label="Sessions with feedback"
                value={totals?.sessionsWithFeedback ?? null}
                format="int"
                unit={totals ? `of ${fmt.int(totals.sessions)}` : undefined}
                sub={totals ? 'of the sessions people attended' : null}
                firstLoad={firstLoad}
              />
            </div>

            {!firstLoad && !hasSessions ? (
              <Card padding="lg" className="mt-8">
                <EmptyState icon={Star} title={`No feedback ${spanText(period)}`} action="widen" />
              </Card>
            ) : (
              <>
                <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  <Card padding="lg" className="lg:col-span-7 min-w-0">
                    <CardHeader title="By question" icon={Star} hintKey="feedbackByQuestion" />
                    {firstLoad ? (
                      <p className={QUIET}>Loading…</p>
                    ) : data.questions.length === 0 ? (
                      <p className={QUIET}>No questions are set up yet.</p>
                    ) : (
                      <QuestionList questions={data.questions} />
                    )}
                  </Card>
                  <ChartCard
                    className="lg:col-span-5"
                    title="Rating over time"
                    icon={TrendingUp}
                    hint="Monthly average: all stars of the month’s sessions ÷ their answers."
                    height={240}
                    state={firstLoad ? 'first' : hasAnswers ? 'ready' : 'empty'}
                    empty={{ icon: TrendingUp, title: `No answers ${spanText(period)}` }}
                    table={seriesTable}
                  >
                    <TimeColumns rows={available ? data.series : []} unit="average" valueFormat="decimal" max={5} />
                  </ChartCard>
                </div>

                <div className="mt-6">
                  {firstLoad ? null : <SessionsCard sessions={data.sessions} period={period} />}
                </div>
                <div className="mt-6">
                  {firstLoad ? null : <CommentsCard comments={data.comments} period={period} />}
                </div>
              </>
            )}

            <DataNotes notes={NOTES} />
          </BusyRegion>
        </>
      )}

      <PrintAppendix section={SECTION} />
    </div>
  );
}
