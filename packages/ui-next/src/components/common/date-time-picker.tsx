import './date-time-picker.css';

import {
  Group, Popover, SimpleGrid, TextInput,
} from '@mantine/core';
import {
  IconCalendar, IconChevronLeft, IconChevronRight, IconClock,
} from '@tabler/icons-react';
import {
  Fragment, type KeyboardEvent, type ReactNode, type Ref, useId, useLayoutEffect, useMemo, useRef, useState,
} from 'react';
import { ActionIcon, Button, ButtonBase } from '@/components/common/button';
import { useI18n } from '@/hooks/use-i18n';
import { isCalendarDate, isClockTime, pad2, shiftCalendarDate } from '@/utils/date-time';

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
  label, value, onChange, error, disabled, required, ref, actionLabel, icon, placeholder, children,
}: PickerProps & {
  actionLabel: string;
  icon: ReactNode;
  placeholder: string;
  children: (commit: (value: string) => void) => ReactNode;
}) {
  const [panel, setPanel] = useState({ opened: false, revision: 0 });
  const opened = panel.opened && !disabled;
  const toggle = () => setPanel((current) => ({ opened: !current.opened, revision: current.revision + Number(!current.opened) }));
  const close = () => setPanel((current) => ({ ...current, opened: false }));
  const dropdownId = useId();
  return (
    <Popover
      opened={opened}
      onDismiss={close}
      position="bottom-start"
      width="clamp(0px, calc(100vw - 1.5rem), 20rem)"
      shadow="md"
      radius="md"
      trapFocus
      returnFocus
      withRoles={false}
      transitionProps={{ transition: 'pop', duration: 150 }}
    >
      <Popover.Target>
        <div>
          <TextInput
            ref={ref}
            label={label}
            value={value}
            onChange={(event) => onChange(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key !== 'ArrowDown') return;
              event.preventDefault();
              if (!opened) toggle();
            }}
            error={error}
            disabled={disabled}
            placeholder={placeholder}
            maxLength={placeholder.length}
            autoComplete="off"
            spellCheck={false}
            required={required}
            rightSectionPointerEvents="all"
            rightSection={(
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
              >
                {icon}
              </ActionIcon>
            )}
          />
        </div>
      </Popover.Target>
      <Popover.Dropdown id={dropdownId} role="dialog" aria-label={actionLabel} className="hydro-date-time-picker__panel">
        <Fragment key={panel.revision}>
          {children((next) => {
            onChange(next);
            close();
          })}
        </Fragment>
      </Popover.Dropdown>
    </Popover>
  );
}

function DateCalendar({ value, getToday, onSelect }: { value: string, getToday: () => string, onSelect: (date: string) => void }) {
  const { t, language } = useI18n();
  const [today] = useState(getToday);
  const [cursor, setCursor] = useState(() => isCalendarDate(value) ? value : today);
  const focusedDay = useRef<HTMLButtonElement>(null);
  const followCursor = useRef(false);
  const month = cursor.slice(0, 7);
  const firstDay = new Date(`${month}-01T00:00:00Z`);
  const start = +firstDay - ((firstDay.getUTCDay() + 6) % 7) * 86_400_000;
  const locale = language?.replaceAll('_', '-') || 'en';
  const calendar = useMemo(() => {
    const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, {
      timeZone: 'UTC', calendar: 'gregory', ...options,
    });
    const shortWeekday = format({ weekday: 'short' });
    const fullWeekday = format({ weekday: 'long' });
    return {
      month: format({ year: 'numeric', month: 'long' }),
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
      focusedDay.current?.focus();
    }
  }, [cursor]);

  const moveFocus = (event: KeyboardEvent<HTMLButtonElement>, date: string) => {
    const weekday = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
    const offsets: Record<string, number> = {
      ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -weekday, End: 6 - weekday,
    };
    let next: string;
    if (event.key in offsets) next = shiftCalendarDate(date, offsets[event.key]);
    else if (event.key === 'PageUp' || event.key === 'PageDown') {
      next = shiftCalendarDate(date, 0, (event.key === 'PageUp' ? -1 : 1) * (event.shiftKey ? 12 : 1));
    } else return;
    event.preventDefault();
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
          aria-label={t('Previous month')}
          disabled={month === '0001-01'}
          onClick={() => setCursor(shiftCalendarDate(cursor, 0, -1))}
        ><IconChevronLeft size={17} aria-hidden /></ActionIcon>
        <span className="hydro-date-time-picker__heading" aria-live="polite">{calendar.month.format(firstDay)}</span>
        <ActionIcon
          type="button"
          variant="subtle"
          aria-label={t('Next month')}
          disabled={month === '9999-12'}
          onClick={() => setCursor(shiftCalendarDate(cursor, 0, 1))}
        ><IconChevronRight size={17} aria-hidden /></ActionIcon>
      </Group>
      <div role="grid" aria-label={calendar.month.format(firstDay)}>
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
                    data-outside={date.slice(0, 7) !== month || undefined}
                    aria-current={today === date ? 'date' : undefined}
                    aria-label={calendar.day.format(day)}
                    ref={active ? focusedDay : undefined}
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
      <Group justify="flex-end" mt="xs">
        <Button type="button" variant="subtle" size="compact-sm" onClick={() => onSelect(getToday())}>{t('Today')}</Button>
      </Group>
    </>
  );
}

