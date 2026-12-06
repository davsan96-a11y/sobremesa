import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { createRoom, joinRoom, newPlayer, rpc, setSettings, shot, stateOf, waitPhase, type P } from './helpers';

/**
 * Batería de los juegos nuevos:
 *  - Online: mayoría manda, ¿quién es más probable?, respuesta trampa, subasta, palabra encadenada,
 *    el más rápido.
 *  - Sala: volver a la sala, disolver, salir, caducidad.
 *  - Un solo móvil: Tabú, mímica, el sombrero, móvil en la frente, cadena de dibujos.
 */

const NAMES: [string, string][] = [
  ['Host', '🦊'],
  ['Ana', '🐻'],
  ['Berto', '🐼'],
  ['Carla', '🐷'],
];

async function setup(browser: Browser, n: number, game: RegExp, settings: Record<string, unknown> = {}) {
  const host = await newPlayer(browser, NAMES[0][0], NAMES[0][1]);
  const code = await createRoom(host);
  const others: P[] = [];
  for (const [name, e] of NAMES.slice(1, n)) {
    const p = await newPlayer(browser, name, e, { width: 375, height: 667 });
    await joinRoom(p, code);
    others.push(p);
  }
  await host.page.getByRole('radio', { name: game }).click();
  await setSettings(host, code, { rounds: 1, ...settings });
  await expect(others[0].page.getByTestId('settings-summary')).toContainText(new RegExp(game.source.replace(/^\^/, '')));
  await host.page.getByRole('button', { name: /^Empezar ·/ }).click();
  const all = [host, ...others];
  await waitPhase(all, 'play');
  return { host, code, others, all };
}

const stage = (p: P, s: string | RegExp) =>
  expect(p.page.locator('[data-stage]')).toHaveAttribute('data-stage', s, { timeout: 20000 });

async function points(p: P, code: string) {
  const s = await stateOf(p, code);
  return Object.fromEntries(s.scores.map((x: any) => [x.name, x.points]));
}

async function finish(host: P, all: P[]) {
  await host.page.getByRole('button', { name: 'Ver resultados finales' }).click();
  await waitPhase(all, 'final');
}

// ───────────────────────── Online ─────────────────────────

test('mayoría manda: puntúan los que votan con la mayoría', async ({ browser }) => {
  const { host, code, others, all } = await setup(browser, 3, /Mayoría manda/);
  await expect(host.page.getByTestId('question')).not.toBeEmpty();
  const opts = host.page.locator('.opt-list .btn');
  await opts.nth(0).click();
  await others[0].page.locator('.opt-list .btn').nth(0).click();
  await others[1].page.locator('.opt-list .btn').nth(1).click();
  await stage(host, 'reveal');
  await expect(others[1].page.getByTestId('majority-bars')).toBeVisible();
  await shot(others[1], '40-mayoria');
  expect(await points(host, code)).toMatchObject({ Host: 2, Ana: 2, Berto: 0 });
  await finish(host, all);
});

test('¿quién es más probable?: el más votado y +1 a los de la mayoría', async ({ browser }) => {
  const { host, code, others, all } = await setup(browser, 3, /más probable/);
  const [ana, berto] = others;
  await host.page.getByRole('button', { name: /Ana/ }).click();
  await berto.page.getByRole('button', { name: /Ana/ }).click();
  await ana.page.getByRole('button', { name: /Berto/ }).click();
  await stage(host, 'reveal');
  await expect(berto.page.getByTestId('probable-winner')).toContainText('Ana');
  await shot(ana, '41-probable');
  expect(await points(host, code)).toMatchObject({ Host: 1, Berto: 1, Ana: 0 });
  await finish(host, all);
});

