import { Switch } from '../ui/switch';

/**
 * The QR popovers' Moderation switch (the account QR popover, 13 Nov; a campaign's live QR, 25 Nov): one markup and
 * wording. idPrefix keeps ids unique; error (optional) shows under it.
 */
export function QrModerationSwitch({ idPrefix, checked, disabled, onChange, error }: {
  idPrefix: string;
  checked: boolean;
  disabled: boolean;
  onChange(on: boolean): void;
  error?: string | null;
}) {
  return (
    <div className="mt-4" data-qr-moderation>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <label htmlFor={`${idPrefix}-moderation-switch`} className="block text-sm font-medium text-gray-900">Moderation</label>
          <p id={`${idPrefix}-moderation-help`} className="text-xs text-gray-500">New photos need your approval</p>
        </div>
        <Switch id={`${idPrefix}-moderation-switch`} checked={checked} disabled={disabled}
          onCheckedChange={(v) => onChange(Boolean(v))} aria-describedby={`${idPrefix}-moderation-help`} />
      </div>
      {error ? <p role="alert" className="mt-1.5 text-xs text-red-600">{error}</p> : null}
    </div>
  );
}
