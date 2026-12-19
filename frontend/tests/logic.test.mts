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

// Icons: every path unique (no duplicate icons)
const iconSrc = readFileSync(new URL('../src/app/shared/icon.ts', import.meta.url), 'utf8');
const paths = [...iconSrc.matchAll(/'[\w-]+': '([^']+)'/g)].map((m) => m[1]);
assert.ok(paths.length >= 60, `icons: ${paths.length}`);
assert.equal(new Set(paths).size, paths.length);

// Jalali calendar conversion (2026-12-19 = 28 Azar 1405)
const { toJalaali, toGregorian, jalaliToIso, isoToJalali, occasionsOn } =
  await import('../src/app/core/jalali.ts');
assert.deepEqual(toJalaali(2026, 12, 19), { jy: 1405, jm: 9, jd: 28 });
assert.deepEqual(toGregorian(1405, 1, 1), { gy: 2026, gm: 3, gd: 21 });
assert.equal(jalaliToIso(1405, 9, 30), '2026-12-21');
assert.deepEqual(isoToJalali('2026-12-21'), { jy: 1405, jm: 9, jd: 30 });
assert.ok(occasionsOn(1, 1).some((o) => o.holiday));

// Translation coverage: every source string exists in all six tables
const src1 = JSON.parse(readFileSync(new URL('./translations-source.json', import.meta.url), 'utf8'));
const src2 = JSON.parse(readFileSync(new URL('./translations-source-2.json', import.meta.url), 'utf8'));
const allKeys = [...Object.keys(src1), ...Object.keys(src2)];
for (const lang of ['zh', 'ja', 'ko', 'ar', 'ru', 'fr']) {
  const table = (await import(`../src/app/core/translations/${lang}.ts`))[lang.toUpperCase()];
  const missing = allKeys.filter((k) => !(k in table) || !table[k]);
  assert.equal(missing.length, 0, `${lang} missing ${missing.length}: ${missing.slice(0, 3).join(' | ')}`);
}

console.log('logic tests passed');
