import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarOff, Loader2, X } from 'lucide-react';
import {
  REASON_MAX,
  TEXT,
  cleanReason,
  closedSuccessText,
  defaultDialogDay,
  formatLongDay,
  isDayKey,
  localDayKey,
  writeErrorText,
} from '../lib/closedDays';

// Closed days (contract: specs/room-attendance.md 19.3 W4): close a day with an optional reason,
// and the list of upcoming closed days with "Reopen". The modal follows EventModal (portal to
// <body>, z-[60], Escape and a press-and-release on the backdrop close it).
// `api` = createClosedDaysApi(client) from src/lib/closedDaysApi.js; `onChanged` lets the
// calendar reload its marks.

const INPUT_CLASS =
  'w-full px-4 py-3 rounded-[16px] border border-transparent bg-[#DCDCDC]/40 text-[#414141] font-medium placeholder:text-[#414141]/40 focus:outline-none focus:ring-2 focus:ring-[#78003F] focus:bg-[#DCDCDC]/30 transition-all disabled:opacity-70';
const LABEL_CLASS = 'block text-sm font-bold text-[#414141] mb-1.5';
const SMALL_BUTTON_CLASS =
  'px-3 py-1.5 rounded-full text-xs font-semibold border border-[#DCDCDC] bg-[#FFFFFF] text-[#414141]/80 hover:bg-[#DCDCDC]/20 transition-colors disabled:opacity-70';
