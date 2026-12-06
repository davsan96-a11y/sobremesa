import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

/**
 * Un solo móvil desde 2 jugadores:
 *  - Tabú, Mímica y El sombrero: todos juntos (cooperativo con récord), cada uno a lo suyo y por equipos.
 *  - Palabra a palabra (3 juntos y 6 por equipos) y Cadena de dibujos con 2.
 *  - Juegos cara a cara: duelo de reflejos, tira de la cuerda, reloj de categorías, ¿cuánto me conoces?, memoria.
 * El reloj del navegador está controlado (page.clock) para que los tiempos sean exactos.
 */

const ctxs: BrowserContext[] = [];
test.afterEach(async () => {
  await Promise.all(ctxs.splice(0).map((c) => c.close().catch(() => {})));
});

async function localPlayers(browser: Browser, names: string[]): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'es-ES' });
  ctxs.push(ctx);
  const page = await ctx.newPage();
  await page.clock.install();
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  await page.goto('./');
  await page.evaluate(() => localStorage.clear());
  await page.getByRole('button', { name: '📱 Jugar con un solo móvil' }).click();
  for (const n of names) {
    await page.getByLabel('Nombre del jugador').fill(n);
    await page.getByRole('button', { name: 'Añadir' }).click();
  }
  return page;
}

const pick = (page: Page, game: RegExp) => page.getByTestId('local-games').getByRole('button', { name: game }).click();
const describerName = async (page: Page) => ((await page.getByTestId('turn-ready').locator('h1').textContent()) ?? '').replace('Pásale el móvil a ', '');

test('tabú con 2: juntos por defecto, con récord', async ({ browser }) => {
  const page = await localPlayers(browser, ['Ana', 'Berto']);
  await page.screenshot({ path: 'screenshots/60-lista-juegos.png', fullPage: true });
  await pick(page, /Tabú/);
  await expect(page.getByRole('radio', { name: '🤝 Todos juntos' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('radio', { name: '👥 Por equipos' })).toHaveCount(0);
  await expect(page.getByTestId('mode-rule')).toContainText('suman para los dos');
  await page.screenshot({ path: 'screenshots/65-tabu-juntos.png' });
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Turnos por jugador: menos' }).click();
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page.locator('.round-label')).toContainText('Turno 1 de 2');
  await expect(page.getByTestId('turn-ready')).toContainText('el otro adivina');
  const first = await describerName(page);
  await page.getByRole('button', { name: '¡Empezar!' }).click();
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: '✅ ¡Acertado!' }).click();
  await page.getByRole('button', { name: '⛔ Dijo una prohibida' }).click();
  await page.getByRole('button', { name: 'Acabar el turno ya' }).click();
  await expect(page.getByTestId('turn-end')).toContainText('+3 y −1');
  await page.getByRole('button', { name: 'Siguiente turno' }).click();
  expect(await describerName(page)).not.toBe(first);
  await page.getByRole('button', { name: '¡Empezar!' }).click();
  await page.getByRole('button', { name: '✅ ¡Acertado!' }).click();
  await page.getByRole('button', { name: 'Acabar el turno ya' }).click();
  await page.getByRole('button', { name: 'Ver cómo ha ido' }).click();
  await expect(page.getByTestId('team-final')).toContainText('¡Habéis acertado 3!');
  await expect(page.getByTestId('coop-record')).toContainText('Primer récord');
  await page.screenshot({ path: 'screenshots/66-tabu-juntos-final.png' });
  // Otra partida igual sin aciertos: se ve el récord
  await page.getByRole('button', { name: 'Volver a los juegos' }).click();
  await expect(page.getByTestId('local-players')).toContainText('3 pts');
  await pick(page, /Tabú/);
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Turnos por jugador: menos' }).click();
  await page.getByRole('button', { name: 'Empezar' }).click();
  for (let t = 0; t < 2; t++) {
    await page.getByRole('button', { name: '¡Empezar!' }).click();
    await page.getByRole('button', { name: 'Acabar el turno ya' }).click();
    await page.getByRole('button', { name: t === 0 ? 'Siguiente turno' : 'Ver cómo ha ido' }).click();
  }
  await expect(page.getByTestId('coop-record')).toContainText('Récord de este móvil: 3');
});

