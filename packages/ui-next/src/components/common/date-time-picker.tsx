import './date-time-picker.css';

import {
  Group, Input, Popover, SimpleGrid, TextInput,
} from '@mantine/core';
import {
  IconCalendar, IconChevronLeft, IconChevronRight, IconClock,
} from '@tabler/icons-react';
import {
  Fragment, type KeyboardEvent, type ReactNode, type Ref, useId, useLayoutEffect, useMemo, useRef, useState,
} from 'react';
import { ActionIcon, Button, ButtonBase } from '@/components/common/button';
import { useI18n } from '@/hooks/use-i18n';
import {
  clampCalendarDate, isCalendarDate, isClockTime, pad2, shiftCalendarDate,
} from '@/utils/date-time';

interface PickerProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  disabled?: boolean;
  required?: boolean;
  ref?: Ref<HTMLInputElement>;
}

function PickerField({
  disabled, actionLabel, icon, width, renderInput, children,
}: {
  disabled?: boolean;
  actionLabel: string;
  icon: ReactNode;
  width: string;
  renderInput: (toggle: ReactNode, open: () => void) => ReactNode;
  children: (close: () => void) => ReactNode;
}) {
  const [panel, setPanel] = useState({ opened: false, revision: 0 });
  const opened = panel.opened && !disabled;
  const toggle = () => setPanel((current) => ({ opened: !current.opened, revision: current.revision + Number(!current.opened) }));
  const close = () => setPanel((current) => ({ ...current, opened: false }));
  const open = () => { if (!opened && !disabled) toggle(); };
  const dropdownId = useId();
  return (
    <Popover
      opened={opened}
      onDismiss={close}
      position="bottom-start"
      width={width}
      shadow="md"
      radius="md"
      trapFocus
      returnFocus
      withRoles={false}
      transitionProps={{ transition: 'pop', duration: 150 }}
    >
      <Popover.Target>
        <div>
          {renderInput(
            <ActionIcon
              type="button"
              variant="subtle"
              size="sm"
              className="hydro-date-time-picker__toggle"
              aria-label={actionLabel}
              aria-haspopup="dialog"
              aria-expanded={opened}
              aria-controls={opened ? dropdownId : undefined}
              disabled={disabled}
              onClick={toggle}
            >{icon}</ActionIcon>,
            open,
          )}
        </div>
      </Popover.Target>
      <Popover.Dropdown id={dropdownId} role="dialog" aria-label={actionLabel} className="hydro-date-time-picker__panel">
        <Fragment key={panel.revision}>{children(close)}</Fragment>
      </Popover.Dropdown>
    </Popover>
  );
}

const dateParts = [
  { label: 'Year', length: 4 },
  { label: 'Month', length: 2 },
  { label: 'Day', length: 2 },
] as const;

