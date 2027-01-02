// components/widgets/AfterHoursSettings.tsx
// The builder's "AI assistant" section (spec 2026-09-29 part 2 §2, amended 2026-10-03): the AI
// switch (it answers at any hour; a rep's reply takes over), business hours in the dealer's timezone
// (only used to tell visitors when the team is in) and the notes it answers from. Same inputs,
// SelectField, labels and help text as the rest of the builder.
import { useState } from 'react';
import type { Ref } from 'react';
import { Plus, X } from 'lucide-react';
import { Switch } from '../ui/switch';
import type { WeekdayKey } from '../../services/widgetsAPI';
import { FieldError, SelectField, errorInputClass, inputClass } from './builderFields';
import { AI_NOTES_MAX, CLOSED_DATES_MAX, CLOSED_NAME_MAX, DAY_KEYS, DAY_NAMES, TIME_OPTIONS, MONTH_OPTIONS, browserTimeZone, daysInMonth, isClosedDateValue, monthDayOf, newClosedDate, nextOccurrence, withMonthDay, timeLabel, todayIn, timeZoneOptions } from './widgetHelpers';
import type { ClosedDate, DayHours, WeekHours } from './widgetHelpers';
import { AiKnowledge } from './AiKnowledge';
import type { AiKnowledgeHandle, WebsiteImportState } from './AiKnowledge';

export interface AfterHoursValue {
  hoursOn: boolean; // false = no hours set: the widget counts as always open (the AI answers either way)
  hoursOnly: boolean; // "Business hours only" (theme.hours_only): off hours, everyone signed in shows as offline
  hours: WeekHours;
  timezone: string; // IANA name; '' until hours are first set
  closedDates: ClosedDate[]; // Chris, 2 Jan 2027: closed all day in this timezone, hours or not
  aiEnabled: boolean;
  aiNotes: string;
}

export const AI_NOTES_NUDGE = 'Add a few notes so the AI can answer questions accurately.';