test('con 2 online: ¿quién es más probable? solo puntúa si coincidís', async ({ browser }) => {
  const { host, code, others, all } = await setup(browser, 2, /más probable/, { rounds: 2 });
  const [ana] = others;
  // Ronda 1: no coinciden → nadie puntúa
  await host.page.getByRole('button', { name: /Ana/ }).click();
  await ana.page.getByRole('button', { name: /Host/ }).click();
  await stage(host, 'reveal');
  await expect(ana.page.getByTestId('probable-winner')).toContainText('No habéis coincidido');
  expect(await points(host, code)).toMatchObject({ Host: 0, Ana: 0 });
  // Ronda 2: coinciden → +1 cada uno
  await host.page.getByRole('button', { name: 'Siguiente ronda' }).click();
  await stage(host, 'vote');
  await host.page.getByRole('button', { name: /Ana/ }).click();
  await ana.page.getByRole('button', { name: /Ana/ }).click();
  await stage(host, 'reveal');
  expect(await points(host, code)).toMatchObject({ Host: 1, Ana: 1 });
  await finish(host, all);
});

test('respuesta trampa: inventar, votar, «la sabía» y trampas que cuelan', async ({ browser }) => {
  const { host, code, others, all } = await setup(browser, 3, /Respuesta trampa/);
  const [ana, berto] = others;
  const real: string = (await stateOf(host, code)).priv_all[host.id!].a;
  // La respuesta de verdad no viaja a los demás
  const anaState = await stateOf(ana, code);
  expect(JSON.stringify(anaState)).not.toContain(real);
  await host.page.getByLabel('Tu respuesta trampa').fill(real.toUpperCase());
  await host.page.getByRole('button', { name: 'Guardar' }).click();
  await ana.page.getByLabel('Tu respuesta trampa').fill('Un tipo de queso azul de Asturias');
  await ana.page.getByRole('button', { name: 'Guardar' }).click();
  await berto.page.getByLabel('Tu respuesta trampa').fill('Una danza medieval de Burgos');
  await berto.page.getByRole('button', { name: 'Guardar' }).click();
  await stage(host, 'vote');
  await expect(host.page.getByTestId('knew-it')).toBeVisible();
  await shot(ana, '42-trampa-votar');
  // Ana no puede votar su propia trampa
  await expect(ana.page.getByRole('button', { name: /queso azul.*\(la tuya\)/ })).toBeDisabled();
  await ana.page.getByTestId('trampa-options').getByRole('button', { name: real, exact: true }).click();
  await berto.page.getByTestId('trampa-options').getByRole('button', { name: /queso azul/ }).click();
  await stage(host, 'reveal');
  await expect(berto.page.getByTestId('real-answer')).toContainText(real);
  await shot(berto, '43-trampa-resultado');
  expect(await points(host, code)).toMatchObject({ Host: 2, Ana: 3, Berto: 0 });
  await finish(host, all);
});

test('subasta: apostar a ciegas, acertar suma y fallar resta', async ({ browser }) => {
  const { host, code, others, all } = await setup(browser, 3, /Subasta/);
  const [ana, berto] = others;
  await expect(host.page.getByTestId('topic')).not.toBeEmpty();
  // La pregunta aún no se ve
  expect(JSON.stringify((await stateOf(ana, code)).pub)).not.toContain('"q"');
  await host.page.getByTestId('bets').getByRole('button', { name: '5', exact: true }).click();
  await ana.page.getByTestId('bets').getByRole('button', { name: '2', exact: true }).click();
  await berto.page.getByTestId('bets').getByRole('button', { name: '1', exact: true }).click();
  await stage(host, 'ask');
  await shot(ana, '44-subasta-pregunta');
  const priv = (await stateOf(host, code)).priv_all[host.id!];
  const correct: string = priv.opts[priv.a];
  const wrong: string = priv.opts.find((_: string, i: number) => i !== priv.a);
  await host.page.getByTestId('subasta-options').getByRole('button', { name: correct, exact: true }).click();
  await ana.page.getByTestId('subasta-options').getByRole('button', { name: wrong, exact: true }).click();
  await expect(host.page.getByText('✅ Respuesta guardada')).toBeVisible();
  await expect(ana.page.getByText('✅ Respuesta guardada')).toBeVisible();
  await expect(host.page.getByTestId('done-count')).toHaveText('2 de 3 listos');
  // Berto no contesta: el anfitrión revela sin esperar los 20 s
  await host.page.getByRole('button', { name: 'Revelar ya' }).click();
  await stage(host, 'reveal');
  await expect(ana.page.getByTestId('subasta-reveal')).toContainText(correct);
  expect(await points(host, code)).toMatchObject({ Host: 5, Ana: -2, Berto: -1 });
  await finish(host, all);
});

