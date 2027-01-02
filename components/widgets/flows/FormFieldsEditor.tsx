// "Fields" on a Text input step (Chris, 2 Jan 2027): a quote form's fields — label, type, Required, move, remove; a
// dropdown's options like a choice step's; "+ Add field" and "Add quote fields". Dark-panel look as the rest of the builder.
import { ArrowDown, ArrowUp, ListPlus, Plus, Trash2, X } from 'lucide-react';
import { Input } from '../../ui/input';
import { Switch } from '../../ui/switch';
import { DarkGhostButton, DarkSelect, DARK_FIELD, FieldLabel, ICON } from './builderUi';
import { newId } from './flowModel';
import { FIELD_LIMITS, FIELD_TYPES, fieldTypeOf, moveField, newField, withQuoteFields, type FieldErrors, type FieldType, type FlowField } from './flowFields';

const INVALID = 'border-rose-400 focus-visible:ring-rose-400';

export default function FormFieldsEditor({ fields, errors, onChange }: { fields: FlowField[]; errors: FieldErrors | null; onChange(next: FlowField[]): void }) {
  const patch = (id: string, next: Partial<FlowField>) => onChange(fields.map((f) => (f.id === id ? { ...f, ...next } : f)));
  const setType = (f: FlowField, type: FieldType) => patch(f.id, type === 'dropdown'
    ? { type, options: f.options?.length ? f.options : [{ id: newId(), label: 'Option 1' }] }
    : { type, options: undefined });
  const full = fields.length >= FIELD_LIMITS.fields;
  const err = (id: string, text?: string) => (text ? <span id={id} role="alert" className="mt-2 block text-xs leading-5 text-rose-300">{text}</span> : null);

  return (
    <div data-form-fields className="space-y-3">
      <FieldLabel>Fields</FieldLabel>
      {fields.map((f, i) => (
        <div key={f.id} data-form-field={f.id} className="space-y-2 rounded-xl border border-[#3C3C48] p-3">
          <div className="flex gap-1">
            <Input
              aria-label={`Field ${i + 1} label`}
              className={`${DARK_FIELD} ${errors?.field[f.id] ? INVALID : ''}`}
              aria-invalid={errors?.field[f.id] ? true : undefined}
              aria-describedby={errors?.field[f.id] ? `cfb-field-error-${f.id}` : undefined}
              placeholder="Field name"
              value={f.label}
              maxLength={FIELD_LIMITS.label}
              onChange={(e) => patch(f.id, { label: e.target.value })}
            />
            <DarkGhostButton aria-label={`Move field ${i + 1} up`} className="w-11 p-0" disabled={i === 0} onClick={() => onChange(moveField(fields, f.id, -1))}><ArrowUp className={ICON} /></DarkGhostButton>
            <DarkGhostButton aria-label={`Move field ${i + 1} down`} className="w-11 p-0" disabled={i === fields.length - 1} onClick={() => onChange(moveField(fields, f.id, 1))}><ArrowDown className={ICON} /></DarkGhostButton>
            <DarkGhostButton aria-label={`Remove field ${i + 1}`} className="w-11 p-0 text-rose-300" onClick={() => onChange(fields.filter((x) => x.id !== f.id))}><Trash2 className={ICON} /></DarkGhostButton>
          </div>
          {err(`cfb-field-error-${f.id}`, errors?.field[f.id])}
          <div className="flex flex-wrap items-center gap-3">
            <DarkSelect aria-label={`Field ${i + 1} type`} className="min-w-0 flex-1" value={fieldTypeOf(f.type)} onChange={(e) => setType(f, e.target.value as FieldType)}>
              {FIELD_TYPES.map((t) => <option key={t.type} value={t.type}>{t.label}</option>)}
            </DarkSelect>
            <label className="flex min-h-11 items-center gap-2 text-sm text-slate-200">
              <Switch aria-label={`Field ${i + 1} required`} checked={f.required} onCheckedChange={(v) => patch(f.id, { required: v === true })} />
              Required
            </label>
          </div>
          {f.type === 'dropdown' && (
            <div className="space-y-2 pl-1">
              {(f.options ?? []).map((o, j) => (
                <div key={o.id}>
                  <div className="flex gap-1">
                    <Input
                      aria-label={`Field ${i + 1} option ${j + 1}`}
                      className={`${DARK_FIELD} ${errors?.fieldOption[o.id] ? INVALID : ''}`}
                      placeholder="Option name"
                      value={o.label}
                      maxLength={FIELD_LIMITS.label}
                      onChange={(e) => patch(f.id, { options: (f.options ?? []).map((x) => (x.id === o.id ? { ...x, label: e.target.value } : x)) })}
                    />
                    <DarkGhostButton aria-label={`Remove option ${j + 1} of field ${i + 1}`} className="w-11 p-0" onClick={() => patch(f.id, { options: (f.options ?? []).filter((x) => x.id !== o.id) })}><X className={ICON} /></DarkGhostButton>
                  </div>
                  {err(`cfb-field-option-error-${o.id}`, errors?.fieldOption[o.id])}
                </div>
              ))}
              <DarkGhostButton
                className="w-full border border-dashed border-[#67616F]"
                disabled={(f.options ?? []).length >= FIELD_LIMITS.dropdownOptions}
                onClick={() => patch(f.id, { options: [...(f.options ?? []), { id: newId(), label: `Option ${(f.options ?? []).length + 1}` }] })}
              >
                <Plus className={ICON} />Add option
              </DarkGhostButton>
            </div>
          )}
        </div>
      ))}
      {err('cfb-fields-error', errors?.fields)}
      <div className="flex gap-2">
        <DarkGhostButton data-add-field className="flex-1 border border-dashed border-[#67616F]" disabled={full} onClick={() => onChange([...fields, newField()])}>
          <Plus className={ICON} />Add field
        </DarkGhostButton>
        <DarkGhostButton data-add-quote-fields className="flex-1 border border-dashed border-[#67616F]" disabled={full} onClick={() => onChange(withQuoteFields(fields))}>
          <ListPlus className={ICON} />Add quote fields
        </DarkGhostButton>
      </div>
    </div>
  );
}
