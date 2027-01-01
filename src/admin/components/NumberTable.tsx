import React, { useState } from 'react';
import { Button } from '@/components/ui/primitives';

/** What the pages of numbers are made of: a table that opens, and a number with its name. */
export const count = (n: number | null | undefined) => Number(n ?? 0).toLocaleString('en-US');
/** "3.2%"; a dash where there is nothing to compare with. */
export const share = (part: number, of: number) => (of > 0 ? `${(part / of * 100).toFixed(part / of < 0.1 ? 1 : 0)}%` : '–');

export interface Column<T> { name: string; of: (row: T) => React.ReactNode; wide?: boolean; raw?: boolean }
/** The first twenty, then all of them. */
export function Table<T>({ rows, columns, nothing, slim = false }: { rows: T[]; columns: Column<T>[]; nothing: string; /** Few columns: it fits a phone as it is. */ slim?: boolean }) {
    const [all, setAll] = useState(false);
    if (rows.length === 0) return <p className="mt-4 text-[15px] text-gray-600">{nothing}</p>;
    return (
        <>
            <div className="mt-3 overflow-x-auto">
                <table className={`w-full text-left text-sm ${slim ? '' : 'min-w-[540px]'}`}>
                    <thead><tr className="border-b border-gray-200 text-[13px] text-gray-600">{columns.map(c => <th key={c.name} scope="col" className={`px-2 py-2 font-semibold first:pl-0 last:pr-0 ${c.wide ? '' : 'whitespace-nowrap text-right'}`}>{c.name}</th>)}</tr></thead>
                    <tbody>{rows.slice(0, all ? undefined : 20).map((r, i) => <tr key={i} className="border-b border-gray-100 last:border-0">{columns.map(c => <td key={c.name} data-no-translate={c.raw || undefined} className={`px-2 py-2.5 first:pl-0 last:pr-0 ${c.wide ? 'max-w-[320px] break-words font-semibold' : 'whitespace-nowrap text-right'}`}>{c.of(r)}</td>)}</tr>)}</tbody>
                </table>
            </div>
            {rows.length > 20 && !all && <Button size="sm" variant="secondary" className="mt-3" onClick={() => setAll(true)}>{`看全部 ${rows.length} 条`}</Button>}
        </>
    );
}

export const Tile: React.FC<{ name: string; value: string; hint?: string }> = ({ name, value, hint }) => (
    <div className="rounded-2xl bg-gray-50 p-3.5">
        <p className="text-[13px] font-medium text-gray-600">{name}</p>
        <p data-no-translate className="mt-0.5 text-2xl font-bold tracking-[-0.01em]">{value}</p>
        {hint && <p className="mt-0.5 text-[13px] text-gray-500">{hint}</p>}
    </div>
);
