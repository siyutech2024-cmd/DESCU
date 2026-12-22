/** The brand mark. Its colours, shape and wordmark typeface are fixed: do not restyle with the interface. */
export function DescuLogo({ wordmark = 'always' }: { wordmark?: 'always' | 'responsive' | 'hidden' }) {
    return (
        <>
          <span className="w-9 h-9 md:w-10 md:h-10 bg-brand-600 text-white flex items-center justify-center rounded-xl shadow-md shadow-brand-500/25 group-hover:rotate-6 transition-transform">
            <svg viewBox="0 0 100 100" className="w-5 h-5 md:w-6 md:h-6 fill-none stroke-white" strokeWidth="14" strokeLinecap="round" strokeLinejoin="round">
              <path d="M30 20 H50 C70 20 85 35 85 50 C85 65 70 80 50 80 H30 Z" />
            </svg>
          </span>
          <span className={`${wordmark === "responsive" ? "hidden lg:block" : wordmark === "hidden" ? "hidden" : ""} font-logo text-2xl font-black text-[#111827] tracking-tighter`}>DESCU</span>
        </>
    );
}