const DANGER_BUTTON_CLASS =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-[#E64164] text-white hover:opacity-90 transition-opacity disabled:opacity-70';

const IDLE_LIST = { status: 'loading', rows: [] };

export default function ClosedDaysDialog({ open, onClose, onChanged, api, calendarDay }) {
  const [today, setToday] = useState(() => localDayKey(new Date()));
  const [day, setDay] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null); // null | { ok: boolean, text }
  const [list, setList] = useState(IDLE_LIST); // { status: 'loading' | 'ready' | 'error', rows }
  const [confirmDay, setConfirmDay] = useState(null);
  const [reopening, setReopening] = useState(null);
  const [rowError, setRowError] = useState(null); // { day, text }

  const calendarDayRef = useRef(calendarDay);
  calendarDayRef.current = calendarDay;
  const backdropPressRef = useRef(false);
  const listSeqRef = useRef(0);

  const busy = saving || reopening !== null;

  const loadList = useCallback(
    async (from) => {
      listSeqRef.current += 1;
      const seq = listSeqRef.current;
      setList((l) => ({ ...l, status: l.status === 'ready' ? 'ready' : 'loading' }));
      try {
        const rows = await api.list(from, null);
        if (seq === listSeqRef.current) setList({ status: 'ready', rows });
      } catch (err) {
        console.error(err);
        if (seq === listSeqRef.current) setList({ status: 'error', rows: [] });
      }
    },
    [api]
  );

  useEffect(() => {
    if (!open) return;
    const now = localDayKey(new Date());
    setToday(now);
    setDay(defaultDialogDay(calendarDayRef.current, now));
    setReason('');
    setSaving(false);
    setResult(null);
    setConfirmDay(null);
    setReopening(null);
    setRowError(null);
    setList(IDLE_LIST);
    loadList(now);
  }, [open, loadList]);

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onClose]);

  if (!open) return null;

  const requestClose = () => {
    if (!busy) onClose();
  };

  const handleClose = async (e) => {
    e.preventDefault();
    if (busy || !isDayKey(day)) return;
    setResult(null);
    setRowError(null);
    // The input's `min` is only a hint; a typed day before today gets the database's own answer.
    if (day < today) {
      setResult({ ok: false, text: TEXT.dayInPast });
      return;
    }
    setSaving(true);
    try {
      const closed = await api.close(day, cleanReason(reason) || null);
      setResult({ ok: true, text: closedSuccessText(closed.day, closed.bookings) });
      setReason('');
      onChanged?.();
      loadList(today);
    } catch (err) {
      console.error(err);
      setResult({ ok: false, text: writeErrorText(err) });
    } finally {
      setSaving(false);
    }
  };

  const handleReopen = async (target) => {
    if (busy) return;
    setRowError(null);
    setResult(null);
    setReopening(target);
    try {
      await api.reopen(target); // false = it was not closed any more: the list refresh shows that
      setConfirmDay(null);
      onChanged?.();
      await loadList(today);
    } catch (err) {
      console.error(err);
      setRowError({ day: target, text: writeErrorText(err) });
    } finally {
      setReopening(null);
    }
  };

  const reasonLength = reason.length;

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#414141]/40 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="closed-days-title"
      onMouseDown={(e) => {
        backdropPressRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        const pressedBackdrop = backdropPressRef.current;
        backdropPressRef.current = false;
        if (pressedBackdrop && e.target === e.currentTarget) requestClose();
      }}
    >
      <div className="bg-[#FFFFFF] rounded-[24px] shadow-[0_8px_20px_rgba(65,65,65,0.08)] border border-[#DCDCDC]/60 p-6 sm:p-8 w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4 mb-6">
          <div>
            <h3 id="closed-days-title" className="text-lg font-extrabold text-[#414141] flex items-center gap-2">
              <CalendarOff className="w-5 h-5 text-[#78003F]" />
              {TEXT.title}
            </h3>
            <p className="text-xs font-semibold text-[#414141]/60 mt-1">{TEXT.intro}</p>
          </div>
          <button
            type="button"
            onClick={requestClose}
            disabled={busy}
            className="w-8 h-8 shrink-0 flex items-center justify-center rounded-full border border-[#DCDCDC] text-[#414141]/70 hover:bg-[#DCDCDC]/20 transition-colors disabled:opacity-70"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleClose} className="space-y-4" noValidate>
          <div>
            <label htmlFor="closed-days-date" className={LABEL_CLASS}>
              {TEXT.dateLabel}
            </label>
            <input
              id="closed-days-date"
              type="date"
              value={day}
              min={today}
              onChange={(e) => {
                setDay(e.target.value);
                setResult(null);
              }}
              disabled={saving}
              className={`${INPUT_CLASS.replace('px-4', 'px-3')} min-w-0`}
            />
          </div>

          <div>
            <label htmlFor="closed-days-reason" className={LABEL_CLASS}>
              {TEXT.reasonLabel}
            </label>
            <input
              id="closed-days-reason"
              type="text"
              value={reason}
              maxLength={REASON_MAX}
              onChange={(e) => setReason(e.target.value)}
              disabled={saving}
              className={INPUT_CLASS}
            />
            {reasonLength > REASON_MAX - 40 && (
              <p className="text-[11px] font-medium text-[#414141]/50 mt-1.5 text-right tabular-nums">
                {reasonLength} / {REASON_MAX}
              </p>
            )}
          </div>

          {result && (
            <div
              role={result.ok ? 'status' : 'alert'}
              className={`text-sm font-semibold p-4 rounded-[16px] border ${
                result.ok
                  ? 'bg-[#78003F]/5 text-[#78003F] border-[#78003F]/15'
                  : 'bg-[#E64164]/10 text-[#E64164] border-[#E64164]/20'
              }`}
            >
              {result.text}
            </div>
          )}

          <button
            type="submit"
            disabled={busy || !isDayKey(day)}
            className="w-full bg-gradient-to-br from-[#78003F] to-[#E64164] text-white font-bold py-3.5 rounded-full transition-all shadow-[0_8px_20px_rgba(65,65,65,0.08)] flex items-center justify-center gap-2 disabled:opacity-70 active:scale-[0.98]"
          >
            {saving && <Loader2 className="w-5 h-5 animate-spin" />}
            {TEXT.closeButton}
          </button>
        </form>

        <section className="mt-7" aria-labelledby="closed-days-list-title">
          <h4
            id="closed-days-list-title"
            className="text-[11px] font-extrabold tracking-[0.08em] uppercase text-[#414141]/45 mb-2 flex items-center gap-2"
          >
            {TEXT.listTitle}
            {list.status === 'loading' && <Loader2 className="w-3 h-3 animate-spin" />}
          </h4>
          {list.status === 'error' && (
            <p className="text-xs font-medium text-[#E64164]/80">{TEXT.listError}</p>
          )}
          {list.status === 'ready' && list.rows.length === 0 && (
            <p className="text-xs font-medium text-[#414141]/60">{TEXT.listEmpty}</p>
          )}
          {list.rows.length > 0 && (
            <ul className="rounded-[16px] border border-[#DCDCDC]/60 divide-y divide-[#DCDCDC]/50">
              {list.rows.map((row) => {
                const confirming = confirmDay === row.day;
                const working = reopening === row.day;
                return (
                  <li key={row.day} className="px-4 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#414141]">{formatLongDay(row.day)}</p>
                        {row.reason && (
                          <p className="text-xs font-medium text-[#414141]/60 mt-0.5 break-words">{row.reason}</p>
                        )}
                      </div>
                      {!confirming && (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDay(row.day);
                            setRowError(null);
                          }}
                          disabled={busy}
                          className={`shrink-0 ${SMALL_BUTTON_CLASS}`}
                        >
                          {TEXT.reopen}
                        </button>
                      )}
                    </div>
                    {confirming && (
                      <div className="mt-2 bg-[#DCDCDC]/20 rounded-[12px] p-3">
                        <p className="text-xs font-semibold text-[#414141]">{TEXT.reopenConfirm}</p>
                        <div className="flex flex-wrap gap-2 mt-2">
                          <button
                            type="button"
                            onClick={() => handleReopen(row.day)}
                            disabled={busy}
                            className={DANGER_BUTTON_CLASS}
                          >
                            {working && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                            {TEXT.reopen}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDay(null);
                              setRowError(null);
                            }}
                            disabled={busy}
                            className={SMALL_BUTTON_CLASS}
                          >
                            {TEXT.cancel}
                          </button>
                        </div>
                      </div>
                    )}
                    {rowError?.day === row.day && (
                      <p role="alert" className="text-xs font-semibold text-[#E64164] mt-2">
                        {rowError.text}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>,
    document.body
  );
}
