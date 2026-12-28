/** The numbers under a list: the first, the last and what is around, never more than five places. null: some are left out there. */
export const pagesAround = (page: number, pages: number): (number | null)[] => {
    if (pages <= 5) return Array.from({ length: pages }, (_, i) => i + 1);
    if (page <= 3) return [1, 2, 3, null, pages];
    if (page >= pages - 2) return [1, null, pages - 2, pages - 1, pages];
    return [1, null, page, null, pages];
};
