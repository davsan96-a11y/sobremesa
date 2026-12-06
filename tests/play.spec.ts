import { test, expect, type Browser } from '@playwright/test';
import { createRoom, joinRoom, newPlayer, setSettings, shot, stateOf, waitPhase, type P } from './helpers';

/** Partidas completas de los 7 juegos con varios móviles en navegadores separados */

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
  await expect(others[0].page.getByTestId('settings-summary')).toContainText(game);
  return { host, code, others, all: [host, ...others] };
}

const startGame = (host: P) => host.page.getByRole('button', { name: /^Empezar ·/ }).click();
const stage = (p: P, s: string | RegExp) => expect(p.page.locator('[data-stage]')).toHaveAttribute('data-stage', s, { timeout: 15000 });
async function points(p: P, code: string) {
  const s = await stateOf(p, code);
  return Object.fromEntries(s.scores.map((x: any) => [x.name, x.points]));
}
async function finish(host: P, all: P[]) {
  await host.page.getByRole('button', { name: 'Ver resultados finales' }).click();
  await waitPhase(all, 'final');
}

test('sintonía: parejas que coinciden suman 3', async ({ browser }) => {
  const { host, code, others, all } = await setup(browser, 4, /Sintonía/);
  await startGame(host);
  await waitPhase(all, 'play');
  await expect(host.page.getByTestId('theme')).not.toBeEmpty();
  await shot(host, '01-sintonia-tema');
  const s = await stateOf(host, code);
  const groups: string[][] = s.pub.groups;
  expect(groups).toHaveLength(2);
  const byId = new Map(all.map((p) => [p.id!, p]));
  // Primer grupo coincide (con tilde y plural distintos), el segundo no
  const words: [string, string][] = [
    ['Manzana', 'manzanas'],
    ['Pera', 'Uva'],
  ];
  for (let g = 0; g < 2; g++)
    for (let k = 0; k < 2; k++) {
      const p = byId.get(groups[g][k])!;
      await p.page.getByLabel('Tu palabra').fill(words[g][k]);
      await p.page.getByRole('button', { name: 'Enviar' }).click();
    }
  await stage(host, 'reveal');
  await shot(others[0], '02-sintonia-resultado');
  await expect(host.page.getByTestId('sintonia-result')).toContainText('¡Sintonía!');
  const pts = await points(host, code);
  for (const id of groups[0]) expect(pts[byId.get(id)!.name]).toBe(3);
  for (const id of groups[1]) expect(pts[byId.get(id)!.name]).toBe(0);
  await finish(host, all);
  await shot(host, '03-final');
});

test('¿quién lo dijo?: votar autores y puntos', async ({ browser }) => {
  const { host, code, all } = await setup(browser, 3, /Quién lo dijo/);
  await startGame(host);
  await waitPhase(all, 'play');
  for (const p of all) {
    await p.page.getByLabel('Tu respuesta').fill(`Respuesta de ${p.name}`);
    await p.page.getByRole('button', { name: 'Guardar' }).click();
  }
  for (let i = 0; i < 3; i++) {
    await stage(host, `vote_${i}`);
    const txt = (await host.page.getByTestId('answer-text').textContent())!;
    const author = all.find((p) => txt.includes(p.name))!;
    for (const p of all) {
      // Todos aciertan menos el autor (que vota a otro para disimular)
      const target = p === author ? all.find((x) => x !== author)! : author;
      await p.page.getByRole('button', { name: `${target.emoji} ${target.name}` }).click();
    }
    await stage(host, `show_${i}`);
    await expect(host.page.getByTestId('author')).toContainText(author.name);
    if (i === 0) await shot(host, '10-quien-autor');
    if (i < 2) await host.page.getByRole('button', { name: 'Siguiente respuesta' }).click();
  }
  const pts = await points(host, code);
  for (const p of all) expect(pts[p.name]).toBe(4); // 2 aciertos × 2
  await finish(host, all);
});

