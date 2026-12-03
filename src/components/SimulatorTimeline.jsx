import React, { useState, useEffect, useMemo, useRef } from 'react';
import { supabase } from '../lib/supabase';
import {
  CalendarDays,
  CalendarOff,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Headset,
  Ticket,
} from 'lucide-react';
import moment from 'moment';
import EventModal from './EventModal';
import ClosedDaysDialog from './ClosedDaysDialog';
import { createClosedDaysApi } from '../lib/closedDaysApi';
import { TEXT as CLOSED_TEXT, closedDayMap, writeErrorText } from '../lib/closedDays';
import WeekGrid from './timeline/WeekGrid';
import MonthGrid from './timeline/MonthGrid';
import EventsStrip from './timeline/EventsStrip';
import {
  LABEL_COL_WIDTH,
  LANE_HEIGHT,
  ROW_PADDING,
  PILL_HEIGHT,
  PILL_GRADIENTS,
  formatTime,
  shortName,
  getWeek,
  getMonthGrid,
  formatWeekLabel,
  buildDayTimeline,
  buildWeekGrid,
  buildMonthGrid,
  buildPeriodEvents,
} from './timeline/model';

const NO_UNIVERSITY_MESSAGE =
  'Your admin profile has no university, so events cannot be created';

const VIEW_STORAGE_KEY = 'simuflow.timeline.view';

// Event access codes are gone from every screen, so the code is not even loaded.
const EVENT_SELECT =
  'id, event_name, university, allowed_simulators, rooms, starts_at, ends_at, teacher_ids';

// People checked in per booking ("Checked in: 12"), keyed 'class:<id>' | 'event:<id>'.
const countKey = (kind, id) => `${kind}:${id}`;

// Header toggle chips (Empty rooms, Events) share one look.
const toggleChipClass = (pressed) =>
  `inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
    pressed
      ? 'bg-[#78003F]/10 text-[#78003F] border-[#78003F]/40'
      : 'bg-[#FFFFFF] text-[#414141]/80 border-[#DCDCDC] hover:bg-[#DCDCDC]/20'
  }`;

const VIEW_MODES = ['day', 'week', 'month'];

const readStoredViewMode = () => {
  try {
    const stored = window.localStorage.getItem(VIEW_STORAGE_KEY);
    return VIEW_MODES.includes(stored) ? stored : 'day';
  } catch {
    return 'day';
  }
};

// Desktop Safari and Firefox have no month picker: they render type="month" as a plain text
// field, and a controlled one rejects free typing, so those browsers keep the date picker.
const MONTH_INPUT_SUPPORTED = (() => {
  try {
    const input = document.createElement('input');
    input.setAttribute('type', 'month');
    return input.type === 'month';
  } catch {
    return false;
  }
})();

