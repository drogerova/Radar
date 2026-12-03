// End-to-end walk-through on a phone-sized screen (iPhone 13 emulation).
// Requires: database with seed (dev/reset-db.sh), dev gateway (node dev/server.mjs)
// and the web app (npx expo start --web --port 8081).
// Usage: node e2e/walkthrough.mjs [outDir]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const BASE = process.env.APP_URL || 'http://localhost:8081';
const OUT = process.argv[2] || 'e2e/screens';
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const errors = [];
let shotNo = 0;
const steps = [];

async function player(name, email) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'], locale: 'cs-CZ', timezoneId: 'Europe/Prague' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`[${name}] ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/403|favicon/.test(m.text())) errors.push(`[${name}] console: ${m.text()}`); });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.getByTestId(`demo-${email}`).click();
  await page.getByTestId('screen-discover').waitFor();
  return { name, page, ctx };
}
const tid = (p, id) => p.page.getByTestId(id);
async function shot(p, label) {
  shotNo += 1;
  const file = path.join(OUT, `${String(shotNo).padStart(2, '0')}-${label}.png`);
  await p.page.waitForTimeout(400);
  await p.page.screenshot({ path: file, fullPage: false });
  return file;
}
async function shotFull(p, label) {
  shotNo += 1;
  const file = path.join(OUT, `${String(shotNo).padStart(2, '0')}-${label}.png`);
  await p.page.waitForTimeout(400);
  // react-native-web scrolls inside a div, so capture the whole scroll content
  const el = p.page.locator('[data-testid^="screen-"]').last();
  await el.screenshot({ path: file }).catch(() => p.page.screenshot({ path: file }));
  return file;
}
async function tab(p, name) {
  if (!(await tid(p, `tab-${name}`).isVisible().catch(() => false))) {
    await p.page.goto(BASE, { waitUntil: 'networkidle' });
    await tid(p, 'screen-discover').waitFor();
  }
  await tid(p, `tab-${name}`).click();
}
function step(msg) { steps.push(msg); console.log('✓', msg); }
async function expectText(p, text, timeout = 8000) {
  await p.page.getByText(text, { exact: false }).first().waitFor({ timeout });
}

