// Quote form fields on a Text input step (Chris, 2 Jan 2027; spec 2027-01-02-quote-form-fields-design.md). The web API's
// FlowForm has the same limits and messages, and widget-core.js's flowForm* helpers the same visitor checks: change all
// three together. Free of React/browser imports so `npx tsx --test` loads it.
import { newId } from './ids';

export type FieldType = 'short_text' | 'long_text' | 'number' | 'email' | 'phone' | 'date' | 'dropdown' | 'upload';
export interface FieldOption { id: string; label: string }
export interface FlowField { id: string; label: string; type: FieldType; required: boolean; options?: FieldOption[] }

export const FIELD_LIMITS = { fields: 12, label: 60, dropdownOptions: 20, files: 3 } as const;
export const FIELD_TYPES: { type: FieldType; label: string }[] = [
  { type: 'short_text', label: 'Short text' }, { type: 'long_text', label: 'Long text' }, { type: 'number', label: 'Number' },
  { type: 'email', label: 'Email' }, { type: 'phone', label: 'Phone' }, { type: 'date', label: 'Date' },
  { type: 'dropdown', label: 'Dropdown' }, { type: 'upload', label: 'Upload' },
];
export const FIELD_VALUE_MAX = { short_text: 200, long_text: 1000, number: 20, email: 200, phone: 40, date: 10, dropdown: 36 } as const;
export const FORM_MESSAGES = {
  required: 'This field is required.',
  email: 'That email address doesn’t look right',
  phone: 'Enter a valid mobile number',
  number: 'Enter a number.',
  date: 'Enter a date.',
  choice: 'Choose an option.',
  tooLong: 'This is too long.',
  empty: 'Fill in at least one field.',
  files: 'You can attach up to 3 files per message.',
} as const;
export const FIELD_LABEL_REQUIRED_MESSAGE = 'Add a name for this field, or remove it.';
export const FIELD_OPTIONS_REQUIRED_MESSAGE = 'Add at least one option.';
export const FIELD_OPTION_REQUIRED_MESSAGE = 'Add a name for this option, or remove it.';
export const FORM_HINT = 'The visitor fills in these fields in one form. Their answers become conversation context.';
export const TEXT_MAX = 4000;

export const QUOTE_FIELDS: Omit<FlowField, 'id'>[] = [
  { label: 'Project type', type: 'dropdown', required: false, options: [{ id: '', label: 'Supply only' }, { id: '', label: 'Supply and install' }, { id: '', label: 'Not sure' }] },
  { label: 'Measurements', type: 'short_text', required: false },
  { label: 'Quantity', type: 'number', required: false },
  { label: 'Needed by', type: 'date', required: false },
  { label: 'Photos or drawings', type: 'upload', required: false },
  { label: 'Notes', type: 'long_text', required: false },
];

const DEFAULT_LABELS: Record<FieldType, string> = {
  short_text: 'Short text', long_text: 'Long text', number: 'Number', email: 'Email', phone: 'Phone', date: 'Date', dropdown: 'Dropdown', upload: 'Upload',
};

export function newField(type: FieldType = 'short_text', label: string = DEFAULT_LABELS[type]): FlowField {
  const field: FlowField = { id: newId(), label, type, required: false };
  return type === 'dropdown' ? { ...field, options: [{ id: newId(), label: 'Option 1' }] } : field;
}

/** "Add quote fields": the preset with new ids; a label already in the form is skipped; never past the limit. */
export function withQuoteFields(fields: FlowField[] | undefined): FlowField[] {
  const out = [...(fields ?? [])];
  const have = new Set(out.map((f) => f.label.trim().toLowerCase()));
  for (const preset of QUOTE_FIELDS) {
    if (out.length >= FIELD_LIMITS.fields) break;
    if (have.has(preset.label.toLowerCase())) continue;
    out.push({ ...preset, id: newId(), ...(preset.options ? { options: preset.options.map((o) => ({ id: newId(), label: o.label })) } : {}) });
  }
  return out;
}

export function moveField(fields: FlowField[], id: string, delta: -1 | 1): FlowField[] {
  const at = fields.findIndex((f) => f.id === id);
  const to = at + delta;
  if (at < 0 || to < 0 || to >= fields.length) return fields;
  const out = [...fields];
  [out[at], out[to]] = [out[to], out[at]];
  return out;
}

export function isFormStep(step: { type: string; fields?: FlowField[] } | null | undefined): boolean {
  return !!step && step.type === 'text' && Array.isArray(step.fields) && step.fields.length > 0;
}

