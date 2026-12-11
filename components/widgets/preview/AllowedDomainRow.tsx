import { ArrowUpRight, Globe, X } from 'lucide-react';
import { Button } from '../../ui/button';

// One Allowed domains row (prototype ContactWidgetModal `A7`, domain mode): globe, the domain, "Preview" (opens the
// homepage preview; `data-preview-domain` lets Back return focus here) and the existing remove ×.
export default function AllowedDomainRow({ domain, onPreview, onRemove }: { domain: string; onPreview: () => void; onRemove: () => void }) {
  return (
    <li className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-1.5">
      <Globe className="h-4 w-4 shrink-0 text-gray-600" aria-hidden="true" />
      <span className="min-w-0 flex-1 break-all text-sm text-gray-900">{domain}</span>
      <Button
        type="button"
        variant="link"
        data-preview-domain={domain}
        aria-label={`Preview ${domain}`}
        className="min-h-11 gap-1 px-2 text-[#5A4FE5] underline underline-offset-4"
        onClick={onPreview}
      >
        Preview
        <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
      </Button>
      <Button type="button" variant="ghost" aria-label={`Remove ${domain}`} className="h-11 w-11 p-0" onClick={onRemove}>
        <X className="h-4 w-4 shrink-0" aria-hidden="true" />
      </Button>
    </li>
  );
}
