import {it, expect} from 'vitest';
import {activityOrigin} from '../src/activity-origin';

function allowed(host: string, origin: string, extra: Record<string,string> = {}) {
  return activityOrigin(new Request('http://localhost:3210/api/activities/sync', {
    method: 'POST', headers: {host, origin, ...extra}
  }));
}

it('matches the browser host when Next uses an internal listener', () => {
  expect(allowed('127.0.0.1:3210','http://127.0.0.1:3210')).toBe(true);
  expect(allowed('bibliarch.com','https://bibliarch.com')).toBe(true);
  expect(allowed('internal','https://bibliarch.com',{'x-forwarded-host':'bibliarch.com'})).toBe(true);
});
it('requires an exact web origin and rejects mismatched fetch metadata', () => {
  for (const origin of ['', 'null', 'http://bibliarch.com','https://bibliarch.com.example','https://bibliarch.com:8443']) {
    expect(allowed('bibliarch.com',origin)).toBe(false);
  }
  expect(allowed('127.0.0.1:3210','http://127.0.0.1:3000')).toBe(false);
  expect(allowed('bibliarch.com','https://other.example',{'x-forwarded-host':'other.example'})).toBe(false);
  expect(allowed('bibliarch.com','https://bibliarch.com',{'sec-fetch-site':'cross-site'})).toBe(false);
});
