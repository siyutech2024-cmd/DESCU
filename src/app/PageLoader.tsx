import React from 'react';

/** While a page's code loads: quiet blocks where its heading and content will be. */
export const PageLoader: React.FC = () => (
    <div className="mx-auto w-full max-w-6xl animate-pulse px-4 pt-6 md:px-6 md:pt-12" role="status" aria-busy="true">
        <div className="h-9 w-3/4 max-w-lg rounded-full bg-gray-100" />
        <div className="mt-3 h-9 w-1/2 max-w-xs rounded-full bg-gray-100" />
        <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-5">
            {[0, 1, 2, 3].map(i => <div key={i} className={`aspect-square rounded-[20px] bg-gray-100 ${i > 1 ? 'hidden md:block' : ''}`} />)}
        </div>
    </div>
);
