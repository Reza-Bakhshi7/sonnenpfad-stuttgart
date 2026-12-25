const leave = () => location.assign('/admin/login');

async function request(path, options) {
  const response = await fetch(`/api/admin/${path}`, options);
  if (response.status === 401) {
    leave();
    return new Promise(() => {}); // The page is about to close.
  }
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
}

export const get = (path) => request(path);
export const post = (path, body = {}) =>
  request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

export const logOut = () =>
  post('logout')
    .catch(() => {})
    .finally(leave);
