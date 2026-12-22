#!/usr/bin/env bash
# Read-only: what fills uploads/. No file names are printed (the log is public):
# only type, size, month and whether the same file is stored more than once.
gcloud storage ls -l -r "gs://imnci-courses-monitor.firebasestorage.app/uploads/**" --format=json 2>/dev/null > /tmp/u.json || \
gcloud storage objects list "gs://imnci-courses-monitor.firebasestorage.app/uploads/**" --format=json > /tmp/u.json
jq -r 'length' /tmp/u.json
jq -r '.[] | [(.name // .url), (.size // 0), (.creation_time // .time_created // .timeCreated // ""), (.md5_hash // .md5Hash // ""), (.content_type // .contentType // "")] | @tsv' /tmp/u.json > /tmp/u.tsv
head -c 0 /tmp/u.tsv
python3 - <<'PY'
import collections, re
rows=[l.rstrip('\n').split('\t') for l in open('/tmp/u.tsv')]
tot=sum(int(r[1]) for r in rows)
print(f"files {len(rows)}  total {tot/1e9:.2f} GB")
def kind(n,ct):
    lib = 'library photo' if '/library_' in n else 'other'
    ext = n.rsplit('.',1)[-1].lower() if '.' in n.rsplit('/',1)[-1] else '(none)'
    return lib, ext, ct
by=collections.defaultdict(lambda:[0,0]); byx=collections.defaultdict(lambda:[0,0]); bym=collections.defaultdict(lambda:[0,0]); sizes=collections.Counter()
for n,s,t,m,ct in rows:
    s=int(s); lib,ext,_=kind(n,ct)
    by[lib][0]+=1; by[lib][1]+=s
    byx[ext][0]+=1; byx[ext][1]+=s
    bym[t[:7]][0]+=1; bym[t[:7]][1]+=s
    b = '<1MB' if s<1e6 else '1-10MB' if s<1e7 else '10-50MB' if s<5e7 else '50-200MB' if s<2e8 else '>200MB'
    sizes[b]+=s
for title,d in (('by source',by),('by file type',byx),('by month added',bym)):
    print('==',title)
    for k,(c,s) in sorted(d.items(), key=lambda x:-x[1][1])[:15]: print(f"  {s/1e6:9.0f} MB  {c:5d} files  {k}")
print('== by file size band'); [print(f"  {s/1e6:9.0f} MB  {k}") for k,s in sizes.most_common()]
dup=collections.defaultdict(list)
for n,s,t,m,ct in rows:
    if m: dup[(m,s)].append(int(s))
extra=sum(sum(v[1:]) for v in dup.values() if len(v)>1); extran=sum(len(v)-1 for v in dup.values() if len(v)>1)
print(f"== same file stored more than once: {extran} extra copies, {extra/1e6:.0f} MB")
print('== 15 largest (type, MB, month)')
for n,s,t,m,ct in sorted(rows,key=lambda r:-int(r[1]))[:15]:
    print(f"  {kind(n,ct)[1]:6s} {int(s)/1e6:7.0f} MB  {t[:7]}  {ct}")
PY