test('tabú con 2: uno contra uno, puntos para quien describe', async ({ browser }) => {
  const page = await localPlayers(browser, ['Ana', 'Berto']);
  await pick(page, /Tabú/);
  await page.getByRole('radio', { name: '⚔️ Uno contra uno' }).click();
  await expect(page.getByTestId('mode-rule')).toContainText('Uno contra uno');
  await expect(page.getByTestId('teams')).toHaveCount(0);
  await page.getByRole('button', { name: 'Turnos por jugador: menos' }).click();
  await page.getByRole('button', { name: 'Turnos por jugador: menos' }).click();
  await expect(page.getByTestId('turns-each')).toHaveText('1');
  await page.getByRole('button', { name: 'Empezar' }).click();
  // Turno 1: 3 aciertos y una prohibida → +2
  const first = await describerName(page);
  await expect(page.getByTestId('turn-ready')).toContainText('el otro adivina');
  await expect(page.locator('.round-label')).toContainText('Turno 1 de 2');
  await page.getByRole('button', { name: '¡Empezar!' }).click();
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: '✅ ¡Acertado!' }).click();
  await page.getByRole('button', { name: '⛔ Dijo una prohibida' }).click();
  await page.clock.fastForward(61000);
  await expect(page.getByTestId('turn-end')).toContainText('+3 y −1');
  await page.getByRole('button', { name: 'Siguiente turno' }).click();
  // Turno 2: el otro, 1 acierto
  const second = await describerName(page);
  expect(second).not.toBe(first);
  await page.getByRole('button', { name: '¡Empezar!' }).click();
  await page.getByRole('button', { name: '✅ ¡Acertado!' }).click();
  await page.getByRole('button', { name: 'Acabar el turno ya' }).click();
  await page.getByRole('button', { name: 'Ver quién gana' }).click();
  await expect(page.getByTestId('team-final')).toContainText(`¡Gana`);
  await expect(page.getByTestId('team-final')).toContainText(first);
  await expect(page.getByTestId('solo-scores').locator('.rank-row').first()).toContainText(`${first}2`);
  await page.screenshot({ path: 'screenshots/61-tabu-dos.png' });
  await page.getByRole('button', { name: 'Volver a los juegos' }).click();
  await expect(page.getByTestId('local-players')).toContainText('2 pts');
});

