import { useEffect, useRef, useState } from 'react';
import { Send, X } from 'lucide-react';
import type { ChatMessage } from '../shared/types.ts';

interface Props {
  messages: ChatMessage[];
  myId: string | null;
  onSend: (text: string) => void;
  onClose: () => void;
}

function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function ChatDrawer({ messages, myId, onSend, onClose }: Props) {
  const [draft, setDraft] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned) return;
    onSend(cleaned);
    setDraft('');
  };

  return (
    <div
      className="fixed right-4 bottom-24 z-20 w-[min(92vw,330px)] h-[340px] flex flex-col rounded-2xl bg-[#16131c]/94 border border-[#f4efe6]/14 shadow-2xl overflow-hidden"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#f4efe6]/10">
        <div>
          <h3 className="font-display text-base font-semibold text-[#f4efe6] leading-tight">Room Chat</h3>
          <p className="text-[10px] text-[#aba296]">Cleared automatically once both leave</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close chat"
          className="p-1.5 rounded-lg text-[#b5ada0] hover:text-[#f4efe6] hover:bg-[#f4efe6]/10 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="noel-scroll flex-1 overflow-y-auto px-3 py-3 space-y-2.5">
        {messages.length === 0 ? (
          <div className="h-full flex items-center justify-center text-center px-4 text-xs text-[#9c9489]">
            Send a sweet message to your partner.
          </div>
        ) : (
          messages.map((msg) => {
            const mine = msg.senderId === myId;
            return (
              <div key={msg.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                <div className="flex items-baseline gap-1.5 mb-0.5 px-1">
                  <span className="text-[10px] font-medium text-[#b8afa2]">
                    {mine ? 'You' : msg.senderName}
                  </span>
                  <span className="text-[9px] text-[#7f7870] tabular-nums">{formatTime(msg.sentAt)}</span>
                </div>
                <div
                  className={`max-w-[85%] rounded-2xl px-3 py-1.5 text-xs leading-relaxed break-words ${
                    mine
                      ? 'bg-[#b799dc] text-[#17121e] rounded-br-sm'
                      : 'bg-[#262131] text-[#f4efe6] border border-[#f4efe6]/10 rounded-bl-sm'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      <form onSubmit={handleSubmit} className="flex items-center gap-2 p-2.5 border-t border-[#f4efe6]/10">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={220}
          placeholder="Write a message..."
          className="flex-1 min-w-0 h-9 rounded-xl bg-[#0e0c14] border border-[#f4efe6]/12 px-3 text-xs text-[#f4efe6] placeholder:text-[#7e776f] focus:outline-none focus:border-[#ec8fb2]/65"
        />
        <button
          type="submit"
          disabled={!draft.trim()}
          aria-label="Send message"
          className="w-9 h-9 rounded-xl bg-[#ec8fb2] hover:bg-[#f2a6c4] disabled:opacity-40 text-[#1d111a] flex items-center justify-center transition-colors shrink-0"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
