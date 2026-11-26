// Chris, 26 Nov 2026 ("Existing / Selected makes no sense"): the campaign's ONE label in one box that works like the
// Category field above it — the same trigger and list look. Open it to pick an existing label or type a new one and pick
// "Create \"X\""; the × clears it. Saving is unchanged (the caller's formData.label).
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { labelOptions } from './lib/labelPicker';

const LABEL_COLOR = '#FEC53D';

export interface LabelPickerProps {
  value: string;
  onChange: (next: string) => void;
  labels: ReadonlyArray<{ id?: unknown; name?: unknown }>;
  disabled?: boolean;
}

export default function LabelPicker({ value, onChange, labels, disabled = false }: LabelPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const current = value.trim();

  const { names, create } = useMemo(() => labelOptions(labels, query), [labels, query]);
  // The rows in order: the matching labels, then "Create" (when offered).
  const rows = useMemo(() => [...names.map((n) => ({ kind: 'pick' as const, name: n })), ...(create ? [{ kind: 'create' as const, name: create }] : [])], [names, create]);

  useEffect(() => { setActive(0); }, [query, open]);
  useEffect(() => { if (!open) setQuery(''); }, [open]);

  const choose = (name: string) => {
    onChange(name.trim());
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => (rows.length ? (i + 1) % rows.length : 0)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => (rows.length ? (i - 1 + rows.length) % rows.length : 0)); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      const row = rows[active];
      if (row) choose(row.name);
    }
  };

  return (
    <Popover open={open} onOpenChange={(o) => { if (!disabled) setOpen(o); }}>
      <div className="relative" data-testid="label-picker">
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            aria-haspopup="listbox"
            aria-expanded={open}
            data-testid="label-picker-trigger"
            className={`flex w-full h-12 md:h-10 items-center gap-2 rounded-md border border-gray-200 bg-gray-50 px-3 text-left text-base md:text-sm outline-none transition-colors focus-visible:border-gray-300 focus-visible:ring-2 focus-visible:ring-gray-300/50 disabled:cursor-not-allowed disabled:opacity-50 ${current ? 'pr-16' : 'pr-9'}`}
          >
            {current ? (
              <>
                <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: LABEL_COLOR }} aria-hidden="true" />
                <span className="truncate text-gray-900" data-testid="label-picker-value">{current}</span>
              </>
            ) : (
              <span className="truncate text-muted-foreground">Add a label</span>
            )}
          </button>
        </PopoverTrigger>
        {current && !disabled ? (
          <button
            type="button"
            onClick={() => onChange('')}
            aria-label={`Remove label ${current}`}
            data-testid="label-picker-clear"
            className="absolute right-8 top-1/2 -translate-y-1/2 rounded p-1 text-gray-400 hover:text-gray-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-300"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        ) : null}
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 size-4 opacity-50" aria-hidden="true" />
      </div>
      <PopoverContent
        align="start"
        sideOffset={4}
        onOpenAutoFocus={(e) => { e.preventDefault(); inputRef.current?.focus(); }}
        style={{ zIndex: 100001, width: 'var(--radix-popover-trigger-width)' }}
        className="!border-gray-200 bg-white p-1 shadow-md"
        data-testid="label-picker-list"
      >
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Search or add"
          aria-label="Label"
          role="combobox"
          aria-expanded={true}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={rows[active] ? `${listId}-${active}` : undefined}
          data-testid="label-picker-search"
          className="mb-1 w-full h-10 md:h-9 rounded-sm border border-gray-200 bg-gray-50 px-2 text-base md:text-sm outline-none focus:border-gray-300"
        />
        <div id={listId} role="listbox" aria-label="Labels" className="max-h-60 overflow-y-auto">
          {rows.length === 0 ? (
            <p className="px-2 py-1.5 text-sm text-muted-foreground">No labels yet</p>
          ) : rows.map((row, i) => {
            const selected = row.kind === 'pick' && row.name === current;
            return (
              <div
                key={`${row.kind}-${row.name}`}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={selected}
                data-testid={row.kind === 'create' ? 'label-picker-create' : 'label-picker-option'}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(row.name)}
                className={`relative flex w-full cursor-default items-center gap-2 rounded-sm py-1.5 pr-8 pl-2 text-sm select-none ${i === active ? 'bg-gray-200' : ''}`}
              >
                {row.kind === 'create' ? (
                  <span className="truncate">Create “{row.name}”</span>
                ) : (
                  <>
                    <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: LABEL_COLOR }} aria-hidden="true" />
                    <span className="truncate">{row.name}</span>
                  </>
                )}
                {selected ? <Check className="absolute right-2 size-4 text-gray-700" aria-hidden="true" /> : null}
              </div>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
