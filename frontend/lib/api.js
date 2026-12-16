const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export async function api(path, options = {}) {
  const token = typeof window !== "undefined" ? localStorage.getItem("solar_token") : null;
  const headers = { ...(options.headers || {}) };
  if (!(options.body instanceof FormData)) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${API_URL}${path}`, { ...options, headers });
  if (response.status === 401 && typeof window !== "undefined") {
    localStorage.removeItem("solar_token");
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({ detail: "Request failed" }));
    throw new Error(body.detail || "Request failed");
  }
  return response.json();
}

export async function apiBlob(path) {
  const token = typeof window !== "undefined" ? localStorage.getItem("solar_token") : null;
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const response = await fetch(`${API_URL}${path}`, { headers });
  if (response.status === 401 && typeof window !== "undefined") {
    localStorage.removeItem("solar_token");
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({ detail: "Document download failed" }));
    throw new Error(body.detail || "Document download failed");
  }
  return response.blob();
}