export function DatePicker({ getToday, ...props }: PickerProps & { getToday: () => string }) {
  const { t } = useI18n();
  return (
    <PickerField {...props} actionLabel={t('Choose date')} icon={<IconCalendar size={16} aria-hidden />} placeholder="YYYY-MM-DD">
      {(commit) => <DateCalendar value={props.value} getToday={getToday} onSelect={commit} />}
    </PickerField>
  );
}

function TimeOptions({ label, value, count, autoFocus, onChange }: {
  label: string;
  value: number;
  count: number;
  autoFocus?: boolean;
  onChange: (next: number) => void;
}) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  useLayoutEffect(() => {
    const option = buttons.current[value];
    const container = list.current;
    if (!option || !container) return;
    const bottom = option.offsetTop + option.offsetHeight;
    if (option.offsetTop < container.scrollTop) container.scrollTop = option.offsetTop;
    else if (bottom > container.scrollTop + container.clientHeight) container.scrollTop = bottom - container.clientHeight;
  }, [value]);
  const moveFocus = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 };
    let next: number;
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = count - 1;
    else if (event.key in offsets) next = Math.min(Math.max(index + offsets[event.key], 0), count - 1);
    else return;
    event.preventDefault();
    onChange(next);
    buttons.current[next]?.focus();
  };
  return (
    <div>
      <div id={id} className="hydro-date-time-picker__time-label">{label}</div>
      <div role="radiogroup" aria-labelledby={id} ref={list} className="hydro-date-time-picker__time-options">
        {Array.from({ length: count }, (_, index) => (
          <ButtonBase
            key={index}
            type="button"
            role="radio"
            className="hydro-date-time-picker__option"
            aria-checked={value === index}
            data-selected={value === index || undefined}
            data-autofocus={(autoFocus && value === index) || undefined}
            tabIndex={value === index ? 0 : -1}
            ref={(button) => { buttons.current[index] = button; }}
            onKeyDown={(event) => moveFocus(event, index)}
            onClick={() => onChange(index)}
          >{pad2(index)}</ButtonBase>
        ))}
      </div>
    </div>
  );
}

function ClockPanel({ value, onSelect }: { value: string, onSelect: (time: string) => void }) {
  const { t } = useI18n();
  const [hour, setHour] = useState(() => isClockTime(value) ? Number(value.slice(0, 2)) : 0);
  const [minute, setMinute] = useState(() => isClockTime(value) ? Number(value.slice(3)) : 0);
  const time = `${pad2(hour)}:${pad2(minute)}`;
  return (
    <>
      <div className="hydro-date-time-picker__heading hydro-clock" aria-live="polite">{time}</div>
      <SimpleGrid cols={2} spacing="sm">
        <TimeOptions label={t('Hour')} value={hour} count={24} autoFocus onChange={setHour} />
        <TimeOptions label={t('Minute')} value={minute} count={60} onChange={setMinute} />
      </SimpleGrid>
      <Group justify="flex-end" mt="xs">
        <Button type="button" size="compact-sm" onClick={() => onSelect(time)}>{t('Apply')}</Button>
      </Group>
    </>
  );
}

export function TimePicker(props: PickerProps) {
  const { t } = useI18n();
  return (
    <PickerField {...props} actionLabel={t('Choose time')} icon={<IconClock size={16} aria-hidden />} placeholder="HH:mm">
      {(commit) => <ClockPanel value={props.value} onSelect={commit} />}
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
