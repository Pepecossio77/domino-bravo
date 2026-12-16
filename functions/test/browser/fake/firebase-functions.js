import { call } from './bridge.js';
export function getFunctions() { return {}; }
export function httpsCallable(f, name) {
  return async function (data) {
    const r = await call('fn', { name: name, data: data });
    if (r && r.__err) { const e = new Error(r.__err); e.code = r.code; throw e; }
    return { data: r };
  };
}
