import { useEffect, useState } from 'react';
import { Paperclip, X } from 'lucide-react';

/**
 * A file attached to a message before it is sent (Chris 17 Dec 2026: "screenshot thumbnail needs to appear inside of the
 * message, so they can make sure the right image is attached"). Images show a small preview; other files (PDF) keep the
 * paperclip. Name, size and remove as before.
 */
export function AttachmentChip({ file, onRemove, compact = false }: { file: File; onRemove: () => void; compact?: boolean }) {
  const isImage = file.type.startsWith('image/');
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!isImage || typeof URL.createObjectURL !== 'function') return;
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file, isImage]);

  return (
    <div
      className={`flex items-center gap-2 bg-gray-100 rounded-lg text-gray-600 ${
        compact ? 'max-w-[220px] px-2 py-1 text-xs' : 'max-w-[260px] px-2 py-1.5 text-sm'
      }`}
      data-testid="attachment-chip"
    >
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" title="Open full size" className="shrink-0">
          <img
            src={url}
            alt={file.name}
            className={`${compact ? 'w-10 h-10' : 'w-12 h-12'} rounded-md object-cover border border-gray-200 bg-white`}
          />
        </a>
      ) : (
        <Paperclip className="w-3 h-3 shrink-0 text-gray-400" />
      )}
      <span className="truncate">{file.name}</span>
      <span className="text-gray-600 shrink-0">{Math.ceil(file.size / 1024)} KB</span>
      <button
        type="button"
        onClick={onRemove}
        className="text-gray-400 hover:text-gray-600 shrink-0"
        title="Remove attachment"
        aria-label="Remove attachment"
      >
        <X className="w-3 h-3" />
      </button>
    </div>
  );
}
