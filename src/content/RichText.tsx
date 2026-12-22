import React from 'react';
import { Link } from 'react-router-dom';

/** "**Bold**" and "[words](/page)" inside the texts of this folder. */
export const RichText: React.FC<{ children: string }> = ({ children }) => (
    <>
        {children.split(/(\*\*.+?\*\*|\[.+?\]\(\/.+?\))/g).map((part, i) => {
            if (part.startsWith('**')) return <strong key={i} className="font-semibold text-gray-900">{part.slice(2, -2)}</strong>;
            const link = /^\[(.+)\]\((.+)\)$/.exec(part);
            return link ? <Link key={i} to={link[2]} className="font-semibold text-brand-700 underline underline-offset-2">{link[1]}</Link> : part;
        })}
    </>
);
