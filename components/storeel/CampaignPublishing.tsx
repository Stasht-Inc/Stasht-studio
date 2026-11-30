// The Storeel stepper's "Visibility" section (top of the Send card, Deepak 9 Nov 2026) (Chris, 8 Nov 2026 (b), point 2): the campaign page's Publish button is
// now Send, and every publish option is here instead. View Only / Public / Private (the access-token link), the same
// three choices and descriptions as the old Publish menu. Published: the campaign page's own published box (link, Copy,
// Share, QR, share message) and Unpublish (the campaign page's handlePublish: same calls, toasts as before).
// Chris 9 Nov 2026 (point 6): the three options are ONE CHOICE (radio cards in the Send by Email / SMS card look),
// Public pre-selected when not published, the current mode when published. Tapping one publishes nothing.
// Chris 29 Nov 2026 (point 1): "we need to remove this step" — no "Publish now" and no publish-first text. Save & Send
// publishes with the choice (PublishChoice → storeel-send publish_role); Save Changes applies it where a send can't (a
// live campaign switched to another mode, or Private — lib/publishing saveAppliesChoice).
import { useState, type ReactNode } from 'react';
import { Eye, Globe, Lock } from 'lucide-react';
import { Button } from '../ui/button';
import { Progress } from '../ui/progress';
import { usePublishChoice } from './PublishChoice';
import {
  PUBLISH_CHOICES, PUBLISHING_SECTION_ID, defaultPublishChoice, publishChoiceNote, publishStatus, publishedStatusLabel, publishingBusyLabel,
  publishingLine, rightAwayLine, type PublishRole,
} from './lib/publishing';

const ICONS: Record<PublishRole, ReactNode> = {
  2: <Eye className="w-6 h-6 text-gray-600 flex-shrink-0 mt-0.5" aria-hidden="true" />,
  1: <Globe className="w-6 h-6 text-[#6C60FF] flex-shrink-0 mt-0.5" aria-hidden="true" />,
  3: <Lock className="w-6 h-6 text-orange-600 flex-shrink-0 mt-0.5" aria-hidden="true" />,
};

export interface CampaignPublishingProps {
  /** memories.published: 0 / null not published, 1 public, 2 view only, 3 private. */
  published: unknown;
  /** Only the owner could publish before; the same here. */
  canPublish: boolean;
  isPublishing: boolean;
  publishProgress: number;
  onUnpublish(): void;
  /** The published box (components/campaign/PublishedLinkPanel), shown once published. */
  linkPanel?: ReactNode;
  /** The page's save-only button, named in the Private note (Create Campaign: "Save as Draft"). */
  saveLabel?: string;
}

export default function CampaignPublishing({ published, canPublish, isPublishing, publishProgress, onUnpublish, linkPanel, saveLabel }: CampaignPublishingProps) {
  const status = publishStatus(published);
  // The shared choice (the Send step sends it); a local one if this card is ever shown outside the stepper.
  const shared = usePublishChoice();
  const [localRole, setLocalRole] = useState<PublishRole>(() => defaultPublishChoice(published));
  const choice = shared ? shared.role : localRole;
  const choose = shared ? shared.setRole : setLocalRole;
  // Which action is running: Unpublish here, or a publish / mode switch made by Save Changes.
  const [action, setAction] = useState<'publish' | 'unpublish'>('publish');
  const line = publishingLine(published);
  const note = publishChoiceNote(published, choice, saveLabel);
  // "Published · Public" — never "Published" for a private link (Chris 29 Nov 2026, point 2b: the next line says it).
  const statusLabel = publishedStatusLabel(published);
  const rightAway = rightAwayLine(published);
  const disabled = isPublishing || !canPublish;
  const unpublish = () => { setAction('unpublish'); onUnpublish(); };
  const unpublishing = action === 'unpublish' && status.live;

  return (
    <div className="space-y-3" data-testid="st-publishing">
      {statusLabel ? <p className="text-sm text-gray-600">Published · <span className="font-medium text-gray-900">{statusLabel}</span></p> : null}
      {line ? <p className="text-sm text-gray-600">{line}</p> : null}
      {/* Everything else here waits for Save Changes; Unpublish doesn't (review fix, 8 Nov 2026 (b)). */}
      {rightAway ? <p className="text-xs text-gray-500">{rightAway}</p> : null}

      {/* One of three, in the Send by Email / SMS look (AudiencePicker channelBox): purple border + tint when chosen. */}
      <div role="radiogroup" aria-labelledby={`${PUBLISHING_SECTION_ID}-title`} className="space-y-2">
        {PUBLISH_CHOICES.map((option) => {
          const checked = choice === option.role;
          return (
            <label
              key={option.key}
              className={`flex items-start gap-3 rounded-lg border-2 p-3 transition-colors ${checked ? 'border-[#6C60FF] bg-[#6C60FF]/5' : 'border-gray-200 bg-white'} ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
            >
              <input
                type="radio"
                name="st-publish-choice"
                value={option.role}
                checked={checked}
                disabled={disabled}
                onChange={() => choose(option.role)}
                className="mt-1 h-4 w-4 flex-shrink-0 accent-[#6C60FF]"
              />
              {ICONS[option.role]}
              <span className="flex-1">
                <span className="block font-semibold text-gray-900 mb-1">{option.title}</span>
                <span className="block text-sm text-gray-500">{option.description}</span>
              </span>
            </label>
          );
        })}
      </div>
      {note ? <p className="text-sm text-gray-600">{note}</p> : null}

      {isPublishing ? (
        <div role="status" className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium text-gray-900">{unpublishing ? 'Unpublishing…' : publishingBusyLabel(choice)}</span>
            {unpublishing ? null : <span className="text-gray-500">{publishProgress}%</span>}
          </div>
          {unpublishing ? null : <Progress value={publishProgress} className="h-2" />}
        </div>
      ) : null}

      {status.live ? (
        <>
          {linkPanel}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={unpublish}
            disabled={disabled}
            className="hover:bg-red-500 hover:text-white border-red-500 text-red-500 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Globe className="w-4 h-4 mr-2" aria-hidden="true" />
            Unpublish
          </Button>
        </>
      ) : null}
    </div>
  );
}
