// Reading a PDF inside the app: the downloaded copy is rendered page by
// page with pdf.js (loaded on demand), so reading never hands the book to
// another app and works with no connection. Pages are drawn as they near
// the screen and cleared when they scroll away, so even a long book stays
// light on the phone. Mirrors the child health course library reader.
import { useEffect, useRef, useState } from 'react';
import { Bookmark, ExternalLink, Loader2, Volume2, X, ZoomIn, ZoomOut } from 'lucide-react';

const loadPdfjs = async () => {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url,
  ).toString();
  return pdfjs;
};

async function bytesFor({ bytes, url }) {
  if (bytes) return bytes;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Could not fetch the file.');
  return new Uint8Array(await res.arrayBuffer());
}


// Paper Mode reading themes (Paper Mode app-inspired): paper-like
// backgrounds that soften the white glare, an e-ink look, and a true
// black night mode for AMOLED. Applied as a filter over the rendered
// page so every PDF benefits, scanned or not.
export const PAPER_THEMES = [
  { id: 'white', label: 'White', bg: '#e2e8f0', filter: '' },
  { id: 'cream', label: 'Cream paper', bg: '#f0e4c8', filter: 'sepia(0.35) brightness(0.98) contrast(0.96)' },
  { id: 'parchment', label: 'Parchment', bg: '#e3d0a4', filter: 'sepia(0.65) brightness(0.95) contrast(0.97)' },
  { id: 'wood', label: 'Wood pulp', bg: '#d9c49a', filter: 'sepia(0.85) brightness(0.92) contrast(0.95)' },
  { id: 'eink', label: 'E-Ink', bg: '#e8e8e4', filter: 'grayscale(1) contrast(1.18) brightness(1.03)' },
  { id: 'night', label: 'Night', bg: '#000000', filter: 'invert(0.92) hue-rotate(180deg) brightness(0.92)' },
];