test('¿mentira o verdad?: el lector ve la verdad, los demás votan', async ({ browser }) => {
  const { host, code, others, all } = await setup(browser, 3, /Mentira o verdad/);
  await startGame(host);
  await waitPhase(all, 'play');
  // Lee el primero en llegar (el anfitrión)
  const truthTxt = (await host.page.getByTestId('secret-truth').textContent())!;
  const truth = truthTxt.includes('VERDAD');
  await shot(host, '20-mentira-lector');
  await shot(others[0], '21-mentira-votar');
  await others[0].page.getByRole('button', { name: truth ? '✅ Verdad' : '🤥 Mentira' }).click();
  await others[1].page.getByRole('button', { name: truth ? '🤥 Mentira' : '✅ Verdad' }).click();
  await stage(host, 'reveal');
  await expect(others[1].page.getByTestId('verdict')).toContainText(truth ? 'VERDAD' : 'MENTIRA');
  const pts = await points(host, code);
  expect(pts).toMatchObject({ Ana: 2, Berto: 0, Host: 1 });
  await finish(host, all);
});

test('dibujo rápido: tiempo elegido, dibujar, votar y puntos', async ({ browser }) => {
  test.setTimeout(120000);
  const { host, code, others, all } = await setup(browser, 3, /Dibujo/);
  await expect(host.page.getByTestId('draw-s')).toHaveText('10 s');
  await host.page.getByRole('button', { name: 'Más segundos' }).click();
  await expect(host.page.getByTestId('draw-s')).toHaveText('15 s');
  await expect(others[0].page.getByTestId('settings-summary')).toContainText('15 s por dibujo');
  await startGame(host);
  await waitPhase(all, 'play');
  await expect(others[0].page.getByTestId('draw-time')).toContainText('15 segundos');
  await host.page.getByRole('button', { name: '🎨 ¡A dibujar!' }).click();
  await expect.poll(async () => (await stateOf(host, code)).deadline).toBeTruthy();
  const st = await stateOf(host, code);
  const span = st.deadline - st.server_now;
  expect(span).toBeGreaterThan(15000);
  expect(span).toBeLessThan(19500);
  await Promise.all(
    all.map(async (p, i) => {
      const c = p.page.getByTestId('canvas');
      await expect(c).toHaveClass(/is-active/, { timeout: 10000 });
      const b = (await c.boundingBox())!;
      await p.page.mouse.move(b.x + 20, b.y + 20 + i * 30);
      await p.page.mouse.down();
      for (let k = 1; k <= 10; k++) await p.page.mouse.move(b.x + 20 + k * 20, b.y + 20 + i * 30 + k * 10);
      await p.page.mouse.up();
    }),
  );
  await shot(others[0], '30-dibujo-lienzo');
  await stage(host, 'vote');
  await expect(host.page.getByTestId('gallery').locator('.gallery-item')).toHaveCount(3);
  await shot(others[0], '31-dibujo-galeria');
  // Todos votan a Ana; Ana vota al anfitrión
  const ana = others[0];
  for (const p of all) {
    const target = p === ana ? host : ana;
    await p.page.getByRole('button', { name: `Votar el dibujo de ${target.name}` }).click();
  }
  await stage(host, 'reveal');
  const pts = await points(host, code);
  expect(pts).toMatchObject({ Ana: 2 * 2 + 3, Host: 2 });
  const s = await stateOf(ana, code);
  expect(s.entries.filter((e: any) => e.kind === 'draw').every((e: any) => e.value.length >= 1)).toBe(true);
  await finish(host, all);
});