function DateInput({
  label, value, onChange, disabled, required, error, ref, toggle, open,
}: PickerProps & { toggle: ReactNode, open: () => void }) {
  const { t } = useI18n();
  const id = useId();
  const [entry, setEntry] = useState<{ index: number, digits: string } | null>(null);
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const values = value.split('-');

  const focusPart = (index: number) => {
    inputs.current[index]?.focus();
    inputs.current[index]?.select();
  };
  const enterDigits = (index: number, digits: string) => {
    const complete = digits.length === dateParts[index].length;
    if (digits && (index !== 0 || complete)) {
      const parts = values.map(Number);
      parts[index] = Number(digits);
      onChange(clampCalendarDate(parts[0], parts[1], parts[2]));
    }
    setEntry(complete ? null : { index, digits });
    if (complete && index < 2) focusPart(index + 1);
  };

  return (
    <Input.Wrapper id={id} label={label} error={error} required={required}>
      <Input
        component="div"
        role="group"
        aria-labelledby={`${id}-label`}
        classNames={{ input: 'hydro-date-time-picker__segments' }}
        withAria={false}
        disabled={disabled}
        error={!!error}
        rightSectionPointerEvents="all"
        rightSection={toggle}
        dir="ltr"
      >
        {dateParts.map(({ label: partLabel, length }, index) => {
          const pending = entry?.index === index ? entry.digits : undefined;
          const display = pending === '' || (index === 0 && pending !== undefined) ? pending : values[index];
          return (
            <Fragment key={partLabel}>
              {index > 0 && <span aria-hidden="true">-</span>}
              <input
                id={index === 0 ? id : `${id}-${partLabel.toLowerCase()}`}
                aria-label={t(partLabel)}
                aria-invalid={!!error}
                aria-describedby={error ? `${id}-error` : undefined}
                className="hydro-date-time-picker__segment"
                data-year={index === 0 || undefined}
                type="text"
                inputMode="numeric"
                autoComplete="off"
                disabled={disabled}
                required={required}
                value={display}
                ref={(element) => {
                  inputs.current[index] = element;
                  if (index === 0) {
                    if (typeof ref === 'function') ref(element);
                    else if (ref) ref.current = element;
                  }
                }}
                onFocus={(event) => event.currentTarget.select()}
                onClick={(event) => {
                  setEntry(null);
                  event.currentTarget.select();
                }}
                onBlur={() => setEntry(null)}
                onKeyDown={(event) => {
                  if (event.ctrlKey || event.metaKey || event.altKey) return;
                  if (/^\d$/.test(event.key)) {
                    event.preventDefault();
                    enterDigits(index, `${pending ?? ''}${event.key}`);
                  } else if (event.key === '-') {
                    event.preventDefault();
                    if (pending && index > 0) focusPart(index + 1);
                  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                    const next = index + (event.key === 'ArrowLeft' ? -1 : 1);
                    if (!inputs.current[next]) return;
                    event.preventDefault();
                    focusPart(next);
                  } else if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    open();
                  } else if (event.key === 'Backspace' || event.key === 'Delete') {
                    event.preventDefault();
                    enterDigits(index, event.key === 'Backspace' ? pending?.slice(0, -1) || '' : '');
                  }
                }}
                onChange={(event) => {
                  // Mobile numeric keyboards can send input events without a keydown.
                  const { data: typed, inputType } = event.nativeEvent as InputEvent;
                  if (inputType?.startsWith('delete')) {
                    enterDigits(index, pending?.slice(0, -1) || '');
                    return;
                  }
                  const digits = typed && /^\d$/.test(typed)
                    ? `${pending ?? ''}${typed}`
                    : event.currentTarget.value.replace(/\D/g, '').slice(-length);
                  enterDigits(index, digits);
                }}
                onPaste={(event) => {
                  const text = event.clipboardData.getData('text').trim();
                  event.preventDefault();
                  const date = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(text) || /^(\d{4})(\d{2})(\d{2})$/.exec(text);
                  if (date) {
                    setEntry(null);
                    onChange(clampCalendarDate(Number(date[1]), Number(date[2]), Number(date[3])));
                  } else if (/^\d+$/.test(text)) {
                    enterDigits(index, text.slice(0, length));
                  }
                }}
              />
            </Fragment>
          );
        })}
      </Input>
    </Input.Wrapper>
  );
}

const calendarPageSize = 12;
type CalendarView = 'day' | 'month' | 'year';
const calendarViews = {
  day: { previous: 'Previous month', next: 'Next month', label: 'Choose month' },
  month: { previous: 'Previous year', next: 'Next year', label: 'Choose year' },
  year: { previous: 'Previous years', next: 'Next years', label: 'Choose year' },
} as const;

