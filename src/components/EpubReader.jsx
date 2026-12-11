// Minimal EPUB/TXT reader: an EPUB is a zip of XHTML chapters; we
// read it with the browser's own DecompressionStream (no library),
// strip each chapter to paragraphs, and show flowing paper-themed
// text with font size, spacing and bionic reading.
import { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';

async function unzipEntries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries = {};
  let offset = 0;
  while (offset + 30 <= bytes.length) {
    if (view.getUint32(offset, true) !== 0x04034b50) break;
    const method = view.getUint16(offset + 8, true);
    const compSize = view.getUint32(offset + 18, true);
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    const name = new TextDecoder().decode(bytes.slice(offset + 30, offset + 30 + nameLen));
    const start = offset + 30 + nameLen + extraLen;
    const comp = bytes.slice(start, start + compSize);
    entries[name] = { method, comp };
    offset = start + compSize;
  }
  return entries;
}

async function entryText(entry) {
  if (!entry) return '';
  if (entry.method === 0) return new TextDecoder().decode(entry.comp);
  const stream = new Blob([entry.comp]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(stream).text();
}

const stripHtml = (html) => html
  .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
  .replace(/<\/(p|div|h[1-6]|li|br)>/gi, '\n\n')
  .replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/\n{3,}/g, '\n\n').trim();

export async function epubChapters(bytes) {
  const entries = await unzipEntries(bytes);
  const container = await entryText(entries['META-INF/container.xml']);
  const opfPath = container.match(/full-path="([^"]+)"/)?.[1] || 'content.opf';
  const opf = await entryText(entries[opfPath]);
  const base = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
  const manifest = {};
  for (const m of opf.matchAll(/<item[^>]+id="([^"]+)"[^>]+href="([^"]+)"/g)) manifest[m[1]] = m[2];
  for (const m of opf.matchAll(/<item[^>]+href="([^"]+)"[^>]+id="([^"]+)"/g)) manifest[m[2]] = m[1];
  const spine = [...opf.matchAll(/<itemref[^>]+idref="([^"]+)"/g)].map((m) => manifest[m[1]]).filter(Boolean);
  const chapters = [];
  for (const href of spine) {
    const text = stripHtml(await entryText(entries[base + decodeURIComponent(href)]));
    if (text) chapters.push(text);
  }
  return chapters;
}

export default function EpubReader({ title, bytes, onClose }) {
  const [chapters, setChapters] = useState(null);
  const [error, setError] = useState('');
  const [fontSize, setFontSize] = useState(17);
  const [bionic, setBionic] = useState(false);
  const [cream, setCream] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        if (title.toLowerCase().endsWith('.txt')) {
          setChapters([new TextDecoder().decode(bytes)]);
        } else {
          setChapters(await epubChapters(bytes));
        }
      } catch {
        setError('This book could not be opened in the app.');
      }
    })();
  }, [bytes, title]);

  const renderText = (text) => text.split(/\n\n+/).map((para, i) => (
    <p key={i} className="mb-4">
      {bionic
        ? para.split(/(\s+)/).map((w, j) => (w.trim()
          ? <span key={j}><strong>{w.slice(0, Math.max(1, Math.ceil(w.length / 2)))}</strong>{w.slice(Math.max(1, Math.ceil(w.length / 2)))}</span>
          : w))
        : para}
    </p>
  ));

  return (
    <div className="fixed inset-0 z-50 flex flex-col" style={{ background: cream ? '#f0e4c8' : '#000' }} role="dialog" aria-label={title}>
      <div className="flex items-center gap-2 bg-white px-3 py-2 shadow-sm">
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-1.5 text-slate-600 hover:bg-slate-100"><X size={20} /></button>
        <p className="min-w-0 flex-1 truncate text-sm font-bold text-slate-800">{title}</p>
        <button type="button" onClick={() => setBionic(!bionic)} aria-pressed={bionic}
          className={`rounded-full border px-3 py-1 text-xs font-semibold ${bionic ? 'border-sky-600 text-sky-700' : 'border-slate-300 text-slate-600'}`}>Bionic</button>
        <button type="button" onClick={() => setCream(!cream)} className="rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-600">
          {cream ? '🌙 Night' : '📄 Paper'}
        </button>
        <input type="range" min="14" max="24" step="1" value={fontSize} aria-label="Font size"
          onChange={(e) => setFontSize(Number(e.target.value))} className="w-20" />
      </div>
      <div className="flex-1 overflow-y-auto">
        {!chapters && !error && (
          <div className="grid place-items-center gap-3 py-24 text-slate-600">
            <Loader2 className="animate-spin" size={28} /><p className="text-sm">Opening the book…</p>
          </div>
        )}
        {error && <p className="p-6 text-center text-sm text-slate-700">{error}</p>}
        {chapters && (
          <div className="mx-auto max-w-xl p-5" style={{ fontSize, lineHeight: 1.7, color: cream ? '#1e293b' : '#e2e8f0' }}>
            {chapters.map((text, i) => <section key={i}>{renderText(text)}</section>)}
          </div>
        )}
      </div>
    </div>
  );
}