test('busca tu pareja: palabras secretas y encontrarse', async ({ browser }) => {
  const { host, code, others, all } = await setup(browser, 4, /Busca tu pareja/);
  await startGame(host);
  await waitPhase(all, 'play');
  const s = await stateOf(host, code);
  const byId = new Map(all.map((p) => [p.id!, p]));
  // Los demás no reciben las palabras ajenas
  const sa = await stateOf(others[0], code);
  expect(sa.priv_all).toBeUndefined();
  expect(sa.my_priv.word).toBeTruthy();
  await others[0].page.getByTestId('secret').click();
  await expect(others[0].page.getByTestId('secret')).toContainText(sa.my_priv.word);
  await shot(others[0], '40-pareja-palabra');
  const groups: string[][] = [...new Set(Object.values(s.priv_all).map((d: any) => JSON.stringify(d.group)))].map((g) =>
    JSON.parse(g),
  );
  // Un error primero (no pasa nada), luego todos eligen bien: primero el grupo 1, luego el 2
  const [a0, a1] = groups[0].map((id) => byId.get(id)!);
  const [b0, b1] = groups[1].map((id) => byId.get(id)!);
  await a0.page.getByRole('button', { name: `${b0.emoji} ${b0.name}` }).click();
  await a0.page.getByRole('button', { name: `${b0.emoji} ${b0.name}` }).click(); // deselecciona
  await a0.page.getByRole('button', { name: `${a1.emoji} ${a1.name}` }).click();
  await a1.page.getByRole('button', { name: `${a0.emoji} ${a0.name}` }).click();
  await expect(a0.page.getByTestId('found')).toBeVisible();
  await b0.page.getByRole('button', { name: `${b1.emoji} ${b1.name}` }).click();
  await b1.page.getByRole('button', { name: `${b0.emoji} ${b0.name}` }).click();
  await stage(host, 'reveal');
  await shot(host, '41-pareja-resultado');
  const pts = await points(host, code);
  expect(pts[a0.name]).toBe(5);
  expect(pts[b1.name]).toBe(4);
  await finish(host, all);
});

test('reto del orden + ranking de la noche con dos juegos', async ({ browser }) => {
  const { host, code, others, all } = await setup(browser, 3, /Reto del orden/);
  await startGame(host);
  await waitPhase(all, 'play');
  await expect(host.page.getByTestId('challenge')).not.toBeEmpty();
  const vals = [40, 38, 42];
  for (let i = 0; i < 3; i++) {
    await all[i].page.getByLabel('Tu número').fill(String(vals[i]));
    await all[i].page.getByRole('button', { name: 'Enviar en secreto' }).click();
  }
  await stage(host, 'line');
  await shot(others[0], '50-orden-fila');
  // El anfitrión marca la fila bien: Ana (38), Host (40), Berto (42)
  for (const p of [others[0], host, others[1]]) await host.page.getByRole('button', { name: `${p.emoji} ${p.name}` }).click();
  await host.page.getByRole('button', { name: 'Comprobar la fila' }).click();
  await stage(host, 'reveal');
  await expect(others[1].page.getByTestId('orden-verdict')).toContainText('perfecta');
  const pts = await points(host, code);
  expect(pts).toMatchObject({ Host: 5, Ana: 5, Berto: 5 });
  await finish(host, all);

  // Otro juego en la misma sala: los puntos de la noche se acumulan
  await host.page.getByRole('button', { name: /Volver a la sala · otro juego/ }).click();
  await waitPhase(all, 'lobby');
  await host.page.getByRole('radio', { name: /Mentira o verdad/ }).click();
  await startGame(host);
  await waitPhase(all, 'play');
  const truth = ((await host.page.getByTestId('secret-truth').textContent()) ?? '').includes('VERDAD');
  await others[0].page.getByRole('button', { name: truth ? '✅ Verdad' : '🤥 Mentira' }).click();
  await others[1].page.getByRole('button', { name: truth ? '✅ Verdad' : '🤥 Mentira' }).click();
  await stage(host, 'reveal');
  await finish(host, all);
  await expect(host.page.getByTestId('night')).toBeVisible();
  const f = await stateOf(host, code);
  const ana = f.scores.find((x: any) => x.name === 'Ana');
  expect(ana.points).toBe(2);
  expect(ana.total).toBe(7);
  await shot(host, '51-ranking-noche');
});

