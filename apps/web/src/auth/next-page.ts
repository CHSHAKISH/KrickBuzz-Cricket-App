/**
 * Where to go after logging in, from `?next=`. Only pages of this app count, so
 * a link cannot use our login page to send fans to another site.
 */
export function nextPage(search: string, origin = window.location.origin): string {
  const next = new URLSearchParams(search).get('next');
  if (next === null) return '/';
  const url = URL.parse(next, origin);
  return url?.origin === origin ? url.pathname + url.search : '/';
}
