/* Same-origin fetch wrapper. Every REST call uses it. */
async function request(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!response.ok) {
    let detail = response.statusText;
    try {
      detail = (await response.json()).detail || detail;
    } catch { /* not json */ }
    throw new Error(detail);
  }
  if (response.status === 204) return null;
  return response.json();
}

export const api = {
  fills: () => request("/api/fills"),
  vehicles: () => request("/api/vehicles"),
  me: () => request("/api/me"),
  login: (pin) => request("/api/auth/owner-login", { method: "POST", body: JSON.stringify({ pin }) }),
  logout: () => request("/api/auth/logout", { method: "POST" }),
  createFill: (payload) => request("/api/fills", { method: "POST", body: JSON.stringify(payload) }),
  updateFill: (id, payload) => request(`/api/fills/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
  deleteFill: (id) => request(`/api/fills/${id}`, { method: "DELETE" }),
};