test('la bomba: tic-tac, explota a la vez y se pierde una vida', async ({ browser }) => {
  test.setTimeout(150000);
  const { host, code, others, all } = await setup(browser, 3, /La bomba/, { lives: 1, bomb_min: 10, bomb_max: 20 });
  await expect(host.page.getByTestId('rec-bomba')).toHaveText('👥 3+ recomendado');
  await expect(host.page.getByTestId('bomb-min')).toHaveText('10 s');
  await expect(host.page.getByTestId('bomb-max')).toHaveText('20 s');
  await expect(others[0].page.getByTestId('settings-summary')).toContainText('10 s–20 s');
  await startGame(host);
  await waitPhase(all, 'play');
  await expect(others[0].page.getByTestId('bomb-word')).not.toBeEmpty();
  await host.page.getByRole('button', { name: '💣 Encender la bomba' }).click();
  await Promise.all(all.map((p) => expect(p.page.getByTestId('ticking')).toBeVisible()));
  await shot(others[0], '60-bomba-tictac');
  const s = await stateOf(host, code);
  const wait = s.deadline - s.server_now;
  expect(wait).toBeGreaterThan(9000);
  expect(wait).toBeLessThan(21000);
  // El tic-tac acelera: al principio espaciado, al final muy rápido
  const dur = async () => parseInt(await others[0].page.getByTestId('ticking').evaluate((e) => (e as HTMLElement).style.animationDuration));
  const early = await dur();
  await expect.poll(async () => (await stateOf(host, code)).server_now, { timeout: 25000, intervals: [200] }).toBeGreaterThan(s.deadline - 2500);
  const late = await dur();
  expect(early).toBeGreaterThan(late);
  expect(late).toBeLessThan(200);
  await Promise.all(all.map((p) => expect(p.page.getByTestId('boom')).toBeVisible({ timeout: 70000 })));
  await host.page.getByRole('button', { name: `${others[1].emoji} ${others[1].name}` }).click();
  await stage(host, 'reveal');
  await expect(others[0].page.getByTestId('loser')).toContainText('Berto');
  await shot(others[0], '61-bomba-pierde');
  await finish(host, all);
  const pts = await points(host, code);
  expect(pts).toMatchObject({ Berto: -1, Host: 0, Ana: 0 });
});

test('el impostor online: tarjetas secretas, votación y pillado', async ({ browser }) => {
  test.setTimeout(150000);
  const { host, code, others, all } = await setup(browser, 4, /El impostor/);
  await startGame(host);
  await waitPhase(all, 'play');
  // Cada uno solo ve lo suyo: tres con la palabra y uno impostor
  const privs = await Promise.all(all.map(async (p) => (await stateOf(p, code)).my_priv));
  const imps = all.filter((_, i) => privs[i].impostor);
  expect(imps).toHaveLength(1);
  const word = privs.find((x) => !x.impostor).word;
  expect(privs.every((x) => x.impostor || x.word === word)).toBe(true);
  expect(privs.find((x) => x.impostor).word).toBeUndefined();
  const imp = imps[0];
  await imp.page.getByTestId('secret').click();
  await expect(imp.page.getByTestId('secret')).toContainText('Eres el impostor');
  const crew = all.find((p) => p !== imp)!;
  await crew.page.getByTestId('secret').click();
  await expect(crew.page.getByTestId('secret')).toContainText(word);
  await shot(crew, '80-impostor-tarjeta');
  await host.page.getByRole('button', { name: '🗳️ ¡A votar!' }).click();
  await stage(others[0], 'vote');
  // Todos votan al impostor (el impostor vota a otro)
  for (const p of all) {
    const target = p === imp ? all.find((x) => x !== imp)! : imp;
    await p.page.getByTestId('vote-grid').getByRole('button', { name: new RegExp(target.name) }).click();
  }
  await stage(host, 'reveal');
  await expect(others[0].page.getByTestId('impostor-reveal')).toContainText(imp.name);
  await expect(others[0].page.getByTestId('impostor-word')).toHaveText(word);
  await shot(others[0], '81-impostor-pillado');
  const pts = await points(host, code);
  for (const p of all) expect(pts[p.name] ?? 0).toBe(p === imp ? 0 : 2);
});

