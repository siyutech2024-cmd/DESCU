import React, { useRef, useState } from 'react';

export interface SwipeAction { label: string; onClick: () => void; danger?: boolean }
const EACH = 80;

/** A row that slides aside under the finger and shows what can be done with it. The same actions are in "Elegir" for everybody else. */
export const SwipeRow: React.FC<{ open: boolean; onOpen: (open: boolean) => void; actions: SwipeAction[]; disabled?: boolean; className?: string; children: React.ReactNode }> = ({ open, onOpen, actions, disabled = false, className = '', children }) => {
    const width = actions.length * EACH;
    const from = useRef<{ x: number; y: number; at: number; way: 'x' | 'y' | null } | null>(null);
    const [drag, setDrag] = useState<number | null>(null);
    const at = drag ?? (open && !disabled ? -width : 0);

    const start = (e: React.TouchEvent) => {
        if (disabled || e.touches.length !== 1) return;
        from.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, at: open ? -width : 0, way: null };
    };
    const move = (e: React.TouchEvent) => {
        const f = from.current;
        if (!f || f.way === 'y') return;
        const dx = e.touches[0].clientX - f.x, dy = e.touches[0].clientY - f.y;
        if (!f.way) {
            if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
            f.way = Math.abs(dx) > Math.abs(dy) * 1.3 ? 'x' : 'y';
            if (f.way === 'y') return;
        }
        setDrag(Math.max(-width - 20, Math.min(0, f.at + dx)));
    };
    const end = () => {
        const f = from.current;
        from.current = null;
        if (drag === null) return;
        // A third of the way opens it, a third back closes it.
        onOpen(f?.at ? drag < -width * 0.67 : drag < -width * 0.33);
        setDrag(null);
    };

    return (
        // `clip` where it exists: a hidden overflow can still be scrolled sideways by whatever gets the focus in it.
        <div className={`relative overflow-hidden ${className}`} style={{ overflow: 'clip' }}>
            {at !== 0 && (
                <div className="absolute inset-y-0 right-0 flex">
                    {actions.map(a => (
                        <button key={a.label} type="button" onClick={() => { onOpen(false); a.onClick(); }} style={{ width: EACH }} className={`text-[15px] font-bold focus:outline-none focus-visible:underline ${a.danger ? 'bg-red-700 text-white' : 'bg-gray-200 text-gray-900'}`}>{a.label}</button>
                    ))}
                </div>
            )}
            <div
                onTouchStart={start}
                onTouchMove={move}
                onTouchEnd={end}
                onTouchCancel={end}
                // A tap on an open row closes it and does nothing else.
                onClickCapture={e => { if (open && !disabled) { e.preventDefault(); e.stopPropagation(); onOpen(false); } }}
                style={{ transform: at ? `translateX(${at}px)` : undefined, touchAction: 'pan-y' }}
                className={`relative bg-white ${drag === null ? 'transition-transform duration-200 motion-reduce:transition-none' : ''}`}
            >
                {children}
            </div>
        </div>
    );
};