test('palabra encadenada: sílaba, palabra que no vale y se acaba el tiempo', async ({ browser }) => {
  const { host, code, others, all } = await setup(browser, 3, /^⛓️ Palabra encadenada/, { chain_s: 5 });
  const [ana, berto] = others;
  const need = async (p: P) => ((await p.page.getByTestId('need').textContent()) ?? '').replace('…', '').trim().toLowerCase();
  // Empieza el anfitrión (primero en entrar)
  await expect(ana.page.getByTestId('chain-turn')).toContainText('Host');
  const n1 = await need(host);
  expect(n1.length).toBeGreaterThan(0);
  await host.page.getByLabel('Tu palabra').fill(`${n1}lo`);
  await host.page.getByRole('button', { name: 'Enviar' }).click();
  await stage(host, 't_1');
  await expect(host.page.getByTestId('chain-turn')).toContainText('Ana');
  // Palabra que no empieza por la sílaba: no se envía
  await ana.page.getByLabel('Tu palabra').fill('xxxx');
  await ana.page.getByRole('button', { name: 'Enviar' }).click();
  await expect(ana.page.getByTestId('chain-error')).toContainText('Tiene que empezar');
  await shot(ana, '45-cadena-error');
  const n2 = await need(ana);
  expect(n2).toBe('lo');
  await ana.page.getByLabel('Tu palabra').fill('Loma');
  await ana.page.getByRole('button', { name: 'Enviar' }).click();
  await stage(host, 't_2');
  await expect(berto.page.getByTestId('need')).toContainText('MA');
  // Berto no escribe nada: se le acaba el tiempo
  await stage(host, 'reveal');
  await expect(host.page.getByTestId('chain-loser')).toContainText('Berto');
  await expect(host.page.getByTestId('chain')).toContainText('Loma');
  await shot(berto, '46-cadena-fin');
  expect(await points(host, code)).toMatchObject({ Host: 1, Ana: 1, Berto: -1 });
  await finish(host, all);
});

test('el más rápido: la cuadrícula sale a la vez, puntúa el correcto y resta el que falla', async ({ browser }) => {
  const { host, code, others, all } = await setup(browser, 3, /El más rápido/);
  const [ana] = others;
  const target = ((await host.page.getByTestId('target').textContent()) ?? '').trim();
  // Antes de tiempo no hay cuadrícula
  await expect(host.page.locator('[data-cell]')).toHaveCount(0);
  await expect(host.page.locator(`[data-cell="${target}"]`)).toBeVisible({ timeout: 12000 });
  await expect(ana.page.locator('[data-cell]').first()).toBeVisible();
  await host.page.locator(`[data-cell="${target}"]`).click();
  await ana.page.locator(`[data-cell]:not([data-cell="${target}"])`).first().click();
  await expect(host.page.getByTestId('rapido-mine')).toContainText('Tocaste');
  await stage(host, 'reveal');
  await expect(ana.page.getByTestId('rapido-result')).toContainText(target);
  await shot(host, '47-rapido');
  const s = await stateOf(host, code);
  const tap = s.entries.find((e: any) => e.kind === 'tap' && e.player_id === host.id);
  expect(tap.value.ms).toBeGreaterThan(0);
  expect(tap.value.ms).toBeLessThan(5000);
  expect(await points(host, code)).toMatchObject({ Host: 3, Ana: -1, Berto: 0 });
  await finish(host, all);
});

// ───────────────────────── Sala ─────────────────────────

