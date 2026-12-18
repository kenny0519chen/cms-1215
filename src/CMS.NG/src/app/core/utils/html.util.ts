/** Escapes text before it is embedded in an HTML string (e.g. a p-confirmdialog message). */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const LAYOUT_TAG = /<\/?(p|div|br|ul|ol|li|table|thead|tbody|tr|td|th|h[1-6]|hr|dl|dt|dd|blockquote)\b[^>]*>/i;
const AROUND_LAYOUT_TAG = new RegExp(`\\s*(${LAYOUT_TAG.source})\\s*`, 'gi');
const INLINE_TAG = /<\/?(b|strong|i|em|u|s|span|font|a|img|sub|sup|small)\b[^>]*>|&(#\d+|#x[\da-f]+|[a-z]+\d*);/i;

/**
 * Turns a stored text, which may be plain or HTML, into HTML for `[innerHTML]` (Angular sanitizes it there)
 * inside an element with `white-space: pre-wrap`. Text with no known tag is escaped, so "List<T>" stays readable.
 */
export function textToHtml(text: string): string {
  // The tags make the line breaks; white space of the HTML source would only add blank lines.
  if (LAYOUT_TAG.test(text)) return text.replace(AROUND_LAYOUT_TAG, '$1').replace(/\s*\n\s*/g, ' ').trim();
  return INLINE_TAG.test(text) ? text : escapeHtml(text);
}

/** Whether nothing would be shown, e.g. for `<p>&nbsp;</p>`, which HTML editors save for an empty text. */
export function isBlankHtml(html: string): boolean {
  const body = new DOMParser().parseFromString(html, 'text/html').body;
  return !body.textContent?.trim() && !body.querySelector('img');
}
