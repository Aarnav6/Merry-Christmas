import { useRef, useState } from 'react';
import { Trash2, Upload, X } from 'lucide-react';
import type { FrameId, WallFrameState } from '../shared/types.ts';
import { compressImageFile } from '../utils/image.ts';

interface Props {
  frames: WallFrameState[];
  activeFrameId: FrameId | null;
  onSelectFrame: (id: FrameId) => void;
  onUpload: (frameId: FrameId, imageDataUrl: string | null) => Promise<void>;
  onClose: () => void;
}

export function FramesDrawer({ frames, activeFrameId, onSelectFrame, onUpload, onClose }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busyId, setBusyId] = useState<FrameId | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const selectedId = activeFrameId ?? frames[0]?.id ?? 'sofa';

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErr(null);
    setBusyId(selectedId);
    try {
      const dataUrl = await compressImageFile(file);
      await onUpload(selectedId, dataUrl);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Upload failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleClear = async (id: FrameId) => {
    setErr(null);
    setBusyId(id);
    try {
      await onUpload(id, null);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Could not remove photo.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/55">
      <div className="w-full max-w-xl rounded-2xl bg-[#18141f] border border-[#f4efe6]/14 p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#f4efe6]/10">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#f4efe6]">Wall Frames</h2>
            <p className="mt-1 text-xs text-[#b5ada0]">
              Upload photos to hang together. All photos are erased automatically once both partners leave.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close frames panel"
            className="p-2 rounded-lg text-[#b5ada0] hover:text-[#f4efe6] hover:bg-[#f4efe6]/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={handleFileChange}
        />

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
          {frames.map((frame) => {
            const active = frame.id === selectedId;
            return (
              <div
                key={frame.id}
                onClick={() => onSelectFrame(frame.id)}
                className={`flex flex-col rounded-xl p-2.5 border cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#252030] border-[#dfa968]/70'
                    : 'bg-[#1f1b28] border-[#f4efe6]/10 hover:border-[#f4efe6]/25'
                }`}
              >
                <div className="aspect-[4/3] w-full rounded-lg overflow-hidden bg-[#120f17] flex items-center justify-center">
                  {frame.imageDataUrl ? (
                    <img
                      src={frame.imageDataUrl}
                      alt={frame.label}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-[11px] text-[#8d857b] text-center px-2">Empty frame</span>
                  )}
                </div>

                <div className="mt-2.5 text-xs font-semibold text-[#f4efe6] truncate">{frame.label}</div>
                <div className="text-[11px] text-[#9e968b] truncate">{frame.caption}</div>

                <div className="mt-2.5 flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectFrame(frame.id);
                      setTimeout(() => inputRef.current?.click(), 0);
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md bg-[#dfa968] hover:bg-[#e8b87d] text-[#18141f] text-[11px] font-semibold transition-colors whitespace-nowrap"
                  >
                    <Upload className="w-3 h-3" />
                    {busyId === frame.id ? 'Saving...' : frame.imageDataUrl ? 'Change' : 'Upload'}
                  </button>
                  {frame.imageDataUrl && (
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleClear(frame.id);
                      }}
                      aria-label={`Remove photo from ${frame.label}`}
                      className="p-1.5 rounded-md bg-[#342329] hover:bg-[#4c2831] text-[#e59292] transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {err && (
          <p className="mt-4 text-xs text-[#f08c8c] bg-[#451d23]/60 border border-[#f08c8c]/25 rounded-lg px-3 py-2">
            {err}
          </p>
        )}
      </div>
    </div>
  );
}
