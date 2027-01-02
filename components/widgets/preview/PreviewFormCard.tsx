// A quote form in the homepage Preview (Chris, 2 Jan 2027), drawn with the live widget's markup (widget-core
// flowFormView): each field's label (* when required), its box, its error under it, and Send. The files picked stay by
// name only: the preview uploads nothing.
import { useEffect, useRef, useState } from 'react';
import {
  FIELD_VALUE_MAX, FORM_FILE_TYPES, formFilesAccept, formValueErrors, removeFormFile, type FlowField,
} from '../flows/flowFields';
import type { PreviewForm } from './previewChat';

const INPUTS: Partial<Record<FlowField['type'], { type: string; inputMode?: 'decimal'; autoComplete?: string }>> = {
  short_text: { type: 'text' },
  number: { type: 'text', inputMode: 'decimal' },
  email: { type: 'email', autoComplete: 'email' },
  phone: { type: 'tel', autoComplete: 'tel' },
  date: { type: 'date' },
};

export default function PreviewFormCard({ stepId, fields, onSend }: { stepId: string; fields: FlowField[]; onSend(form: PreviewForm): void }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [fileNames, setFileNames] = useState<Record<string, string[]>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const box = useRef<HTMLFormElement>(null);
  const idOf = (f: FlowField) => `pf-${stepId}-${f.id}`;

  // The form arrived: the focus moves to its first field, as live.
  useEffect(() => {
    box.current?.querySelector<HTMLElement>('.field, .fadd')?.focus({ preventScroll: true });
  }, []);

  const send = () => {
    const found = formValueErrors(fields, values, fileNames);
    setErrors(found);
    const bad = fields.find((f) => found[f.id]) ?? (found[''] ? fields[0] : undefined);
    if (bad) {
      document.getElementById(idOf(bad))?.focus();
      return;
    }
    onSend({ values, fileNames });
  };

  const pick = (f: FlowField, list: FileList | null) => {
    const r = formFilesAccept(fileNames, f.id, Array.from(list ?? []).map((x) => ({ name: x.name, type: x.type, size: x.size })));
    setFileNames(r.fileNames);
    setErrors((e) => ({ ...e, [f.id]: r.error ?? '' }));
  };

  return (
    <form ref={box} className="flow fform" noValidate data-flow-step={stepId} onSubmit={(e) => e.preventDefault()}>
      {fields.map((f) => {
        const id = idOf(f);
        const error = errors[f.id];
        const common = {
          id, name: f.id, className: error ? 'field is-err' : 'field', 'aria-required': f.required || undefined,
          'aria-invalid': error ? true : undefined, 'aria-describedby': error ? `${id}-err` : undefined,
        };
        const set = (v: string) => setValues((x) => ({ ...x, [f.id]: v }));
        let control;
        if (f.type === 'long_text') {
          control = <textarea {...common} rows={3} maxLength={FIELD_VALUE_MAX.long_text} value={values[f.id] ?? ''} onChange={(e) => set(e.target.value)} />;
        } else if (f.type === 'dropdown') {
          control = (
            <select {...common} value={values[f.id] ?? ''} onChange={(e) => set(e.target.value)}>
              <option value="">Choose…</option>
              {(f.options ?? []).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
          );
        } else if (f.type === 'upload') {
          const names = fileNames[f.id] ?? [];
          control = (
            <>
              <button
                id={id} type="button" className={error ? 'attach fadd is-err' : 'attach fadd'} aria-label={`Add files: ${f.label}`} aria-required={f.required || undefined}
                aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-err` : undefined}
                onClick={() => (document.getElementById(`${id}-file`) as HTMLInputElement | null)?.click()}
              >
                Add files
              </button>
              <input id={`${id}-file`} type="file" multiple hidden tabIndex={-1} accept={FORM_FILE_TYPES.join(',')}
                onChange={(e) => { pick(f, e.target.files); e.target.value = ''; }} />
              {names.length > 0 && (
                <div className="queue">
                  {names.map((n, i) => (
                    <div key={`${n}-${i}`} className="chip">
                      <span className="cname">{n}</span>
                      <button className="x" type="button" aria-label={`Remove ${n}`}
                        onClick={() => setFileNames((x) => removeFormFile(x, f.id, i))}>×</button>
                    </div>
                  ))}
                </div>
              )}
            </>
          );
        } else {
          const attrs = INPUTS[f.type] ?? { type: 'text' };
          const max = FIELD_VALUE_MAX[f.type as keyof typeof FIELD_VALUE_MAX];
          control = <input {...common} {...attrs} maxLength={f.type === 'date' ? undefined : max} value={values[f.id] ?? ''} onChange={(e) => set(e.target.value)} />;
        }
        return (
          <div key={f.id} className="frow">
            <label className="flabel" htmlFor={id}>{f.label}{f.required && <span className="req" aria-hidden="true"> *</span>}</label>
            {control}
            {error && <p className="err" id={`${id}-err`}>{error}</p>}
          </div>
        );
      })}
      {errors[''] && <p className="err" role="alert">{errors['']}</p>}
      <button className="send" type="button" onClick={send}>Send</button>
    </form>
  );
}