// `client` is the Supabase client; only the dev-server stand-in (src/admin/dev/closedDaysDemo.js)
// passes another one, together with the `initial*` props that open it on a given state.
export default function SimulatorTimeline({
  client = supabase,
  initialDate = null,
  initialView = null,
  initialOpen = null,
}) {
  // The single navigation anchor in every mode ('YYYY-MM-DD').
  const [selectedDate, setSelectedDate] = useState(() => initialDate || moment().format('YYYY-MM-DD'));
  // 'day' | 'week' | 'month'
  const [viewMode, setViewMode] = useState(() =>
    VIEW_MODES.includes(initialView) ? initialView : readStoredViewMode()
  );
  const [showEmptyRooms, setShowEmptyRooms] = useState(false);
  const [eventsListOpen, setEventsListOpen] = useState(false);
  // null | { mode: 'create', date? } | { mode: 'edit', event }
  const [modal, setModal] = useState(() => (initialOpen === 'event' ? { mode: 'create', date: null } : null));
  const [closedDialogOpen, setClosedDialogOpen] = useState(initialOpen === 'closedDays');
  // Closed days of the fetched range: Map day → reason (section 19). Empty when the call failed.
  const [closedDays, setClosedDays] = useState(() => new Map());
  // Day view banner: 'confirm' while "Reopen" asks, 'working' while it runs; error text below it.
  const [bannerReopen, setBannerReopen] = useState(null);
  const [bannerError, setBannerError] = useState(null);
  const [focusRowKey, setFocusRowKey] = useState(null); // row to highlight after a week → day drill-down
  const [base, setBase] = useState(null); // { userId, university, simulators, rooms, teacherMap, teacherIds, teachers }
  const [schedules, setSchedules] = useState([]);
  const [events, setEvents] = useState([]);
  const [unscheduledEvents, setUnscheduledEvents] = useState([]); // events with no dates (starts_at null)
  // Check-ins per booking of the fetched range (booking_counts); null when the call failed.
  const [attendeeCounts, setAttendeeCounts] = useState(null);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [error, setError] = useState(null);
  const [hovered, setHovered] = useState(null); // { item, x, top, bottom }
  const focusRowRef = useRef(null);
  const closedApi = useMemo(() => createClosedDaysApi(client), [client]);

  // ISO week (Monday first) containing the anchor day; DST-safe (no millisecond day math).
  const week = useMemo(() => getWeek(selectedDate), [selectedDate]);
  // Month grid (Mon of the 1st's week → Sun of the last day's week) containing the anchor day.
  const month = useMemo(() => getMonthGrid(selectedDate), [selectedDate]);

  // Fetched range. Day and Week share the ISO week, so switching between them (or moving
  // inside the week) keeps the key and never refetches; Month fetches its whole grid.
  const range = useMemo(() => {
    const days = viewMode === 'month' ? month.days : week.days;
    const last = days[days.length - 1];
    return {
      key: `${days[0]}..${last}`,
      from: moment(days[0], 'YYYY-MM-DD').startOf('day'),
      to: moment(last, 'YYYY-MM-DD').startOf('day').add(1, 'day'), // exclusive
      days,
    };
  }, [viewMode, week, month]);

  const today = moment().format('YYYY-MM-DD');
  const isToday = selectedDate === today;
  const isThisWeek = week.days.includes(today);
  const isThisMonth = month.monthKey === today.slice(0, 7);
  // The date pill's hidden picker: a month picker where the browser has one, else the date picker.
  const monthPicker = viewMode === 'month' && MONTH_INPUT_SUPPORTED;

  useEffect(() => {
    try {
      window.localStorage.setItem(VIEW_STORAGE_KEY, viewMode);
    } catch {
      /* storage unavailable (private mode, blocked) — the choice just does not persist */
    }
  }, [viewMode]);

  useEffect(() => {
    const loadBase = async () => {
      try {
        const { data: { user } } = await client.auth.getUser();

        let university = null;
        if (user?.id) {
          const { data: adminRow } = await client
            .from('admins')
            .select('university')
            .eq('id', user.id)
            .maybeSingle();
          university = adminRow?.university || null;
        }

        let simQuery = client.from('simulators').select('id, number, name');
        if (university) simQuery = simQuery.eq('university', university);
        const { data: sims, error: simErr } = await simQuery;
        if (simErr) throw simErr;

        let roomQuery = client.from('rooms').select('name');
        if (university) roomQuery = roomQuery.eq('university', university);
        const { data: rms, error: roomErr } = await roomQuery;
        if (roomErr) throw roomErr;

        let teacherQuery = client.from('teachers').select('id, name, surname');
        if (university) teacherQuery = teacherQuery.eq('university', university);
        const { data: tchs, error: tchErr } = await teacherQuery;
        if (tchErr) throw tchErr;

        const teacherMap = {};
        (tchs || []).forEach((t, index) => {
          teacherMap[t.id] = {
            fullName: [t.name, t.surname].filter(Boolean).join(' '),
            shortName: shortName(t.name, t.surname),
            gradient: PILL_GRADIENTS[index % PILL_GRADIENTS.length],
          };
        });

        setBase({
          userId: user?.id || null,
          university,
          simulators: [...(sims || [])].sort(
            (a, b) => (parseInt(a.number, 10) || 0) - (parseInt(b.number, 10) || 0)
          ),
          rooms: [...(rms || [])].map(r => r.name).sort((a, b) => a.localeCompare(b)),
          teacherMap,
          teacherIds: (tchs || []).map(t => t.id),
          // Chip order in the event modal; surname first, like a class list.
          teachers: (tchs || [])
            .map(t => ({ id: t.id, name: t.name || '', surname: t.surname || '' }))
            .sort((a, b) => a.surname.localeCompare(b.surname) || a.name.localeCompare(b.name)),
        });
      } catch (err) {
        console.error(err);
        setError(err.message);
        setLoading(false);
      }
    };
    loadBase();
  }, []);

  // Refetch only when the fetched range itself changes (see `range`), never on a view switch alone.
  useEffect(() => {
    if (!base) return undefined;
    let cancelled = false; // a slower response for a previous range must not overwrite the current one

    const loadSchedules = async () => {
      try {
        setLoading(true);
        setError(null);
        setHovered(null); // pill may unmount without firing mouseleave

        // A scoped university with no teachers cannot have reservations.
        let scheduleQuery;
        if (base.university && base.teacherIds.length === 0) {
          scheduleQuery = Promise.resolve({ data: [], error: null });
        } else {
          scheduleQuery = client
            .from('teacher_schedules')
            .select('id, teacher_id, title, session_date, start_time, end_time, simulators, rooms, notes, course, groups, needs_assistance')
            .gte('session_date', range.days[0])
            .lte('session_date', range.days[range.days.length - 1]);
          if (base.university) scheduleQuery = scheduleQuery.in('teacher_id', base.teacherIds);
        }

        // Events overlapping the local range, compared as UTC instants.
        let eventQuery = client
          .from('event_codes')
          .select(EVENT_SELECT)
          .lt('starts_at', range.to.toISOString())
          .gt('ends_at', range.from.toISOString())
          .order('starts_at', { ascending: true });
        if (base.university) eventQuery = eventQuery.eq('university', base.university);

        // Events whose dates were cleared are invisible to the overlap query; list them separately.
        const unscheduledQuery = base.university
          ? client
              .from('event_codes')
              .select(EVENT_SELECT)
              .is('starts_at', null)
              .eq('university', base.university)
              .order('created_at')
          : Promise.resolve({ data: [], error: null });

        // Fails soft: the calendar draws without the "Checked in" lines if this call fails.
        const countsQuery = Promise.resolve(
          client.rpc('booking_counts', { p_from: range.from.toISOString(), p_to: range.to.toISOString() })
        )
          .then(({ data, error: countsErr }) => {
            if (countsErr) throw countsErr;
            const counts = new Map();
            (Array.isArray(data) ? data : []).forEach((row) => {
              if (row && row.id) counts.set(countKey(row.kind, row.id), Number(row.attendees) || 0);
            });
            return counts;
          })
          .catch((countsErr) => {
            console.error(countsErr);
            return null;
          });

        // Fails soft too: a failed call (or a database without migration 053) = no marks.
        const closedQuery = closedApi
          .list(range.days[0], range.days[range.days.length - 1])
          .then((rows) => closedDayMap(rows))
          .catch((closedErr) => {
            console.error(closedErr);
            return new Map();
          });

        const [
          { data: schedData, error: schedErr },
          { data: eventData, error: eventErr },
          { data: unscheduledData, error: unscheduledErr },
          counts,
          closed,
        ] = await Promise.all([scheduleQuery, eventQuery, unscheduledQuery, countsQuery, closedQuery]);
        if (cancelled) return;
        setAttendeeCounts(counts);
        setClosedDays(closed);
        // Keep whatever loaded; a failed source must not leave the previous range's pills on screen.
        setSchedules(schedErr ? [] : schedData || []);
        setEvents(eventErr ? [] : eventData || []);
        setUnscheduledEvents(unscheduledErr ? [] : unscheduledData || []);
        if (schedErr) throw schedErr;
        if (eventErr) throw eventErr;
        if (unscheduledErr) throw unscheduledErr;
        setHasLoaded(true);
      } catch (err) {
        if (cancelled) return;
        console.error(err);
        setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    loadSchedules();

    return () => {
      cancelled = true;
    };
  }, [base, range.key, refreshKey, client, closedApi]);

  const timeline = useMemo(
    () =>
      base
        ? buildDayTimeline({ base, schedules, events, date: selectedDate, showEmptyRooms, closedDays })
        : null,
    [base, schedules, events, selectedDate, showEmptyRooms, closedDays]
  );

  const weekGrid = useMemo(
    () =>
      base && viewMode === 'week'
        ? buildWeekGrid({ base, schedules, events, days: week.days, selectedDate, showEmptyRooms, closedDays })
        : null,
    [base, schedules, events, week, selectedDate, showEmptyRooms, viewMode, closedDays]
  );

  const monthGrid = useMemo(
    () =>
      base && viewMode === 'month'
        ? buildMonthGrid({ base, schedules, events, days: month.days, selectedDate, closedDays })
        : null,
    [base, schedules, events, month, selectedDate, viewMode, closedDays]
  );

  const periodEvents = useMemo(() => {
    // Month mode lists the selected month only, like the grid's own count: the padding days of
    // the neighbouring months are fetched for the cells but never counted.
    const days = viewMode === 'month'
      ? month.days.filter(d => d.startsWith(month.monthKey))
      : range.days;
    return buildPeriodEvents({ events, mode: viewMode, date: selectedDate, days, base });
  }, [events, viewMode, selectedDate, range, month, base]);

  const hasUnplacedEvents = periodEvents.some(ev => !ev.placed);
  const eventsCount = periodEvents.length + unscheduledEvents.length;

  // Whichever view is active drives the count chip, the legend and the empty state.
  const active = viewMode === 'month' ? monthGrid : viewMode === 'week' ? weekGrid : timeline;
  const activeTotal = active?.total ?? 0;

  const canCreate = Boolean(base?.university);

  const showTooltip = (item, rect) =>
    setHovered({
      item,
      x: rect.left + rect.width / 2,
      top: rect.top,
      bottom: rect.bottom,
    });
  const hideTooltip = () => setHovered(null);

  const switchView = (mode) => {
    setHovered(null);
    setViewMode(mode);
  };

  // Month ±1 keeps the day of month (moment clamps: 31 Jan → 28 Feb); week ±7 keeps the
  // weekday (Wed → Wed); day ±1.
  const shiftPeriod = (dir) => {
    setHovered(null);
    const anchor = moment(selectedDate, 'YYYY-MM-DD');
    if (viewMode === 'month') anchor.add(dir, 'month');
    else anchor.add(dir * (viewMode === 'week' ? 7 : 1), 'day');
    setSelectedDate(anchor.format('YYYY-MM-DD'));
  };

  const goToToday = () => {
    setHovered(null);
    setSelectedDate(moment().format('YYYY-MM-DD'));
  };

  const toggleEmptyRooms = () => {
    setHovered(null);
    setShowEmptyRooms(v => !v);
  };

  const openDay = (date, rowKey) => {
    setHovered(null);
    setSelectedDate(date);
    setViewMode('day');
    setFocusRowKey(rowKey ?? null);
  };

  const openEdit = (raw) => {
    setHovered(null);
    setModal({ mode: 'edit', event: raw });
  };

  // `date` ('YYYY-MM-DD') when opened from a day of the month or week grid; the header button
  // opens on the selected day.
  const openCreate = (date) => {
    setHovered(null);
    setModal({ mode: 'create', date: typeof date === 'string' ? date : null });
  };

  // "Checked in: N" for the tooltip: shown once the booking has started, or as soon as someone
  // has checked in (the window opens before the start). Nothing when the counts did not load.
  const checkedInLine = (item) => {
    if (!attendeeCounts) return null;
    const isEvent = item.kind === 'event';
    const n = attendeeCounts.get(countKey(isEvent ? 'event' : 'class', isEvent ? item.eventId : item.scheduleId)) ?? 0;
    const startMs = isEvent
      ? moment(item.startsAt).valueOf()
      : moment(`${item.date} ${formatTime(item.startMin)}`, 'YYYY-MM-DD HH:mm').valueOf();
    if (n === 0 && !(startMs <= Date.now())) return null;
    return `Checked in: ${n}`;
  };

  const handleEventSaved = ({ starts_at }) => {
    if (starts_at) {
      const d = moment(starts_at).format('YYYY-MM-DD');
      if (d !== selectedDate) setSelectedDate(d); // week and month modes land on that period automatically
    }
    setRefreshKey(k => k + 1);
  };

  const handleEventDeleted = () => setRefreshKey(k => k + 1);

  // The day banner's confirm belongs to the day it was asked on.
  useEffect(() => {
    setBannerReopen(null);
    setBannerError(null);
  }, [selectedDate]);

  const openClosedDays = () => {
    setHovered(null);
    setClosedDialogOpen(true);
  };

  // The dialog closed or reopened a day: reload the marks with the rest of the range.
  const handleClosedDaysChanged = () => setRefreshKey(k => k + 1);

  const reopenFromBanner = async () => {
    if (bannerReopen === 'working') return;
    setBannerReopen('working');
    setBannerError(null);
    try {
      await closedApi.reopen(selectedDate);
      setBannerReopen(null);
      setRefreshKey(k => k + 1);
    } catch (err) {
      console.error(err);
      setBannerReopen('confirm');
      setBannerError(writeErrorText(err));
    }
  };

  // After a week → day drill-down, scroll the row into view and highlight it briefly.
  useEffect(() => {
    if (!focusRowKey || !hasLoaded || loading) return undefined;
    focusRowRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    const timer = setTimeout(() => setFocusRowKey(null), 1500);
    return () => clearTimeout(timer);
  }, [focusRowKey, loading, hasLoaded]);

  // Escape clears a keyboard-opened tooltip; the modal handles its own Escape.
  useEffect(() => {
    if (modal !== null) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setHovered(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modal]);

  const renderRow = (row, rowIndex) => {
    const focused = row.key === focusRowKey;
    return (
      <div
        key={row.key}
        ref={focused ? focusRowRef : undefined}
        className={`flex hover:bg-[#DCDCDC]/10 transition-colors ${
          rowIndex > 0 ? 'border-t border-[#DCDCDC]/40' : ''
        } ${focused ? 'bg-[#78003F]/5' : ''}`}
        style={{ height: row.height }}
      >
        <div
          style={{ width: LABEL_COL_WIDTH }}
          className="shrink-0 flex flex-col justify-center px-4 border-r border-[#DCDCDC]/40"
        >
          <span className="text-sm font-bold text-[#414141] truncate leading-tight">
            {row.title}
          </span>
          {row.subtitle && (
            <span className="text-[11px] font-semibold text-[#414141]/40 mt-0.5">
              {row.subtitle}
            </span>
          )}
        </div>

        <div className="relative flex-1">
          {timeline.hours
            .filter(h => {
              const pct = timeline.toPercent(h * 60);
              return pct > 0.5 && pct < 99.5;
            })
            .map(h => (
              <div
                key={h}
                className="absolute top-0 bottom-0 border-l border-[#DCDCDC]/40"
                style={{ left: `${timeline.toPercent(h * 60)}%` }}
              />
            ))}

          {timeline.nowPercent !== null && (
            <div
              className="absolute top-0 bottom-0 w-px bg-[#E64164] z-10"
              style={{ left: `${timeline.nowPercent}%` }}
            />
          )}

          {row.items.map(item => {
            const isEvent = item.kind === 'event';
            const eventProps = isEvent
              ? {
                  role: 'button',
                  tabIndex: 0,
                  'aria-label': `Event ${item.title}, edit`,
                  onClick: () => openEdit(item.raw),
                  onKeyDown: (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openEdit(item.raw);
                    }
                  },
                }
              : {};
            return (
              <div
                key={item.id}
                className={`absolute z-[5] rounded-full flex items-center px-3.5 transition-transform duration-150 hover:scale-[1.02] ${
                  isEvent
                    ? 'cursor-pointer bg-[#78003F]/8 border-[1.5px] border-[#78003F] text-[#78003F] shadow-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#78003F]/40'
                    : 'cursor-default text-white shadow-[0_4px_12px_rgba(120,0,63,0.25)]'
                }`}
                style={{
                  left: `${timeline.toPercent(item.startMin)}%`,
                  width: `${timeline.toPercent(item.endMin) - timeline.toPercent(item.startMin)}%`,
                  top: ROW_PADDING / 2 + item.lane * LANE_HEIGHT + (LANE_HEIGHT - PILL_HEIGHT) / 2,
                  height: PILL_HEIGHT,
                  minWidth: 44,
                  backgroundImage: isEvent
                    ? undefined
                    : `linear-gradient(90deg, ${item.gradient[0]}, ${item.gradient[1]})`,
                }}
                onMouseEnter={(e) => showTooltip(item, e.currentTarget.getBoundingClientRect())}
                onMouseLeave={hideTooltip}
                onFocus={(e) => showTooltip(item, e.currentTarget.getBoundingClientRect())}
                onBlur={hideTooltip}
                {...eventProps}
              >
                {isEvent ? (
                  <>
                    <Ticket className="w-3 h-3 mr-1 shrink-0" />
                    <span className="text-[11px] font-bold truncate shrink-0 max-w-full">
                      {item.title}
                    </span>
                  </>
                ) : (
                  <>
                    {item.needsAssistance && (
                      <Headset className="w-3 h-3 shrink-0 mr-1" />
                    )}
                    <span className="text-[11px] font-bold truncate shrink-0 max-w-full">
                      {item.teacher}
                    </span>
                    {item.note && (
                      <span className="text-[11px] font-medium text-white/75 truncate ml-1.5">
                        · {item.note}
                      </span>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  // Day view: the rooms box ends with the same toggle line as the week grid.
  const renderRoomsFooter = (section) => {
    const hidden = section.hiddenCount || 0;
    let text = null;
    if (section.rows.length === 0 && hidden > 0) {
      text = 'No room bookings today · Show all rooms';
    } else if (hidden > 0) {
      text = `${hidden} empty room${hidden === 1 ? '' : 's'} hidden · Show all rooms`;
    } else if (showEmptyRooms) {
      text = 'Hide empty rooms';
    }
    if (!text) return null;
    return (
      <button
        type="button"
        className={`w-full text-left px-4 py-2 text-[11px] font-medium text-[#414141]/45 hover:text-[#78003F] transition-colors ${
          section.rows.length > 0 ? 'border-t border-[#DCDCDC]/40' : ''
        }`}
        onClick={toggleEmptyRooms}
      >
        {text}
      </button>
    );
  };

  const hasResources = Boolean(base && (base.simulators.length > 0 || base.rooms.length > 0));

  return (
    <div className="bg-[#FFFFFF] rounded-[24px] shadow-[0_8px_20px_rgba(65,65,65,0.08)] border border-[#DCDCDC]/60 p-8">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-5">
        <div>
          <h3 className="text-lg font-extrabold text-[#414141] flex items-center gap-2">
            <CalendarDays className="w-5 h-5 text-[#78003F]" />
            Calendar
          </h3>
          <p className="text-xs font-semibold text-[#414141]/60 mt-1">
            {viewMode === 'month'
              ? 'Every class and event in your center for the selected month'
              : viewMode === 'week'
                ? 'Reservations for every simulator and room in your center for the selected week'
                : 'Reservations for every simulator and room in your center on the selected day'}
          </p>
        </div>

        <span
          className="inline-flex flex-wrap shrink-0 gap-2"
          title={base && !canCreate ? NO_UNIVERSITY_MESSAGE : undefined}
        >
          <button
            type="button"
            onClick={openClosedDays}
            disabled={!canCreate}
            className="inline-flex items-center gap-2 whitespace-nowrap px-5 py-2.5 rounded-full text-sm font-bold border border-[#78003F]/30 bg-[#FFFFFF] text-[#78003F] hover:bg-[#78003F]/5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <CalendarOff className="w-4 h-4" />
            {CLOSED_TEXT.title}
          </button>
          <button
            type="button"
            onClick={() => openCreate()}
            disabled={!canCreate}
            className="inline-flex items-center gap-2 whitespace-nowrap px-5 py-2.5 rounded-full text-sm font-bold bg-gradient-to-br from-[#78003F] to-[#E64164] text-white shadow-[0_4px_12px_rgba(120,0,63,0.25)] hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <CalendarPlus className="w-4 h-4" />
            Create event
          </button>
        </span>
      </div>

      {base && !canCreate && (
        <p className="text-[11px] font-medium text-[#414141]/60 -mt-2 mb-4 sm:text-right">
          {NO_UNIVERSITY_MESSAGE}
        </p>
      )}

      {/* Toolbar: navigation on the left, state chips on the right. Wraps as two
          groups on narrow screens instead of scattering single buttons. */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 mb-5">
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex p-0.5 rounded-full border border-[#DCDCDC] bg-[#FFFFFF]"
            role="group"
            aria-label="View"
          >
            {[
              ['day', 'Day'],
              ['week', 'Week'],
              ['month', 'Month'],
            ].map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                aria-pressed={viewMode === mode}
                onClick={() => switchView(mode)}
                className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                  viewMode === mode
                    ? 'bg-[#78003F] text-white'
                    : 'text-[#414141]/70 hover:bg-[#DCDCDC]/20'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => shiftPeriod(-1)}
            className="w-8 h-8 flex items-center justify-center rounded-full border border-[#DCDCDC] text-[#414141]/70 hover:bg-[#DCDCDC]/20 transition-colors"
            aria-label={`Previous ${viewMode}`}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="relative">
            <input
              type={monthPicker ? 'month' : 'date'}
              value={monthPicker ? month.monthKey : selectedDate}
              onChange={(e) => {
                const value = e.target.value;
                // A month picker yields 'YYYY-MM' (anchor on its 1st); the date picker a full
                // day, which the month grid follows on its own. Anything else is ignored.
                const next = monthPicker
                  ? (/^\d{4}-\d{2}$/.test(value) ? `${value}-01` : '')
                  : value;
                if (!next) return;
                setHovered(null);
                setSelectedDate(next);
              }}
              onClick={(e) => {
                // Browsers only open the native calendar from the (invisible)
                // picker icon; showPicker() opens it from anywhere in the pill.
                try {
                  e.currentTarget.showPicker?.();
                } catch {
                  /* non-gesture or unsupported: input stays focusable */
                }
              }}
              className="absolute inset-0 opacity-0 cursor-pointer"
              aria-label={`Pick a ${viewMode}`}
            />
            <div
              className={`px-4 py-1.5 rounded-full text-xs font-semibold border border-[#DCDCDC] bg-[#FFFFFF] text-[#414141] pointer-events-none text-center ${
                viewMode === 'week' ? 'min-w-[190px]' : viewMode === 'month' ? 'min-w-[150px]' : 'min-w-[130px]'
              }`}
            >
              {viewMode === 'month' ? (
                month.monthStart.format('MMMM YYYY')
              ) : viewMode === 'week' ? (
                <>
                  <span className="text-[#414141]/45 mr-1">W{week.isoWeek} ·</span>
                  {formatWeekLabel(week.weekStart)}
                </>
              ) : (
                moment(selectedDate, 'YYYY-MM-DD').format('ddd, MMM D YYYY')
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => shiftPeriod(1)}
            className="w-8 h-8 flex items-center justify-center rounded-full border border-[#DCDCDC] text-[#414141]/70 hover:bg-[#DCDCDC]/20 transition-colors"
            aria-label={`Next ${viewMode}`}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={goToToday}
            className={toggleChipClass(
              viewMode === 'month' ? isThisMonth : viewMode === 'week' ? isThisWeek : isToday
            )}
          >
            {viewMode === 'month' ? 'This month' : viewMode === 'week' ? 'This week' : 'Today'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {active && activeTotal > 0 && (
            <span className="px-3 py-1.5 rounded-full text-xs font-semibold bg-[#DCDCDC]/30 text-[#414141]/70">
              {active.countLabel}
            </span>
          )}
          {/* Month cells list classes and events, not resources, so the rooms filter has nothing to do. */}
          {viewMode !== 'month' && (
            <button
              type="button"
              onClick={toggleEmptyRooms}
              aria-pressed={showEmptyRooms}
              title="Show or hide rooms with no bookings"
              className={toggleChipClass(showEmptyRooms)}
            >
              {showEmptyRooms ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              Empty rooms
            </button>
          )}
          {eventsCount > 0 && (
            <button
              type="button"
              onClick={() => setEventsListOpen(open => !open)}
              aria-expanded={eventsListOpen}
              className={toggleChipClass(eventsListOpen)}
            >
              <Ticket className="w-3.5 h-3.5" />
              {`Events · ${eventsCount}`}
              {hasUnplacedEvents && (
                <span
                  className="w-1.5 h-1.5 rounded-full bg-[#E64164]"
                  title="Some events reserve no simulator or room"
                />
              )}
            </button>
          )}
        </div>
      </div>

      {active && activeTotal > 0 && (
        <div className="flex flex-wrap items-center gap-4 -mt-1 mb-4 text-[11px] font-semibold text-[#414141]/60">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-gradient-to-br from-[#78003F] to-[#E64164]" />
            Teacher class
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#78003F]/8 border-[1.5px] border-[#78003F]" />
            Event
          </span>
        </div>
      )}

      {eventsListOpen && eventsCount > 0 && (
        <EventsStrip
          title={
            viewMode === 'month'
              ? `Events · ${month.monthStart.format('MMMM YYYY')}`
              : viewMode === 'week'
                ? `Events · ${formatWeekLabel(week.weekStart)}`
                : `Events on ${moment(selectedDate, 'YYYY-MM-DD').format('ddd, D MMM')}`
          }
          events={periodEvents}
          unscheduled={unscheduledEvents}
          onEdit={openEdit}
        />
      )}

      {error && (
        <div className="text-sm font-semibold text-[#E64164] mb-4">{error}</div>
      )}

      {viewMode === 'day' && timeline?.closed && (
        <div
          role="status"
          className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 mb-4 px-4 py-3 rounded-[16px] border border-[#E64164]/25 bg-[#E64164]/8"
        >
          <div className="min-w-0 flex items-start gap-2">
            <CalendarOff className="w-4 h-4 mt-0.5 shrink-0 text-[#E64164]" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#414141]">{CLOSED_TEXT.dayBanner}</p>
              {timeline.closed.reason && (
                <p className="text-xs font-medium text-[#414141]/70 mt-0.5 break-words">{timeline.closed.reason}</p>
              )}
              {bannerReopen && (
                <p className="text-xs font-semibold text-[#414141] mt-2">{CLOSED_TEXT.reopenConfirm}</p>
              )}
              {bannerError && (
                <p role="alert" className="text-xs font-semibold text-[#E64164] mt-1">{bannerError}</p>
              )}
            </div>
          </div>
          {canCreate && (
            <div className="flex flex-wrap gap-2 shrink-0">
              {bannerReopen ? (
                <>
                  <button
                    type="button"
                    onClick={reopenFromBanner}
                    disabled={bannerReopen === 'working'}
                    className="px-3 py-1.5 rounded-full text-xs font-semibold bg-[#E64164] text-white hover:opacity-90 transition-opacity disabled:opacity-70"
                  >
                    {CLOSED_TEXT.reopen}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBannerReopen(null);
                      setBannerError(null);
                    }}
                    disabled={bannerReopen === 'working'}
                    className="px-3 py-1.5 rounded-full text-xs font-semibold border border-[#DCDCDC] bg-[#FFFFFF] text-[#414141]/80 hover:bg-[#DCDCDC]/20 transition-colors disabled:opacity-70"
                  >
                    {CLOSED_TEXT.cancel}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setBannerReopen('confirm')}
                  className="px-3 py-1.5 rounded-full text-xs font-semibold border border-[#DCDCDC] bg-[#FFFFFF] text-[#414141]/80 hover:bg-[#DCDCDC]/20 transition-colors"
                >
                  {CLOSED_TEXT.reopen}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {!timeline || (loading && !hasLoaded) ? (
        <div className="h-48 flex items-center justify-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-t-2 border-[#78003F] border-opacity-40"></div>
        </div>
      ) : !hasResources ? (
        <div className="h-48 flex items-center justify-center text-[#414141]/60 font-medium">
          No simulators or rooms found for your center.
        </div>
      ) : (
        <div
          className={`overflow-x-auto pb-2 pr-5 ${
            loading && hasLoaded ? 'transition-opacity opacity-60 pointer-events-none' : ''
          }`}
        >
          {viewMode === 'month' && monthGrid ? (
            <>
              <MonthGrid
                grid={monthGrid}
                onOpenDay={openDay}
                onEditEvent={openEdit}
                onAddEvent={canCreate ? openCreate : undefined}
                onHoverItem={showTooltip}
                onLeaveItem={hideTooltip}
              />
              {monthGrid.total === 0 && !loading && (
                <div className="text-center text-sm font-medium text-[#414141]/50 mt-4">
                  No reservations in {month.monthStart.format('MMMM YYYY')} — all simulators and rooms are free.
                </div>
              )}
            </>
          ) : viewMode === 'week' && weekGrid ? (
            <>
              <WeekGrid
                grid={weekGrid}
                showEmptyRooms={showEmptyRooms}
                onToggleEmptyRooms={toggleEmptyRooms}
                onOpenDay={openDay}
                onEditEvent={openEdit}
                onAddEvent={canCreate ? openCreate : undefined}
                onHoverItem={showTooltip}
                onLeaveItem={hideTooltip}
              />
              {weekGrid.total === 0 && !loading && (
                <div className="text-center text-sm font-medium text-[#414141]/50 mt-4">
                  No reservations from {week.weekStart.format('D MMM')} to{' '}
                  {week.weekStart.clone().add(6, 'day').format('D MMM')} — all simulators and rooms are free.
                </div>
              )}
            </>
          ) : (
            <div className="min-w-[780px]">
              {/* Hour axis */}
              <div className="flex">
                <div style={{ width: LABEL_COL_WIDTH }} className="shrink-0" />
                <div className="relative flex-1 h-7">
                  {timeline.hours.map(h => (
                    <span
                      key={h}
                      className="absolute top-0 -translate-x-1/2 text-[11px] font-semibold text-[#414141]/50"
                      style={{ left: `${timeline.toPercent(h * 60)}%` }}
                    >
                      {String(h).padStart(2, '0')}:00
                    </span>
                  ))}
                  {timeline.nowPercent !== null && (
                    <span
                      className="absolute bottom-0 -translate-x-1/2 w-2 h-2 rounded-full bg-[#E64164] shadow-[0_0_6px_rgba(230,65,100,0.6)]"
                      style={{ left: `${timeline.nowPercent}%` }}
                    />
                  )}
                </div>
              </div>

              {/* Resource sections: simulators, then rooms */}
              {timeline.sections.map((section, sectionIndex) => {
                const isRooms = section.key === 'rooms' || section.label === 'Rooms';
                return (
                  <div key={section.label} className={sectionIndex > 0 ? 'mt-5' : ''}>
                    <div className="text-[11px] font-extrabold tracking-[0.08em] uppercase text-[#414141]/45 mb-1.5 pl-1">
                      {section.label}
                    </div>
                    <div className="rounded-[16px] border border-[#DCDCDC]/50 overflow-hidden bg-gradient-to-b from-[#FFFFFF] to-[#DCDCDC]/10">
                      {section.rows.map((row, rowIndex) => renderRow(row, rowIndex))}
                      {isRooms && renderRoomsFooter(section)}
                    </div>
                  </div>
                );
              })}

              {/* A closed day is not "free": its banner above says why nothing is there. */}
              {timeline.total === 0 && !loading && !timeline.closed && (
                <div className="text-center text-sm font-medium text-[#414141]/50 mt-4">
                  No reservations on {moment(selectedDate, 'YYYY-MM-DD').format('MMMM D')} — all simulators and rooms are free.
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Fixed-position tooltip escapes the overflow container */}
      {hovered && (
        <div
          className="fixed z-50 pointer-events-none"
          style={{
            left: Math.min(
              Math.max(hovered.x, 150),
              (typeof window !== 'undefined' ? window.innerWidth : 1280) - 150
            ),
            top: hovered.top > 170 ? hovered.top - 10 : hovered.bottom + 10,
            transform:
              hovered.top > 170
                ? 'translate(-50%, -100%)'
                : 'translate(-50%, 0)',
          }}
        >
          <div className="bg-[#414141] text-white rounded-[12px] px-3.5 py-2.5 shadow-xl max-w-[280px] w-max">
            {hovered.item.kind === 'event' ? (
              <>
                <div className="text-xs font-bold whitespace-nowrap">
                  {viewMode !== 'day' && hovered.item.dateLabel ? `${hovered.item.dateLabel} · ` : ''}
                  {hovered.item.spansBeyondDay
                    ? `${moment(hovered.item.startsAt).format('D MMM HH:mm')} – ${moment(hovered.item.endsAt).format('D MMM HH:mm')}`
                    : `${formatTime(hovered.item.startMin)} – ${formatTime(hovered.item.endMin)}`}
                </div>
                <div className="text-[11px] font-semibold text-white/70 mt-1 flex items-center gap-1">
                  <Ticket className="w-3 h-3 shrink-0" />
                  Event
                </div>
                <div className="text-xs font-bold text-white/90 mt-0.5">
                  {hovered.item.title}
                </div>
                {checkedInLine(hovered.item) && (
                  <div className="text-[11px] font-bold text-white/85 mt-0.5">{checkedInLine(hovered.item)}</div>
                )}
                {hovered.item.simNames?.length > 0 && (
                  <div className="text-[11px] font-medium text-white/60 mt-0.5">
                    Simulators: {hovered.item.simNames.join(', ')}
                  </div>
                )}
                {hovered.item.roomNames?.length > 0 && (
                  <div className="text-[11px] font-medium text-white/60 mt-0.5">
                    Rooms: {hovered.item.roomNames.join(', ')}
                  </div>
                )}
                {hovered.item.teacherNames?.length > 0 && (
                  <div className="text-[11px] font-medium text-white/60 mt-0.5">
                    Teachers: {hovered.item.teacherNames.join(', ')}
                  </div>
                )}
                <div className="text-[10px] font-medium text-white/50 mt-1.5">Click to edit</div>
              </>
            ) : (
              <>
                <div className="text-xs font-bold whitespace-nowrap">
                  {viewMode !== 'day' && hovered.item.dateLabel ? `${hovered.item.dateLabel} · ` : ''}
                  {formatTime(hovered.item.startMin)} – {formatTime(hovered.item.endMin)}
                </div>
                {hovered.item.title && (
                  <div className="text-xs font-bold text-white/90 mt-1">{hovered.item.title}</div>
                )}
                <div className="text-xs font-semibold text-white/90 mt-1 whitespace-nowrap">
                  {hovered.item.teacher}
                </div>
                {checkedInLine(hovered.item) && (
                  <div className="text-[11px] font-bold text-white/85 mt-0.5">{checkedInLine(hovered.item)}</div>
                )}
                {(hovered.item.course || hovered.item.groups.length > 0) && (
                  <div className="text-[11px] font-medium text-white/60 mt-0.5">
                    {hovered.item.course && `Course ${hovered.item.course}`}
                    {hovered.item.course && hovered.item.groups.length > 0 && ' · '}
                    {hovered.item.groups.length > 0 &&
                      `Group${hovered.item.groups.length > 1 ? 's' : ''} ${hovered.item.groups.join(', ')}`}
                  </div>
                )}
                {hovered.item.simNames.length > 0 && (
                  <div className="text-[11px] font-medium text-white/60 mt-0.5">
                    Simulators: {hovered.item.simNames.join(', ')}
                  </div>
                )}
                {hovered.item.roomNames.length > 0 && (
                  <div className="text-[11px] font-medium text-white/60 mt-0.5">
                    Rooms: {hovered.item.roomNames.join(', ')}
                  </div>
                )}
                {hovered.item.needsAssistance && (
                  <div className="text-[11px] font-bold text-[#FB7185] mt-1 flex items-center gap-1">
                    <Headset className="w-3 h-3 shrink-0" />
                    Simulation specialist needed
                  </div>
                )}
                {hovered.item.note && (
                  <div className="text-[11px] font-medium text-white/75 mt-1 border-t border-white/10 pt-1.5">
                    {hovered.item.note}
                  </div>
                )}
                {viewMode !== 'day' && (
                  <div className="text-[10px] font-medium text-white/50 mt-1.5">Click to open the day</div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      <ClosedDaysDialog
        open={closedDialogOpen}
        onClose={() => setClosedDialogOpen(false)}
        onChanged={handleClosedDaysChanged}
        api={closedApi}
        calendarDay={selectedDate}
      />

      <EventModal
        client={client}
        open={modal !== null}
        mode={modal?.mode ?? 'create'}
        event={modal?.event ?? null}
        onClose={() => setModal(null)}
        onSaved={handleEventSaved}
        onDeleted={handleEventDeleted}
        university={base?.university || null}
        userId={base?.userId || null}
        simulators={base?.simulators || []}
        rooms={base?.rooms || []}
        teachers={base?.teachers || []}
        defaultDate={modal?.date || selectedDate}
      />
    </div>
  );
}
