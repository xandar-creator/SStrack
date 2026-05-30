export async function apiFetch(url, options = {}) {
  const user = localStorage.getItem('user') ? JSON.parse(localStorage.getItem('user')) : null;
  
  const headers = new Headers(options.headers || {});
  if (user) {
    headers.set('x-user-id', user.id.toString());
  }
  headers.set('Content-Type', 'application/json');

  try {
    const response = await fetch(url, {
      ...options,
      headers,
    });

    if (response.status === 401) {
      localStorage.removeItem('user');
      window.location.href = '/login';
    }

    // Wrap response.json() so that it never throws syntax errors on HTML responses
    response.json = async () => {
      try {
        const text = await response.text();
        return JSON.parse(text);
      } catch (err) {
        console.warn(`[apiFetch] Non-JSON payload returned for ${url}:`, err);
        return { error: 'Invalid JSON response', isHtml: true };
      }
    };

    return response;
  } catch (err) {
    console.error(`[apiFetch] Global network error for ${url}:`, err);
    return {
      ok: false,
      status: 500,
      json: async () => ({ error: err.message })
    };
  }
}
