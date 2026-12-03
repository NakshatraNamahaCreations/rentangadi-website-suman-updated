import { API_BASE } from './config'

async function attemptLogin(endpoint, phoneNumber, password) {
  const res = await fetch(`${API_BASE}${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phoneNumber, password }),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.message || data.error || 'Login failed')
  return data
}

/**
 * The token is passed in rather than read from storage: this runs inside the
 * login, before the new token has been written, so reading storage would send
 * the previous session's token or none at all. The client list is no longer
 * open to anonymous callers, so sending the right one matters.
 */
async function fetchClientForExecutive(user, token) {
  try {
    const res = await fetch(`${API_BASE}/Client/getAllClients`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    const data = await res.json()
    const clients = data.Client || data.clients || data || []
    if (!Array.isArray(clients)) return user

    // Try matching by clientId on user object first
    const clientId = user.clientId || user.ClientId
    let client = clientId
      ? clients.find((c) => c._id === clientId)
      : null

    // Fallback: find the client whose executives array contains this executive
    if (!client) {
      const execId = user._id || user.id
      const execPhone = user.phoneNumber
      client = clients.find((c) =>
        (c.executives || []).some((e) =>
          e._id === execId || e.phoneNumber === execPhone
        )
      )
    }

    if (client) {
      return {
        ...user,
        companyName: client.name || client.companyName || '',
        clientName: client.name || '',
        clientAddress: client.address || '',
        clientEmail: client.email || '',
        clientPhone: client.phoneNumber || '',
        clientId: client._id,
      }
    }
    console.warn(
      '[auth] no client matched this executive; company name will be missing until it is refreshed'
    )
  } catch (err) {
    /* Swallowed silently until Dec 2026. The executive stayed logged in and
       everything looked fine, but the stored user had no company name - and
       the cart then posted an enquiry with an empty clientName, which reads
       "Unnamed client" on every CRM screen for good. Still non-fatal (the
       login itself succeeded), but it is no longer invisible, and
       `refreshClientForLoggedInUser` below can repair it afterwards. */
    console.warn('[auth] could not fetch the executive\'s client:', err?.message || err)
  }
  return user
}

/**
 * Re-runs the lookup above for the user already in storage and writes the
 * result back. Call this when something needs the company name and finds it
 * missing: the login-time attempt can fail on a slow or dropped connection,
 * and this is the second chance that keeps the name off the enquiry's
 * critical path.
 *
 * Returns the user as it now stands, enriched or not.
 */
export async function refreshClientForLoggedInUser() {
  try {
    const raw = localStorage.getItem('user')
    if (!raw) return null
    const user = JSON.parse(raw)
    if ((user.role || '').toLowerCase() !== 'executive') return user
    if (user.clientName) return user

    const enriched = await fetchClientForExecutive(user, localStorage.getItem('token'))
    if (enriched && enriched.clientName) {
      localStorage.setItem('user', JSON.stringify(enriched))
      window.dispatchEvent(new Event('auth-change'))
    }
    return enriched
  } catch (err) {
    console.warn('[auth] client refresh failed:', err?.message || err)
    return null
  }
}

export async function loginUser(phoneNumber, password) {
  let lastError
  for (const endpoint of ['/user/executiveLogin', '/user/login']) {
    try {
      const data = await attemptLogin(endpoint, phoneNumber, password)
      let user = data.user || data.executive || data.data || {}

      // For executives, fetch the assigned client's details
      const role = (user.role || '').toLowerCase()
      if (role === 'executive') {
        user = await fetchClientForExecutive(user, data.token)
      }

      localStorage.setItem('token', data.token)
      localStorage.setItem('user', JSON.stringify(user))
      window.dispatchEvent(new Event('auth-change'))
      return data
    } catch (err) {
      lastError = err
    }
  }
  throw lastError
}

export const loginExecutive = loginUser
