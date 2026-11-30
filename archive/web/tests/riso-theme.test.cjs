/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const lum = (hex) => {
  const c = hex.replace('#', '').match(/../g).map((h) => parseInt(h, 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

test('riso is registered in storefront-theme, layout, appearance page, and appearance.css', () => {
  const themeSrc = fs.readFileSync('src/lib/storefront-theme.ts', 'utf8');
  assert.match(themeSrc, /"riso"/);

  const layoutSrc = fs.readFileSync('src/app/layout.tsx', 'utf8');
  assert.match(layoutSrc, /import "\.\/riso\.css";/);
  assert.doesNotMatch(layoutSrc, /pinnedLight\s*=\s*theme === "exhibition" \|\| theme === "shop" \|\| theme === "riso"/);

  const navSrc = fs.readFileSync('src/components/app-nav.tsx', 'utf8');
  assert.match(navSrc, /className="riso-masthead__actions"[\s\S]*?className="theme-toggle"/);
  assert.match(navSrc, /storefrontTheme !== "classic" && storefrontTheme !== "riso"/);

  const appearanceSrc = fs.readFileSync('src/app/platform/appearance/page.tsx', 'utf8');
  assert.match(appearanceSrc, /value:\s*"riso"/);
  assert.match(appearanceSrc, /油印风格/);

  const appearanceCss = fs.readFileSync('src/app/platform/appearance/appearance.css', 'utf8');
  assert.match(appearanceCss, /--sample-riso-paper:\s*#f8fafd;/);
  assert.match(appearanceCss, /--sample-riso-cobalt:\s*#183898;/);
  assert.match(appearanceCss, /\.appearance-preview--riso/);
});

test('riso dedicated structural components exist without eyebrow kickers', () => {
  const storefront = fs.readFileSync('src/components/riso-storefront.tsx', 'utf8');
  const counter = fs.readFileSync('src/components/riso-counter-view.tsx', 'utf8');
  const homeSwitch = fs.readFileSync('src/components/home-view.tsx', 'utf8');
  const boothSwitch = fs.readFileSync('src/components/booth-theme-view.tsx', 'utf8');

  assert.match(storefront, /export function RisoCatalogHome/);
  assert.match(storefront, /export function RisoBoothStorefront/);
  assert.match(counter, /export function RisoCounterView/);
  assert.match(homeSwitch, /RisoCatalogHome/);
  assert.match(boothSwitch, /RisoBoothStorefront/);

  assert.doesNotMatch(storefront, /className="eyebrow"/);
  assert.doesNotMatch(counter, /className="eyebrow"/);
});

test('riso.css meets WCAG contrast for text & controls and avoids known mobile/dialog bugs', () => {
  const riso = fs.readFileSync('src/app/riso.css', 'utf8');

  assert.match(riso, /--line-control:\s*#4a597a;/);
  assert.match(riso, /--line-strong:\s*#bac7e4;/);
  for (const bg of ['#f8fafd', '#ffffff', '#eef2fa']) {
    assert.ok(ratio('#4a597a', bg) >= 3, `#4a597a on ${bg}: ${ratio('#4a597a', bg).toFixed(2)}`);
    assert.ok(ratio('#111827', bg) >= 4.5, `#111827 on ${bg}`);
    assert.ok(ratio('#525d73', bg) >= 4.5, `#525d73 on ${bg}`);
    assert.ok(ratio('#183898', bg) >= 4.5, `#183898 on ${bg}`);
  }
  assert.ok(ratio('#b91c3c', '#fff0f2') >= 4.5, '#b91c3c on #fff0f2');
  assert.ok(ratio('#111827', '#f5c400') >= 4.5, '#111827 on #f5c400');

  assert.match(riso, /\.confirm-dialog,\s*\.pay-dialog,\s*\.riso-dialog[\s\S]*?margin:\s*auto;/);
  assert.match(riso, /\.riso-pos__slip\[data-open="true"\][\s\S]*?top:\s*auto;[\s\S]*?bottom:\s*0;/);
  assert.match(riso, /\.appearance-page[\s\S]*?position:\s*static;/);

  // Riso Darkroom palette contrast (WCAG AA >= 4.5 for text, >= 3.0 for controls)
  for (const bg of ['#0d1324', '#141d34', '#1b2744']) {
    assert.ok(ratio('#7c92c4', bg) >= 3, `#7c92c4 on ${bg}: ${ratio('#7c92c4', bg).toFixed(2)}`);
    assert.ok(ratio('#eef2fa', bg) >= 4.5, `#eef2fa on ${bg}`);
    assert.ok(ratio('#c8d3eb', bg) >= 4.5, `#c8d3eb on ${bg}`);
    assert.ok(ratio('#96a6c8', bg) >= 4.5, `#96a6c8 on ${bg}`);
    assert.ok(ratio('#7da2ff', bg) >= 4.5, `#7da2ff on ${bg}`);
  }
  assert.ok(ratio('#f8fafd', '#2952cc') >= 4.5, '#f8fafd on #2952cc');
  assert.ok(ratio('#ff7a8a', '#331522') >= 4.5, '#ff7a8a on #331522');
});
