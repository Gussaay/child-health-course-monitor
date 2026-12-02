// One printed block of the neonatal guideline, laid out like the book:
// navy section title, blue numbered sub-headings, bold headings, bullets
// (•, o, ▪ and numbers as printed), the blue call-out box, and charts.
import React from 'react';
import { boldParts } from './neonatalModel';
import { ChartView } from './ChartView';

export function Rich({ text }) {
    return boldParts(text).map((p, i) => (p.bold ? <strong key={i}>{p.text}</strong> : <React.Fragment key={i}>{p.text}</React.Fragment>));
}

const LIST_STYLE = { disc: 'list-disc', circle: 'list-[circle]', square: 'list-[square]', dash: 'list-disc', arrow: 'list-disc', check: 'list-disc' };

function List({ items = [], depth = 0 }) {
    const style = items[0]?.style || 'disc';
    if (style === 'num') {
        return (
            <ol className="space-y-1 ps-1">
                {items.map((it, i) => (
                    <li key={i} className="flex gap-2">
                        <span className="shrink-0 min-w-[1.6rem] text-end">{it.num || `${i + 1}.`}</span>
                        <span className="min-w-0"><Rich text={it.text} />{it.items?.length ? <List items={it.items} depth={depth + 1} /> : null}</span>
                    </li>
                ))}
            </ol>
        );
    }
    return (
        <ul className={`${LIST_STYLE[style] || 'list-disc'} space-y-1 ps-6 ${depth ? 'mt-1' : ''}`}>
            {items.map((it, i) => (
                <li key={i} className="ps-1">
                    <Rich text={it.text} />
                    {it.items?.length ? <List items={it.items} depth={depth + 1} /> : null}
                </li>
            ))}
        </ul>
    );
}

export function BlockView({ block: b, charts = [] }) {
    const id = `ng-${b.id}`;
    switch (b.type) {
        case 'h2':
            return <h2 id={id} className="font-sans text-xl sm:text-2xl font-bold text-[#1f497d] pt-1 pb-2"><Rich text={b.text} /></h2>;
        case 'h3':
            return <h3 id={id} className="font-bold text-[#4f81bd] pt-3"><Rich text={b.text} /></h3>;
        case 'h4':
            return <h4 id={id} className="font-bold pt-2"><Rich text={b.text} /></h4>;
        case 'p':
            return <p id={id} className="py-1"><Rich text={b.text} /></p>;
        case 'callout':
            return (
                <p id={id} className="my-3 mx-auto max-w-xl rounded-xl bg-gradient-to-b from-[#6c9bd6] to-[#4f81bd] px-4 py-2.5 text-center font-bold text-white shadow-md" data-testid="ng-callout">
                    <Rich text={b.text} />
                </p>
            );
        case 'ul':
            return <div id={id} className="py-1"><List items={b.items} /></div>;
        case 'chart': {
            const chart = charts.find((c) => c.id === b.chart);
            return <div id={id} className="py-3 font-sans">{chart ? <ChartView chart={chart} /> : null}</div>;
        }
        default:
            return null;
    }
}
