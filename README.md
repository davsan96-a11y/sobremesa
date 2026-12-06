# La Sobremesa

Juegos de fiesta para jugar en grupo desde el móvil (sin instalar nada). Una sala, un código/QR y
14 juegos online (12 desde 2 personas), más 14 para jugar con un solo móvil (12 de ellos desde 2); los puntos de toda la noche se van sumando.

**URL pública:** https://davsan96-a11y.github.io/sobremesa/

## Juegos

| Juego | De qué va |
|---|---|
| 💞 **Sintonía** | Por parejas: sale un tema y cada uno escribe en secreto una palabra. Si coincidís, +3 cada uno. |
| 🕵️ **¿Quién lo dijo?** | Todos contestáis la misma pregunta; luego salen las respuestas y votáis de quién es cada una. |
| 🤥 **¿Mentira o verdad?** | Uno lee una frase curiosa (solo él sabe si es verdad) y los demás votan. |
| 🎨 **Dibujo en 10 s** | Todos dibujáis lo mismo con el dedo en 10 segundos y votáis el mejor. |
| 🧦 **Busca tu pareja** | Cada uno recibe una palabra secreta (Sal → Pimienta) y busca a su pareja dando pistas. |
| 📏 **Reto del orden** | Cada uno escribe un número (pie, cumpleaños…) y os ponéis en fila sin hablar. |
| 💣 **La bomba** | Palabra encadenada pasando un cojín; todos los móviles hacen tic-tac y explota al azar. |
| 🕵️ **El impostor** | Todos tienen la palabra menos el impostor. 6 tipos de partida (clásico, con pista, infiltrado, curiosidad falsa…). |
| 🪤 **Respuesta trampa** | Pregunta rara: cada uno inventa una respuesta creíble y se vota cuál es la de verdad. |
| 🤭 **¿Quién es más probable…?** | Todos votan en secreto a alguien de la mesa; +1 a los que votan como la mayoría (con 2: si coincidís). |
| 🗳️ **Mayoría manda** | Pregunta con opciones: puntúan los que votan lo mismo que la mayoría. |
| 🔨 **Subasta de preguntas** | Se ve el tema, se apuesta de 1 a 5 y luego sale la pregunta: aciertas, ganas; fallas, pierdes. |
| ⛓️ **Palabra encadenada** | Por turnos, cada uno en su móvil y con pocos segundos (ajustable). |
| ⚡ **El más rápido** | Sale una cuadrícula a la vez en todos los móviles: toca antes que nadie el dibujo pedido. |

**Con un solo móvil** (sin sala ni internet):
- *Cara a cara (ideales para 2):* Duelo de reflejos y Tira de la cuerda (el móvil en la mesa, cada uno toca su
  mitad de la pantalla), **Las dos cajas** (el premio está en una de las dos; uno mira la suya e intenta liar al
  otro para que elija la vacía; el otro decide si se queda su caja o la cambia), ¿Cuánto me conoces?, Memoria (2-4) y Reloj de categorías (2 o más).
- *En grupo (desde 2):* Móvil en la frente, Tabú, Mímica, El sombrero (3 rondas), la bomba y Cadena de dibujos.
  Tabú, Mímica y El sombrero tienen 3 modos: **por equipos** (desde 4; se elige cuántos equipos o parejas y quién
  va en cada uno tocando su nombre), **todos contra todos** (el primero que lo adivina se lleva +1, y quien describe
  también; con 2 es uno contra uno) y **todos juntos** (cooperativo: los aciertos son del grupo y se guarda el
  récord en el móvil; es el modo por defecto con 2). Cadena de dibujos con 2: la frase la pone el
  móvil, uno dibuja y el otro adivina, y se cuenta cuántas cadenas llegan bien.
- *Desde 3:* el impostor y **Palabra a palabra** (uno adivina sin mirar y los demás le dan pistas diciendo una
  palabra cada uno, por turnos, hasta formar una frase: «Cuando — viajas — te — alojas — en — un…» → ¡Hotel!).
  Con 3-5 se juega todos juntos contra el récord; desde 6, por equipos de 3 o más.

## Cómo se juega

1. El anfitrión abre la URL → **Crear sala**. Sale el código, el QR y el PIN de anfitrión.
2. Los demás escanean el QR, ponen su nombre y eligen icono.
3. El anfitrión elige el juego y las rondas (o las vidas en La bomba) y pulsa **Empezar**.
4. Al acabar, **Volver a la sala · otro juego** vuelve a la sala con los mismos jugadores; el **ranking de la noche** suma todo.

- Si alguien recarga o cierra la web, al volver entra en su partida. Quien llega tarde juega desde la
  ronda siguiente.
- El anfitrión tiene siempre a mano **🏠 Sala** (arriba) y, abajo, **Volver a la sala**, **Terminar ya** y
  **🗑️ Disolver sala** (la borra para todos). Los demás pueden **🚪 Salir de la sala**.
- **Una sala sin actividad durante 30 minutos se borra sola** (tarea `pg_cron` cada 5 min).
- Recuperar el anfitrión o a un jugador con el PIN, igual que en ¡Clavado!.

## Cómo está hecho

- Mismo stack que ¡Clavado!: Vite + React + TypeScript, Supabase `chispa` (prefijo `sbm_`), GitHub Pages.
- El servidor es **genérico**: estado público de la sala, datos privados por jugador, respuestas y puntos.
  La lógica de cada juego (`src/games/*.tsx`) la ejecuta el **móvil del anfitrión** y la manda con
  `sbm_host_update`, que solo se aplica si la sala sigue en la misma ronda y etapa (un doble toque o dos
  anfitriones no aplican un paso dos veces). Añadir un juego = un fichero nuevo, sin tocar el servidor.
- Los demás jugadores solo reciben lo suyo: su palabra secreta, sus respuestas y lo que el juego ya ha
  revelado. El móvil del anfitrión recibe todo (lo necesita para puntuar); no lo enseña en pantalla.
- Contenido editable en [`src/games/banks.ts`](src/games/banks.ts): temas, parejas, retos, dibujos,
  frases de verdad/mentira y preguntas.

## Desarrollo

```bash
npm install
npm run dev              # http://localhost:5174
npx playwright test      # play.spec (juegos de antes) + nuevos.spec (juegos nuevos y sala) + duo.spec (juegos desde 2), Chromium y WebKit
```

## Borrar los datos

En el SQL Editor de Supabase (proyecto `chispa`):

```sql
delete from sbm_rooms;   -- solo las partidas
```

La app entera (solo objetos `sbm_`):

```sql
alter publication supabase_realtime drop table sbm_room_signal;
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'sbm\_%'
  loop execute format('drop function if exists %s cascade', f.sig); end loop;
end $$;
drop table if exists sbm_points, sbm_entries, sbm_priv, sbm_players, sbm_room_signal, sbm_rooms cascade;
```