test('un solo móvil: impostor pasando el móvil y bomba', async ({ browser }) => {
  test.setTimeout(120000);
  const ctx = await browser.newContext({ viewport: { width: 375, height: 667 } });
  const page = await ctx.newPage();
  await page.goto('./');
  await page.getByRole('button', { name: '📱 Jugar con un solo móvil' }).click();
  for (const n of ['Ana', 'Berto', 'Carla', 'Dani']) {
    await page.getByLabel('Nombre del jugador').fill(n);
    await page.getByRole('button', { name: 'Añadir' }).click();
  }
  await expect(page.getByTestId('local-players').locator('li')).toHaveCount(4);
  await page.getByTestId('local-games').getByRole('button', { name: /El impostor/ }).click();
  await page.getByRole('button', { name: 'Repartir tarjetas' }).click();
  const roles: string[] = [];
  for (const n of ['Ana', 'Berto', 'Carla', 'Dani']) {
    await expect(page.getByTestId('pass')).toContainText(`Pásale el móvil a`);
    await page.getByRole('button', { name: /: ver mi tarjeta$/ }).click();
    roles.push((await page.getByTestId('local-role').textContent())!.trim());
    if (n === 'Ana') await page.screenshot({ path: 'screenshots/82-movil-tarjeta.png' });
    await page.getByRole('button', { name: /^Tapar/ }).click();
  }
  expect(roles.filter((r) => r.includes('impostor'))).toHaveLength(1);
  const word = roles.find((r) => !r.includes('impostor'))!;
  expect(roles.filter((r) => r === word)).toHaveLength(3);
  await expect(page.getByTestId('order')).toBeVisible();
  // A Carla se le ha olvidado: vuelve a ver su tarjeta (la misma que le salió)
  await page.getByRole('button', { name: 'Volver a ver la tarjeta de Carla' }).click();
  await expect(page.getByTestId('again-pass')).toContainText('Pásale el móvil a Carla');
  await expect(page.getByTestId('local-role')).toHaveCount(0);
  await page.getByRole('button', { name: 'Soy Carla: ver mi tarjeta' }).click();
  await expect(page.getByTestId('local-role')).toHaveText(roles[2]);
  await page.screenshot({ path: 'screenshots/84-movil-ver-otra-vez.png' });
  await page.getByRole('button', { name: 'Tapar y seguir jugando' }).click();
  await expect(page.getByTestId('order')).toBeVisible();
  // Si se pulsa sin querer, se puede volver sin ver nada
  await page.getByRole('button', { name: 'Volver a ver la tarjeta de Dani' }).click();
  await page.getByRole('button', { name: '‹ No, volver' }).click();
  await expect(page.getByTestId('order')).toBeVisible();
  await page.getByRole('button', { name: '🗳️ Ya hemos votado' }).click();
  await page.getByTestId('local-vote').getByRole('button').first().click();
  await expect(page.getByTestId('local-reveal')).toContainText('impostor era');
  await expect(page.getByTestId('local-word')).toHaveText(word);
  await page.screenshot({ path: 'screenshots/83-movil-revelado.png' });
  // Los puntos se guardan en el móvil
  await page.reload();
  await expect(page.getByTestId('local-players')).toContainText('pts');
  // La bomba con un solo móvil
  await page.getByTestId('local-games').getByRole('button', { name: /La bomba/ }).click();
  await page.getByRole('button', { name: 'Vidas de cada uno: menos' }).click();
  await page.getByRole('button', { name: 'Vidas de cada uno: menos' }).click();
  await page.getByRole('button', { name: 'Explota como pronto a: menos' }).click();
  await page.getByRole('button', { name: 'Explota como pronto a: menos' }).click();
  for (let i = 0; i < 8; i++) await page.getByRole('button', { name: 'Y como tarde a: menos' }).click();
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page.getByTestId('local-bomb-word')).not.toBeEmpty();
  await page.getByRole('button', { name: '💣 Encender la bomba' }).click();
  await expect(page.getByTestId('local-ticking')).toBeVisible();
  await expect(page.getByTestId('local-boom')).toBeVisible({ timeout: 20000 });
  await page.getByRole('button', { name: /Berto/ }).click();
  await expect(page.getByTestId('local-loser')).toContainText('Berto pierde una vida');
  await expect(page.getByText('Fin de la partida')).toBeVisible();
  await ctx.close();
});

