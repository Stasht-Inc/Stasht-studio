import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { X, MessageSquare, Send } from 'lucide-react';
import { apiRequest } from '../utils/authUtils';

export type WidgetComment = {
  id: number;
  description?: string;
  comment?: string;
  created_at?: string;
  user?: { name?: string; profile_image?: string | null } | null;
  replies?: WidgetComment[];
};

const initials = (name?: string | null) =>
  (name || '').split(' ').map((n) => n[0]).join('').toUpperCase() || 'U';

/**
 * The comment window for a Before & After card. The same panel as a moment's comments on the published page:
 * a bottom sheet with the card's author and caption, its comments, and an input (or the login prompt for guests).
 */
export default function WidgetCommentsSheet({
  open, onOpenChange, memoryId, widgetId, onCountChange,
  authorName, authorAvatar, description, isAuthenticated, currentUser,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  memoryId: string | number;
  widgetId: string | number;
  onCountChange?: (count: number) => void;
  authorName?: string | null;
  authorAvatar?: string | null;
  description?: string | null;
  isAuthenticated?: boolean;
  currentUser?: { name?: string | null; avatar?: string | null } | null;
}) {
  const [comments, setComments] = useState<WidgetComment[]>([]);
  const [newComment, setNewComment] = useState('');
  const [sending, setSending] = useState(false);

  const load = async () => {
    try {
      const res: any = await apiRequest(`/memory-images/widgets/${widgetId}/comments`, { method: 'GET' });
      const list = res?.data?.data || res?.data || [];
      const arr: WidgetComment[] = Array.isArray(list) ? list : [];
      setComments(arr);
      onCountChange?.(arr.length);
    } catch {
      toast.error('Could not load comments');
    }
  };

  useEffect(() => {
    if (open) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, widgetId]);

  const submit = async () => {
    const text = newComment.trim();
    if (!text) return;
    setSending(true);
    try {
      const res: any = await apiRequest('/memory-images/widget-comments', {
        method: 'POST',
        body: JSON.stringify({ memory_id: memoryId, widget_id: widgetId, comment: text }),
      });
      if (!res?.success) throw new Error('failed');
      setNewComment('');
      await load();
    } catch {
      toast.error('Could not add the comment');
    } finally {
      setSending(false);
    }
  };

  if (!open) return null;

  return (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black/50 z-[100000]" onClick={() => onOpenChange(false)} />

      {/* Bottom Sheet */}
      <div className="fixed bottom-0 left-0 right-0 bg-white z-[100001] rounded-t-3xl max-h-[75vh] flex flex-col">
        {/* Drag Handle */}
        <div className="flex justify-center pt-2 pb-1">
          <div className="w-10 h-1 bg-gray-300 rounded-full"></div>
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-4 pb-3 border-b border-gray-200">
          <h3 className="text-base font-semibold text-gray-900">Comments ({comments.length})</h3>
          <button onClick={() => onOpenChange(false)} className="p-1 hover:bg-gray-100 rounded-full" aria-label="Close comments">
            <X className="w-5 h-5 text-gray-600" />
          </button>
        </div>

        {/* The card's author and caption */}
        <div className="p-4 border-b border-gray-200 bg-white">
          <div className="flex items-start gap-3 mb-3">
            <div className="w-10 h-10 rounded-full flex items-center justify-center text-sm font-medium overflow-hidden bg-gradient-to-br from-[#6C60FF] to-purple-600 text-white flex-shrink-0">
              {authorAvatar ? <img src={authorAvatar} alt={authorName || ''} className="w-full h-full object-cover" /> : initials(authorName)}
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm text-gray-900">{authorName || ''}</span>
              </div>
              {description && <p className="text-sm text-gray-700 mt-2 leading-relaxed">{description}</p>}
            </div>
          </div>
        </div>

        {/* Comments */}
        <div className="flex-1 overflow-y-auto p-4">
          {comments.length === 0 ? (
            <div className="text-center py-8">
              <MessageSquare className="w-8 h-8 text-gray-400 mx-auto mb-2" />
              <p className="text-sm text-gray-500">No comments yet. Be the first to comment!</p>
            </div>
          ) : (
            <div className="space-y-4">
              {comments.map((comment) => (
                <div key={comment.id} className="space-y-3">
                  <div className="flex gap-3">
                    <div className="w-9 h-9 rounded-full flex items-center justify-center text-sm font-medium overflow-hidden bg-gradient-to-br from-blue-500 to-purple-500 text-white flex-shrink-0">
                      {comment.user?.profile_image ? (
                        <img src={comment.user.profile_image} alt={comment.user.name || ''} className="w-full h-full object-cover" />
                      ) : initials(comment.user?.name)}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-semibold text-sm text-gray-900">{comment.user?.name || 'Anonymous'}</span>
                        {comment.created_at && (
                          <span className="text-xs text-gray-500">
                            {new Date(comment.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-gray-800 leading-relaxed">{comment.description || comment.comment}</p>
                    </div>
                  </div>
                  {comment.replies && comment.replies.length > 0 && (
                    <div className="ml-12 space-y-3">
                      {comment.replies.map((reply) => (
                        <div key={reply.id} className="flex gap-3">
                          <div className="w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium overflow-hidden bg-gradient-to-br from-green-500 to-blue-500 text-white flex-shrink-0">
                            {reply.user?.profile_image ? (
                              <img src={reply.user.profile_image} alt={reply.user.name || ''} className="w-full h-full object-cover" />
                            ) : initials(reply.user?.name)}
                          </div>
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-1">
                              <span className="font-semibold text-sm text-gray-900">{reply.user?.name || 'Anonymous'}</span>
                            </div>
                            <p className="text-sm text-gray-800 leading-relaxed">{reply.description || reply.comment}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Input, or the login prompt for guests */}
        {isAuthenticated ? (
          <div className="flex-shrink-0 bg-white border-t border-gray-200 p-4">
            <div className="flex gap-2 items-center">
              <div className="w-9 h-9 rounded-full flex items-center justify-center text-sm font-medium overflow-hidden bg-gradient-to-br from-[#6C60FF] to-purple-600 text-white flex-shrink-0">
                {currentUser?.avatar ? <img src={currentUser.avatar} alt={currentUser.name || ''} className="w-full h-full object-cover" /> : initials(currentUser?.name)}
              </div>
              <div className="flex-1 flex items-center gap-2 bg-gray-50 rounded-full px-4 py-3 border border-gray-200">
                <input
                  type="text"
                  placeholder="Add a comment..."
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') submit(); }}
                  className="flex-1 bg-transparent text-base text-gray-900 placeholder-gray-400 focus:outline-none"
                />
                <button
                  onClick={submit}
                  disabled={!newComment.trim() || sending}
                  className="p-2.5 rounded-full bg-[#6C60FF] disabled:bg-gray-300 text-white"
                  aria-label="Send comment"
                >
                  <Send className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-shrink-0 bg-white border-t border-gray-200 p-4">
            <div className="text-center py-2 px-4 bg-gray-50 rounded-lg">
              <p className="text-sm text-gray-600 mb-3">Login or signup to join the conversation</p>
              <div className="flex gap-3 justify-center">
                <button
                  onClick={() => { window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname)}`; }}
                  className="bg-[#6C60FF] hover:bg-[#5850E5] text-white px-6 py-2 rounded-md text-sm font-medium"
                >
                  Login
                </button>
                <button
                  onClick={() => { window.location.href = `/signup?redirect=${encodeURIComponent(window.location.pathname)}`; }}
                  className="border border-[#6C60FF] text-[#6C60FF] px-6 py-2 rounded-md text-sm font-medium"
                >
                  Sign Up
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
