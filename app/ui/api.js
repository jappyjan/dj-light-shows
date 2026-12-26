// Asks the part of the app that may read and write files. What goes wrong there comes back as an error with a `code`.
const { on, pathOf, ...calls } = window.bridge;
export const api = Object.fromEntries(Object.entries(calls).map(([name, go]) => [name, async (...args) => {
  const { ok, value, message, code } = await go(...args);
  if (!ok) throw Object.assign(new Error(message), { code });
  return value;
}]));
export { on, pathOf };
