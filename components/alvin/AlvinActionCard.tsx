import { useEffect, useRef, useState } from 'react';
import {
  alvinAPI,
  type AlvinActionCard as Card,
  type AlvinActionField,
  type AlvinActionResultLink,
  type AlvinChecklistItem,
  type AlvinLiveStep,
  type AlvinMediaItem,
  type AlvinMessage,
  type AlvinMoney,
  type AlvinSectionItem,
  type AlvinStep,
} from '../../services/alvinAPI';
import { upsertStep } from '../../services/alvinStream';
import { AlvinThinking, AlvinThoughtLine } from './AlvinThinking';

// The confirmation card under Alvin's message when Alvin offers to do something (web API
// app/Services/Alvin/Actions). Nothing happens until the person clicks the confirm button; they can
// change the details first. Not in Chris's Figma: built in the panel's own style for review.
// Alvin v2 field types (contract §2): checklist, media, sections, money, number, date, toggle. Ticks (checklist,
// sections, toggle) and removing a photo work straight on an open card; "Change details" edits the words.

const GRADIENT = 'linear-gradient(135deg, #ff60e0 0%, #6c60ff 100%)';

type Value = string | string[] | AlvinChecklistItem[] | AlvinMediaItem[] | AlvinSectionItem[] | AlvinMoney;
type Values = Record<string, Value>;

const asArray = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

// A checklist given as options (Alvin v3 leads cards, contract §4): `options` are the rows and `value` the ticked
// option values (strings). The older checklist (v2) carries its rows in `value` ({key, title, checked}).
const isPickList = (f: AlvinActionField) => f.type === 'checklist' && Array.isArray(f.options);

function initialValue(f: AlvinActionField): Value {
  const v = f.value as unknown;
  switch (f.type) {
    case 'multiselect':
      return asArray<string>(v);
    case 'checklist':
      if (isPickList(f)) return asArray<unknown>(v).filter((x) => typeof x === 'string' || typeof x === 'number').map(String);
      return asArray<AlvinChecklistItem>(v).map((i) => ({ ...i, title: i.title ?? '', checked: i.checked !== false }));
    case 'media':
      return asArray<AlvinMediaItem>(v).map((i) => ({ ...i, id: String(i.id) }));
    case 'sections':
      return asArray<AlvinSectionItem>(v).map((i) => ({ ...i, checked: i.checked !== false }));
    case 'money': {
      const m = (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Partial<AlvinMoney>;
      return { amount: m.amount != null ? String(m.amount) : '', currency: m.currency ?? f.options?.[0]?.value ?? '' };
    }
    case 'toggle':
      return v === true || v === 1 || v === '1' ? '1' : '0';
    default:
      return Array.isArray(v) ? v.join(', ') : v == null ? '' : String(v);
  }
}

function initialValues(fields: AlvinActionField[]): Values {
  const v: Values = {};
  fields.forEach((f) => {
    v[f.key] = initialValue(f);
  });
  return v;
}

// What confirm sends back per field (contract §2): checklist → the rows, media → ids kept, sections → ticked keys.
export function toEdits(fields: AlvinActionField[], values: Values): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  fields.forEach((f) => {
    const v = values[f.key];
    if (f.type === 'media') out[f.key] = asArray<AlvinMediaItem>(v).map((m) => m.id);
    else if (f.type === 'sections') out[f.key] = asArray<AlvinSectionItem>(v).filter((x) => x.checked).map((x) => x.key);
    else if (isPickList(f)) out[f.key] = asArray<string>(v);
    else if (f.type === 'checklist') out[f.key] = asArray<AlvinChecklistItem>(v).map((x) => ({ ...x, title: x.title.trim() }));
    else out[f.key] = v;
  });
  return out;
}

function isEmpty(f: AlvinActionField, v: Value): boolean {
  if (isPickList(f)) return asArray(v).length === 0;
  switch (f.type) {
    case 'checklist':
    case 'sections':
      return !asArray<{ checked: boolean }>(v).some((x) => x.checked);
    case 'media':
    case 'multiselect':
      return asArray(v).length === 0;
    case 'money':
      return String((v as AlvinMoney)?.amount ?? '').trim() === '';
    case 'toggle':
      return false;
    default:
      return String(v ?? '').trim() === '';
  }
}

// A long list (e.g. 50 catalogue items) shows its first few and a count; "Change details" lists them all.
const LIST_PREVIEW = 5;

