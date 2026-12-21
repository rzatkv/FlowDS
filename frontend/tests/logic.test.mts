import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { validateShellBody, isForbiddenTerminalCommand, isEnglishName } from '../src/app/core/shell-validation.ts';
import { THEME_PRESETS, THEME_PRESET_IDS } from '../src/app/core/theme-presets.ts';

// Shell validation
assert.equal(validateShellBody('interface Port-channel2.1351\ndescription %description%').ok, true);
assert.equal(validateShellBody('interface Port-channel2.1351\nreload').ok, false);
assert.equal(validateShellBody('interface Port-channel2.1351\nshutdown').ok, true);
assert.equal(validateShellBody('interface Port-channel2.1351\nshut').ok, true);
assert.equal(validateShellBody('interface GigabitEthernet0/1\nchannel-group 2 mode active').ok, true);
assert.equal(validateShellBody('interface GigabitEthernet0/1\ndescription key service').ok, true);
assert.equal(validateShellBody('interface GigabitEthernet0/1\nlogging host 1.1.1.1').ok, false);
assert.equal(validateShellBody('interface Port-channel2.1351\nip route 0.0.0.0 0.0.0.0 1.1.1.1').ok, false);
assert.equal(validateShellBody('interface Port-channel2.1351\nip address %ipaddress%').ok, true);
assert.equal(validateShellBody('description only-one-line').tooShort, true);
assert.equal(validateShellBody('interface x\nتوضیحات').ok, false);
assert.equal(isForbiddenTerminalCommand('reload'), true);
assert.equal(isForbiddenTerminalCommand('ip route'), false);
assert.equal(isForbiddenTerminalCommand('reload in 5'), true);
assert.equal(isForbiddenTerminalCommand('configure terminal'), false);
assert.equal(isForbiddenTerminalCommand('show version'), false);
assert.equal(isEnglishName('initial-shell'), true);
assert.equal(isEnglishName('شل'), false);

// Themes: exactly the 40 LMP presets, unique ids, both modes complete
assert.equal(THEME_PRESETS.length, 40);
assert.equal(new Set(THEME_PRESET_IDS).size, 40);
for (const p of THEME_PRESETS) {
  for (const mode of ['light', 'dark'] as const) {
    for (const k of ['accent', 'accent2', 'accentSoft', 'gradient', 'hero'] as const) {
      assert.ok(p[mode][k], `${p.id}.${mode}.${k}`);
    }
  }
}

// i18n parity from source (decorators prevent direct node import):
// every DICT entry has fa + en and fa contains no Latin words.
const i18nSrc = readFileSync(new URL('../src/app/core/i18n.ts', import.meta.url), 'utf8');
const entries = [...i18nSrc.matchAll(/(\w+): \{ fa: '([^']+)', en: '([^']+)' \}/g)];
assert.ok(entries.length >= 40, `DICT entries: ${entries.length}`);
for (const [, key, fa] of entries) {
  assert.ok(!/[A-Za-z]/.test(fa), `fa contains Latin: ${key} = ${fa}`);
}

// Icons: every Lucide icon unique (no duplicate icons)
const iconSrc = readFileSync(new URL('../src/app/shared/icon.ts', import.meta.url), 'utf8');
const icons = [...iconSrc.matchAll(/'[\w-]+': (Lucide\w+),/g)].map((m) => m[1]);
assert.ok(icons.length >= 60, `icons: ${icons.length}`);
assert.equal(new Set(icons).size, icons.length);

// Jalali calendar conversion (2026-12-19 = 28 Azar 1405)
const { toJalaali, toGregorian, jalaliToIso, isoToJalali, occasionsOn,
  gregorianToHijri, hijriToGregorian, jalaliWeekdayIndex, weekdayIndex } =
  await import('../src/app/core/jalali.ts');
assert.deepEqual(toJalaali(2026, 12, 19), { jy: 1405, jm: 9, jd: 28 });
assert.deepEqual(toGregorian(1405, 1, 1), { gy: 2026, gm: 3, gd: 21 });
assert.deepEqual(toGregorian(1357, 11, 22), { gy: 1979, gm: 2, gd: 11 });
assert.equal(jalaliToIso(1405, 9, 30), '2026-12-21');
assert.deepEqual(isoToJalali('2026-12-21'), { jy: 1405, jm: 9, jd: 30 });
// Weekdays (Saturday = 0): 2026-12-19 is Saturday, Yalda 1405 is Monday.
assert.equal(weekdayIndex(2026, 12, 19), 0);
assert.equal(jalaliWeekdayIndex(1405, 9, 30), 2);
// Hijri reference dates (Iran official holidays, 1405).
assert.deepEqual(gregorianToHijri(2026, 3, 20), { hy: 1447, hm: 10, hd: 1 }); // Eid al-Fitr
assert.deepEqual(gregorianToHijri(2026, 5, 27), { hy: 1447, hm: 12, hd: 10 }); // Eid al-Adha
assert.deepEqual(gregorianToHijri(2026, 6, 4), { hy: 1447, hm: 12, hd: 18 }); // Ghadir
assert.deepEqual(gregorianToHijri(2026, 6, 25), { hy: 1448, hm: 1, hd: 10 }); // Ashura
assert.deepEqual(gregorianToHijri(2026, 8, 3), { hy: 1448, hm: 2, hd: 20 }); // Arbaeen
assert.deepEqual(hijriToGregorian(1448, 1, 10), { gy: 2026, gm: 6, gd: 25 });
assert.ok(occasionsOn(1405, 1, 1).some((o) => o.holiday && o.fa === 'عید نوروز'));
assert.ok(occasionsOn(1405, 9, 30).some((o) => o.fa === 'شب یلدا'));
assert.ok(occasionsOn(1405, 4, 4).some((o) => o.fa === 'عاشورای حسینی' && o.holiday));
assert.ok(occasionsOn(1405, 9, 28).some((o) => o.fa === 'میلاد امام محمد تقی'));