export function AfterHoursSettings({ value, onChange, errors, idPrefix, publicId, firstDomain, ensurePublicId, knowledgeRef, onImportNeededChange }: {
  value: AfterHoursValue;
  onChange: (patch: Partial<AfterHoursValue>) => void;
  errors: Record<string, string>;
  idPrefix: string;
  // Widget AI knowledge (spec 2026-10-02 §5): null until the widget is first saved.
  publicId: string | null;
  firstDomain?: string;
  // First setup: saves the new widget so files and the website can be added before it exists (see AiKnowledge).
  ensurePublicId?: () => Promise<string | null>;
  // The builder's "Import your website" alert (Chris 9 Dec 2026): its button and show/hide state.
  knowledgeRef?: Ref<AiKnowledgeHandle>;
  onImportNeededChange?: (state: WebsiteImportState) => void;
}) {
  const id = (name: string) => `${idPrefix}-${name}`;
  // Files/website feed the AI alongside notes; the nudge below should only fire when all three
  // are empty, so this tracks whether AiKnowledge has at least one ready source.
  const [hasKnowledgeContent, setHasKnowledgeContent] = useState(false);
  const setDay = (day: WeekdayKey, patch: Partial<DayHours>) =>
    onChange({ hours: { ...value.hours, [day]: { ...value.hours[day], ...patch } } });
  // The owner's own timezone when hours are first set.
  const toggleHours = (on: boolean) =>
    onChange(on && !value.timezone ? { hoursOn: true, timezone: browserTimeZone() } : { hoursOn: on });
  const zones = timeZoneOptions(value.timezone);
  // Closed dates: a new row (Every year on; the owner's timezone when none is set yet), a change, a removal.
  const addClosedDate = () =>
    onChange({ closedDates: [...value.closedDates, newClosedDate()], ...(!value.timezone ? { timezone: browserTimeZone() } : {}) });
  const setClosedDate = (index: number, patch: Partial<ClosedDate>) =>
    onChange({ closedDates: value.closedDates.map((d, i) => (i === index ? { ...d, ...patch } : d)) });
  const today = () => todayIn(value.timezone || browserTimeZone());
  // Ticking keeps the month and day (the row shows them without a year). Unticking moves a past date to its next
  // month-day in the widget's timezone, so it isn't dropped on save; a half-picked day + month becomes no date.
  const setYearly = (index: number, yearly: boolean) => {
    const d = value.closedDates[index];
    if (yearly) return setClosedDate(index, { yearly });
    setClosedDate(index, { yearly, date: isClosedDateValue(d.date) ? nextOccurrence(d.date, today()) : '' });
  };
  // An Every year row's day or month (its stored year kept; this year for a new row).
  const setMonthDay = (index: number, part: 'month' | 'day', v: string) =>
    setClosedDate(index, { date: withMonthDay(value.closedDates[index].date, part, v, today()) });
  const removeClosedDate = (index: number) => onChange({ closedDates: value.closedDates.filter((_, i) => i !== index) });
  const showTimezone = value.hoursOn || value.closedDates.length > 0;
  const hasSchedule = showTimezone; // hours or closed dates: something can close the business

  return (
    <section data-section="after-hours" aria-labelledby={id('title')} className="space-y-5 border-t border-gray-100 pt-5">
      <div>
        <h3 id={id('title')} className="text-sm font-bold text-gray-900">AI assistant</h3>
        <p className="text-xs text-gray-400 mt-1">An AI assistant answers website chats right away. Your team can take over at any time by replying.</p>
      </div>

      <fieldset>
        <legend className="block text-sm font-medium text-gray-800 mb-1.5">Business hours</legend>
        <label className="inline-flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
          <input
            type="checkbox"
            checked={value.hoursOn}
            onChange={(e) => toggleHours(e.target.checked)}
            aria-describedby={id('hours-help')}
            className="w-4 h-4 accent-[#6C60FF]"
          />
          Set business hours
        </label>
        <p id={id('hours-help')} className="text-xs text-gray-400 mt-1">Used to tell visitors when your team is in.</p>
        {value.hoursOn && (
          <>
            <div className="mt-2 rounded-xl border border-gray-200 divide-y divide-gray-100">
              {DAY_KEYS.map((day) => {
                const d = value.hours[day];
                const name = DAY_NAMES[day];
                return (
                  <div key={day} className="grid grid-cols-[6.5rem_minmax(0,1fr)] sm:grid-cols-[6.5rem_4.5rem_minmax(0,1fr)] gap-x-3 gap-y-2 items-center px-3 py-2">
                    <span className={`text-sm font-medium ${d.open ? 'text-gray-900' : 'text-gray-400'}`}>{name}</span>
                    <label className="inline-flex items-center gap-1.5 text-sm text-gray-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={d.open}
                        onChange={(e) => setDay(day, { open: e.target.checked })}
                        aria-label={`Open on ${name}`}
                        className="w-4 h-4 accent-[#6C60FF]"
                      />
                      Open
                    </label>
                    {d.open ? (
                      <div className="col-span-2 sm:col-span-1 flex items-center gap-2 min-w-0">
                        <SelectField
                          aria-label={`${name} opens`}
                          value={d.from}
                          onChange={(e) => setDay(day, { from: e.target.value })}
                          wrapperClassName="flex-1 min-w-0"
                          selectClassName="!py-1.5"
                        >
                          {TIME_OPTIONS.map((t) => <option key={t} value={t}>{timeLabel(t)}</option>)}
                        </SelectField>
                        <span className="text-sm text-gray-500 shrink-0">to</span>
                        <SelectField
                          aria-label={`${name} closes`}
                          value={d.to}
                          onChange={(e) => setDay(day, { to: e.target.value })}
                          wrapperClassName="flex-1 min-w-0"
                          selectClassName="!py-1.5"
                        >
                          {TIME_OPTIONS.map((t) => <option key={t} value={t}>{timeLabel(t)}</option>)}
                        </SelectField>
                      </div>
                    ) : (
                      <span className="col-span-2 sm:col-span-1 text-sm text-gray-400">Closed</span>
                    )}
                  </div>
                );
              })}
            </div>
            <FieldError id={id('hours-err')} message={errors.business_hours} />
          </>
        )}

        <div className="mt-4" data-section="closed-dates">
          <p id={id('closed-title')} className="block text-sm font-medium text-gray-800 mb-1.5">Closed dates</p>
          {value.closedDates.length > 0 && (
            <ul aria-labelledby={id('closed-title')} className="mb-2 rounded-xl border border-gray-200 divide-y divide-gray-100">
              {value.closedDates.map((d, i) => (
                <li key={i} data-yearly={d.yearly ? 'true' : 'false'} className="grid grid-cols-[minmax(0,1fr)_2rem] sm:grid-cols-[11rem_minmax(0,1fr)_7.5rem_2rem] gap-2 items-center px-3 py-2">
                  {d.yearly ? (
                    // Every year: day + month only, no year (same SelectField as the opening times).
                    <div className="col-start-1 row-start-1 grid grid-cols-[minmax(0,4.5rem)_minmax(0,1fr)] gap-2 min-w-0" data-yearly-picker>
                      <SelectField
                        aria-label={`Day for closed date ${i + 1}`}
                        value={monthDayOf(d.date).day}
                        onChange={(e) => setMonthDay(i, 'day', e.target.value)}
                        selectClassName="!py-1.5 !pl-3 !pr-8"
                      >
                        <option value="" disabled>Day</option>
                        {Array.from({ length: monthDayOf(d.date).month ? daysInMonth(monthDayOf(d.date).month) : 31 }, (_, n) => String(n + 1).padStart(2, '0'))
                          .map((v) => <option key={v} value={v}>{+v}</option>)}
                      </SelectField>
                      <SelectField
                        aria-label={`Month for closed date ${i + 1}`}
                        value={monthDayOf(d.date).month}
                        onChange={(e) => setMonthDay(i, 'month', e.target.value)}
                        selectClassName="!py-1.5 !pl-3 !pr-8"
                      >
                        <option value="" disabled>Month</option>
                        {MONTH_OPTIONS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                      </SelectField>
                    </div>
                  ) : (
                    <input
                      type="date"
                      value={d.date}
                      onChange={(e) => setClosedDate(i, { date: e.target.value })}
                      aria-label={`Closed date ${i + 1}`}
                      className={inputClass + ' !py-1.5 col-start-1 row-start-1'}
                    />
                  )}
                  <input
                    type="text"
                    value={d.name}
                    maxLength={CLOSED_NAME_MAX}
                    onChange={(e) => setClosedDate(i, { name: e.target.value })}
                    placeholder="Name (optional)"
                    aria-label={`Name for closed date ${i + 1}`}
                    className={inputClass + ' !py-1.5 col-span-2 sm:col-span-1 sm:col-start-2 sm:row-start-1'}
                  />
                  {/* Every year (Chris, 2 Jan 2027): same checkbox as the days' "Open". */}
                  <label className="inline-flex items-center gap-1.5 text-sm text-gray-700 cursor-pointer col-span-2 sm:col-span-1 sm:col-start-3 sm:row-start-1 whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={d.yearly}
                      onChange={(e) => setYearly(i, e.target.checked)}
                      aria-label={`Closed every year on date ${i + 1}`}
                      className="w-4 h-4 accent-[#6C60FF]"
                    />
                    Every year
                  </label>
                  <button
                    type="button"
                    onClick={() => removeClosedDate(i)}
                    aria-label={`Remove closed date ${i + 1}`}
                    title="Remove"
                    className="w-8 h-8 rounded-full flex items-center justify-center text-gray-500 hover:bg-gray-100 col-start-2 row-start-1 sm:col-start-4"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            onClick={addClosedDate}
            disabled={value.closedDates.length >= CLOSED_DATES_MAX}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-gray-200 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            <Plus className="w-4 h-4" /> Add date
          </button>
          <p id={id('closed-help')} className="text-xs text-gray-400 mt-1">Closed all day, e.g. holidays. The AI tells visitors.</p>
          <FieldError id={id('closed-err')} message={errors.closed_dates} />
        </div>

        {showTimezone && (
          <div className="mt-3">
            <label htmlFor={id('tz')} className="block text-sm font-medium text-gray-800 mb-1.5">Timezone</label>
            <SelectField
              id={id('tz')}
              value={value.timezone}
              onChange={(e) => onChange({ timezone: e.target.value })}
              aria-describedby={id('tz-help')}
              wrapperClassName="sm:max-w-xs"
            >
              {!value.timezone && <option value="">Choose a timezone</option>}
              {zones.map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}
            </SelectField>
            <p id={id('tz-help')} className="text-xs text-gray-400 mt-1">{value.hoursOn ? 'Your hours are in this timezone.' : 'Your closed dates are in this timezone.'}</p>
            <FieldError id={id('tz-err')} message={errors.timezone} />
          </div>
        )}
      </fieldset>

      <div>
        <div className="flex items-center justify-between gap-4">
          <label htmlFor={id('hours-only')} className={`text-sm font-medium ${hasSchedule ? 'text-gray-800' : 'text-gray-400'}`}>Business hours only</label>
          <Switch
            id={id('hours-only')}
            checked={hasSchedule && value.hoursOnly}
            onCheckedChange={(on) => onChange({ hoursOnly: on })}
            disabled={!hasSchedule}
            aria-describedby={id('hours-only-help')}
            className="h-6 w-11 [&>span]:size-5"
          />
        </div>
        <p id={id('hours-only-help')} className="text-xs text-gray-400 mt-1">
          {value.hoursOn
            ? 'Outside these hours and on closed dates, everyone signed in shows as offline. Studio stays signed in.'
            : hasSchedule ? 'On closed dates, everyone signed in shows as offline. Studio stays signed in.' : 'Set business hours or a closed date first'}
        </p>
        <FieldError id={id('hours-only-err')} message={errors['theme.hours_only']} />
      </div>

      <div>
        <div className="flex items-center justify-between gap-4">
          <label htmlFor={id('ai')} className="text-sm font-medium text-gray-800">AI replies</label>
          <Switch
            id={id('ai')}
            checked={value.aiEnabled}
            onCheckedChange={(on) => onChange({ aiEnabled: on })}
            aria-describedby={id('ai-help')}
            className="h-6 w-11 [&>span]:size-5"
          />
        </div>
        <p id={id('ai-help')} className="text-xs text-gray-400 mt-1">
          The AI answers chat messages immediately, can send matching vehicles from your inventory or your
          products, and tells visitors it's an AI. Each reply uses 1 AI credit. When someone on your team replies, they take over and the AI steps
          back for 12 hours.
        </p>
      </div>

      <div>
        <label htmlFor={id('notes')} className="block text-sm font-medium text-gray-800 mb-1.5">Notes for the AI</label>
        <textarea
          id={id('notes')}
          value={value.aiNotes}
          maxLength={AI_NOTES_MAX}
          rows={5}
          onChange={(e) => onChange({ aiNotes: e.target.value })}
          placeholder="Financing, trade-ins, your address and parking, holiday hours…"
          aria-invalid={!!errors.faq_notes}
          aria-describedby={errors.faq_notes ? id('notes-err') : id('notes-help')}
          className={inputClass + ' resize-y' + (errors.faq_notes ? errorInputClass : '')}
        />
        <div className="flex justify-between gap-3 mt-1">
          <p id={id('notes-help')} className="text-xs text-gray-400">The AI answers from these notes, your files, your website, your inventory and the conversation. Notes take priority.</p>
          <span className="text-xs text-gray-400 shrink-0">{value.aiNotes.length}/{AI_NOTES_MAX.toLocaleString('en-US')}</span>
        </div>
        {value.aiEnabled && value.aiNotes.trim() === '' && !hasKnowledgeContent && (
          <p className="text-xs text-amber-700 mt-1">{AI_NOTES_NUDGE}</p>
        )}
        <FieldError id={id('notes-err')} message={errors.faq_notes} />
      </div>

      <AiKnowledge
        idPrefix={id('knowledge')}
        publicId={publicId}
        firstDomain={firstDomain}
        onHasContentChange={setHasKnowledgeContent}
        onImportNeededChange={onImportNeededChange}
        ensurePublicId={ensurePublicId}
        ref={knowledgeRef}
      />
    </section>
  );
}
