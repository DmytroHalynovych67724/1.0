// Browsers and password managers can fill the DOM without updating React state.
export function authSubmission(data, fallback = {}) {
  const result = {};
  for (const key of ['username','password','confirm','displayName','email']) {
    const value = data.get(key);
    result[key] = typeof value === 'string' ? value : fallback[key] || '';
  }
  result.username = result.username.trim();
  result.email = result.email.trim();
  return result;
}
