// Tiny API client for the FastAPI backend (same origin via Vite proxy in dev).

async function jsonOrThrow(res) {
  if (!res.ok) {
    let detail = `HTTP ${res.status}`
    try {
      const body = await res.json()
      if (body && body.detail) detail = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail)
    } catch {
      /* ignore */
    }
    throw new Error(detail)
  }
  return res.json()
}

export const api = {
  listTrainings: () => fetch('/api/trainings').then(jsonOrThrow),

  getTraining: (id) => fetch(`/api/trainings/${id}`).then(jsonOrThrow),

  createTraining: (name) =>
    fetch('/api/trainings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    }).then(jsonOrThrow),

  saveTraining: (id, data) =>
    fetch(`/api/trainings/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(jsonOrThrow),

  deleteTraining: (id) => fetch(`/api/trainings/${id}`, { method: 'DELETE' }).then(jsonOrThrow),

  listMedia: () => fetch('/api/media').then(jsonOrThrow),

  uploadMedia: (file) => {
    const form = new FormData()
    form.append('file', file)
    return fetch('/api/media', { method: 'POST', body: form }).then(jsonOrThrow)
  },

  deleteMedia: (id) => fetch(`/api/media/${id}`, { method: 'DELETE' }).then(jsonOrThrow),

  mediaUrl: (id) => `/api/media/${id}/file`,
}