/** @type {import('tailwindcss').Config} */
export default {
    content: [
        "./index.html",
        "./src/**/*.{js,ts,jsx,tsx}",
    ],
    theme: {
        extend: {
            fontFamily: {
                sans: ['"Schibsted Grotesk Variable"', 'ui-sans-serif', 'system-ui', '-apple-system', '"PingFang SC"', '"Noto Sans SC"', '"Microsoft YaHei"', 'sans-serif', '"Apple Color Emoji"', '"Segoe UI Emoji"', '"Noto Color Emoji"'],
                // The wordmark keeps the typeface it has always had, whatever the interface uses.
                logo: ['ui-sans-serif', 'system-ui', 'sans-serif', '"Apple Color Emoji"', '"Segoe UI Emoji"', '"Segoe UI Symbol"', '"Noto Color Emoji"'],
            },
            colors: {
                // Neutrals share the faint violet of the ink, so pink sits on them without clashing.
                gray: {
                    50: '#faf9fb',
                    100: '#f3f1f5',
                    200: '#e7e4ea',
                    300: '#cfcad4',
                    400: '#857f8c',
                    500: '#6b6572',
                    600: '#5a5460',
                    700: '#403b47',
                    800: '#2a2630',
                    900: '#16131a',
                    950: '#0e0c11',
                },
                // What the assistant says and does sits on this tint.
                blush: '#fdeef5',
                // Only for leaving to WhatsApp.
                whatsapp: '#15803d',
                brand: {
                    50: '#fdf2f8',
                    100: '#fce7f3',
                    200: '#fbcfe8',
                    300: '#f9a8d4',
                    400: '#f472b6',
                    500: '#ec4899',
                    600: '#db2777',
                    700: '#be185d',
                    800: '#9d174d',
                    900: '#831843',
                },
                glass: {
                    light: 'rgba(255, 255, 255, 0.7)',
                    dark: 'rgba(15, 23, 42, 0.6)',
                }
            },
            // Layering tokens — use these instead of raw z-* values (see src/components/ui/Sheet.tsx)
            zIndex: {
                raised: '10',    // cards, stickies inside content
                sticky: '20',    // sticky headers/CTAs inside a page
                nav: '30',       // top navbar / bottom nav
                overlay: '40',   // dropdowns, context menus, chat window on mobile
                modal: '50',     // dialogs / bottom sheets
                'modal-top': '60', // a dialog stacked on another (confirm inside a sheet)
                toast: '70',     // toasts, image lightbox
            },
            boxShadow: {
                'glass': '0 8px 32px 0 rgba(31, 38, 135, 0.07)',
                'glass-sm': '0 4px 16px 0 rgba(31, 38, 135, 0.05)',
                'neon': '0 0 10px rgba(236, 72, 153, 0.5), 0 0 20px rgba(236, 72, 153, 0.3)',
            },
            animation: {
                'fade-in': 'fadeIn 0.3s ease-out forwards',
                'fade-in-up': 'fadeInUp 0.5s ease-out forwards',
                'slide-in-right': 'slideInRight 0.3s ease-out forwards',
                'bounce-slow': 'bounce 3s infinite',
                'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
            },
            keyframes: {
                fadeIn: {
                    '0%': { opacity: '0' },
                    '100%': { opacity: '1' },
                },
                fadeInUp: {
                    '0%': { opacity: '0', transform: 'translateY(20px)' },
                    '100%': { opacity: '1', transform: 'translateY(0)' },
                },
                slideInRight: {
                    '0%': { transform: 'translateX(100%)', opacity: '0' },
                    '100%': { transform: 'translateX(0)', opacity: '1' },
                }
            }
        },
    },
    plugins: [],
}
