export type LetterCategory = { id: string; name: string; code: string; active: boolean; parent_id: string | null };
export function childCategories(rows: LetterCategory[], parentId: string) {
  return rows.filter(row => row.active && row.parent_id === parentId);
}
export function categoryPath(parent: string, child: string) {
  return child ? `${parent} / ${child}` : parent;
}