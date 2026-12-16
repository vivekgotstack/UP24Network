const articleIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function articleSharePath(slug: string, id?: string | null) {
  if (!id || !articleIdPattern.test(id)) return `/news/${encodeURIComponent(slug)}`;
  // Encode all 128 bits so links stay unique without a short-link database.
  const bytes = id.replaceAll('-', '').replace(/../g, (pair) => String.fromCharCode(parseInt(pair, 16)));
  const code = btoa(bytes).slice(0, 22).replaceAll('+', '-').replaceAll('/', '_');
  return `/r/${code}`;
}

export function articleIdFromCode(code: string) {
  if (articleIdPattern.test(code)) return code;
  // A 16-byte value has two significant bits in its last base64url character.
  if (!/^[A-Za-z0-9_-]{21}[AQgw]$/.test(code)) return undefined;
  const bytes = atob(code.replaceAll('-', '+').replaceAll('_', '/') + '==');
  const hex = Array.from(bytes, (byte) => byte.charCodeAt(0).toString(16).padStart(2, '0')).join('');
  return hex.replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, '$1-$2-$3-$4-$5');
}

export function whatsAppShareUrl(url: string) {
  return `https://wa.me/?${new URLSearchParams({ text: url })}`;
}
