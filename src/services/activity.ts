import { API_ROOT } from './platform';

let nextReport = 0;

export function reportActivity(event: Event) {
  if (!event.isTrusted || document.visibilityState !== 'visible' || Date.now() < nextReport) return;
  nextReport = Date.now() + 60_000;
  void fetch(`${API_ROOT}/auth/activity`, {
    method: 'POST', credentials: 'include', keepalive: true
  }).catch(() => {});
}