function DateCalendar({ value, getToday, onSelect }: { value: string, getToday: () => string, onSelect: (date: string) => void }) {
  const { t, language } = useI18n();
  const [today] = useState(getToday);
  const [cursor, setCursor] = useState(value);
  const [view, setView] = useState<CalendarView>('day');
  const focusedOption = useRef<HTMLButtonElement>(null);
  const followCursor = useRef(false);
  const [year, month, dayOfMonth] = cursor.split('-').map(Number);
  const monthKey = cursor.slice(0, 7);
  const pageStart = Math.floor((year - 1) / calendarPageSize) * calendarPageSize + 1;
  const pageEnd = Math.min(9999, pageStart + calendarPageSize - 1);
  const firstDay = new Date(`${monthKey}-01T00:00:00Z`);
  const start = +firstDay - ((firstDay.getUTCDay() + 6) % 7) * 86_400_000;
  const locale = language?.replaceAll('_', '-') || 'en';
  const calendar = useMemo(() => {
    const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, {
      timeZone: 'UTC', calendar: 'gregory', ...options,
    });
    const shortWeekday = format({ weekday: 'short' });
    const fullWeekday = format({ weekday: 'long' });
    return {
      heading: format({ year: 'numeric', month: 'long' }),
      year: format({ year: 'numeric' }),
      months: Array.from({ length: 12 }, (_, index) => format({ month: 'short' }).format(Date.UTC(2024, index, 1))),
      day: format({ dateStyle: 'full' }),
      weekdays: Array.from({ length: 7 }, (_, index) => {
        const date = Date.UTC(2024, 0, 1 + index); // Monday through Sunday
        return { short: shortWeekday.format(date), full: fullWeekday.format(date) };
      }),
    };
  }, [locale]);

  useLayoutEffect(() => {
    if (followCursor.current) {
      followCursor.current = false;
      focusedOption.current?.focus({ preventScroll: true });
    }
  }, [cursor, view]);

  const move = (delta: number) => {
    if (view === 'day') setCursor(shiftCalendarDate(cursor, 0, delta));
    else setCursor(clampCalendarDate(year + delta * (view === 'year' ? calendarPageSize : 1), month, dayOfMonth));
  };

  const stepFor = (event: KeyboardEvent<HTMLButtonElement>, columns: number) => {
    const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns };
    return Object.hasOwn(offsets, event.key) ? offsets[event.key] : null;
  };

  const moveFocus = (event: KeyboardEvent<HTMLButtonElement>, date: string) => {
    const weekday = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
    const step = stepFor(event, 7);
    let next: string;
    if (step !== null) next = shiftCalendarDate(date, step);
    else if (event.key === 'Home' || event.key === 'End') next = shiftCalendarDate(date, (event.key === 'End' ? 6 : 0) - weekday);
    else if (event.key === 'PageUp' || event.key === 'PageDown') {
      next = shiftCalendarDate(date, 0, (event.key === 'PageUp' ? -1 : 1) * (event.shiftKey ? 12 : 1));
    } else return;
    event.preventDefault();
    if (next === cursor) return;
    followCursor.current = true;
    setCursor(next);
  };

  const periodHeading = calendarViews[view];
  const heading = {
    day: calendar.heading.format(firstDay),
    month: calendar.year.format(firstDay),
    year: `${pageStart}–${pageEnd}`,
  }[view];
  const movePeriodFocus = (event: KeyboardEvent<HTMLButtonElement>, period: number) => {
    const step = stepFor(event, 3);
    if (step === null) return;
    event.preventDefault();
    const next = view === 'month'
      ? clampCalendarDate(year, period + step, dayOfMonth)
      : clampCalendarDate(period + step, month, dayOfMonth);
    if (next === cursor) return;
    followCursor.current = true;
    setCursor(next);
  };

  return (
    <>
      <Group justify="space-between" wrap="nowrap" gap="xs" mb={6}>
        <ActionIcon
          type="button"
          variant="subtle"
          aria-label={t(periodHeading.previous)}
          disabled={view === 'day' ? monthKey === '0001-01' : (view === 'year' ? pageStart : year) === 1}
          onClick={() => move(-1)}
        ><IconChevronLeft size={17} aria-hidden /></ActionIcon>
        {view === 'year' ? (
          <span className="hydro-date-time-picker__heading" aria-live="polite">{heading}</span>
        ) : (
          <ButtonBase
            type="button"
            className="hydro-date-time-picker__heading hydro-date-time-picker__drill"
            aria-label={`${heading} · ${t(periodHeading.label)}`}
            onClick={() => {
              followCursor.current = true;
              setView(view === 'day' ? 'month' : 'year');
            }}
          >{heading}</ButtonBase>
        )}
        <ActionIcon
          type="button"
          variant="subtle"
          aria-label={t(periodHeading.next)}
          disabled={view === 'day' ? monthKey === '9999-12' : (view === 'year' ? pageEnd : year) === 9999}
          onClick={() => move(1)}
        ><IconChevronRight size={17} aria-hidden /></ActionIcon>
      </Group>
      <div className="hydro-date-time-picker__calendar-view" data-view={view} key={view}>
        {view === 'day' ? (
          <div role="grid" aria-label={heading}>
            <div role="row" className="hydro-date-time-picker__week">
              {calendar.weekdays.map((day) => (
                <span role="columnheader" key={day.full} aria-label={day.full}>{day.short}</span>
              ))}
            </div>
            {Array.from({ length: 6 }, (_week, row) => (
              <div role="row" className="hydro-date-time-picker__week" key={row}>
                {Array.from({ length: 7 }, (_, column) => {
                  const day = new Date(start + (row * 7 + column) * 86_400_000);
                  const date = day.toISOString().slice(0, 10);
                  if (!isCalendarDate(date)) return <span role="gridcell" key={column} />;
                  const active = cursor === date;
                  return (
                    <div role="gridcell" aria-selected={value === date} key={column}>
                      <ButtonBase
                        type="button"
                        className="hydro-date-time-picker__option"
                        data-selected={value === date || undefined}
                        data-outside={date.slice(0, 7) !== monthKey || undefined}
                        aria-current={today === date ? 'date' : undefined}
                        aria-label={calendar.day.format(day)}
                        ref={active ? focusedOption : undefined}
                        data-autofocus={active || undefined}
                        tabIndex={active ? 0 : -1}
                        onKeyDown={(event) => moveFocus(event, date)}
                        onClick={() => onSelect(date)}
                      >{day.getUTCDate()}</ButtonBase>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        ) : (
          <div role="group" aria-label={t(periodHeading.label)} className="hydro-date-time-picker__periods">
            {Array.from({ length: view === 'month' ? 12 : pageEnd - pageStart + 1 }, (_, index) => {
              const period = view === 'month' ? index + 1 : pageStart + index;
              const active = period === (view === 'month' ? month : year);
              const text = view === 'month' ? calendar.months[index] : period;
              return (
                <ButtonBase
                  type="button"
                  key={period}
                  className="hydro-date-time-picker__option"
                  aria-pressed={active}
                  data-selected={active || undefined}
                  ref={active ? focusedOption : undefined}
                  tabIndex={active ? 0 : -1}
                  onKeyDown={(event) => movePeriodFocus(event, period)}
                  onClick={() => {
                    followCursor.current = true;
                    setCursor(view === 'month'
                      ? clampCalendarDate(year, period, dayOfMonth)
                      : clampCalendarDate(period, month, dayOfMonth));
                    setView(view === 'month' ? 'day' : 'month');
                  }}
                >{text}</ButtonBase>
              );
            })}
          </div>
        )}
      </div>
      <Group justify="flex-end" mt="xs">
        <Button type="button" variant="subtle" size="compact-sm" onClick={() => onSelect(getToday())}>{t('Today')}</Button>
      </Group>
    </>
  );
}

export function DatePicker({ getToday, ...props }: PickerProps & { getToday: () => string }) {
  const { t } = useI18n();
  const [today] = useState(getToday);
  const value = isCalendarDate(props.value) ? props.value : today;
  return (
    <PickerField
      disabled={props.disabled}
      actionLabel={t('Choose date')}
      icon={<IconCalendar size={16} aria-hidden />}
      width="clamp(0px, calc(100vw - 1.5rem), 20rem)"
      renderInput={(toggle, open) => <DateInput {...props} value={value} toggle={toggle} open={open} />}
    >
      {(close) => <DateCalendar value={value} getToday={getToday} onSelect={(date) => { props.onChange(date); close(); }} />}
    </PickerField>
  );
}

function wheelIndex(wheel: HTMLDivElement, count: number) {
  const rowSize = (wheel.children[count - 1] as HTMLElement).offsetTop / (count - 1);
  return rowSize ? Math.min(count - 1, Math.max(0, Math.round(wheel.scrollTop / rowSize))) : null;
}

function TimeWheel({ label, value, count, autoFocus, onChange, onFinish }: {
  label: string;
  value: number;
  count: number;
  autoFocus?: boolean;
  onChange: (next: number) => void;
  onFinish: () => void;
}) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const wheel = list.current;
    // Don't snap on each scroll update: let native scrolling and momentum finish.
    if (wheel && wheelIndex(wheel, count) !== value) wheel.scrollTop = (wheel.children[value] as HTMLElement).offsetTop;
  }, [count, value]);

  const pick = (next: number, focus = false) => {
    const option = list.current?.children[next] as HTMLButtonElement | undefined;
    if (focus) option?.focus({ preventScroll: true });
    onChange(next);
  };

  const moveFocus = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next: number;
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = count - 1;
    else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      next = Math.min(count - 1, Math.max(0, index + (event.key === 'ArrowDown' ? 1 : -1)));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      pick(index);
      onFinish();
      return;
    } else return;
    event.preventDefault();
    pick(next, true);
  };
  return (
    <div>
      <div id={id} className="hydro-date-time-picker__time-label">{label}</div>
      <div
        role="radiogroup"
        aria-labelledby={id}
        ref={list}
        className="hydro-date-time-picker__wheel"
        onScroll={(event) => {
          const wheel = event.currentTarget;
          const next = wheelIndex(wheel, count);
          if (next !== null && next !== value) pick(next, wheel.contains(wheel.ownerDocument.activeElement));
        }}
      >
        {Array.from({ length: count }, (_, index) => (
          <ButtonBase
            key={index}
            type="button"
            role="radio"
            className="hydro-date-time-picker__option hydro-date-time-picker__wheel-option"
            aria-checked={value === index}
            data-selected={value === index || undefined}
            data-autofocus={(autoFocus && value === index) || undefined}
            tabIndex={value === index ? 0 : -1}
            onKeyDown={(event) => moveFocus(event, index)}
            onClick={() => pick(index)}
          >{pad2(index)}</ButtonBase>
        ))}
      </div>
    </div>
  );
}

function ClockPanel({ value, onChange, onFinish }: { value: string, onChange: (time: string) => void, onFinish: () => void }) {
  const { t } = useI18n();
  const time = isClockTime(value) ? value : '00:00';
  return (
    <SimpleGrid cols={2} spacing={6}>
      <TimeWheel
        label={t('Hour')}
        value={Number(time.slice(0, 2))}
        count={24}
        autoFocus
        onChange={(hour) => onChange(`${pad2(hour)}${time.slice(2)}`)}
        onFinish={onFinish}
      />
      <TimeWheel
        label={t('Minute')}
        value={Number(time.slice(3))}
        count={60}
        onChange={(minute) => onChange(`${time.slice(0, 3)}${pad2(minute)}`)}
        onFinish={onFinish}
      />
    </SimpleGrid>
  );
}

export function TimePicker(props: PickerProps) {
  const { t } = useI18n();
  return (
    <PickerField
      disabled={props.disabled}
      actionLabel={t('Choose time')}
      icon={<IconClock size={16} aria-hidden />}
      width="clamp(0px, calc(100vw - 1.5rem), 12rem)"
      renderInput={(toggle, open) => (
        <TextInput
          ref={props.ref}
          classNames={{ input: 'hydro-date-time-picker__time-input' }}
          label={props.label}
          value={props.value}
          placeholder="HH:mm"
          readOnly
          required={props.required}
          disabled={props.disabled}
          error={props.error}
          onClick={open}
          onKeyDown={(event) => {
            if (!['Enter', ' ', 'ArrowDown'].includes(event.key)) return;
            event.preventDefault();
            open();
          }}
          rightSectionPointerEvents="all"
          rightSection={toggle}
        />
      )}
    >
      {(close) => <ClockPanel value={props.value} onChange={props.onChange} onFinish={close} />}
    </PickerField>
  );
}

export function DateTimePicker({ date, time, getToday, className }: {
  date: PickerProps;
  time: PickerProps;
  getToday: () => string;
  className?: string;
}) {
  return (
    <SimpleGrid className={className} cols={{ base: 1, sm: 2 }} spacing="md">
      <DatePicker {...date} getToday={getToday} />
      <TimePicker {...time} />
    </SimpleGrid>
  );
}