export default function PaperPdfReader({ title, bytes, url, onClose }) {
  const [phase, setPhase] = useState('loading'); // loading | ready | error
  const [count, setCount] = useState(0);
  const [current, setCurrent] = useState(1);
  const [zoom, setZoom] = useState(1);
  // Reading progress survives closing the app: the page is kept per book.
  const progressKey = `pdf-progress:${url || title}`;
  const restoredRef = useRef(false);
  const [ratio, setRatio] = useState(null); // { w, h } of the first page
  const [themeId, setThemeId] = useState(() => { try { return localStorage.getItem('pdf-paper-theme') || 'cream'; } catch { return 'cream'; } });
  const [brightness, setBrightness] = useState(() => { try { return Number(localStorage.getItem('pdf-paper-brightness')) || 1; } catch { return 1; } });
  const [showPaper, setShowPaper] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [rate, setRate] = useState(1);
  const bookmarkKey = `pdf-bookmarks:${url || title}`;
  const [bookmarks, setBookmarks] = useState(() => { try { return JSON.parse(localStorage.getItem(bookmarkKey)) || []; } catch { return []; } });
  const theme = PAPER_THEMES.find((t) => t.id === themeId) || PAPER_THEMES[0];
  const pageFilter = `${theme.filter} brightness(${brightness})`.trim();
  const scrollRef = useRef(null);
  const holdersRef = useRef([]);
  const pdfRef = useRef(null);
  const renderedRef = useRef(new Set());
  const tasksRef = useRef(new Map());

  // Keep the page behind the reader from scrolling.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [pdfjs, data] = await Promise.all([loadPdfjs(), bytesFor({ bytes, url })]);
        if (!alive) return;
        const pdf = await pdfjs.getDocument({ data }).promise;
        if (!alive) {
          pdf.destroy();
          return;
        }
        pdfRef.current = pdf;
        const first = await pdf.getPage(1);
        const v = first.getViewport({ scale: 1 });
        if (!alive) return;
        setRatio({ w: v.width, h: v.height });
        setCount(pdf.numPages);
        setPhase('ready');
      } catch (e) {
        console.error('PDF reader failed:', e);
        if (alive) setPhase('error');
      }
    })();
    return () => {
      alive = false;
      tasksRef.current.forEach((task) => {
        try {
          task.cancel();
        } catch {
          /* done */
        }
      });
      tasksRef.current.clear();
      pdfRef.current?.destroy?.();
      pdfRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bytes, url]);

  const renderPage = async (n) => {
    const pdf = pdfRef.current;
    const holder = holdersRef.current[n - 1];
    if (!pdf || !holder || renderedRef.current.has(n)) return;
    renderedRef.current.add(n);
    try {
      const page = await pdf.getPage(n);
      const canvas = holder.querySelector('canvas');
      if (!canvas || !renderedRef.current.has(n)) return;
      const unscaled = page.getViewport({ scale: 1 });
      holder.style.aspectRatio = `${unscaled.width} / ${unscaled.height}`;
      const width = holder.clientWidth || window.innerWidth;
      const scale = (width / unscaled.width) * Math.min(window.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale });
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const task = page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport });
      tasksRef.current.set(n, task);
      await task.promise;
      tasksRef.current.delete(n);
    } catch (e) {
      if (e?.name !== 'RenderingCancelledException') console.warn('Page render failed:', e);
      renderedRef.current.delete(n);
    }
  };

  const clearPage = (n) => {
    if (!renderedRef.current.has(n)) return;
    renderedRef.current.delete(n);
    const task = tasksRef.current.get(n);
    if (task) {
      try {
        task.cancel();
      } catch {
        /* done */
      }
      tasksRef.current.delete(n);
    }
    const canvas = holdersRef.current[n - 1]?.querySelector('canvas');
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  };

  // Draw pages as they approach the screen; release them as they leave.
  useEffect(() => {
    if (phase !== 'ready' || !scrollRef.current) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const n = Number(entry.target.dataset.page);
          if (entry.isIntersecting) renderPage(n);
          else clearPage(n);
        });
      },
      { root: scrollRef.current, rootMargin: '800px 0px' },
    );
    holdersRef.current.forEach((h) => {
      if (h) observer.observe(h);
    });
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, count]);

  useEffect(() => {
    if (phase === 'ready' && restoredRef.current) {
      try { localStorage.setItem(progressKey, String(current)); } catch { /* survivable */ }
    }
  }, [current, phase, progressKey]);
  // Reopen where reading stopped.
  useEffect(() => {
    if (phase !== 'ready' || restoredRef.current) return;
    restoredRef.current = true;
    let saved = 1;
    try { saved = Number(localStorage.getItem(progressKey)) || 1; } catch { /* fresh start */ }
    if (saved > 1 && saved <= count) {
      requestAnimationFrame(() => {
        holdersRef.current[saved - 1]?.scrollIntoView({ block: 'start' });
        setCurrent(saved);
      });
    }
  }, [phase, count, progressKey]);

  const pickTheme = (id) => { setThemeId(id); try { localStorage.setItem('pdf-paper-theme', id); } catch { /* survivable */ } };
  const pickBrightness = (v) => { setBrightness(v); try { localStorage.setItem('pdf-paper-brightness', String(v)); } catch { /* survivable */ } };
  const toggleBookmark = () => {
    setBookmarks((cur) => {
      const next = cur.includes(current) ? cur.filter((n) => n !== current) : [...cur, current].sort((a, b) => a - b);
      try { localStorage.setItem(bookmarkKey, JSON.stringify(next)); } catch { /* survivable */ }
      return next;
    });
  };
  const goToPage = (n) => { holdersRef.current[n - 1]?.scrollIntoView({ block: 'start' }); setCurrent(n); };
  // Listen instead of reading: the current page's text, read aloud.
  const listen = async () => {
    if (speaking) { window.speechSynthesis?.cancel(); setSpeaking(false); return; }
    const pdf = pdfRef.current;
    if (!pdf || !window.speechSynthesis) return;
    try {
      const page = await pdf.getPage(current);
      const tc = await page.getTextContent();
      const text = tc.items.map((i) => i.str).join(' ').trim();
      if (!text) return;
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = rate;
      utter.onend = () => setSpeaking(false);
      utter.onerror = () => setSpeaking(false);
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utter);
      setSpeaking(true);
    } catch { setSpeaking(false); }
  };
  useEffect(() => () => window.speechSynthesis?.cancel(), []);
  const changeZoom = (d) => {
    setZoom((z) => Math.min(2.5, Math.max(0.6, +(z + d).toFixed(2))));
    renderedRef.current.clear();
    holdersRef.current.forEach((h) => { const c = h?.querySelector('canvas'); if (c) { c.width = 0; c.height = 0; } });
  };
  const onScroll = () => {
    const box = scrollRef.current;
    if (!box) return;
    const probe = box.scrollTop + box.clientHeight * 0.4;
    let page = 1;
    holdersRef.current.forEach((h, i) => {
      if (h && h.offsetTop <= probe) page = i + 1;
    });
    setCurrent((prev) => (prev === page ? prev : page));
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-200" role="dialog" aria-label={title}>
      <div className="flex items-center gap-2 bg-white px-3 py-2 shadow-sm">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="rounded-full p-1.5 text-slate-600 hover:bg-slate-100"
        >
          <X size={20} />
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-slate-800">{title}</p>
          {phase === 'ready' && (
            <p className="text-xs text-slate-500">
              Page {current} of {count}
            </p>
          )}
        </div>
        <button type="button" onClick={() => setShowPaper(!showPaper)} aria-label="Paper mode" title="Paper mode" className="rounded-full px-2 py-1.5 text-sm hover:bg-slate-100">📄</button>
        <button type="button" onClick={listen} aria-label="Listen to this page" title="Listen to this page" className={`rounded-full p-1.5 hover:bg-slate-100 ${speaking ? 'text-red-600' : 'text-slate-600'}`}><Volume2 size={18} /></button>
        <button type="button" onClick={toggleBookmark} aria-label="Bookmark this page" title="Bookmark this page" className={`rounded-full p-1.5 hover:bg-slate-100 ${bookmarks.includes(current) ? 'text-amber-500' : 'text-slate-600'}`}><Bookmark size={18} fill={bookmarks.includes(current) ? 'currentColor' : 'none'} /></button>
        <button type="button" onClick={() => changeZoom(-0.25)} aria-label="Zoom out" className="rounded-full p-1.5 text-slate-600 hover:bg-slate-100"><ZoomOut size={18} /></button>
        <button type="button" onClick={() => changeZoom(0.25)} aria-label="Zoom in" className="rounded-full p-1.5 text-slate-600 hover:bg-slate-100"><ZoomIn size={18} /></button>
        {url && (
          <button
            type="button"
            onClick={() => window.open(url, '_blank')}
            aria-label="Open in browser"
            title="Open in browser"
            className="rounded-full p-1.5 text-slate-600 hover:bg-slate-100"
          >
            <ExternalLink size={18} />
          </button>
        )}
      </div>

      {showPaper && (
        <div className="space-y-2 bg-white px-3 py-2 shadow-sm">
          <div className="flex flex-wrap gap-1.5">
            {PAPER_THEMES.map((t) => (
              <button key={t.id} type="button" onClick={() => pickTheme(t.id)} aria-pressed={themeId === t.id}
                className={`rounded-full border px-3 py-1 text-xs font-semibold ${themeId === t.id ? 'border-sky-600 text-sky-700' : 'border-slate-300 text-slate-600'}`}
                style={{ background: t.bg }}>
                {t.label}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600">
            Brightness
            <input type="range" min="0.6" max="1.2" step="0.05" value={brightness}
              onChange={(e) => pickBrightness(Number(e.target.value))} className="flex-1" />
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-600">
            Listening speed
            <input type="range" min="0.6" max="1.8" step="0.1" value={rate}
              onChange={(e) => setRate(Number(e.target.value))} className="flex-1" />
            {rate.toFixed(1)}×
          </label>
          {bookmarks.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
              <Bookmark size={13} className="text-amber-500" />
              {bookmarks.map((n) => (
                <button key={n} type="button" onClick={() => goToPage(n)} className="rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-700">
                  p. {n}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <div ref={scrollRef} onScroll={onScroll} className="relative flex-1 overflow-y-auto" style={{ background: theme.bg }}>
        {phase === 'loading' && (
          <div className="grid place-items-center gap-3 py-24 text-slate-600">
            <Loader2 className="animate-spin" size={28} />
            <p className="text-sm">Opening the book…</p>
          </div>
        )}
        {phase === 'error' && (
          <div className="mx-auto max-w-md space-y-4 p-6 text-center">
            <p className="text-sm leading-relaxed text-slate-700">
              This book could not be opened in the app.
              {url ? ' You can still open it in the browser.' : ''}
            </p>
            <div className="flex justify-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700"
              >
                Close
              </button>
              {url && (
                <button
                  type="button"
                  onClick={() => window.open(url, '_blank')}
                  className="rounded-full bg-sky-600 px-4 py-2 text-sm font-medium text-white"
                >
                  Open in browser
                </button>
              )}
            </div>
          </div>
        )}
        {phase === 'ready' && (
          <div className="mx-auto space-y-3 p-3" style={{ maxWidth: `${48 * zoom}rem` }}>
            {Array.from({ length: count }, (_, i) => (
              <div
                key={i}
                data-page={i + 1}
                ref={(el) => {
                  holdersRef.current[i] = el;
                }}
                className="bg-white shadow"
                style={ratio ? { aspectRatio: `${ratio.w} / ${ratio.h}` } : undefined}
              >
                <canvas className="block h-full w-full" style={{ filter: pageFilter }} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