// Translation coverage: every source string exists in all six tables
const src1 = JSON.parse(readFileSync(new URL('./translations-source.json', import.meta.url), 'utf8'));
const src2 = JSON.parse(readFileSync(new URL('./translations-source-2.json', import.meta.url), 'utf8'));
const allKeys = [...Object.keys(src1), ...Object.keys(src2)];
for (const lang of ['zh', 'ja', 'ko', 'ar', 'ru', 'fr']) {
  const table = (await import(`../src/app/core/translations/${lang}.ts`))[lang.toUpperCase()];
  const missing = allKeys.filter((k) => !(k in table) || !table[k]);
  assert.equal(missing.length, 0, `${lang} missing ${missing.length}: ${missing.slice(0, 3).join(' | ')}`);
}

// Panel clock is pinned to Asia/Tehran, never the browser zone.
const { PANEL_TIME_ZONE, panelWallTimeToUtcMs, panelEndOfDayIso, panelDateIso,
  todayGregorian, todayJalali } = await import('../src/app/core/jalali.ts');
assert.equal(PANEL_TIME_ZONE, 'Asia/Tehran');
// 18:55 Tehran = 15:25 UTC; end of Tehran day = 20:29:59 UTC.
assert.equal(new Date(panelWallTimeToUtcMs('2026-12-19T18:55:00')).toISOString(),
  '2026-12-19T15:25:00.000Z');
assert.equal(panelEndOfDayIso('2026-12-19'), '2026-12-19T20:29:59.000Z');
// An instant late in the UTC day is already tomorrow in Tehran.
assert.equal(panelDateIso('2026-12-19T21:00:00Z'), '2026-12-20');
assert.equal(panelDateIso('2026-12-19T15:25:00Z'), '2026-12-19');
// "Today" follows Tehran: compare against an independent Intl reading.
const tehranToday = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());
const tg = todayGregorian();
assert.equal(`${tg.gy}-${String(tg.gm).padStart(2, '0')}-${String(tg.gd).padStart(2, '0')}`,
  tehranToday);
assert.deepEqual(todayJalali(), toJalaali(tg.gy, tg.gm, tg.gd));
// i18n.date renders in the panel zone (decorators prevent direct import).
assert.match(i18nSrc, /timeZone: PANEL_TIME_ZONE/);
assert.match(i18nSrc, /panelWallTimeToUtcMs/);

// Web-service docs: 20 endpoint cards incl. the customer-exists check
// and the service-usage method (services.read; charts charts.read)
// (customers.read), the help section mentions it, and the demo answers it
// with a real 400 for a wrong parameter count.
const apisSrc = readFileSync(new URL('../src/app/pages/apis.ts', import.meta.url), 'utf8');
assert.equal([...apisSrc.matchAll(/^\s+id: '[a-z-]+', method:/gm)].length, 20);
assert.match(apisSrc, /id: 'period-service', method: 'PATCH', path: 'services\/SRV-2001\/period\/', permission: 'services\.write'/);
assert.match(apisSrc, /id: 'service-usage', method: 'GET', path: 'services\/SRV-2001\/usage\/', permission: 'services\.read'/);
assert.match(apisSrc, /id: 'charts'[^}]*permission: 'charts\.read'/s);
assert.match(apisSrc, /id: 'customer-exists', method: 'GET', path: 'customers\/exists\/\?customer_code=/);
assert.match(apisSrc, /'customer-exists'[^}]*permission: 'customers\.read'/s);
const helpSrc = readFileSync(new URL('../src/app/pages/help.ts', import.meta.url), 'utf8');
assert.match(helpSrc, /customer-exists method with exactly one of the customer code, email or phone/);
// API role form: services.control (limit/block/unlimit/unblock/end) is
// selectable; legacy traffic.read (no method requires it) is not.
assert.match(apisSrc, /code: 'services\.control'/);
assert.doesNotMatch(apisSrc, /code: 'traffic\.read'/);
assert.match(helpSrc, /متد بررسی وجود مشتری با دقیقاً یکی از شناسه مشتری، ایمیل یا شماره همراه/);
const demoSrc = readFileSync(new URL('../src/app/core/demo.ts', import.meta.url), 'utf8');
assert.match(demoSrc, /seg === 'customers\/exists'/);
assert.match(demoSrc, /new HttpErrorResponse\(\{\s*status: 400/);
assert.match(demoSrc, /throwError\(\(\) => err\)/);

console.log('logic tests passed');
