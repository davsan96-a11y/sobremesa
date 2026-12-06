# La Sobremesa

Juegos de fiesta para jugar en grupo desde el móvil (sin instalar nada). Una sala, un código/QR y
14 juegos online, más 12 para jugar con un solo móvil (10 de ellos desde 2 personas); los puntos de toda la noche se van sumando.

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
| 🤭 **¿Quién es más probable…?** | Todos votan en secreto a alguien de la mesa; +1 a los que votan como la mayoría. |
| 🗳️ **Mayoría manda** | Pregunta con opciones: puntúan los que votan lo mismo que la mayoría. |
| 🔨 **Subasta de preguntas** | Se ve el tema, se apuesta de 1 a 5 y luego sale la pregunta: aciertas, ganas; fallas, pierdes. |
| ⛓️ **Palabra encadenada** | Por turnos, cada uno en su móvil y con pocos segundos (ajustable). |
| ⚡ **El más rápido** | Sale una cuadrícula a la vez en todos los móviles: toca antes que nadie el dibujo pedido. |

**Con un solo móvil** (sin sala ni internet):
- *Cara a cara (ideales para 2):* Duelo de reflejos y Tira de la cuerda (el móvil en la mesa, cada uno toca su
  mitad de la pantalla), ¿Cuánto me conoces?, Memoria (2-4) y Reloj de categorías (2 o más).
- *En grupo (desde 2):* Móvil en la frente, Tabú, Mímica, El sombrero (3 rondas) y la bomba. Tabú, Mímica y
  El sombrero se juegan por equipos desde 4, o «cada uno por su cuenta» (con 2 o 3, siempre así): puntúa quien
  describe y, con 3 o más, también quien lo acierta.
- *Desde 3:* el impostor y Cadena de dibujos.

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
