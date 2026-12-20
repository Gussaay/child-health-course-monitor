// src/components/Dhis2PlacePicker.jsx
//
// Choose all of Sudan, or go down one level at a time: state, then locality,
// then facility. Each level's list comes from DHIS2 when its parent is chosen.

import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Select } from './CommonComponents';

export default function Dhis2PlacePicker({ dhis2, root, path, onChange, onPick, onError, namePrefix = 'dhis2-place' }) {
    const { t } = useTranslation();
    const [children, setChildren] = useState({});
    const parents = useMemo(() => (root ? [root.id, ...path] : []), [root, path]);

    useEffect(() => {
        parents.forEach((id) => {
            if (children[id] !== undefined) return;
            setChildren((prev) => ({ ...prev, [id]: null }));
            dhis2('children', { parent: id })
                .then((r) => setChildren((prev) => ({ ...prev, [id]: r.rows || [] })))
                .catch((e) => { setChildren((prev) => ({ ...prev, [id]: [] })); onError?.(e); });
        });
    }, [parents, children, dhis2, onError]);

    // A remembered place that is no longer under its parent is dropped from there down.
    useEffect(() => {
        const bad = path.findIndex((id, i) => Array.isArray(children[parents[i]]) && !children[parents[i]].some((c) => c.id === id));
        if (bad >= 0) onChange(path.slice(0, bad));
    }, [path, parents, children, onChange]);

    const labels = [t('dhis2_live.state', 'State'), t('dhis2_live.locality', 'Locality'), t('dhis2_live.facility', 'Facility')];
    const nameOf = (depth, id) => (depth === 0 ? root?.name : (children[parents[depth - 1]] || []).find((c) => c.id === id)?.name);

    return parents.map((parentId, depth) => {
        const list = children[parentId];
        if (!list?.length) return null;
        return (
            <Select
                key={parentId}
                label={labels[depth] || t('dhis2_live.unit', 'Unit')}
                name={`${namePrefix}-${depth}`}
                value={path[depth] || ''}
                onChange={(e) => (onPick || onChange)(e.target.value ? [...path.slice(0, depth), e.target.value] : path.slice(0, depth))}
            >
                <option value="">{t('dhis2_live.all_sudan', 'All of {{name}}', { name: nameOf(depth, parentId) || '' })}</option>
                {list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
        );
    });
}
