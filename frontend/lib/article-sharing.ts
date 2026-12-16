export const articleIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function articleSharePath(slug: string, id?: string | null) {
  return id && articleIdPattern.test(id) ? `/r/${id}` : `/news/${encodeURIComponent(slug)}`;
}

export function whatsAppShareUrl(url: string) {
  return `https://wa.me/?${new URLSearchParams({ text: url })}`;
}
