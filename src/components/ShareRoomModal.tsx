import { useEffect, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import QRCode from 'qrcode';

interface ShareRoomModalProps {
  roomCode: string;
  roomTitle: string;
  onlineCount: number;
  onClose: () => void;
}

export function ShareRoomModal({
  roomCode,
  roomTitle,
  onlineCount,
  onClose,
}: ShareRoomModalProps) {
  const [qrUrl, setQrUrl] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const joinUrl = `${window.location.origin}/?room=${encodeURIComponent(roomCode)}`;

  useEffect(() => {
    QRCode.toDataURL(joinUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#1a0738', light: '#fff6fb' },
    })
      .then((url) => setQrUrl(url))
      .catch(() => setQrUrl(''));
  }, [joinUrl]);

  const copyText = async (text: string, which: 'link' | 'code') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'link') {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 1800);
      } else {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 1800);
      }
    } catch {
      // Clipboard unavailable in restricted contexts
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#090216]/80 p-4 backdrop-blur-sm sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
    >
      <div className="y2k-card relative w-full max-w-md rounded-2xl p-6 shadow-2xl animate-fade-in">
        <img
          src="/assets/aistudio/image_fb5d871e.png"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute -right-3 -top-3 h-12 w-12 opacity-90 animate-star-float"
        />

        <div className="flex items-start justify-between gap-4 pr-6">
          <div>
            <p className="text-xs font-bold tracking-wide text-pink-300">Invite guests</p>
            <h2 id="share-modal-title" className="mt-1 font-display text-2xl font-bold text-[#fff6fb] y2k-glow-text">
              {roomTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-purple-200/80 hover:bg-pink-400/15 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-6 flex flex-col items-center gap-4 rounded-2xl border border-pink-300/20 bg-[#12052a]/75 p-6">
          {qrUrl ? (
            <img
              src={qrUrl}
              alt={`QR code to join karaoke room ${roomCode}`}
              className="h-48 w-48 rounded-xl border-2 border-pink-300/50 bg-[#fff6fb] p-2 shadow-[0_0_24px_rgba(126,200,255,0.28)]"
            />
          ) : (
            <div className="flex h-48 w-48 items-center justify-center rounded-xl bg-purple-500/15 text-xs text-purple-200/80">
              Generating QR...
            </div>
          )}

          <div className="text-center">
            <p className="text-xs text-purple-200/80">Room code</p>
            <p className="mt-1 font-mono text-4xl font-bold tracking-[0.22em] text-pink-300 y2k-glow-text tabular-nums">
              {roomCode}
            </p>
            <p className="mt-1 text-xs text-sky-300/85 tabular-nums">
              {onlineCount} {onlineCount === 1 ? 'person' : 'people'} connected now
            </p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => copyText(roomCode, 'code')}
            className="y2k-btn-secondary inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer"
          >
            {copiedCode ? <Check className="h-4 w-4 text-emerald-300" /> : <Copy className="h-4 w-4 text-sky-300" />}
            <span>{copiedCode ? 'Copied code' : 'Copy code'}</span>
          </button>
          <button
            type="button"
            onClick={() => copyText(joinUrl, 'link')}
            className="y2k-btn-primary inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-bold cursor-pointer"
          >
            {copiedLink ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            <span>{copiedLink ? 'Copied link' : 'Copy join link'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
