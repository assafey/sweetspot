// Coffee tags: an optional coloured label saying whose coffee it is.
// Stored in Decaid's skin store under `coffeeTags`: { tags: [{ id, name, color }], owners: { beanId: tagId } }.
export const TAG_COLORS = ['sky', 'rose', 'green', 'gold', 'violet', 'orange'];

export function cleanTags(v) {
  const tags = v && Array.isArray(v.tags) ? v.tags.filter((t) => t && t.id && t.name).map((t) => ({ id: String(t.id), name: String(t.name), color: TAG_COLORS.includes(t.color) ? t.color : TAG_COLORS[0] })) : [];
  const owners = {};
  if (v && v.owners && typeof v.owners === 'object') for (const [b, t] of Object.entries(v.owners)) if (tags.some((x) => x.id === t)) owners[b] = t;
  return { tags, owners };
}

// The tag of a coffee, or null.
export function tagOf(data, beanId) {
  const id = data.owners[beanId];
  return data.tags.find((t) => t.id === id) || null;
}

export const newTagId = () => 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
