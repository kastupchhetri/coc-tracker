// Minimal hash router (#/dashboard). Hash routing works on any static host
// and inside an Android WebView/TWA without server rewrites.

export function createRouter({ routes, onRoute }) {
  const fallback = routes[0];

  function resolve() {
    const path = location.hash.replace(/^#/, '') || fallback.path;
    return routes.find((r) => r.path === path) ?? fallback;
  }

  function handle() { onRoute(resolve()); }

  window.addEventListener('hashchange', handle);
  handle();

  return { resolve, navigate(path) { location.hash = path; } };
}
