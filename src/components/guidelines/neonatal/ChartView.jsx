// A chart or flowchart of the neonatal guideline, drawn from its data (typed
// from the PDF), not a picture of the page, so it is searchable and readable
// on a phone. Only a drawing (kind 'figure') is shown as a picture, with its
// printed labels as text.
//   tiers    coloured level boxes beside numbered lists
//   figure   a drawing with its labels
//   sum      boxes added up to a total
//   tree     one box branching into conditions, each leading to a box
//   flow     a flowchart: the main column top to bottom; each printed arrow
//            out of it (YES / NO / Good Response ...) leads to the boxes
//            beside it, on a wide screen to the right, on a phone below
import React from 'react';
import { ArrowDown, ArrowRight, CornerDownRight } from 'lucide-react';
import { Rich, PictureTable } from './BlockView';
import { ZoomImage } from './ZoomImage';

const asset = (path) => `${import.meta.env.BASE_URL || '/'}${path}`;

const TIER = {
    red: 'bg-red-600', orange: 'bg-orange-600', green: 'bg-green-700', blue: 'bg-blue-600', yellow: 'bg-yellow-600',
};
const TIER_EDGE = {
    red: 'border-s-red-600', orange: 'border-s-orange-600', green: 'border-s-green-700', blue: 'border-s-blue-600', yellow: 'border-s-yellow-600',
};

const Frame = ({ chart, children, className = '' }) => (
    <figure className={`rounded-xl border border-slate-200 bg-white p-2 sm:p-3 space-y-2 font-sans ${className}`} data-testid="ng-chart" data-chart={chart.id}>
        {children}
    </figure>
);

const Title = ({ chart }) => (
    <div className="rounded-md bg-[#13294b] px-3 py-2.5 text-center text-white border-b-4 border-yellow-500">
        <div className="text-base sm:text-xl font-bold">{chart.title}</div>
        {chart.subtitle && <div className="text-sm font-semibold">{chart.subtitle}</div>}
    </div>
);

function Tiers({ chart }) {
    return (
        <Frame chart={chart}>
            <Title chart={chart} />
            <div className="hidden sm:grid grid-cols-[minmax(0,2fr)_minmax(0,5fr)] gap-2">
                {(chart.columns || []).map((c) => (
                    <div key={c} className="rounded-md bg-[#13294b] px-3 py-2 text-center text-xs font-bold tracking-wide text-white">{c}</div>
                ))}
            </div>
            {(chart.rows || []).map((r) => (
                <div key={r.heading} className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,5fr)]">
                    <div className={`${TIER[r.color] || 'bg-slate-600'} rounded-md px-3 py-3 text-center text-white flex flex-col items-center justify-center`}>
                        <span className="text-xl sm:text-2xl font-extrabold leading-tight">{(r.level || []).map((l, i) => <span key={i} className="block">{l}</span>)}</span>
                        {r.sub && <span className="mt-1 text-xs sm:text-sm font-semibold italic">{r.sub}</span>}
                    </div>
                    <div className={`rounded-md border border-slate-200 border-s-4 ${TIER_EDGE[r.color] || 'border-s-slate-600'} bg-white px-3 py-2.5 shadow-sm`}>
                        <p className="font-bold text-[#13294b]">{r.heading}</p>
                        <ol className="mt-1.5 space-y-0.5 text-sm text-slate-800">
                            {(r.items || []).map((x, i) => (
                                <li key={i} className="flex gap-2"><span className="shrink-0 w-6 text-end font-semibold">{i + 1}.</span><span className="min-w-0">{x}</span></li>
                            ))}
                        </ol>
                    </div>
                </div>
            ))}
            {chart.source && <figcaption className="border-t border-slate-200 pt-1.5 text-xs italic text-slate-500">{chart.source}</figcaption>}
        </Frame>
    );
}

// A picture of the book, with its words as text (typed from the picture):
// a table printed as a picture is shown as the table, with the picture a tap
// away; any other chart shows the picture and, below it, its text.
export function TypedText({ lines = [] }) {
    return (
        <div className="space-y-0.5 text-sm text-slate-800" data-testid="ng-typed">
            {lines.map((l, i) => {
                if (l.startsWith('# ')) return l.trim() === '#' ? <hr key={i} className="my-1.5 border-slate-200" /> : <p key={i} className="pt-2 font-bold text-[#1f497d]"><Rich text={l.slice(2)} /></p>;
                if (l.startsWith('~ ')) return <p key={i} className="italic text-slate-600"><Rich text={l.slice(2)} /></p>;
                if (l.startsWith('> ')) return <p key={i} className="mt-1 rounded-md border-s-4 border-sky-500 bg-sky-50 px-2 py-1"><Rich text={l.slice(2)} /></p>;
                if (l.startsWith('-- ')) return <p key={i} className="flex gap-1.5 ps-7"><span aria-hidden="true">◦</span><span><Rich text={l.slice(3)} /></span></p>;
                if (l.startsWith('- ')) return <p key={i} className="flex gap-1.5 ps-3"><span aria-hidden="true">•</span><span><Rich text={l.slice(2)} /></span></p>;
                const n = /^(\d+)\. (.*)$/.exec(l);
                if (n) return <p key={i} className="flex gap-1.5 ps-3"><span className="font-semibold">{n[1]}.</span><span><Rich text={n[2]} /></span></p>;
                return <p key={i}><Rich text={l} /></p>;
            })}
        </div>
    );
}