/** The fields as the server wants them: only on a text step with some; labels trimmed; options only on dropdowns. */
export function fieldsShape<T extends { type: string; fields?: FlowField[] }>(step: T): T {
  const { fields, ...rest } = step;
  if (step.type !== 'text' || !fields?.length) return rest as T;
  return {
    ...rest,
    fields: fields.map(({ options, ...f }) => ({
      ...f, label: f.label.trim(), required: f.required === true,
      ...(f.type === 'dropdown' ? { options: (options ?? []).map((o) => ({ id: o.id, label: o.label.trim() })) } : {}),
    })),
  } as T;
}

export interface FieldErrors { fields?: string; field: Record<string, string>; fieldOption: Record<string, string> }

export function fieldDefinitionErrors(fields: FlowField[] | undefined): FieldErrors {
  const errors: FieldErrors = { field: {}, fieldOption: {} };
  const list = fields ?? [];
  if (list.length > FIELD_LIMITS.fields) errors.fields = `Add up to ${FIELD_LIMITS.fields} fields.`;
  for (const f of list) {
    const label = f.label.trim();
    if (!label || label.length > FIELD_LIMITS.label) errors.field[f.id] = FIELD_LABEL_REQUIRED_MESSAGE;
    else if (f.type === 'dropdown' && !(f.options ?? []).length) errors.field[f.id] = FIELD_OPTIONS_REQUIRED_MESSAGE;
    if (f.type === 'dropdown') {
      if ((f.options ?? []).length > FIELD_LIMITS.dropdownOptions) errors.field[f.id] = `Add up to ${FIELD_LIMITS.dropdownOptions} options.`;
      for (const o of f.options ?? []) if (!o.label.trim() || o.label.trim().length > FIELD_LIMITS.label) errors.fieldOption[o.id] = FIELD_OPTION_REQUIRED_MESSAGE;
    }
  }
  return errors;
}

export function fieldsInvalid(fields: FlowField[] | undefined): boolean {
  const e = fieldDefinitionErrors(fields);
  return !!e.fields || Object.keys(e.field).length > 0 || Object.keys(e.fieldOption).length > 0;
}

/** The canvas card: up to `max` labels, then "+N more". */
export function canvasFieldLabels(fields: FlowField[] | undefined, max = 4): { shown: string[]; more: number } {
  const labels = (fields ?? []).map((f) => f.label.trim() || 'Untitled field');
  return { shown: labels.slice(0, max), more: Math.max(0, labels.length - max) };
}

export function filesText(n: number): string {
  return n === 1 ? '1 file' : `${n} files`;
}

/** widget-core flowFormEmailOk: the server's FILTER_VALIDATE_EMAIL for the common cases (see there). */
export function formEmailOk(raw: string): boolean {
  const v = String(raw ?? '').trim();
  const at = v.lastIndexOf('@');
  if (at < 1 || v.length > 254) return false;
  const local = v.slice(0, at);
  const labels = v.slice(at + 1).split('.');
  if (local.length > 64 || !/^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/.test(local)) return false;
  if (labels.length < 2 || labels.some((l) => !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(l))) return false;
  return !/^\d+$/.test(labels[labels.length - 1]);
}

/** widget-core flowFormPhoneE164 = the server's PhoneCanonicalizer::toE164: the E.164 form, or null. */
export function formPhoneE164(raw: string): string | null {
  const v = String(raw ?? '').trim();
  if (v === '') return null;
  const digits = v.replace(/\D+/g, '');
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits[0] === '1') return `+${digits}`;
  if (v.startsWith('+')) return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  return null;
}

/** widget-core flowFormFileName: at most 255 characters (the server's cap), the extension kept. */
export function formFileName(name: string): string {
  const n = String(name ?? '').trim();
  if (n.length <= 255) return n;
  const dot = n.lastIndexOf('.');
  const ext = dot > 0 && n.length - dot <= 16 ? n.slice(dot) : '';
  return n.slice(0, 255 - ext.length) + ext;
}

const validDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

