/** Things English counts in no pieces: "I want to buy makeup". */
const UNCOUNTED = /^(?:makeup|jewell?ery|clothing|furniture|luggage|equipment|gear|hardware|software|stationery|footwear|tableware|cookware|kitchenware|lighting|skincare|food|yarn|paper|leather|music|art|baggage|decor)$/i;

/** The small word before a thing: "a CD", "an iPhone 13", "a USB cable"; nothing for "earbuds" or "makeup". */
export const englishArticle = (thing: string): 'a ' | 'an ' | '' => {
    const words = thing.trim().split(/\s+/);
    // "iPhone 13": the number does not decide.
    const noun = [...words].reverse().find(w => /^[a-z][a-z'-]*$/i.test(w));
    if (!noun || /^(?:an?|the|some|any|my)$/i.test(words[0]) || UNCOUNTED.test(noun) || (/s$/.test(noun) && !/(?:ss|us|is)$/.test(noun))) return '';
    // Letters read out by name: an LED lamp, an SSD, an Xbox; but a USB cable, a unicorn.
    const vowel = /^(?:[aeio]|u(?!s[be]|ni|ti|ro))/i.test(words[0]) || /^(?:[FHLMNRSX](?=[A-Z\d])|x-?box)/i.test(words[0]) && (/^x/i.test(words[0]) || /^[A-Z]{2}|^[A-Z]\d/.test(words[0]));
    return vowel ? 'an ' : 'a ';
};