function Figure({ chart }) {
    const [showPicture, setShowPicture] = React.useState(false);
    const img = <ZoomImage src={asset(chart.image)} alt={chart.title || ''} className="mx-auto w-full max-w-3xl" />;
    if (chart.table) {
        return (
            <Frame chart={chart}>
                {chart.group === 'chart' && chart.title && <div className="text-center font-bold text-[#13294b]">{chart.title}</div>}
                {(chart.text || []).filter((l) => l !== `# ${chart.title}`).length > 0 && <TypedText lines={(chart.text || []).filter((l) => !l.startsWith('# ') || l.slice(2) !== chart.title)} />}
                <PictureTable table={chart.table} />
                {chart.table.note && <p className="text-xs text-slate-600"><Rich text={chart.table.note} /></p>}
                {chart.after?.length > 0 && <TypedText lines={chart.after} />}
                <button type="button" onClick={() => setShowPicture((v) => !v)} className="text-xs font-semibold text-sky-700 hover:underline" data-testid="ng-show-picture">
                    {showPicture ? 'Hide the picture as printed' : 'Show the picture as printed'}
                </button>
                {showPicture && img}
            </Frame>
        );
    }
    return (
        <Frame chart={chart}>
            {img}
            {chart.labels?.length ? <figcaption className="text-center text-xs text-slate-500">{chart.labels.join(' · ')}</figcaption> : null}
            {(chart.text || []).length > 0 && (
                <details open={chart.group === 'chart'} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                    <summary className="cursor-pointer text-xs font-semibold text-slate-600">The words of this picture (typed from the page)</summary>
                    <div className="pt-2"><TypedText lines={chart.text} /></div>
                </details>
            )}
        </Frame>
    );
}

function Sum({ chart }) {
    return (
        <Frame chart={chart} className="max-w-sm border-2 border-red-700">
            <div className="text-center text-red-700">
                <div className="text-lg sm:text-xl font-extrabold leading-tight">{chart.title}</div>
                {chart.subtitle && <div className="text-sm font-bold">{chart.subtitle}</div>}
            </div>
            {(chart.parts || []).map((x, i) => (
                <React.Fragment key={x}>
                    {i > 0 && <div className="text-center text-2xl font-black text-red-700 leading-none">+</div>}
                    <div className="rounded-lg border-2 border-red-700 px-3 py-2 text-center text-sm font-extrabold text-red-700">{x}</div>
                </React.Fragment>
            ))}
            <div className="rounded-lg border-2 border-red-700 bg-yellow-300 px-3 py-2 text-center text-lg font-black text-slate-900">{chart.total}</div>
        </Frame>
    );
}

function Lines({ lines = [] }) {
    return (
        <div className="space-y-0.5">
            {lines.map((l, i) => {
                const x = typeof l === 'string' ? { text: l } : l;
                return (
                    <div key={i} className={`${x.bold ? 'font-bold' : ''} ${x.bullet ? (x.level === 2 ? 'ps-8' : 'ps-4') : ''}`}>
                        {x.bullet ? <span className="me-1.5">{x.level === 2 ? '◦' : '•'}</span> : null}{x.text}
                    </div>
                );
            })}
        </div>
    );
}

function Tree({ chart }) {
    return (
        <Frame chart={chart}>
            <div className="text-center text-lg sm:text-2xl font-black tracking-tight text-[#13294b]">{chart.title}</div>
            <div className="mx-auto max-w-md rounded-xl bg-[#2f6aa8] px-4 py-3 text-white text-sm sm:text-base shadow"><Lines lines={chart.root?.lines} /></div>
            <div className="grid gap-3 sm:grid-cols-2">
                {(chart.branches || []).map((b) => (
                    <div key={b.when} className="space-y-1.5">
                        <ArrowDown className="mx-auto text-[#13294b]" size={22} />
                        <div className="rounded-lg bg-red-600 px-3 py-2 text-center text-sm font-bold text-white shadow">{b.when}</div>
                        <ArrowDown className="mx-auto text-[#13294b]" size={22} />
                        <div className="rounded-xl bg-[#2f6aa8] px-4 py-3 text-sm text-white shadow"><Lines lines={b.then} /></div>
                    </div>
                ))}
            </div>
        </Frame>
    );
}

