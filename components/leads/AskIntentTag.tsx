import { askIntentBadge } from './askIntent';

/**
 * Ask us…'s intent (Chris, 12 Dec 2026): "Quote" or "Rep" beside the product the visitor asked about. Gray, the same
 * height / radius / type size as the other lead tags (TextsOffTag). Renders nothing without an intent.
 */
export default function AskIntentTag({ intent, className = '' }: { intent: string | null | undefined; className?: string }) {
  const badge = askIntentBadge(intent);
  if (!badge) return null;
  return (
    <span
      title={badge.title}
      data-ask-intent={intent}
      className={`shrink-0 inline-flex items-center h-5 px-1.5 rounded border border-gray-200 bg-gray-100 text-[12px] font-medium text-gray-500 whitespace-nowrap ${className}`}
    >
      {badge.label}
    </span>
  );
}