function formatDate(v: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return v;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// The one-line summary of a simple field.
function shown(f: AlvinActionField, value: Value): string {
  if (f.type === 'money') {
    const m = value as AlvinMoney;
    return m?.amount ? `${m.currency ? `${m.currency} ` : ''}${m.amount}` : '';
  }
  if (f.type === 'date') return formatDate(String(value ?? ''));
  if (f.type === 'toggle') return value === '1' ? 'Yes' : 'No';
  if (Array.isArray(value)) {
    const labels = (value as string[]).map((v) => f.options?.find((o) => o.value === v)?.label ?? v);
    if (labels.length > LIST_PREVIEW + 1) {
      return `${labels.slice(0, LIST_PREVIEW).join(', ')}, and ${labels.length - LIST_PREVIEW} more (${labels.length} in all)`;
    }
    return labels.join(', ');
  }
  if (f.type === 'select') return f.options?.find((o) => o.value === value)?.label ?? String(value);
  return String(value ?? '');
}

// How many rows of a checklist are ticked.
function tickedCount(f: AlvinActionField, v: Value): number {
  return isPickList(f) ? asArray(v).length : asArray<AlvinChecklistItem>(v).filter((x) => x.checked).length;
}

// "Add 4 moments" → "Add 3 moments" after a row is unticked (one checklist on the card).
// A card with confirm_count (Alvin v3) says its own words: "Send to 1 lead" / "Send to {n} leads".
function liveConfirmLabel(card: Card, values: Values): string {
  const cc = card.confirm_count;
  const counted = cc ? card.fields.find((f) => f.key === cc.field) : undefined;
  if (cc && counted) {
    const n = tickedCount(counted, values[counted.key]);
    return n === 1 ? cc.one : cc.many.replace(/\{n\}/g, String(n));
  }
  const lists = card.fields.filter((f) => f.type === 'checklist');
  if (lists.length !== 1 || !/\b\d+\b/.test(card.confirm_label)) return card.confirm_label;
  const n = asArray<AlvinChecklistItem>(values[lists[0].key]).filter((x) => x.checked).length;
  return card.confirm_label.replace(/\b\d+\s+(\w+)/, (_m, word: string) => `${n} ${n === 1 ? word.replace(/s$/, '') : /s$/.test(word) ? word : `${word}s`}`);
}

const CHECKBOX = 'size-[14px] shrink-0 rounded border-[#c9c3ff] text-[#6c60ff] focus:ring-[#6c60ff] disabled:opacity-60';

function ChecklistRows({ field, items, onChange, editing, disabled }: { field: AlvinActionField; items: AlvinChecklistItem[]; onChange?: (v: AlvinChecklistItem[]) => void; editing: boolean; disabled: boolean }) {
  const set = (i: number, patch: Partial<AlvinChecklistItem>) => onChange?.(items.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <ul className="flex flex-col gap-[5px]" data-name={`AlvinChecklist-${field.key}`}>
      {items.map((item, i) => (
        <li key={item.key} className={`flex items-start gap-[7px] rounded-[8px] border border-[#f0eeff] px-[8px] py-[6px] ${item.checked ? 'bg-white' : 'bg-[#fafafa]'}`}>
          <input
            type="checkbox"
            checked={item.checked}
            disabled={disabled || !onChange}
            onChange={(e) => set(i, { checked: e.target.checked })}
            aria-label={item.title || 'Untitled'}
            className={`${CHECKBOX} mt-[2px]`}
          />
          <div className="min-w-0 flex-1">
            {editing && onChange ? (
              <input
                type="text"
                value={item.title}
                onChange={(e) => set(i, { title: e.target.value })}
                aria-label={`Title ${i + 1}`}
                className="w-full rounded-[6px] border border-[#e0deff] bg-white px-[6px] py-[3px] text-[12px] text-[#1e2939] outline-none focus:border-[#8b7bff] focus:ring-0"
              />
            ) : (
              <p className={`text-[12px] font-medium break-words ${item.checked ? 'text-[#1e2939]' : 'text-[#99a1af] line-through'}`}>{item.title || 'Untitled'}</p>
            )}
            {(item.description || item.count !== undefined) && (
              <p className="text-[11px] leading-[15px] text-[#6a7282] break-words">
                {item.description}
                {item.description && item.count !== undefined ? ' · ' : ''}
                {item.count !== undefined ? `${item.count} photo${item.count === 1 ? '' : 's'}` : ''}
              </p>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

// Alvin v3 leads: one row per option (a lead's name and e.g. "Texts · last message 3d ago"), ticked = in `value`.
function PickRows({ field, chosen, onChange, disabled }: { field: AlvinActionField; chosen: string[]; onChange?: (v: string[]) => void; disabled: boolean }) {
  const options = field.options ?? [];
  if (options.length === 0) return <span className="text-[#c0c4cc]">None</span>;
  return (
    <ul className={`flex flex-col gap-[5px] ${options.length > 6 ? 'max-h-[232px] overflow-y-auto pr-[2px]' : ''}`} data-name={`AlvinChecklist-${field.key}`}>
      {options.map((o) => {
        const on = chosen.includes(o.value);
        return (
          <li key={o.value}>
            <label className={`flex items-start gap-[7px] rounded-[8px] border border-[#f0eeff] px-[8px] py-[6px] ${on ? 'bg-white' : 'bg-[#fafafa]'}`}>
              <input
                type="checkbox"
                checked={on}
                disabled={disabled || !onChange}
                onChange={(e) => onChange?.(e.target.checked ? [...chosen, o.value] : chosen.filter((c) => c !== o.value))}
                aria-label={o.label}
                className={`${CHECKBOX} mt-[2px]`}
              />
              <span className="min-w-0 flex-1">
                <span className={`block text-[12px] font-medium break-words ${on ? 'text-[#1e2939]' : 'text-[#99a1af] line-through'}`}>{o.label}</span>
                {o.sublabel && <span className="block text-[11px] leading-[15px] text-[#6a7282] break-words">{o.sublabel}</span>}
              </span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}

function SectionRows({ items, onChange, disabled }: { items: AlvinSectionItem[]; onChange?: (v: AlvinSectionItem[]) => void; disabled: boolean }) {
  return (
    <ul className="flex flex-col gap-[3px]">
      {items.map((item, i) => (
        <li key={item.key}>
          <label className="flex items-start gap-[7px] text-[12px]">
            <input
              type="checkbox"
              checked={item.checked}
              disabled={disabled || !onChange}
              onChange={(e) => onChange?.(items.map((x, j) => (j === i ? { ...x, checked: e.target.checked } : x)))}
              className={`${CHECKBOX} mt-[2px]`}
            />
            <span className="min-w-0">
              <span className={`font-medium ${item.checked ? 'text-[#1e2939]' : 'text-[#99a1af] line-through'}`}>{item.label}</span>
              {item.summary && <span className="block text-[11px] leading-[15px] text-[#6a7282] break-words">{item.summary}</span>}
            </span>
          </label>
        </li>
      ))}
    </ul>
  );
}

function MediaThumbs({ items, onChange, disabled }: { items: AlvinMediaItem[]; onChange?: (v: AlvinMediaItem[]) => void; disabled: boolean }) {
  if (items.length === 0) return <span className="text-[#c0c4cc]">No photos</span>;
  return (
    <div className="flex flex-wrap gap-[6px]">
      {items.map((m) => (
        <div key={m.id} className="relative size-[52px] rounded-[8px] overflow-hidden border border-[#e0deff] bg-[#f4f3ff]">
          <img src={m.url} alt={m.name ?? ''} className="size-full object-cover" loading="lazy" />
          {onChange && !disabled && (
            <button
              type="button"
              onClick={() => onChange(items.filter((x) => x.id !== m.id))}
              aria-label={`Remove ${m.name || 'photo'}`}
              className="absolute top-[2px] right-[2px] size-[18px] rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

function StatusPill({ status }: { status: Card['status'] }) {
  const map: Record<string, [string, string]> = {
    done: ['Done', 'bg-[#e8f8ef] text-[#0f8a4b]'],
    cancelled: ['Cancelled', 'bg-[#f2f2f5] text-[#6a7282]'],
    failed: ["Didn't work", 'bg-[#fff4e5] text-[#a15c00]'],
    running: ['Working…', 'bg-[#f0eeff] text-[#6c60ff]'],
  };
  const entry = map[status];
  if (!entry) return null;
  return <span className={`shrink-0 px-[8px] py-[1px] rounded-full text-[10.5px] font-semibold ${entry[1]}`}>{entry[0]}</span>;
}

function FieldInput({ field, value, onChange }: { field: AlvinActionField; value: Value; onChange: (v: Value) => void }) {
  const id = `alvin-field-${field.key}`;
  const base = 'w-full rounded-[8px] border border-[#e0deff] bg-white px-[9px] py-[6px] text-[12.25px] text-[#1e2939] outline-none focus:border-[#8b7bff] focus:ring-0';
  if (field.type === 'select') {
    return (
      <select id={id} value={value as string} onChange={(e) => onChange(e.target.value)} className={base}>
        {/* The server's own empty choice ("Choose a campaign", "No category") replaces ours: never two (Deepak 2 Dec 2026). */}
        {field.options?.some((o) => o.value === '') ? null : <option value="">Choose…</option>}
        {field.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    );
  }
  if (field.type === 'multiselect') {
    const chosen = asArray<string>(value);
    return (
      <div id={id} className="max-h-[132px] overflow-y-auto rounded-[8px] border border-[#e0deff] bg-white px-[9px] py-[5px] flex flex-col gap-[3px]">
        {(field.options ?? []).length === 0 && <span className="text-[12px] text-[#99a1af]">Nothing to choose from yet</span>}
        {field.options?.map((o) => (
          <label key={o.value} className="flex items-center gap-[7px] text-[12px] text-[#1e2939]">
            <input
              type="checkbox"
              checked={chosen.includes(o.value)}
              onChange={(e) => onChange(e.target.checked ? [...chosen, o.value] : chosen.filter((c) => c !== o.value))}
              className="rounded border-[#c9c3ff] text-[#6c60ff] focus:ring-[#6c60ff]"
            />
            <span className="truncate">{o.label}</span>
          </label>
        ))}
      </div>
    );
  }
  if (field.type === 'money') {
    const m = value as AlvinMoney;
    return (
      <div className="flex gap-[6px]">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          value={m.amount}
          onChange={(e) => onChange({ ...m, amount: e.target.value.replace(/[^\d.]/g, '') })}
          placeholder="0.00"
          className={`${base.replace('w-full ', '')} flex-1 min-w-0`}
        />
        <select aria-label="Currency" value={m.currency} onChange={(e) => onChange({ ...m, currency: e.target.value })} className={`${base.replace('w-full ', '')} w-[84px] shrink-0`}>
          {(field.options ?? []).length === 0 && <option value={m.currency}>{m.currency || '—'}</option>}
          {field.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>
    );
  }
  if (field.type === 'number') {
    return <input id={id} type="text" inputMode="decimal" value={value as string} onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ''))} className={base} />;
  }
  if (field.type === 'date') {
    return <input id={id} type="date" value={value as string} onChange={(e) => onChange(e.target.value)} className={base} />;
  }
  if (field.type === 'textarea') {
    return <textarea id={id} rows={2} value={value as string} onChange={(e) => onChange(e.target.value)} className={`${base} resize-none`} />;
  }
  return <input id={id} type={field.type === 'email' ? 'email' : 'text'} value={value as string} onChange={(e) => onChange(e.target.value)} className={base} />;
}

// The done card's button: the server's label, else "Open Leads" / "Open lead" for the Alvin v3 leads results.
function resultLabel(r: AlvinActionResultLink): string {
  if (r.label) return r.label;
  if (r.kind === 'leads') return 'Open Leads';
  if (r.kind === 'lead') return 'Open lead';
  return '';
}

// Fields that list things (rows, photos, sections) or tick on/off: shown the same way while reading and editing.
const LIST_TYPES = new Set(['checklist', 'media', 'sections', 'toggle']);

export default function AlvinActionCard({
  message,
  onUpdate,
  onNavigate,
  onOpenResult,
  onResync,
}: {
  message: AlvinMessage;
  onUpdate: (card: AlvinMessage, done?: AlvinMessage) => void;
  // Read the saved chat again (the confirm stream broke before its result: the action may still have run).
  onResync?: () => void;
  onNavigate: (page: string) => void;
  // A done card's "Open campaign" / "Open draft" / "Open product" / "View campaigns".
  onOpenResult?: (result: AlvinActionResultLink) => void;
}) {
  const card = message.meta.action as Card;
  const [values, setValues] = useState<Values>(() => initialValues(card.fields));
  // A card that still needs something from the person (a required field left empty, e.g. "Choose a campaign") opens
  // ready to fill in: otherwise they don't know to click Change details (Deepak 1 Dec 2026). A complete card opens to read.
  const [editing, setEditing] = useState(() => {
    if (card.status !== 'proposed' && card.status !== 'failed') return false;
    const start = initialValues(card.fields);
    return card.fields.some((f) => {
      const required = f.required_unless ? start[f.required_unless.key] !== f.required_unless.value : !!f.required;
      return required && !LIST_TYPES.has(f.type) && isEmpty(f, start[f.key]);
    });
  });
  const [busy, setBusy] = useState<'' | 'confirm' | 'cancel'>('');
  const [error, setError] = useState<{ text: string; code?: string } | null>(null);
  // The live "Working…" steps while confirming; then what it did, for "Done in N sec" when the card itself doesn't carry it.
  const [working, setWorking] = useState<{ startedAt: number; steps: AlvinLiveStep[] } | null>(null);
  const [doneTrace, setDoneTrace] = useState<{ steps: AlvinStep[]; ms?: number } | null>(null);
  // The card's saved state when a confirm stream broke: that error shows until the saved state moves on (re-read).
  const droppedAt = useRef<string | null>(null);
  const savedState = `${card.status}|${card.problem ?? ''}`;
  useEffect(() => {
    if (droppedAt.current !== null && card.status !== 'running' && savedState !== droppedAt.current) {
      droppedAt.current = null;
      setError(null);
    }
  }, [savedState, card.status]);

  const open = card.status === 'proposed' || card.status === 'failed';
  const isRequired = (f: AlvinActionField) => !!f.required_unless ? values[f.required_unless.key] !== f.required_unless.value : !!f.required;
  const missing = card.fields.filter((f) => isRequired(f) && isEmpty(f, values[f.key]));
  // credits 0 (Alvin v3 housekeeping): "Free", never short of credits.
  const free = !card.credits;
  const shortOfCredits = !free && card.credits_left !== undefined && card.credits_left !== null && card.credits_left < card.credits;
  const problem = error?.text ?? (card.status === 'failed' || card.problem ? card.problem : null);
  const setValue = (key: string) => (v: Value) => setValues((prev) => ({ ...prev, [key]: v }));

  // A card that's still running (another tab, a slow action): read it again from the saved chat.
  const recheck = async () => {
    const conv = await alvinAPI.getConversation();
    const fresh = conv?.messages.find((m) => String(m.id) === String(message.id));
    if (fresh?.meta?.action) {
      onUpdate(fresh);
      setValues(initialValues((fresh.meta.action as Card).fields));
    }
  };

  const run = async (kind: 'confirm' | 'cancel') => {
    setBusy(kind);
    setError(null);
    const startedAt = Date.now();
    let liveSteps: AlvinLiveStep[] = [];
    if (kind === 'confirm') setWorking({ startedAt, steps: [] });
    const onStep = (step: AlvinLiveStep) => {
      liveSteps = upsertStep(liveSteps, step);
      setWorking({ startedAt, steps: liveSteps });
    };
    const res = kind === 'confirm' ? await alvinAPI.confirmAction(message.id, toEdits(card.fields, values), onStep) : await alvinAPI.cancelAction(message.id);
    setBusy('');
    setWorking(null);
    if (kind === 'confirm' && res.ok) {
      // Fallback when the card has no meta.action.steps: the done message's meta (thinking contract §3), else the steps
      // shown while it ran.
      const meta = res.done?.meta;
      if (Array.isArray(meta?.steps)) setDoneTrace({ steps: meta!.steps!, ms: meta!.thought_ms });
      else if (liveSteps.length) setDoneTrace({ steps: liveSteps.map(({ label, detail }) => ({ label, detail })), ms: Date.now() - startedAt });
    }
    if (res.dropped) {
      droppedAt.current = savedState;
      onResync?.();
    }
    if (res.card) {
      onUpdate(res.card, res.done);
      setValues(initialValues((res.card.meta.action as Card).fields));
    }
    if (!res.ok) {
      setError({ text: res.message ?? 'Something went wrong. Please try again.', code: res.code });
      if (res.code === 'invalid') setEditing(true);
      return;
    }
    setEditing(false);
  };

  const renderList = (f: AlvinActionField) => {
    const change = open && busy === '' ? setValue(f.key) : undefined;
    const disabled = !open || busy !== '';
    if (isPickList(f)) {
      return <PickRows field={f} chosen={values[f.key] as string[]} onChange={change as ((v: string[]) => void) | undefined} disabled={disabled} />;
    }
    if (f.type === 'checklist') {
      return <ChecklistRows field={f} items={values[f.key] as AlvinChecklistItem[]} onChange={change as ((v: AlvinChecklistItem[]) => void) | undefined} editing={editing && open} disabled={disabled} />;
    }
    if (f.type === 'sections') {
      return <SectionRows items={values[f.key] as AlvinSectionItem[]} onChange={change as ((v: AlvinSectionItem[]) => void) | undefined} disabled={disabled} />;
    }
    if (f.type === 'media') {
      return <MediaThumbs items={values[f.key] as AlvinMediaItem[]} onChange={change as ((v: AlvinMediaItem[]) => void) | undefined} disabled={disabled} />;
    }
    // toggle: the label is the checkbox text
    return (
      <label className="flex items-start gap-[7px] text-[12px] text-[#1e2939]">
        <input
          type="checkbox"
          checked={values[f.key] === '1'}
          disabled={disabled}
          onChange={(e) => change?.(e.target.checked ? '1' : '0')}
          className={`${CHECKBOX} mt-[2px]`}
        />
        <span>{f.label}</span>
      </label>
    );
  };

  return (
    <div className="mt-[7px] w-full max-w-[290px] rounded-[14px] border border-[#e0deff] bg-white shadow-[0_2px_10px_rgba(108,96,255,0.08)] px-[13px] py-[12px] text-[12.25px] leading-[18px] text-[#1e2939]" data-name="AlvinActionCard">
      <div className="flex items-center justify-between gap-[8px]">
        <p className="font-semibold text-[13px] text-[#101828]">{card.title}</p>
        <StatusPill status={card.status} />
      </div>

      <div className="mt-[8px] flex flex-col gap-[7px]">
        {card.fields.map((f) =>
          LIST_TYPES.has(f.type) ? (
            <div key={f.key} className="flex flex-col gap-[3px]" data-field-type={f.type}>
              {f.type !== 'toggle' && (
                <span className="text-[11px] text-[#99a1af]">
                  {f.label}
                  {open && isRequired(f) && <span className="text-[#e5484d]"> *</span>}
                </span>
              )}
              {renderList(f)}
              {open && f.help && <span className="text-[10.5px] text-[#99a1af]">{f.help}</span>}
            </div>
          ) : editing && open ? (
            <div key={f.key} className="flex flex-col gap-[3px]" data-field-type={f.type}>
              <label htmlFor={`alvin-field-${f.key}`} className="text-[11px] font-medium text-[#6a7282]">
                {f.label}
                {isRequired(f) && <span className="text-[#e5484d]"> *</span>}
              </label>
              <FieldInput field={f} value={values[f.key]} onChange={setValue(f.key)} />
              {f.help && <span className="text-[10.5px] text-[#99a1af]">{f.help}</span>}
            </div>
          ) : (
            <div key={f.key} className="flex flex-col" data-field-type={f.type}>
              <span className="text-[11px] text-[#99a1af]">{f.label}</span>
              <span className={`break-words whitespace-pre-line ${shown(f, values[f.key]) ? '' : 'text-[#c0c4cc]'}`}>
                {shown(f, values[f.key]) || (open && isRequired(f) ? 'Needed' : '—')}
              </span>
            </div>
          ),
        )}
      </div>

      {open && card.notes && card.notes.length > 0 && (
        <ul className="mt-[9px] flex flex-col gap-[3px] text-[11.5px] leading-[16px] text-[#6a7282]">
          {card.notes.map((n, i) => (
            <li key={i} className="flex gap-[6px]">
              <span aria-hidden="true" className="text-[#8b7bff]">•</span>
              <span>{n}</span>
            </li>
          ))}
        </ul>
      )}

      {card.status === 'running' && (
        <p className="mt-[9px] text-[11.5px] text-[#6a7282]">
          Alvin is still working on this.{' '}
          <button type="button" onClick={recheck} className="font-medium text-[#6c60ff] underline underline-offset-2">Check again</button>
        </p>
      )}
      {/* A confirm whose stream broke and the saved card says it's still running: today's error under it. */}
      {card.status === 'running' && error && (
        <p role="alert" className="mt-[7px] rounded-[8px] bg-[#fff4e5] px-[9px] py-[6px] text-[11.5px] leading-[16px] text-[#8a4b00]">{error.text}</p>
      )}
      {/* Done, but only part of it worked: what was made (no retry, so nothing is made twice). */}
      {card.status === 'done' && card.partial && card.problem && (
        <p role="status" className="mt-[9px] rounded-[8px] bg-[#fff4e5] px-[9px] py-[6px] text-[11.5px] leading-[16px] text-[#8a4b00]">{card.problem}</p>
      )}

      {card.status === 'done' && card.result && resultLabel(card.result) && onOpenResult && (
        <button
          type="button"
          onClick={() => onOpenResult(card.result!)}
          className="mt-[10px] inline-flex items-center gap-[5px] h-[30px] px-[13px] rounded-[9px] text-white text-[12px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c60ff] focus-visible:ring-offset-1"
          style={{ backgroundImage: GRADIENT }}
          data-name="AlvinResultButton"
        >
          {resultLabel(card.result)}
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </button>
      )}

      {/* "Done in N sec ›": the card's own record of the work, else what came with this confirm. */}
      {card.status === 'done' && (Array.isArray(card.steps) ? (
        <div className="mt-[9px]"><AlvinThoughtLine verb="Done in" ms={card.thought_ms} steps={card.steps} /></div>
      ) : doneTrace ? (
        <div className="mt-[9px]"><AlvinThoughtLine verb="Done in" ms={doneTrace.ms} steps={doneTrace.steps} /></div>
      ) : null)}

      {open && working && (
        <div className="mt-[10px] rounded-[10px] border border-[#f0f0f5] bg-white px-[10px] py-[9px]" data-name="AlvinCardWorking">
          <AlvinThinking label="Working…" startedAt={working.startedAt} steps={working.steps} />
        </div>
      )}

      {open && !working && (
        <>
          {free ? (
            <p className="mt-[9px] text-[11px] text-[#99a1af]" data-name="AlvinCardCredits">Free</p>
          ) : (
            <p className={`mt-[9px] text-[11px] ${shortOfCredits ? 'text-[#c2410c]' : 'text-[#99a1af]'}`} data-name="AlvinCardCredits">
              Uses {card.credits} AI credits
              {card.credits_breakdown ? ` (${card.credits_breakdown})` : ''}
              {card.credits_left !== undefined && card.credits_left !== null ? ` · you have ${card.credits_left}` : ''}
            </p>
          )}
          {!free && (shortOfCredits || error?.code === 'no_credits') && (
            <button type="button" onClick={() => onNavigate('billing')} className="mt-[3px] text-[11.5px] font-medium text-[#6c60ff] underline underline-offset-2">
              Buy AI credits in Billing & Payment
            </button>
          )}
          <div className="mt-[10px] flex flex-wrap items-center gap-[6px]">
            <button
              type="button"
              onClick={() => run('confirm')}
              disabled={busy !== '' || missing.length > 0}
              title={missing.length ? `Fill in: ${missing.map((m) => m.label).join(', ')}` : undefined}
              className="h-[30px] px-[13px] rounded-[9px] text-white text-[12px] font-semibold disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c60ff] focus-visible:ring-offset-1"
              style={{ backgroundImage: GRADIENT }}
            >
              {busy === 'confirm' ? 'Working…' : card.status === 'failed' ? 'Try again' : liveConfirmLabel(card, values)}
            </button>
            {card.fields.some((f) => !LIST_TYPES.has(f.type) || (f.type === 'checklist' && !isPickList(f))) && (
              <button
                type="button"
                onClick={() => setEditing((e) => !e)}
                disabled={busy !== ''}
                className="h-[30px] px-[11px] rounded-[9px] border border-[#e0deff] bg-[#faf9ff] text-[12px] font-medium text-[#6c60ff] hover:bg-[#f0eeff] disabled:opacity-50"
              >
                {editing ? 'Done editing' : 'Change details'}
              </button>
            )}
            <button
              type="button"
              onClick={() => run('cancel')}
              disabled={busy !== ''}
              className="h-[30px] px-[8px] rounded-[9px] text-[12px] font-medium text-[#6a7282] hover:text-[#1e2939] disabled:opacity-50"
            >
              {busy === 'cancel' ? 'Cancelling…' : 'Cancel'}
            </button>
          </div>
          {/* Errors at the bottom of the card (Chris's design rule) */}
          {problem && (
            <p role="alert" className="mt-[9px] rounded-[8px] bg-[#fff4e5] px-[9px] py-[6px] text-[11.5px] leading-[16px] text-[#8a4b00]">{problem}</p>
          )}
        </>
      )}
    </div>
  );
}