test('sala: volver a la sala, salir, disolver y caducidad', async ({ browser }) => {
  const { host, code, others, all } = await setup(browser, 3, /Mayoría manda/);
  const [ana, berto] = others;
  // Botón claro arriba para volver a la sala
  await host.page.getByTestId('top-to-lobby').click();
  await host.page.getByRole('dialog').getByRole('button', { name: 'Volver a la sala' }).click();
  await waitPhase(all, 'lobby');
  await expect(host.page.getByTestId('expires')).toBeVisible();
  const st = await stateOf(host, code);
  expect(st.expires_at - st.server_now).toBeGreaterThan(29 * 60000);
  expect(st.expires_at - st.server_now).toBeLessThanOrEqual(30 * 60000 + 1000);
  // Un jugador se va
  await berto.page.getByTestId('leave-room').click();
  await berto.page.getByRole('dialog').getByRole('button', { name: 'Salir de la sala' }).click();
  await expect(berto.page.getByText('Has salido de la sala')).toBeVisible();
  await expect(berto.page.getByRole('button', { name: 'Crear sala' })).toBeVisible();
  await expect(host.page.getByTestId('player-list').locator('li')).toHaveCount(2);
  // El anfitrión no puede «salir»: disuelve
  await expect(host.page.getByTestId('leave-room')).toHaveCount(0);
  await host.page.getByTestId('dissolve').click();
  await shot(host, '48-disolver');
  await host.page.getByRole('dialog').getByRole('button', { name: 'Disolver sala' }).click();
  await expect(host.page.getByText('Sala disuelta')).toBeVisible();
  // Los demás salen solos al inicio
  await expect(ana.page.getByText('La sala se ha cerrado')).toBeVisible({ timeout: 8000 });
  await expect(ana.page.getByRole('button', { name: 'Crear sala' })).toBeVisible();
  expect(await ana.page.evaluate(() => localStorage.getItem('sbm_session_v1'))).toBeNull();
  await expect(rpc('sbm_get_state', { p_code: code, p_player_id: ana.id, p_secret: ana.secret })).rejects.toThrow(/no existe/);
});

// ───────────────────────── Un solo móvil ─────────────────────────

const localCtx: BrowserContext[] = [];
test.afterEach(async () => {
  await Promise.all(localCtx.splice(0).map((c) => c.close().catch(() => {})));
});

async function localPlayers(browser: Browser, names: string[]): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'es-ES' });
  localCtx.push(ctx);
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
const teamOf = async (page: Page) => ((await page.getByTestId('turn-ready').textContent()) ?? '').includes('🔴 Equipo Rojo:') ? 0 : 1;

test('un solo móvil: tabú por equipos con acierto, pasar y prohibida', async ({ browser }) => {
  const page = await localPlayers(browser, ['Ana', 'Berto', 'Carla', 'Dani']);
  await pick(page, /Tabú/);
  await expect(page.getByTestId('teams')).toBeVisible();
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Turnos por equipo: menos' }).click();
  await expect(page.getByTestId('turns-each')).toHaveText('1');
  await page.getByRole('button', { name: 'Empezar' }).click();
  // Turno 1 (Rojo): 2 aciertos, 1 pasar, 1 prohibida → +1
  expect(await teamOf(page)).toBe(0);
  await page.getByRole('button', { name: '¡Empezar!' }).click();
  await expect(page.getByTestId('forbid').locator('li')).toHaveCount(4);
  await page.screenshot({ path: 'screenshots/50-tabu.png' });
  await page.getByRole('button', { name: '✅ ¡Acertado!' }).click();
  await page.getByRole('button', { name: '⏭️ Pasar' }).click();
  await page.getByRole('button', { name: '✅ ¡Acertado!' }).click();
  await page.getByRole('button', { name: '⛔ Dijo una prohibida' }).click();
  // Se acaba el tiempo (60 s)
  await page.clock.fastForward(61000);
  await expect(page.getByTestId('turn-end')).toContainText('+2 y −1');
  await page.getByRole('button', { name: 'Siguiente turno' }).click();
  // Turno 2 (Azul): 1 acierto → empate a 1
  expect(await teamOf(page)).toBe(1);
  await page.getByRole('button', { name: '¡Empezar!' }).click();
  await page.getByRole('button', { name: '✅ ¡Acertado!' }).click();
  await page.getByRole('button', { name: 'Acabar el turno ya' }).click();
  await page.getByRole('button', { name: 'Ver quién gana' }).click();
  await expect(page.getByTestId('team-final')).toContainText('¡Empate!');
});