/** The visitor's values checked as the server's FlowForm::resolve (email / phone: formEmailOk / formPhoneE164). '' key = nothing filled in. */
export function formValueErrors(fields: FlowField[], values: Record<string, string>, fileNames: Record<string, string[]>): Record<string, string> {
  const errors: Record<string, string> = {};
  let files = 0;
  let answered = 0;
  for (const f of fields) {
    if (f.type === 'upload') {
      const n = (fileNames[f.id] ?? []).length;
      files += n;
      if (n) answered += 1; else if (f.required) errors[f.id] = FORM_MESSAGES.required;
      continue;
    }
    const v = (values[f.id] ?? '').trim();
    if (!v) { if (f.required) errors[f.id] = FORM_MESSAGES.required; continue; }
    answered += 1;
    if (v.length > FIELD_VALUE_MAX[f.type]) errors[f.id] = FORM_MESSAGES.tooLong;
    else if (f.type === 'number' && !/^-?\d+(?:[.,]\d+)?$/.test(v)) errors[f.id] = FORM_MESSAGES.number;
    else if (f.type === 'email' && !formEmailOk(v)) errors[f.id] = FORM_MESSAGES.email;
    else if (f.type === 'phone' && !formPhoneE164(v)) errors[f.id] = FORM_MESSAGES.phone;
    else if (f.type === 'date' && !validDate(v)) errors[f.id] = FORM_MESSAGES.date;
    else if (f.type === 'dropdown' && !(f.options ?? []).some((o) => o.id === v)) errors[f.id] = FORM_MESSAGES.choice;
  }
  if (files > FIELD_LIMITS.files) { const uploads = fields.filter((f) => f.type === 'upload'); errors[uploads[uploads.length - 1]?.id ?? ''] = FORM_MESSAGES.files; }
  if (!answered && !Object.keys(errors).length) errors[''] = FORM_MESSAGES.empty;
  return errors;
}

/** "Label: value" lines, as the server writes the answer (dropdown: its label; upload: "N files"). */
export function formAnswerText(fields: FlowField[], values: Record<string, string>, fileNames: Record<string, string[]>): string {
  const lines: string[] = [];
  for (const f of fields) {
    if (f.type === 'upload') { const n = (fileNames[f.id] ?? []).length; if (n) lines.push(`${f.label}: ${filesText(n)}`); continue; }
    const v = (values[f.id] ?? '').trim();
    if (!v) continue;
    lines.push(`${f.label}: ${f.type === 'dropdown' ? (f.options ?? []).find((o) => o.id === v)?.label ?? v : v}`);
  }
  return lines.join('\n').slice(0, TEXT_MAX);
}

/** The walk's flow_answers entry (Interfaces 4): strings trimmed, empty ones left out; uploads as their file names. */
export function formAnswerPayload(stepId: string, fields: FlowField[], values: Record<string, string>, fileNames: Record<string, string[]>): { step_id: string; fields: Record<string, string | string[]> } {
  const out: Record<string, string | string[]> = {};
  for (const f of fields) {
    if (f.type === 'upload') { const names = fileNames[f.id] ?? []; if (names.length) out[f.id] = names.slice(0, FIELD_LIMITS.files).map(formFileName); continue; }
    const v = (values[f.id] ?? '').trim();
    if (v) out[f.id] = v.slice(0, FIELD_VALUE_MAX[f.type]);
  }
  return { step_id: stepId, fields: out };
}

/** The chat's file limits (widget-core CHAT_FILE_TYPES / acceptChatFiles): JPG, PNG, GIF, WebP and PDF, 5 MB each. */
export const FORM_FILE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf'] as const;
export const FORM_FILE_MAX_BYTES = 5 * 1024 * 1024;

/**
 * Files picked on one upload field of the Preview / Test panel's form, kept by name only (nothing is uploaded there), with
 * widget-core flowFormFilesAccept's rules: 3 in total across the form, the chat's types and sizes, its messages.
 */
export function formFilesAccept(fileNames: Record<string, string[]>, fieldId: string, picked: { name: string; type: string; size: number }[]): { fileNames: Record<string, string[]>; error: string | null } {
  let queued = Object.values(fileNames).reduce((n, list) => n + list.length, 0);
  const added: string[] = [];
  let error: string | null = null;
  for (const f of picked) {
    if (!(FORM_FILE_TYPES as readonly string[]).includes(String(f.type || '').toLowerCase())) error = error || 'You can attach JPG, PNG, GIF or WebP photos and PDF files.';
    else if (f.size > FORM_FILE_MAX_BYTES) error = error || `${f.name} is over 5 MB.`;
    else if (queued >= FIELD_LIMITS.files) error = error || FORM_MESSAGES.files;
    else { added.push(f.name); queued += 1; }
  }
  return { fileNames: { ...fileNames, [fieldId]: [...(fileNames[fieldId] ?? []), ...added] }, error };
}

/** One picked file taken off an upload field (the Preview / Test panel's ×). */
export function removeFormFile(fileNames: Record<string, string[]>, fieldId: string, index: number): Record<string, string[]> {
  return { ...fileNames, [fieldId]: (fileNames[fieldId] ?? []).filter((_, j) => j !== index) };
}
