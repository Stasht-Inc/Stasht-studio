import type { RefObject } from 'react';
import { Button } from './ui/button';

/**
 * The moment card's "+ Add description" and "AI suggest" links (PostCard), shared so other places that take a caption
 * for a photo show the very same links (Chris 9 Dec: "+ Add caption and AI assist links", reuse, no new UI).
 * They wrap onto two lines rather than run off a narrow card (review R2).
 */
export function AddCaptionLinks({ addLabel, onAdd, onAISuggest, isAISuggesting, aiSuggestButtonRef, aiDisabled, testIdPrefix }: {
  /** "Add description" on moments, "Add caption" elsewhere. The "+" is drawn here. */
  addLabel: string;
  onAdd: () => void;
  onAISuggest: () => void;
  isAISuggesting: boolean;
  /** Where the tone chooser (ToneSelectionModal) anchors. */
  aiSuggestButtonRef?: RefObject<HTMLButtonElement>;
  /** AI suggest needs a photo to read; true while there is none. */
  aiDisabled?: boolean;
  testIdPrefix?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Button
        variant="ghost"
        size="sm"
        onClick={onAdd}
        disabled={isAISuggesting}
        data-testid={testIdPrefix ? `${testIdPrefix}-add-caption` : undefined}
        className="text-[15px] md:text-sm h-auto p-0 font-normal flex items-center gap-1.5 hover:bg-transparent"
        style={{ color: isAISuggesting ? '#9CA3AF' : '#6C60FF' }}
      >
        <span className="text-lg md:text-base">+</span>
        {addLabel}
      </Button>
      <Button
        ref={aiSuggestButtonRef}
        variant="ghost"
        size="sm"
        onClick={onAISuggest}
        disabled={isAISuggesting || aiDisabled}
        data-testid={testIdPrefix ? `${testIdPrefix}-ai-suggest` : undefined}
        className="text-[15px] md:text-sm h-auto p-0 font-normal flex items-center gap-1.5 hover:bg-transparent"
      >
          <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-sparkles w-4 h-4 mr-2 flex-shrink-0"
          style={{ color: 'rgb(108, 96, 255)' }}><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"></path><path d="M20 3v4"></path><path d="M22 5h-4"></path><path d="M4 17v2"></path><path d="M5 18H3"></path></svg>
        <span
          className="text-[15px] md:text-sm font-normal"
          style={{
            background: 'linear-gradient(136deg, #FF60E0 9.11%, #6C60FF 58.79%)',
            backgroundClip: 'text',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent'
          }}
        >
          {isAISuggesting ? 'Suggesting...' : 'AI suggest'}
        </span>
      </Button>
    </div>
  );
}

/** The moment card's "Retry AI Assist" (PostCard): a new suggestion for the same photo and tone, no extra credit. */
export function RetryAIAssistButton({ onRetry, isRetrying, disabled, testId }: {
  onRetry: () => void;
  isRetrying: boolean;
  disabled?: boolean;
  testId?: string;
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={onRetry}
      disabled={isRetrying || disabled}
      data-testid={testId}
      className="text-[#6C60FF] hover:text-[#6C60FF]/80 text-base h-6 px-2 flex items-center gap-1"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={isRetrying ? 'animate-spin' : ''}
      >
        <path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.2" />
      </svg>
      {isRetrying ? 'Retrying...' : 'Retry AI Assist'}
    </Button>
  );
}