test('un solo móvil: mímica con categoría y equipo ganador', async ({ browser }) => {
  const page = await localPlayers(browser, ['Ana', 'Berto', 'Carla', 'Dani']);
  await pick(page, /Mímica/);
  await page.getByTestId('mimica-cats').getByRole('button', { name: /Refranes/ }).click();
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Turnos por equipo: menos' }).click();
  await page.getByRole('button', { name: 'Empezar' }).click();
  await page.getByRole('button', { name: '¡Empezar!' }).click();
  await expect(page.getByTestId('word-card')).toContainText('Refranes');
  await expect(page.getByTestId('forbid')).toHaveCount(0);
  await page.getByRole('button', { name: '✅ ¡Acertado!' }).click();
  await page.getByRole('button', { name: '✅ ¡Acertado!' }).click();
  await page.getByRole('button', { name: 'Acabar el turno ya' }).click();
  await page.getByRole('button', { name: 'Siguiente turno' }).click();
  await page.getByRole('button', { name: '¡Empezar!' }).click();
  await page.getByRole('button', { name: 'Acabar el turno ya' }).click();
  await page.getByRole('button', { name: 'Ver quién gana' }).click();
  await expect(page.getByTestId('team-final')).toContainText('Equipo Rojo');
  // Los puntos del equipo pasan a cada jugador (aparecen en la lista)
  await page.getByRole('button', { name: 'Volver a los juegos' }).click();
  await expect(page.getByTestId('local-players')).toContainText('2 pts');
});

test('un solo móvil: el sombrero en 3 rondas con cartas al azar y escritas', async ({ browser }) => {
  const page = await localPlayers(browser, ['Ana', 'Berto', 'Carla', 'Dani']);
  await pick(page, /El sombrero/);
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Número de cartas: menos' }).click();
  await expect(page.getByTestId('hat-count')).toHaveText('10');
  await page.getByRole('button', { name: 'Empezar' }).click();
  const phases = ['Describir', 'Una palabra', 'Mímica'];
  for (let ph = 0; ph < 3; ph++) {
    await expect(page.getByTestId('turn-ready')).toContainText(phases[ph]);
    await page.getByRole('button', { name: '¡Empezar!' }).click();
    // Una pasada vuelve al final del mazo: siguen quedando 10
    await page.getByRole('button', { name: '⏭️ Pasar' }).click();
    await expect(page.locator('.round-label')).toContainText('quedan 10 de 10');
    for (let k = 0; k < 10; k++) await page.getByRole('button', { name: '✅ ¡Acertado!' }).click();
    await expect(page.getByTestId('turn-end')).toContainText('Se acabaron las cartas');
    await page.getByRole('button', { name: ph < 2 ? /^Empezar Ronda/ : 'Ver quién gana' }).click();
  }
  // Rojo hizo las rondas 1 y 3 (20), Azul la 2 (10)
  await expect(page.getByTestId('team-final')).toContainText('Equipo Rojo');
  await expect(page.getByTestId('teams')).toContainText('· 20');
  await expect(page.getByTestId('teams')).toContainText('· 10');
  // Ahora escribiendo los nombres (1 por persona)
  await page.getByRole('button', { name: 'Volver a los juegos' }).click();
  await pick(page, /El sombrero/);
  await page.getByRole('radio', { name: '✍️ Las escribimos' }).click();
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Nombres por persona: menos' }).click();
  await page.getByRole('button', { name: 'Empezar' }).click();
  for (const n of ['Cleopatra', 'Napoleón', 'Shakira', 'Goku']) {
    await page.getByRole('button', { name: /^Soy / }).click();
    await page.getByLabel('Nombre para el sombrero').fill(n);
    await page.getByRole('button', { name: 'Añadir' }).click();
  }
  await page.getByRole('button', { name: '¡Empezar!' }).click();
  await expect(page.locator('.round-label')).toContainText('quedan 4 de 4');
  await expect(page.getByTestId('word')).toHaveText(/Cleopatra|Napoleón|Shakira|Goku/);
});

