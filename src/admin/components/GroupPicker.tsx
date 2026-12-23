import React from 'react';
import { ChevronDown } from 'lucide-react';
import { ChoiceChip, inputClass } from '@/components/ui/primitives';
import { Sheet } from '@/components/ui/Sheet';
import { ALL_CATEGORIES, categoryById, groupById } from '../../../api/_lib/domain/wholesaleGroups';
import { getAdminLang } from '../i18n';

/** "礼品包装 › 礼品袋" */
export const groupName = (id: string | null | undefined): string => {
    const group = groupById(id), lang = getAdminLang();
    if (!group) return '';
    const category = categoryById(group.category)!;
    return group.name[lang] === category.name[lang] ? category.name[lang] : `${category.name[lang]} › ${group.name[lang]}`;
};

/** Every group on one page, under its category: one tap and done. */
export const GroupSheet: React.FC<{ open: boolean; title: string; value: string; onPick: (id: string) => void; onClose: () => void }> = ({ open, title, value, onPick, onClose }) => {
    const lang = getAdminLang();
    return (
        <Sheet open={open} onClose={onClose} variant="bottom" size="lg" layer="modal-top" title={title} closeLabel="关闭">
            <div data-no-translate className="space-y-6 pb-6">
                {ALL_CATEGORIES.map(c => (
                    <section key={c.id}>
                        <h3 className="mb-2.5 text-[15px] font-bold">{c.name[lang]}</h3>
                        <div className="flex flex-wrap gap-2">{c.groups.map(g => <ChoiceChip key={g.id} selected={value === g.id} onClick={() => onPick(g.id)}>{g.name[lang]}</ChoiceChip>)}</div>
                    </section>
                ))}
            </div>
        </Sheet>
    );
};

/** The group of a product as a field; without a choice it says what the name gives away. */
export const GroupField: React.FC<{ value: string; read: string | null; onPick: (id: string) => void }> = ({ value, read, onPick }) => {
    const [open, setOpen] = React.useState(false);
    return (
        <>
            <button type="button" onClick={() => setOpen(true)} className={`${inputClass} flex min-h-[50px] items-center justify-between gap-3 text-left`}>
                <span className="min-w-0">{value || read ? <span data-no-translate className="font-semibold">{groupName(value || read)}</span> : <span className="text-gray-500">选分类</span>}{!value && read && <span className="ml-2 text-[13px] text-gray-500">自动识别</span>}</span>
                <ChevronDown size={18} aria-hidden="true" className="flex-shrink-0 text-gray-500" />
            </button>
            <GroupSheet open={open} title="归到哪一类" value={value || read || ''} onPick={id => { onPick(id); setOpen(false); }} onClose={() => setOpen(false)} />
        </>
    );
};
