const requests = new Map();

export function loadSessionContext(endpoint) {
  if (!requests.has(endpoint)) {
    const request = axios.get(endpoint, {
      headers: { 'Cache-Control': 'no-cache' },
    }).catch(error => {
      requests.delete(endpoint);
      throw error;
    });
    requests.set(endpoint, request);
  }

  return requests.get(endpoint);
}