test('un solo móvil: modos del impostor (pista, infiltrado, curiosidad falsa)', async ({ browser }) => {
  test.setTimeout(120000);
  const ctx = await browser.newContext({ viewport: { width: 375, height: 667 } });
  const page = await ctx.newPage();
  await page.goto('./');
  await page.getByRole('button', { name: '📱 Jugar con un solo móvil' }).click();
  for (const n of ['Ana', 'Berto', 'Carla', 'Dani']) {
    await page.getByLabel('Nombre del jugador').fill(n);
    await page.getByRole('button', { name: 'Añadir' }).click();
  }
  await page.getByTestId('local-games').getByRole('button', { name: /El impostor/ }).click();
  const deal = async () => {
    const roles: { title: string; sub: string }[] = [];
    for (let i = 0; i < 4; i++) {
      await page.getByRole('button', { name: /: ver mi tarjeta$/ }).click();
      const card = page.getByTestId('card');
      roles.push({ title: (await page.getByTestId('local-role').textContent())!.trim(), sub: (await card.locator('.muted').textContent())! });
      await page.getByRole('button', { name: /^Tapar/ }).click();
    }
    return roles;
  };
  // Con pista
  await page.getByTestId('local-modes').getByRole('button', { name: /Con pista/ }).click();
  await page.getByRole('button', { name: 'Repartir tarjetas' }).click();
  let r = await deal();
  expect(r.filter((x) => x.sub.includes('Tu pista'))).toHaveLength(1);
  await page.getByRole('button', { name: '🗳️ Ya hemos votado' }).click();
  await page.getByTestId('local-vote').getByRole('button').first().click();
  // Infiltrado: nadie ve «impostor»; 3 iguales y 1 distinta
  await page.getByRole('button', { name: '‹ Cambiar de juego' }).click();
  await page.getByTestId('local-games').getByRole('button', { name: /El impostor/ }).click();
  await page.getByTestId('local-modes').getByRole('button', { name: /Infiltrado/ }).click();
  await page.getByRole('button', { name: 'Repartir tarjetas' }).click();
  r = await deal();
  expect(r.some((x) => x.title.includes('impostor'))).toBe(false);
  expect(new Set(r.map((x) => x.title)).size).toBe(2);
  await page.getByRole('button', { name: '🗳️ Ya hemos votado' }).click();
  await page.getByTestId('local-vote').getByRole('button').first().click();
  await expect(page.getByTestId('local-reveal')).toContainText('el impostor tenía');
  // Curiosidad falsa
  await page.getByRole('button', { name: '‹ Cambiar de juego' }).click();
  await page.getByTestId('local-games').getByRole('button', { name: /El impostor/ }).click();
  await page.getByTestId('local-modes').getByRole('button', { name: /curiosidad falsa/ }).click();
  await page.getByRole('button', { name: 'Repartir tarjetas' }).click();
  r = await deal();
  expect(r.filter((x) => x.sub.includes('MENTIRA'))).toHaveLength(1);
  expect(r.filter((x) => x.sub.includes('verdad.'))).toHaveLength(3);
  const fake = r.find((x) => x.sub.includes('MENTIRA'))!.title;
  await page.getByRole('button', { name: '🗳️ Ya hemos votado' }).click();
  await page.getByTestId('local-vote').getByRole('button').first().click();
  await expect(page.getByTestId('local-word')).toHaveText(fake);
  await page.screenshot({ path: 'screenshots/84-movil-curiosidad.png' });
});
