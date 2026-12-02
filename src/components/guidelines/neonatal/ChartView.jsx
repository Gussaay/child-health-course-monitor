// A chart or flowchart of the neonatal guideline, drawn from its data (typed
// from the PDF), never a picture of the page: searchable and readable on a
// phone.
//   tiers   coloured level boxes beside numbered lists ("Standard
//           Interventions According to Level of Care"); on a phone each level
//           sits above its list
import React from 'react';

const TIER = {
    red: 'bg-red-600', orange: 'bg-orange-600', green: 'bg-green-700', blue: 'bg-blue-600', yellow: 'bg-yellow-600',
};
const TIER_EDGE = {
    red: 'border-s-red-600', orange: 'border-s-orange-600', green: 'border-s-green-700', blue: 'border-s-blue-600', yellow: 'border-s-yellow-600',
};

function Tiers({ chart }) {
    return (
        <figure className="rounded-xl border border-slate-200 bg-white p-2 sm:p-3 space-y-2 font-sans" data-testid="ng-chart" data-chart={chart.id}>
            <div className="rounded-md bg-[#13294b] px-3 py-2.5 text-center text-lg sm:text-xl font-bold text-white border-b-4 border-yellow-500">{chart.title}</div>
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
        </figure>
    );
}

export function ChartView({ chart }) {
    if (!chart) return null;
    if (chart.kind === 'tiers') return <Tiers chart={chart} />;
    return null;
}
