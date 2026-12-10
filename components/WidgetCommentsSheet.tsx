import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { apiRequest } from '../utils/authUtils';

export type WidgetComment = {
  id: number;
  description: string;
  created_at?: string;
  user?: { name?: string; profile_image?: string | null } | null;
};

/** The comment window for a Before & After card: its comments, and a box to add one. */
export default function WidgetCommentsSheet({ open, onOpenChange, memoryId, widgetId, onCountChange }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  memoryId: string | number;
  widgetId: string | number;
  onCountChange?: (count: number) => void;
}) {
  const [comments, setComments] = useState<WidgetComment[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res: any = await apiRequest(`/memory-images/widgets/${widgetId}/comments`, { method: 'GET' });
      const list: WidgetComment[] = res?.data?.data || res?.data || [];
      const arr = Array.isArray(list) ? list : [];
      setComments(arr);
      onCountChange?.(arr.length);
    } catch {
      toast.error('Could not load comments');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, widgetId]);

  const send = async () => {
    const text = draft.trim();
    if (!text) return;
    setSending(true);
    try {
      const res: any = await apiRequest('/memory-images/widget-comments', {
        method: 'POST',
        body: JSON.stringify({ memory_id: memoryId, widget_id: widgetId, comment: text }),
      });
      if (!res?.success) throw new Error('failed');
      setDraft('');
      await load();
    } catch {
      toast.error('Could not add the comment');
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold text-gray-900">Comments</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3 max-h-[50vh] overflow-y-auto">
          {loading && comments.length === 0 && <p className="text-sm text-gray-500">Loading…</p>}
          {!loading && comments.length === 0 && <p className="text-sm text-gray-500">No comments yet.</p>}
          {comments.map((c) => (
            <div key={c.id} className="flex gap-3">
              <div className="h-8 w-8 rounded-full bg-gradient-to-br from-[#6C60FF] to-purple-600 text-white text-xs font-medium flex items-center justify-center shrink-0 overflow-hidden">
                {c.user?.profile_image ? <img src={c.user.profile_image} alt="" className="h-full w-full object-cover" /> : (c.user?.name || 'U').slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-900">{c.user?.name || 'Someone'}</p>
                <p className="text-sm text-gray-700 whitespace-pre-line break-words">{c.description}</p>
              </div>
            </div>
          ))}
        </div>
        <div className="flex items-center gap-2 pt-2">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Add a comment..."
            className="flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-900 focus:outline-none focus:border-[#6C60FF]"
            onKeyDown={(e) => { if (e.key === 'Enter') send(); }}
          />
          <Button disabled={!draft.trim() || sending} onClick={send} className="bg-[#6C60FF] hover:bg-[#5B50E6] text-white">
            {sending ? 'Sending…' : 'Send'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
