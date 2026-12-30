/**
 * `?support=preview` shows the support panel and bar straight away, with sample
 * numbers, so they can be looked at before the Worker is set up or without
 * exporting twice. Open `/app?support=preview` for the panel, or
 * `/about?support=preview` for the bar on the About page.
 *
 * It only changes what this one page view shows: nothing is stored, nothing is
 * sent to analytics, and the real export count is left alone.
 */
export function isSupportPreview(): boolean {
  try {
    return new URLSearchParams(window.location.search).get('support') === 'preview';
  } catch {
    return false;
  }
}