test('un solo móvil: móvil en la frente con toques, tiempo y ganador', async ({ browser }) => {
  const page = await localPlayers(browser, ['Ana', 'Berto']);
  await pick(page, /Móvil en la frente/);
  await page.getByTestId('frente-cats').getByRole('button', { name: /Animales/ }).click();
  await page.getByRole('button', { name: 'Empezar' }).click();
  const firstName = ((await page.getByTestId('frente-ready').locator('h1').textContent()) ?? '').replace('Le toca a ', '');
  const turn = async (oks: number, passes: number) => {
    await page.getByRole('button', { name: 'Empezar' }).click();
    await page.clock.runFor(3100);
    await expect(page.getByTestId('frente-word')).not.toBeEmpty();
    for (let i = 0; i < oks; i++) await page.getByRole('button', { name: 'Acertado' }).click();
    for (let i = 0; i < passes; i++) await page.getByRole('button', { name: 'Pasar' }).click();
    await page.clock.fastForward(61000);
    await expect(page.getByTestId('frente-end')).toContainText(`${oks} ${oks === 1 ? 'acierto' : 'aciertos'}`);
  };
  await turn(3, 1);
  await page.screenshot({ path: 'screenshots/51-frente-fin-turno.png' });
  await page.getByRole('button', { name: 'Siguiente jugador' }).click();
  await turn(1, 2);
  await page.getByRole('button', { name: 'Ver quién gana' }).click();
  await expect(page.getByTestId('frente-final')).toContainText(`¡Gana ${firstName}!`);
});

test('un solo móvil: cadena de dibujos (frase → dibujo → frase) y resultado', async ({ browser }) => {
  const page = await localPlayers(browser, ['Ana', 'Berto', 'Carla']);
  await pick(page, /Cadena de dibujos/);
  await page.getByRole('button', { name: 'Empezar' }).click();
  // 1: escribe la frase
  await page.getByRole('button', { name: /^Soy / }).click();
  await page.getByLabel('Tu frase').fill('Un pingüino haciendo surf');
  await page.getByRole('button', { name: 'Tapar y pasar' }).click();
  // 2: la dibuja
  await page.getByRole('button', { name: /^Soy / }).click();
  await expect(page.getByTestId('tel-draw')).toContainText('Un pingüino haciendo surf');
  const box = (await page.getByTestId('sketch').boundingBox())!;
  await page.mouse.move(box.x + 50, box.y + 50);
  await page.mouse.down();
  await page.mouse.move(box.x + 200, box.y + 150, { steps: 8 });
  await page.mouse.up();
  await page.getByRole('button', { name: '✅ Listo, tapar y pasar' }).click();
  // 3: ve solo el dibujo y escribe qué es
  await page.getByRole('button', { name: /^Soy / }).click();
  await expect(page.getByTestId('tel-write')).not.toContainText('pingüino');
  await expect(page.getByTestId('tel-write').locator('svg polyline')).toHaveCount(1);
  await page.getByLabel('Tu frase').fill('Un pájaro en una tabla');
  await page.getByRole('button', { name: 'Tapar y pasar' }).click();
  // Resultado paso a paso
  await expect(page.getByTestId('tel-show')).toContainText('Un pingüino haciendo surf');
  await page.getByRole('button', { name: 'Ver el siguiente' }).click();
  await page.getByRole('button', { name: 'Ver el siguiente' }).click();
  await expect(page.getByTestId('tel-show')).toContainText('Un pájaro en una tabla');
  await page.screenshot({ path: 'screenshots/52-cadena-dibujos.png', fullPage: true });
});

test('un solo móvil: cada juego avisa si faltan jugadores', async ({ browser }) => {
  const page = await localPlayers(browser, ['Ana']);
  await pick(page, /Cadena de dibujos/);
  await expect(page.getByText('Cadena de dibujos necesita al menos 2 jugadores')).toBeVisible();
});
