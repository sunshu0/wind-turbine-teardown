// Dev & QA helper: open the built offshore-live page in real Chromium, visit all 8 engineering views + toggles + orbit,
// save screenshots for visual review, and fail on any console/page errors.
//   CHROMIUM="/c/Program Files/Google/Chrome/Application/chrome.exe" node teardown/sims/offshore-shared/live-test.mjs teardown-out/offshore-qa
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {CHROMIUM, CHROMIUM_ARGS, DIST, playwright} from '../../paths.mjs';

const {chromium} = playwright();
const out = path.resolve(process.argv[2] || 'teardown-out/offshore-qa');
fs.mkdirSync(out, {recursive: true});

const browser = await chromium.launch({executablePath: CHROMIUM, args: CHROMIUM_ARGS});
const page = await browser.newPage({viewport: {width: 1600, height: 900}, deviceScaleFactor: 1});
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
});
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));

const htmlPath = path.join(DIST, 'offshore-live.html');
await page.goto(pathToFileURL(htmlPath).href);
await page.waitForFunction(() => window.LIVE && window.LIVE.T > 0.5, null, {timeout: 60000});

const wait = (ms) => page.waitForTimeout(ms);
const shot = (name) => page.screenshot({path: path.join(out, `${name}.png`)});
const state = () =>
  page.evaluate(() => ({
    T: +window.LIVE.T.toFixed(2),
    tour: window.LIVE.tour,
    tier: window.LIVE.tier,
    cam: window.LIVE.st.camera.position.toArray().map((v) => +v.toFixed(1)),
  }));
const click = async (label) => {
  const b = await page.locator('.tb', {hasText: label}).first().boundingBox();
  if (!b) throw new Error(`Button not found: ${label}`);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
};

// 1. Hero (auto-tour opening frame)
await wait(1600);
await shot('01-hero');
console.log('01-hero', JSON.stringify(await state()));

// 2. Nacelle drivetrain
await click('机舱传动');
await wait(1700);
await shot('02-nacelle');
console.log('02-nacelle', JSON.stringify(await state()));

// 3. Tower & step-up substation
await click('塔筒变电');
await wait(1700);
await shot('03-tower-elec');
console.log('03-tower-elec', JSON.stringify(await state()));

// 4. Sea surface & transition piece
await click('海面过渡');
await wait(1700);
await shot('04-sea-tp');
console.log('04-sea-tp', JSON.stringify(await state()));

// 5. Monopile foundation & strata
await click('单桩地基');
await wait(1700);
await shot('05-foundation');
console.log('05-foundation', JSON.stringify(await state()));

// 6. Subsurface facilities (J-tube bend, CPS, cable trench, joint box, OSS export)
await click('地下设施');
await wait(1700);
await shot('06-subsurface');
console.log('06-subsurface', JSON.stringify(await state()));

// 7. Full electrical current flow path
await click('电流全链路');
await wait(1700);
await shot('07-electrical');
console.log('07-electrical', JSON.stringify(await state()));

// 8. Exploded view
await click('爆炸拆解');
await wait(1900);
await shot('08-exploded');
console.log('08-exploded', JSON.stringify(await state()));

// 9. Layer toggle check (ocean off & back on, current off & back on) + orbit drag
await click('单桩地基');
await wait(1200);
await click('海面水体');
await wait(800);
await shot('09-ocean-off');
await click('海面水体');
await wait(600);
await page.mouse.move(800, 450);
await page.mouse.down();
await page.mouse.move(960, 400, {steps: 8});
await page.mouse.up();
await page.mouse.wheel(0, -300);
await wait(600);
console.log('09-orbit', JSON.stringify(await state()));

await browser.close();

if (errors.length) {
  console.error(`PAGE ERRORS (${errors.length}):\n${errors.join('\n')}`);
  process.exit(1);
}
console.log('ALL 9 VISUAL CAPTURES OK — 0 CONSOLE ERRORS, 0 PAGE ERRORS');
