import React from 'react';
import { Link } from 'react-router-dom';

const LINK = 'font-semibold text-brand-700 underline underline-offset-2';

/** "**Bold**", "[words](/page)" and "[words](https://… or mailto:…)" inside the texts of this folder. `onFollow`: when one of the links is taken. */
export const RichText: React.FC<{ children: string; onFollow?: () => void }> = ({ children, onFollow }) => (
    <>
        {children.split(/(\*\*.+?\*\*|\[[^\]]+\]\((?:\/|https:|mailto:)[^)]+\))/g).map((part, i) => {
            if (part.startsWith('**')) return <strong key={i} className="font-semibold text-gray-900">{part.slice(2, -2)}</strong>;
            const link = /^\[(.+)\]\((.+)\)$/.exec(part);
            if (!link) return part;
            return link[2].startsWith('/') ? <Link key={i} to={link[2]} onClick={onFollow} className={LINK}>{link[1]}</Link>
                : <a key={i} href={link[2]} {...(link[2].startsWith('https:') ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className={LINK}>{link[1]}</a>;
        })}
    </>
);