// ---- Flowchart ---------------------------------------------------------------
const SHAPE = {
    box: 'rounded-xl bg-sky-200 border border-sky-500 text-slate-900',
    bar: 'rounded-md bg-sky-100 border border-sky-500 text-slate-900 text-center',
    oval: 'rounded-[2rem] bg-sky-200 border border-sky-500 text-slate-900 text-center',
    decision: 'rounded-full bg-orange-600 border border-orange-700 text-slate-900 text-center',
};

function Node({ node, id }) {
    return (
        <div className={`${SHAPE[node.shape] || SHAPE.box} px-3 py-2 text-sm font-bold leading-snug shadow-sm`} data-node={id}>
            {node.lines.map((l, i) => <div key={i}>{l}</div>)}
        </div>
    );
}

function EdgeLabel({ label }) {
    return label ? <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] font-bold text-white">{label}</span> : null;
}

// The boxes an arrow leads to beside the main column, and the arrows out of them.
function Branch({ chart, edge, shown }) {
    const node = chart.nodes[edge.to];
    const already = shown.has(edge.to);
    if (!already) shown.add(edge.to);
    const onward = already ? [] : (chart.edges || []).filter((e) => e.from === edge.to);
    return (
        <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-slate-700">
                <ArrowRight size={16} className="shrink-0" /><EdgeLabel label={edge.label} />
                {already && <span className="text-sm font-semibold text-sky-800">{node.lines[0]}</span>}
            </div>
            {!already && <Node node={node} id={edge.to} />}
            {onward.length > 0 && (
                <div className="space-y-2 border-s-2 border-dashed border-slate-300 ps-3 ms-2">
                    {onward.map((e) => <Branch key={`${e.from}-${e.to}`} chart={chart} edge={e} shown={shown} />)}
                </div>
            )}
        </div>
    );
}

function Flow({ chart }) {
    const main = chart.main || [];
    const shown = new Set(main);
    const edgesFrom = (id) => (chart.edges || []).filter((e) => e.from === id);
    const br = chart.bracket;
    const inBracket = (id) => br && main.indexOf(id) >= main.indexOf(br.from) && main.indexOf(id) <= main.indexOf(br.to);
    return (
        <Frame chart={chart}>
            <div className="text-center text-[#13294b]">
                <div className="text-base sm:text-xl font-extrabold">{chart.title}</div>
                {chart.subtitle && <div className="text-sm font-bold">{chart.subtitle}</div>}
            </div>
            <ol className="space-y-0">
                {main.map((id, i) => {
                    const down = edgesFrom(id).find((e) => e.to === main[i + 1]);
                    const side = edgesFrom(id).filter((e) => !main.includes(e.to));
                    return (
                        <li key={id} className={`relative ${inBracket(id) ? 'border-s-4 border-slate-700 ps-2 sm:ps-3' : ''}`} data-step={id}>
                            {br && id === br.from && (
                                <span className="absolute -start-1 -top-5 rounded bg-slate-700 px-1.5 text-[11px] font-bold text-white">{br.label}</span>
                            )}
                            <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:items-start">
                                <Node node={chart.nodes[id]} id={id} />
                                {side.length > 0 && (
                                    <div className="space-y-2 ps-4 md:ps-0">
                                        {side.map((e) => <Branch key={`${e.from}-${e.to}`} chart={chart} edge={e} shown={shown} />)}
                                    </div>
                                )}
                            </div>
                            {i < main.length - 1 && (
                                <div className="flex items-center gap-1.5 py-1 ps-6 text-slate-700 md:w-1/2 md:justify-center md:ps-0">
                                    <ArrowDown size={18} className="shrink-0" /><EdgeLabel label={down?.label} />
                                </div>
                            )}
                        </li>
                    );
                })}
            </ol>
            {(chart.aside || []).map((a) => (
                <div key={a.title} className="max-w-xs rounded-2xl border border-amber-400 bg-amber-200 px-4 py-3 text-sm font-bold text-slate-900" data-testid="ng-aside">
                    <div className="mb-1.5">{a.title}</div>
                    <table className="w-full"><tbody>{(a.rows || []).map((r) => <tr key={r[0]}>{r.map((x, j) => <td key={j} className="py-0.5">{x}</td>)}</tr>)}</tbody></table>
                </div>
            ))}
            {(chart.check || []).map((c) => (
                <p key={c} className="flex gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900" data-testid="ng-check">
                    <CornerDownRight size={14} className="mt-0.5 shrink-0" />{c}
                </p>
            ))}
        </Frame>
    );
}

export function ChartView({ chart }) {
    if (!chart) return null;
    switch (chart.kind) {
        case 'tiers': return <Tiers chart={chart} />;
        case 'figure': return <Figure chart={chart} />;
        case 'sum': return <Sum chart={chart} />;
        case 'tree': return <Tree chart={chart} />;
        case 'flow': return <Flow chart={chart} />;
        default: return null;
    }
}
