import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  subMonths
} from 'date-fns';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { daysBetween, formatDate, parseDateOnly, toDateInput, todayISO } from '@shared/dates';
import type { ReportRange } from '@shared/types';
import { IconButton } from './Button';

const MIN_DATE = '2000-01-01';
const MAX_RANGE_DAYS = 731;
const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function monthTitle(date: Date): string {
  return format(date, 'MMMM yyyy');
}

function dateLabel(date: string): string {
  return format(parseDateOnly(date), 'EEEE, d MMMM yyyy');
}

/**
 * A single-calendar date-range picker. The first click sets the range start;
 * the second click sets the end (the picker normalises a reversed selection)
 * and applies the range. Clicking the same date twice selects one day.
 */
export function DateRangePicker({
  value,
  onChange
}: {
  value: ReportRange;
  onChange: (range: ReportRange) => void;
}) {
  const popoverId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [viewMonth, setViewMonth] = useState(() => startOfMonth(parseDateOnly(value.from)));
  const [draftStart, setDraftStart] = useState<string | null>(null);
  const [hoverDate, setHoverDate] = useState<string | null>(null);
  const [pickerError, setPickerError] = useState<string | null>(null);

  const days = useMemo(() => {
    const monthStart = startOfMonth(viewMonth);
    return eachDayOfInterval({
      start: startOfWeek(monthStart, { weekStartsOn: 0 }),
      end: endOfWeek(endOfMonth(monthStart), { weekStartsOn: 0 })
    });
  }, [viewMonth]);

  const today = todayISO();

  let rangeStart: string | null = null;
  let rangeEnd: string | null = null;
  if (draftStart) {
    rangeStart = hoverDate && hoverDate < draftStart ? hoverDate : draftStart;
    rangeEnd = hoverDate ? (hoverDate < draftStart ? draftStart : hoverDate) : null;
  } else {
    rangeStart = value.from;
    rangeEnd = value.to;
  }

  function openPicker(): void {
    setViewMonth(startOfMonth(parseDateOnly(value.from)));
    setDraftStart(null);
    setHoverDate(null);
    setPickerError(null);
    setOpen(true);
  }

  function resetDraft(): void {
    setDraftStart(null);
    setHoverDate(null);
    setPickerError(null);
  }

  function closePicker(restoreFocus = false): void {
    resetDraft();
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    const closeOnOutsidePointer = (event: PointerEvent): void => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        resetDraft();
        setOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        closePicker(true);
      }
    };
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer);
      document.removeEventListener('keydown', closeOnEscape);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      const preferred = rootRef.current?.querySelector<HTMLButtonElement>(`[data-date="${value.from}"]`);
      preferred?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
    // Only focus when the calendar opens; month navigation should keep focus on its buttons.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function chooseDate(date: string): void {
    setPickerError(null);
    if (!draftStart) {
      setDraftStart(date);
      setHoverDate(null);
      return;
    }
    let start = draftStart;
    let end = date;
    if (end < start) {
      [start, end] = [end, start];
    }
    if (daysBetween(start, end) > MAX_RANGE_DAYS) {
      setPickerError('Choose a date range of two years or less.');
      return;
    }
    onChange({ from: start, to: end });
    closePicker(true);
  }

  function changeMonth(offset: number): void {
    setHoverDate(null);
    setViewMonth((current) => (offset < 0 ? subMonths(current, 1) : addMonths(current, 1)));
  }

  return (
    <div className="date-range" ref={rootRef}>
      <span className="date-range__label">Date range</span>
      <button
        ref={triggerRef}
        type="button"
        className="date-range__trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={popoverId}
        aria-label={`Report date range: ${formatDate(value.from)} to ${formatDate(value.to)}. Change date range.`}
        onClick={() => (open ? closePicker() : openPicker())}
      >
        <CalendarDays size={16} aria-hidden="true" />
        <span className="date-range__trigger-text">
          {formatDate(value.from)} <span aria-hidden="true">–</span> {formatDate(value.to)}
        </span>
        <ChevronDown size={15} className="date-range__chevron" aria-hidden="true" />
      </button>

      {open ? (
        <div className="date-range__popover" id={popoverId} role="dialog" aria-label="Choose report date range">
          <div className="date-range__nav">
            <IconButton
              label="Previous month"
              onClick={() => changeMonth(-1)}
              disabled={viewMonth <= parseDateOnly(MIN_DATE)}
            >
              <ChevronLeft size={17} aria-hidden="true" />
            </IconButton>
            <h3 className="date-range__month">{monthTitle(viewMonth)}</h3>
            <IconButton label="Next month" onClick={() => changeMonth(1)}>
              <ChevronRight size={17} aria-hidden="true" />
            </IconButton>
          </div>

          <div className="date-range__weekdays" aria-hidden="true">
            {WEEKDAYS.map((day) => (
              <span key={day} className="date-range__weekday">
                {day}
              </span>
            ))}
          </div>

          <div className="date-range__days">
            {days.map((day) => {
              if (!isSameMonth(day, viewMonth)) {
                return <span key={toDateInput(day)} className="date-range__day date-range__day--blank" aria-hidden="true" />;
              }
              const date = toDateInput(day);
              const disabled = date < MIN_DATE;
              const isStart = rangeStart === date;
              const isEnd = Boolean(rangeEnd && rangeEnd === date);
              const inRange = Boolean(rangeStart && rangeEnd && date >= rangeStart && date <= rangeEnd);
              const isToday = date === today;
              return (
                <button
                  key={date}
                  type="button"
                  data-date={date}
                  className={[
                    'date-range__day',
                    inRange ? 'date-range__day--in-range' : '',
                    isStart ? 'date-range__day--start' : '',
                    isEnd ? 'date-range__day--end' : '',
                    isToday ? 'date-range__day--today' : ''
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  disabled={disabled}
                  aria-label={`${dateLabel(date)}${isStart ? ', range start' : ''}${isEnd ? ', range end' : ''}${isToday ? ', today' : ''}`}
                  aria-current={isToday ? 'date' : undefined}
                  onClick={() => chooseDate(date)}
                  onMouseEnter={() => {
                    if (draftStart) setHoverDate(date);
                  }}
                  onMouseLeave={() => {
                    if (draftStart) setHoverDate(null);
                  }}
                >
                  {day.getDate()}
                </button>
              );
            })}
          </div>

          {pickerError ? (
            <p className="date-range__error" role="alert">
              {pickerError}
            </p>
          ) : (
            <p className="date-range__hint">
              {draftStart
                ? 'Select an end date. Click the start date again for a single day.'
                : 'Pick a start date, then an end date.'}
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
