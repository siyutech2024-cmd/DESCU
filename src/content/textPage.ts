/**
 * A page that is only text. "**Bold**", "[words](/page)" (https: and mailto: addresses too) and line breaks are the only markup.
 * The build also writes the text into the page itself (scripts/readablePages.ts).
 */
export interface TextPage {
    title: string;
    /** For search results. */
    desc: string;
    lastUpdated: string;
    back: string;
    sections: { title: string; content: string }[];
}
