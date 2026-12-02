import { useEffect } from 'react';
import { fold } from './searchText';

export const HIGHLIGHT_CSS = '::highlight(pg-search){background:#fde047;color:inherit}.pg-hit{outline:3px solid #facc15;outline-offset:2px;border-radius:4px;transition:outline-color .4s}';

// Marks the searched words on the page without touching React's DOM: the CSS
// Custom Highlight API where the browser has it, and the first match scrolled
// into view with an outline either way.
export function useHighlight(containerRef, term, deps) {
    useEffect(() => {
        const root = containerRef.current;
        const words = fold(term).split(' ').filter((w) => w.length > 1);
        const hl = typeof CSS !== 'undefined' && CSS.highlights && typeof Highlight !== 'undefined';
        if (hl) CSS.highlights.delete('pg-search');
        if (!root || !words.length) return undefined;
        const timer = setTimeout(() => {
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
            const ranges = [];
            let first = null;
            for (let n = walker.nextNode(); n && ranges.length < 200; n = walker.nextNode()) {
                const text = n.nodeValue.toLowerCase();
                words.forEach((w) => {
                    let i = text.indexOf(w);
                    while (i !== -1 && ranges.length < 200) {
                        const r = document.createRange();
                        r.setStart(n, i); r.setEnd(n, i + w.length);
                        ranges.push(r);
                        if (!first) first = n.parentElement;
                        i = text.indexOf(w, i + w.length);
                    }
                });
            }
            if (hl && ranges.length) CSS.highlights.set('pg-search', new Highlight(...ranges));
            if (first) {
                first.scrollIntoView({ behavior: 'smooth', block: 'center' });
                first.classList.add('pg-hit');
                setTimeout(() => first.classList.remove('pg-hit'), 2500);
            }
        }, 120);
        return () => { clearTimeout(timer); if (hl) CSS.highlights.delete('pg-search'); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [term, ...deps]);
}