test('mímica con 3: puntúa quien describe y quien lo acierta', async ({ browser }) => {
  const page = await localPlayers(browser, ['Ana', 'Berto', 'Carla']);
  await pick(page, /Mímica/);
  await expect(page.getByRole('radio', { name: '🏃 Todos contra todos' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('mode-rule')).toContainText('El primero que lo adivina se lleva +1');
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Turnos por jugador: menos' }).click();
  await page.getByRole('button', { name: 'Empezar' }).click();
  const actor = await describerName(page);
  await page.getByRole('button', { name: '¡Empezar!' }).click();
  // Botones para cada uno de los otros dos, no para quien representa
  const guessers = page.getByTestId('guessers').getByRole('button');
  await expect(guessers).toHaveCount(2);
  await expect(page.getByRole('button', { name: `Lo acertó ${actor}` })).toHaveCount(0);
  const other = ['Ana', 'Berto', 'Carla'].find((n) => n !== actor)!;
  await page.screenshot({ path: 'screenshots/62-mimica-tres.png' });
  await page.getByRole('button', { name: `Lo acertó ${other}` }).click();
  await page.getByRole('button', { name: `Lo acertó ${other}` }).click();
  await page.getByRole('button', { name: 'Acabar el turno ya' }).click();
  await expect(page.getByTestId('turn-end')).toContainText(other);
  // Actor 2 y el que acertó 2: empate arriba
  const rows = page.getByTestId('solo-scores').locator('.rank-row');
  await expect(rows.nth(0)).toContainText('2');
  await expect(rows.nth(1)).toContainText('2');
  await expect(rows.nth(2)).toContainText('0');
  // Pasan los otros dos turnos sin aciertos
  for (let t = 0; t < 2; t++) {
    await page.getByRole('button', { name: 'Siguiente turno' }).click();
    await page.getByRole('button', { name: '¡Empezar!' }).click();
    await page.getByRole('button', { name: 'Acabar el turno ya' }).click();
  }
  await page.getByRole('button', { name: 'Ver quién gana' }).click();
  await expect(page.getByTestId('team-final')).toContainText('¡Empate!');
});

test('el sombrero con 2 (juntos y uno contra uno) y cambio de modo con 4', async ({ browser }) => {
  const page = await localPlayers(browser, ['Ana', 'Berto']);
  await pick(page, /El sombrero/);
  await expect(page.getByTestId('mode-rule')).toContainText('menos turnos posibles');
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Número de cartas: menos' }).click();
  await page.getByRole('button', { name: 'Empezar' }).click();
  // Juntos: 10 cartas, la primera ronda en 2 turnos y las otras en 1 → 4 turnos
  await page.getByRole('button', { name: '¡Empezar!' }).click();
  for (let k = 0; k < 6; k++) await page.getByRole('button', { name: '✅ ¡Acertado!' }).click();
  await page.getByRole('button', { name: 'Acabar el turno ya' }).click();
  await page.getByRole('button', { name: 'Siguiente turno' }).click();
  await page.getByRole('button', { name: '¡Empezar!' }).click();
  for (let k = 0; k < 4; k++) await page.getByRole('button', { name: '✅ ¡Acertado!' }).click();
  for (let ph = 1; ph < 3; ph++) {
    await page.getByRole('button', { name: /^Empezar Ronda/ }).click();
    await page.getByRole('button', { name: '¡Empezar!' }).click();
    for (let k = 0; k < 10; k++) await page.getByRole('button', { name: '✅ ¡Acertado!' }).click();
  }
  await page.getByRole('button', { name: 'Ver cómo ha ido' }).click();
  await expect(page.getByTestId('team-final')).toContainText('¡Lo habéis conseguido en 4 turnos!');
  // Uno contra uno
  await page.getByRole('button', { name: 'Volver a los juegos' }).click();
  await pick(page, /El sombrero/);
  await page.getByRole('radio', { name: '⚔️ Uno contra uno' }).click();
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Número de cartas: menos' }).click();
  await page.getByRole('button', { name: 'Empezar' }).click();
  const first = await describerName(page);
  for (let ph = 0; ph < 3; ph++) {
    await page.getByRole('button', { name: '¡Empezar!' }).click();
    for (let k = 0; k < 10; k++) await page.getByRole('button', { name: '✅ ¡Acertado!' }).click();
    await page.getByRole('button', { name: ph < 2 ? /^Empezar Ronda/ : 'Ver quién gana' }).click();
  }
  // Rondas 1 y 3 las describe el primero (20), la 2 el otro (10)
  await expect(page.getByTestId('team-final')).toContainText(first);
  await expect(page.getByTestId('solo-scores').locator('.rank-row').first()).toContainText('20');
  // Con 4 se puede elegir: por equipos (por defecto) o cada uno por su cuenta
  await page.getByRole('button', { name: 'Volver a los juegos' }).click();
  for (const n of ['Carla', 'Dani']) {
    await page.getByLabel('Nombre del jugador').fill(n);
    await page.getByRole('button', { name: 'Añadir' }).click();
  }
  await pick(page, /Tabú/);
  await expect(page.getByRole('radio', { name: '👥 Por equipos' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('teams')).toBeVisible();
  await expect(page.getByRole('radio', { name: '🤝 Todos juntos' })).toBeVisible();
  await page.getByRole('radio', { name: '🏃 Todos contra todos' }).click();
  await expect(page.getByTestId('teams')).toHaveCount(0);
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page.locator('.round-label')).toContainText('Turno 1 de 12');
  await page.getByRole('button', { name: '¡Empezar!' }).click();
  await expect(page.getByTestId('guessers').getByRole('button')).toHaveCount(3);
});

test('duelo de reflejos: punto al más rápido, al que pica con el rojo y al que se adelanta', async ({ browser }) => {
  const page = await localPlayers(browser, ['Ana', 'Berto']);
  await pick(page, /Duelo de reflejos/);
  await page.getByRole('button', { name: 'Puntos para ganar: menos' }).click();
  await page.getByRole('button', { name: 'Puntos para ganar: menos' }).click();
  await expect(page.getByTestId('duel-goal')).toHaveText('3');
  await page.getByRole('button', { name: 'Empezar' }).click();
  const duel = page.getByTestId('duel');
  // Ronda 1: nunca hay señal trampa; sale el verde en 1,5–4,5 s
  await expect(duel).toHaveAttribute('data-stage', 'wait');
  await page.clock.runFor(4600);
  await expect(duel).toHaveAttribute('data-stage', 'go');
  await page.screenshot({ path: 'screenshots/63-reflejos-ya.png' });
  await page.getByTestId('duel-p0').click();
  await expect(page.getByTestId('duel-score-0')).toHaveText('1');
  await expect(page.getByTestId('duel-msg').first()).toContainText('¡Ana!');
  // A partir de aquí el azar siempre da señal trampa y esperas cortas
  await page.evaluate(() => (Math.random = () => 0.1));
  await page.clock.runFor(1900);
  await expect(duel).toHaveAttribute('data-stage', 'wait');
  await page.clock.runFor(1900);
  await expect(duel).toHaveAttribute('data-stage', 'decoy');
  await page.getByTestId('duel-p1').click();
  await expect(page.getByTestId('duel-score-0')).toHaveText('2');
  await expect(page.getByTestId('duel-msg').first()).toContainText('Berto ha picado');
  // Ronda 3: Ana toca antes de tiempo → punto para Berto
  await page.clock.runFor(1900);
  await page.getByTestId('duel-p0').click();
  await expect(page.getByTestId('duel-score-1')).toHaveText('1');
  await expect(page.getByTestId('duel-msg').first()).toContainText('Ana se ha adelantado');
  // Ronda 4: rojo (no se toca), luego verde → Ana gana 3–1
  await page.clock.runFor(1900);
  await page.clock.runFor(1900);
  await expect(duel).toHaveAttribute('data-stage', 'decoy');
  await page.clock.runFor(1000);
  await expect(duel).toHaveAttribute('data-stage', 'wait');
  await page.clock.runFor(1900);
  await expect(duel).toHaveAttribute('data-stage', 'go');
  await page.getByTestId('duel-p0').click();
  await page.clock.runFor(1900);
  await expect(page.getByTestId('duel-final')).toContainText('¡Gana Ana!');
  await page.getByRole('button', { name: '‹ Cambiar de juego' }).click();
  await expect(page.getByTestId('local-players')).toContainText('1 pts');
});

test('tira de la cuerda: elegir a 2 de 3, contar toques y ganar', async ({ browser }) => {
  const page = await localPlayers(browser, ['Ana', 'Berto', 'Carla']);
  await pick(page, /Tira de la cuerda/);
  // Juegan Berto y Carla
  await page.getByTestId('player-pick').getByRole('button', { name: /Carla/ }).click();
  await expect(page.getByTestId('player-pick').getByRole('button', { name: /Ana/ })).toHaveAttribute('aria-pressed', 'false');
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Toques de ventaja para ganar: menos' }).click();
  await expect(page.getByTestId('rope-goal')).toHaveText('5');
  await page.getByRole('button', { name: 'Rondas para ganar: menos' }).click();
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page.getByTestId('rope-p0')).toHaveAccessibleName('Pulsador de Berto');
  await expect(page.getByTestId('rope-p1')).toHaveAccessibleName('Pulsador de Carla');
  // Antes de la salida los toques no cuentan
  await page.getByTestId('rope-p0').click();
  await expect(page.getByTestId('rope-marker')).toHaveAttribute('data-pos', '0');
  await page.clock.runFor(3100);
  await expect(page.getByTestId('rope')).toHaveAttribute('data-stage', 'pull');
  for (let i = 0; i < 2; i++) await page.getByTestId('rope-p0').click();
  await expect(page.getByTestId('rope-marker')).toHaveAttribute('data-pos', '2');
  for (let i = 0; i < 7; i++) await page.getByTestId('rope-p1').click();
  await expect(page.getByTestId('rope-marker')).toHaveAttribute('data-pos', '-5');
  await expect(page.getByTestId('rope-msg').first()).toBeVisible();
  await page.screenshot({ path: 'screenshots/64-cuerda.png' });
  await page.clock.runFor(2100);
  await expect(page.getByTestId('rope-final')).toContainText('¡Gana Carla!');
});

test('reloj de categorías con 3: pasar turno, se acaba el tiempo, «no vale» y ganador', async ({ browser }) => {
  const page = await localPlayers(browser, ['Ana', 'Berto', 'Carla']);
  await pick(page, /Reloj de categorías/);
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Segundos de cada uno: menos' }).click();
  await expect(page.getByTestId('cat-seconds')).toHaveText('5 s');
  await page.getByRole('switch', { name: /con letra/ }).click();
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page.getByTestId('cat-name')).not.toBeEmpty();
  await expect(page.getByTestId('cat-letter')).toContainText('que empiecen por');
  const before = await page.getByTestId('cat-name').textContent();
  await page.getByRole('button', { name: '🎲 Otra categoría' }).click();
  await expect(page.getByTestId('cat-name')).not.toHaveText(before!);
  await page.getByRole('button', { name: '¡Empezar!' }).click();
  // Primero gasta 1 s y pasa; el segundo pasa enseguida
  await page.clock.runFor(1000);
  await page.getByTestId('pass-turn').click();
  await page.getByTestId('pass-turn').click();
  await expect(page.getByTestId('clock-0')).toHaveText(/^(4.0|3.9|3.8)$/); // el reloj sigue corriendo mientras se pulsa
  // Le toca al tercero, que se queda en blanco: se le acaban sus 5 s
  await page.screenshot({ path: 'screenshots/65-categorias.png' });
  await page.clock.runFor(5200);
  await expect(page.getByTestId('cat-out')).toBeVisible();
  await expect(page.getByTestId('clock-2')).toHaveText('0.0');
  await page.getByRole('button', { name: /^Seguir: le toca a/ }).click();
  // Vuelve al primero, que dice algo que no vale → gana el segundo
  await page.getByRole('button', { name: /No vale/ }).click();
  await expect(page.getByTestId('cat-win')).toContainText('¡Ronda para');
  await expect(page.getByTestId('cat-scores').locator('.rank-row').first()).toContainText('1');
  await page.getByRole('button', { name: 'Otra categoría' }).click();
  await expect(page.getByTestId('clocks')).toContainText('5.0');
});

test('¿cuánto me conoces?: contestar en secreto, adivinar y resultado', async ({ browser }) => {
  const page = await localPlayers(browser, ['Ana', 'Berto']);
  await pick(page, /Cuánto me conoces/);
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Preguntas: menos' }).click();
  await expect(page.getByTestId('know-rounds')).toHaveText('2');
  await page.getByRole('button', { name: 'Empezar' }).click();
  // Pregunta 1: contesta Ana, adivina Berto (acierta)
  await expect(page.getByTestId('know-pass')).toContainText('Pásale el móvil a Ana');
  await page.getByRole('button', { name: 'Soy Ana' }).click();
  await page.getByTestId('know-opts').getByRole('button').first().click();
  await expect(page.getByTestId('know-pass')).toContainText('Pásale el móvil a Berto');
  await page.getByRole('button', { name: 'Soy Berto' }).click();
  await expect(page.getByText('Berto, ¿qué ha contestado Ana?')).toBeVisible();
  await page.getByTestId('know-opts').getByRole('button').first().click();
  await expect(page.getByTestId('know-reveal')).toContainText('¡Berto lo sabía! +1');
  await page.getByRole('button', { name: 'Siguiente pregunta' }).click();
  // Pregunta 2: contesta Berto, Ana falla
  await page.getByRole('button', { name: 'Soy Berto' }).click();
  await page.getByTestId('know-opts').getByRole('button').first().click();
  await page.getByRole('button', { name: 'Soy Ana' }).click();
  await page.getByTestId('know-opts').getByRole('button').nth(1).click();
  await expect(page.getByTestId('know-reveal')).toContainText('¡Pues no!');
  await expect(page.getByTestId('know-reveal')).toContainText('Ana dijo:');
  await page.screenshot({ path: 'screenshots/66-conoces.png' });
  await page.getByRole('button', { name: 'Ver resultado' }).click();
  await expect(page.getByTestId('know-final')).toContainText('¡Berto conoce mejor a Ana!');
});

test('memoria: fallar pasa el turno, acertar repite y gana quien más parejas tiene', async ({ browser }) => {
  const page = await localPlayers(browser, ['Ana', 'Berto']);
  await pick(page, /Memoria/);
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Parejas: menos' }).click();
  await expect(page.getByTestId('memo-pairs')).toHaveText('4');
  await page.getByTestId('memo-sets').getByRole('button', { name: /Navidad/ }).click();
  await page.getByRole('button', { name: 'Empezar' }).click();
  const cards = page.getByTestId('mem-card');
  await expect(cards).toHaveCount(8);
  const vals = await cards.evaluateAll((els) => els.map((e) => e.getAttribute('data-v')!));
  // Ana falla: la carta 0 y una distinta
  const wrong = vals.findIndex((v) => v !== vals[0]);
  await expect(page.getByTestId('mem-turn')).toContainText('Ana');
  await cards.nth(0).click();
  await cards.nth(wrong).click();
  await expect(cards.nth(0)).toHaveText(vals[0]);
  await page.clock.runFor(1200);
  await expect(cards.nth(0)).toHaveText('❓');
  await expect(page.getByTestId('mem-turn')).toContainText('Berto');
  // Berto levanta todas las parejas seguidas (acertar repite turno)
  const done = new Set<number>();
  for (let i = 0; i < vals.length; i++) {
    if (done.has(i)) continue;
    const j = vals.findIndex((v, k) => k !== i && v === vals[i]);
    done.add(i).add(j);
    await cards.nth(i).click();
    await cards.nth(j).click();
    await expect(page.getByTestId('mem-turn')).toContainText('Berto');
    if (done.size === 4) await page.screenshot({ path: 'screenshots/67-memoria.png' });
  }
  await page.clock.runFor(1000);
  await expect(page.getByTestId('mem-final')).toContainText('¡Gana Berto!');
});

test('cada juego avisa si faltan jugadores', async ({ browser }) => {
  const page = await localPlayers(browser, ['Ana']);
  await pick(page, /Tabú/);
  await expect(page.getByText('Tabú necesita al menos 2 jugadores')).toBeVisible();
  await page.getByLabel('Nombre del jugador').fill('Berto');
  await page.getByRole('button', { name: 'Añadir' }).click();
  await pick(page, /El impostor/);
  await expect(page.getByText('El impostor necesita al menos 3 jugadores')).toBeVisible();
  await pick(page, /Palabra a palabra/);
  await expect(page.getByText('Palabra a palabra necesita al menos 3 jugadores')).toBeVisible();
});

test('tabú con 6: parejas elegidas a mano, pareja contra pareja contra pareja', async ({ browser }) => {
  const page = await localPlayers(browser, ['Ana', 'Berto', 'Carla', 'Dani', 'Eva', 'Fran']);
  await pick(page, /Tabú/);
  await expect(page.getByRole('radio', { name: '👥 Por equipos' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('team-count')).toHaveText('2');
  await page.getByRole('button', { name: 'Equipos: más' }).click();
  await expect(page.getByTestId('team-count')).toHaveText('3');
  // Ya no se puede pasar de 3 parejas con 6
  await page.getByRole('button', { name: 'Parejas: más' }).click();
  await expect(page.getByTestId('team-count')).toHaveText('3');
  for (let i = 0; i < 3; i++) await expect(page.getByTestId(`team-${i}`).locator('.team-member')).toHaveCount(2);
  // Mover a alguien deja una pareja coja: no se puede empezar
  const moved = ((await page.getByTestId('team-0').locator('.team-member').first().textContent()) ?? '').replace('›', '').trim();
  await page.getByTestId('team-0').locator('.team-member').first().click();
  await expect(page.getByTestId('team-1')).toContainText(moved);
  await expect(page.getByTestId('team-0').locator('.team-member')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Empezar' })).toBeDisabled();
  // Un jugador del azul al verde y uno del verde al rojo: otra vez 2-2-2
  await page.getByTestId('team-1').locator('.team-member').first().click();
  await page.getByTestId('team-2').locator('.team-member').first().click();
  for (let i = 0; i < 3; i++) await expect(page.getByTestId(`team-${i}`).locator('.team-member')).toHaveCount(2);
  await expect(page.getByTestId('team-1')).toContainText(moved);
  await page.screenshot({ path: 'screenshots/71-tabu-parejas.png', fullPage: true });
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Turnos por equipo: menos' }).click();
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page.locator('.round-label')).toContainText('Turno 1 de 3');
  for (const [i, t] of ['Equipo Rojo', 'Equipo Azul', 'Equipo Verde'].entries()) {
    await expect(page.getByTestId('turn-ready')).toContainText(t);
    await page.getByRole('button', { name: '¡Empezar!' }).click();
    if (i === 2) await page.getByRole('button', { name: '✅ ¡Acertado!' }).click();
    await page.getByRole('button', { name: 'Acabar el turno ya' }).click();
    await page.getByRole('button', { name: i < 2 ? 'Siguiente turno' : 'Ver quién gana' }).click();
  }
  await expect(page.getByTestId('team-final')).toContainText('¡Gana el 🟢 Equipo Verde!');
});

test('palabra a palabra con 3: juntos, va rotando quien adivina', async ({ browser }) => {
  const names = ['Mamá', 'Celia', 'David'];
  const page = await localPlayers(browser, names);
  await pick(page, /Palabra a palabra/);
  await expect(page.getByRole('radiogroup', { name: 'Cómo jugar' })).toHaveCount(0);
  await expect(page.getByTestId('mode-rule')).toContainText('los otros dos dan las pistas');
  await page.screenshot({ path: 'screenshots/67-palabras-ajustes.png' });
  await page.getByRole('button', { name: 'Veces que adivina cada uno: menos' }).click();
  await page.getByRole('button', { name: 'Empezar' }).click();
  const guessers: string[] = [];
  for (let t = 0; t < 3; t++) {
    await expect(page.locator('.round-label')).toContainText(`Turno ${t + 1} de 3`);
    const g = ((await page.getByTestId('guesser').textContent()) ?? '').trim();
    const who = names.find((n) => g.endsWith(n))!;
    guessers.push(who);
    // Las pistas las dan los otros dos, nunca quien adivina
    const cl = (await page.getByTestId('cluers').textContent()) ?? '';
    for (const n of names) expect(cl.includes(n)).toBe(n !== who);
    if (t === 0) await page.screenshot({ path: 'screenshots/68-palabras-turno.png' });
    await page.getByRole('button', { name: '¡Empezar!' }).click();
    await expect(page.getByTestId('guess-who')).toContainText(`Adivina ${who}`);
    if (t === 0) {
      await expect(page.getByTestId('word')).not.toBeEmpty();
      await page.screenshot({ path: 'screenshots/69-palabras-jugando.png' });
      await page.getByRole('button', { name: '✅ ¡Acertado!' }).click();
      await page.getByRole('button', { name: '✅ ¡Acertado!' }).click();
      await page.getByRole('button', { name: '⏭️ Pasar' }).click();
      await page.getByRole('button', { name: '⛔ Falta' }).click();
    }
    await page.getByRole('button', { name: 'Acabar el turno ya' }).click();
    if (t === 0) await expect(page.getByTestId('turn-end')).toContainText('+2 y −1');
    await page.getByRole('button', { name: t < 2 ? 'Siguiente turno' : 'Ver cómo ha ido' }).click();
  }
  expect(new Set(guessers).size).toBe(3);
  await expect(page.getByTestId('team-final')).toContainText('¡Habéis acertado 1!');
});

test('palabra a palabra con 6: por equipos de 3', async ({ browser }) => {
  const page = await localPlayers(browser, ['Ana', 'Berto', 'Carla', 'Dani', 'Eva', 'Fran']);
  await pick(page, /Palabra a palabra/);
  await expect(page.getByRole('radio', { name: '👥 Por equipos' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('team-0').locator('.team-member')).toHaveCount(3);
  // No se puede bajar de 3 por equipo
  await page.getByTestId('team-0').locator('.team-member').first().click();
  await expect(page.getByRole('button', { name: 'Empezar' })).toBeDisabled();
  await page.getByTestId('team-1').locator('.team-member').first().click();
  await expect(page.getByRole('button', { name: 'Empezar' })).toBeEnabled();
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page.locator('.round-label')).toContainText('Turno 1 de 4');
  await expect(page.getByTestId('turn-ready')).toContainText('Equipo Rojo');
  // 2 que dan pistas (+ «…»)
  await expect(page.getByTestId('cluers')).toHaveText(/^[^→]+→[^→]+→ …$/);
  await page.getByRole('button', { name: '¡Empezar!' }).click();
  await page.getByRole('button', { name: '✅ ¡Acertado!' }).click();
  await page.getByRole('button', { name: 'Acabar el turno ya' }).click();
  await page.getByRole('button', { name: 'Siguiente turno' }).click();
  await expect(page.getByTestId('turn-ready')).toContainText('Equipo Azul');
});

test('cadena de dibujos con 2: frase del móvil, dibujar, adivinar y cambiar', async ({ browser }) => {
  const page = await localPlayers(browser, ['Ana', 'Berto']);
  await pick(page, /Cadena de dibujos/);
  await expect(page.getByRole('radiogroup', { name: 'Frase inicial' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page.getByTestId('tel-pass')).toContainText('Paso 1 de 2');
  const drawer = ((await page.getByTestId('tel-pass').locator('h1').textContent()) ?? '').replace('Pásale el móvil a ', '');
  await page.getByRole('button', { name: /^Soy / }).click();
  await expect(page.getByTestId('tel-draw').locator('b')).not.toBeEmpty();
  const box = (await page.getByTestId('sketch').boundingBox())!;
  await page.mouse.move(box.x + 40, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + 180, box.y + 120, { steps: 6 });
  await page.mouse.up();
  await page.getByRole('button', { name: '✅ Listo, tapar y pasar' }).click();
  await expect(page.getByTestId('tel-pass')).not.toContainText(drawer);
  await page.getByRole('button', { name: /^Soy / }).click();
  await page.getByLabel('Tu frase').fill('Un gato');
  await page.getByRole('button', { name: 'Tapar y pasar' }).click();
  await expect(page.getByTestId('tel-show')).toContainText('📱 El móvil propuso');
  await page.getByRole('button', { name: 'Ver el siguiente' }).click();
  await page.getByRole('button', { name: 'Ver el siguiente' }).click();
  await page.getByTestId('tel-judge').getByRole('button', { name: '✅ ¡Sí!' }).click();
  await expect(page.getByTestId('tel-tally')).toContainText('Han llegado bien 1 de 1 cadena');
  await page.screenshot({ path: 'screenshots/70-cadena-dos.png', fullPage: true });
  // Otra: ahora dibuja el otro
  await page.getByRole('button', { name: 'Otra cadena' }).click();
  await expect(page.getByTestId('tel-pass')).not.toContainText(drawer);
});

test('las dos cajas: uno mira, lía al otro, se turnan y con reloj', async ({ browser }) => {
  const page = await localPlayers(browser, ['Ana', 'Berto', 'Carla']);
  await pick(page, /Las dos cajas/);
  // Con 3, se eligen 2: al tocar a Carla juegan Berto y Carla
  await page.getByTestId('player-pick').getByRole('button', { name: /Carla/ }).click();
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Rondas: menos' }).click();
  await expect(page.getByTestId('box-rounds')).toHaveText('2');
  await expect(page.getByTestId('box-seconds')).toHaveText('Sin límite');
  await page.getByRole('button', { name: 'Empezar' }).click();
  const knowers: string[] = [];
  const pts: Record<string, number> = {};
  for (let r = 0; r < 2; r++) {
    const knower = ((await page.getByTestId('box-pass').locator('h1').textContent()) ?? '').replace('Pásale el móvil a ', '');
    knowers.push(knower);
    await page.getByRole('button', { name: `Soy ${knower}: abrir mi caja` }).click();
    const prize = ((await page.getByTestId('box-content').textContent()) ?? '').includes('premio');
    if (r === 0) await page.screenshot({ path: 'screenshots/72-cajas-mirar.png' });
    await page.getByRole('button', { name: 'Cerrar la caja' }).click();
    await expect(page.getByTestId('box-talk')).not.toContainText('premio!');
    await expect(page.getByRole('button', { name: 'Elige una caja' })).toBeDisabled();
    // Ronda 1: se queda la suya; ronda 2: cambia
    const swap = r === 1;
    await page.getByRole('button', { name: swap ? `Me quedo la de ${knower}` : 'Me quedo la mía' }).click();
    if (r === 0) await page.screenshot({ path: 'screenshots/73-cajas-elegir.png' });
    await page.getByRole('button', { name: '🔓 Abrir las cajas' }).click();
    const chooser = ['Berto', 'Carla'].find((n) => n !== knower)!;
    const winner = swap === prize ? chooser : knower;
    pts[winner] = (pts[winner] ?? 0) + 1;
    await expect(page.getByTestId('box-result')).toContainText(`¡${winner} se lleva el premio!`);
    if (r === 0) await page.screenshot({ path: 'screenshots/74-cajas-abrir.png' });
    await page.getByRole('button', { name: r === 0 ? /^Siguiente ronda/ : 'Ver quién gana' }).click();
  }
  expect(knowers[0]).not.toBe(knowers[1]);
  await expect(page.getByTestId('box-final')).toContainText(pts.Berto === pts.Carla ? '¡Empate!' : '¡Gana');
  // Revancha con reloj: si se acaba el tiempo, cada uno se queda la suya
  await page.getByRole('button', { name: 'Revancha' }).click();
  await page.getByRole('button', { name: 'Tiempo para convencer: más' }).click();
  await expect(page.getByTestId('box-seconds')).toHaveText('30 s');
  await page.getByRole('button', { name: 'Empezar' }).click();
  await page.getByRole('button', { name: /abrir mi caja/ }).click();
  await page.getByRole('button', { name: 'Cerrar la caja' }).click();
  await expect(page.getByTestId('box-left')).toHaveText('30 s');
  await page.clock.fastForward(31000);
  await expect(page.getByTestId('box-reveal')).toContainText('se quedó con su caja');
});