try {
  // 0) a brand-new player registers and sets up a profile ---------------------
  {
    const ctx = await browser.newContext({ ...devices['iPhone 13'], locale: 'cs-CZ', timezoneId: 'Europe/Prague' });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`[Nováček] ${e.message}`));
    const newbie = { name: 'Nováček', page, ctx };
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await shot(newbie, 'login');
    await page.getByTestId('auth-mode-up').click();
    await page.getByTestId('signup-name').fill('Karel Nováček');
    await page.getByTestId('signup-city').fill('Praha');
    await page.getByTestId('signup-level-dec').click();
    await page.getByTestId('email').fill(`karel.${Date.now()}@example.com`);
    await page.getByTestId('password').fill('heslo123');
    await page.getByTestId('auth-submit').click();
    await page.getByTestId('profile-save').waitFor();
    await shot(newbie, 'onboarding');
    await page.getByTestId('profile-save').click();
    await page.getByTestId('screen-discover').waitFor();
    await expectText(newbie, 'Ahoj Karel');
    step('Nový hráč se zaregistroval, vyplnil profil (město, úroveň 2,75) a dostal se na přehled zápasů');
    await ctx.close();
  }

  // 1) Anna signs in and creates a match ------------------------------------
  const anna = await player('Anna', 'anna');
  await shot(anna, 'anna-discover');
  step('Anna se přihlásila demo účtem a vidí otevřené zápasy');

  await tid(anna, 'create-match').click();
  await tid(anna, 'screen-new-match').waitFor();
  await tid(anna, 'time-now').click();                       // match starting now (so a result can be entered right after)
  await anna.page.getByTestId(/^venue-Karlín/).click();
  await tid(anna, 'new-bestof-3').click();
  await tid(anna, 'suggest-level').click();
  await shot(anna, 'anna-new-match');
  await tid(anna, 'submit-match').click();
  await tid(anna, 'screen-match').waitFor();
  const matchUrl = anna.page.url();
  const matchId = matchUrl.split('/match/')[1];
  await shot(anna, 'anna-match-created');
  step(`Anna založila veřejnou čtyřhru (${matchId})`);

  // 2) Tomáš finds it in the open list and takes the seat next to Anna ------
  const tomas = await player('Tomáš', 'tomas');
  await tid(tomas, `open-match-${matchId}`).scrollIntoViewIfNeeded();
  await shot(tomas, 'tomas-sees-match');
  await tid(tomas, `open-match-${matchId}`).click();
  await tid(tomas, 'seat-1-2').click();
  await expectText(tomas, 'Tomáš Dvořák (vy)');
  step('Tomáš našel zápas v seznamu a obsadil místo v týmu A');

  // 3) Petra joins team B ----------------------------------------------------
  const petra = await player('Petra', 'petra');
  await petra.page.goto(matchUrl);
  await tid(petra, 'seat-2-1').click();
  await expectText(petra, 'Petra Svobodová (vy)');
  step('Petra obsadila místo v týmu B');

  // 4) Jakub and Lucie race for the last seat at the same moment ------------
  const jakub = await player('Jakub', 'jakub');
  const lucieCtx = await browser.newContext({ ...devices['iPhone 13'], locale: 'cs-CZ', timezoneId: 'Europe/Prague' });
  const luciePage = await lucieCtx.newPage();
  await luciePage.goto(BASE, { waitUntil: 'networkidle' });
  await luciePage.getByTestId('email').fill('lucie@demo.picklematch.app');
  await luciePage.getByTestId('password').fill('demo1234');
  await luciePage.getByTestId('auth-submit').click();
  await luciePage.getByTestId('screen-discover').waitFor();
  const lucie = { name: 'Lucie', page: luciePage, ctx: lucieCtx };
  await jakub.page.goto(matchUrl);
  await lucie.page.goto(matchUrl);
  await tid(jakub, 'seat-2-2').waitFor();
  await tid(lucie, 'seat-2-2').waitFor();
  await Promise.all([tid(jakub, 'seat-2-2').click(), tid(lucie, 'seat-2-2').click()]);
  await jakub.page.waitForTimeout(1500);
  const jakubIn = await jakub.page.getByText('Jakub Černý (vy)').count();
  const lucieIn = await lucie.page.getByText('Lucie Malá (vy)').count();
  if (jakubIn + lucieIn !== 1) throw new Error(`race: expected exactly one winner, got jakub=${jakubIn} lucie=${lucieIn}`);
  const loser = jakubIn ? lucie : jakub;
  const winner = jakubIn ? jakub : lucie;
  await expectText(loser, 'poslední místo právě obsadil někdo jiný');
  // the refused join is an expected HTTP 400 – drop it from the console error list
  for (let i = errors.length - 1; i >= 0; i--) if (errors[i].startsWith(`[${loser.name}] console: Failed to load resource: the server responded with a status of 400`)) errors.splice(i, 1);
  await loser.page.getByTestId('error').scrollIntoViewIfNeeded();
  await shot(loser, `${loser.name.toLowerCase()}-lost-race`);
  step(`Souběh o poslední místo: uspěl(a) ${winner.name}, ${loser.name} vidí plný zápas`);
  // the demo storyline needs Jakub on court: if Lucie won, she frees the seat for him
  if (!jakubIn) {
    await tid(lucie, 'leave-match').click();
    await lucie.page.waitForTimeout(800);
    await jakub.page.reload({ waitUntil: 'networkidle' });
    await tid(jakub, 'seat-2-2').click();
    await expectText(jakub, 'Jakub Černý (vy)');
    step('Lucie se odhlásila, Jakub místo obsadil');
  }
  await jakub.page.reload({ waitUntil: 'networkidle' });
  await shot(jakub, 'jakub-full-match');

  // chat
  await tid(jakub, 'chat-input').fill('Beru míčky, uvidíme se na kurtu!');
  await tid(jakub, 'chat-send').click();
  await expectText(jakub, 'Beru míčky');
  await anna.page.reload({ waitUntil: 'networkidle' });
  await expectText(anna, 'Beru míčky', 10000);
  step('Chat zápasu: Jakubova zpráva se zobrazila Anně');

  // 5) Anna enters the score 11:7, 9:11, 12:10 --------------------------------
  await tid(anna, 'enter-result').click();
  await tid(anna, 'screen-result').waitFor();
  await tid(anna, 'g1-a').fill('11'); await tid(anna, 'g1-b').fill('7');
  await tid(anna, 'add-game').click();
  await tid(anna, 'g2-a').fill('9'); await tid(anna, 'g2-b').fill('11');
  await tid(anna, 'add-game').click();
  await tid(anna, 'g3-a').fill('13'); await tid(anna, 'g3-b').fill('10');
  await expectText(anna, 'v prodloužení končí hra rozdílem přesně dvou bodů');
  await shot(anna, 'anna-invalid-score');
  await tid(anna, 'g3-a').fill('12');
  await tid(anna, 'score-winner').waitFor();
  await shot(anna, 'anna-enter-score');
  await tid(anna, 'submit-result').click();
  await tid(anna, 'screen-match').waitFor();
  await expectText(anna, 'Čeká na potvrzení');
  await shot(anna, 'anna-result-pending');
  step('Anna zapsala 11:7, 9:11, 12:10 → stav „čeká na potvrzení“ (nevalidní 13:10 aplikace odmítla)');

  // teammate Tomáš cannot confirm
  await tomas.page.goto(matchUrl, { waitUntil: 'networkidle' });
  await expectText(tomas, 'Výsledek musí potvrdit hráč ze soupeřova týmu');
  if (await tid(tomas, 'confirm-result').count()) throw new Error('teammate must not see confirm');
  step('Spoluhráč Tomáš výsledek potvrdit nemůže');

  // 6) Petra gets a notification and confirms ------------------------------
  await petra.page.goto(BASE + '/notifications', { waitUntil: 'networkidle' });
  await tid(petra, 'notif-result_pending').first().waitFor();
  await shot(petra, 'petra-notifications');
  await tid(petra, 'notif-result_pending').first().click();
  await tid(petra, 'confirm-result').waitFor();
  await shot(petra, 'petra-confirm');
  await tid(petra, 'confirm-result').click();
  await tid(petra, 'rating-changes').waitFor();
  await tid(petra, 'rating-changes').scrollIntoViewIfNeeded();
  await shot(petra, 'petra-rating-changes');
  step('Petra z upozornění otevřela zápas a potvrdila výsledek');

  // rating changes for each player
  const deltas = {};
  for (const n of ['Anna Nováková', 'Tomáš Dvořák', 'Petra Svobodová', 'Jakub Černý']) {
    deltas[n] = await tid(petra, `delta-${n}`).innerText();
  }
  console.log('   změny ratingu:', deltas);
  if (!deltas['Anna Nováková'].startsWith('+') || !deltas['Petra Svobodová'].startsWith('−')) throw new Error('unexpected deltas');
  step('Detail zápasu ukazuje změnu ratingu u všech čtyř hráčů');

  // 6b) correction of a confirmed result: Jakub proposes 11:5 instead of 11:7, Anna confirms
  await jakub.page.goto(matchUrl, { waitUntil: 'networkidle' });
  await tid(jakub, 'enter-result').click();
  await tid(jakub, 'screen-result').waitFor();
  await tid(jakub, 'g1-b').fill('5');
  await tid(jakub, 'score-winner').waitFor();
  await shot(jakub, 'jakub-correction');
  await tid(jakub, 'submit-result').click();
  await tid(jakub, 'screen-match').waitFor();
  await expectText(jakub, 'Návrh opravy');
  const annaBefore = await tid(petra, 'delta-Anna Nováková').innerText();
  await anna.page.goto(matchUrl, { waitUntil: 'networkidle' });
  await tid(anna, 'confirm-result').click();
  await expectText(anna, 'Rating přepočítán po opravě');
  const annaAfter = await tid(anna, 'delta-Anna Nováková').innerText();
  await tid(anna, 'audit').scrollIntoViewIfNeeded();
  await shot(anna, 'anna-correction-audit');
  step(`Oprava potvrzeného výsledku (11:7 → 11:5) potvrzena soupeřem, rating přepočítán (Anna ${annaBefore} → ${annaAfter}), audit zachován`);

  // 7) Anna's profile: chart, record, history ---------------------------------
  await tab(anna, 'profile');
  await tid(anna, 'rating-card').waitFor();
  await shot(anna, 'anna-profile');
  await tid(anna, 'rating-chart').scrollIntoViewIfNeeded();
  await shot(anna, 'anna-profile-chart');
  step('Profil Anny: rating, jistota, bilance, graf vývoje a historie');

  // 8) Courts directory ---------------------------------------------------------
  await tab(anna, 'courts');
  await tid(anna, 'court-map').waitFor();
  await anna.page.locator('[data-testid^="pin-"]').first().click();
  await shot(anna, 'courts-map');
  await tid(anna, 'courts-mode-list').click();
  await shot(anna, 'courts-list');
  await anna.page.locator('[data-testid^="venue-row-"]').first().click();
  await tid(anna, 'screen-venue').waitFor();
  await shot(anna, 'venue-detail');
  step('Adresář kurtů: mapa, seznam, detail s odkazem na rezervaci');

  // 9) Community: club, posts, ladder, tournament ------------------------------
  await tab(jakub, 'community');
  await tid(jakub, 'club-Karlínští dinkeři (demo)').click();
  await tid(jakub, 'screen-club').waitFor();
  await tid(jakub, 'post-body').fill('Dnes jsme odehráli skvělou čtyřhru, díky všem!');
  await tid(jakub, 'post-send').click();
  await expectText(jakub, 'Dnes jsme odehráli skvělou');
  await shot(jakub, 'club-feed');
  await tid(jakub, 'club-tab-ladder').click();
  await tid(jakub, 'leaderboard').waitFor();
  await shot(jakub, 'club-ladder');
  step('Klub: příspěvek na nástěnce a žebříček členů');

  // Anna registers to the rotating-partner tournament; Jakub (organiser) starts it
  await tab(anna, 'community');
  await tid(anna, 'club-Karlínští dinkeři (demo)').click();
  await tid(anna, 'club-tab-events').click();
  await tid(anna, 'event-Prosincový Americano').click();
  await tid(anna, 'event-register').click();
  await expectText(anna, 'Jste přihlášeni');
  step('Anna se přihlásila na turnaj s rotací spoluhráčů');

  await tid(jakub, 'club-tab-events').click();
  await tid(jakub, 'event-Prosincový Americano').click();
  await tid(jakub, 'organizer-panel').waitFor();
  await tid(jakub, 'capacity-inc').click();
  await jakub.page.waitForTimeout(600);
  await shot(jakub, 'event-organizer');
  await tid(jakub, 'start-event').click();
  await expectText(jakub, 'Kolo 1');
  await shot(jakub, 'event-rounds');
  step('Organizátor Jakub upravil kapacitu a spustil turnaj – vygenerovala se kola s rotací');

  // Fixed pairs tournament in the other club: Petra registers with Tomáš
  await tab(petra, 'community');
  await tid(petra, 'club-Letná Pickleball Crew (demo)').click();
  await tid(petra, 'club-tab-events').click();
  await tid(petra, 'event-Turnaj dvojic Letná Cup').click();
  await tid(petra, 'event-register').click();
  await tid(petra, 'pick-Tomáš Dvořák').click();
  await tid(petra, 'event-register-pair').click();
  await expectText(petra, 'Jste přihlášeni');
  await shot(petra, 'event-fixed-pairs');
  step('Petra přihlásila dvojici s Tomášem na turnaj stálých dvojic');

  await tomas.page.goto(BASE + '/notifications', { waitUntil: 'networkidle' });
  await expectText(tomas, 'Přihlášení do turnaje');
  await shot(tomas, 'tomas-notifications');
  step('Tomáš dostal upozornění o přihlášení do turnaje');

  for (const p of [anna, tomas, petra, jakub, lucie]) await p.ctx.close();
} catch (e) {
  console.error('FAILED:', e.message);
  errors.push('FAILED: ' + e.message);
} finally {
  await browser.close();
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ steps, errors }, null, 2));
  console.log(`\n${steps.length} kroků, ${errors.length} chyb`);
  if (errors.length) { console.log(errors.join('\n')); process.exitCode = 1; }
}
