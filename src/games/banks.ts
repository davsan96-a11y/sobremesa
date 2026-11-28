// Contenido de los juegos. Todo editable: añadir líneas aquí basta para que salgan.

/** Sintonía: tema sobre el que los dos escriben una palabra */
export const SINTONIA_THEMES = [
  'Algo rojo de Navidad', 'Una fruta', 'Un animal de granja', 'Algo que hay en la cocina', 'Un superhéroe',
  'Una ciudad española', 'Algo frío', 'Un deporte', 'Un color', 'Un postre', 'Algo que llevas en el bolsillo',
  'Una película de Disney', 'Algo de la playa', 'Un instrumento musical', 'Una profesión', 'Algo que hace ruido',
  'Un dulce de Navidad', 'Un país', 'Algo redondo', 'Una prenda de ropa', 'Un nombre de perro',
  'Algo que hay en un colegio', 'Un juguete', 'Comida rápida', 'Algo que vuela', 'Una bebida',
  'Algo del cuarto de baño', 'Un personaje de cuento', 'Un medio de transporte', 'Algo verde', 'Una marca de coche',
  'Algo que se rompe fácil', 'Una verdura', 'Una flor', 'Un mueble', 'Algo de invierno', 'Una asignatura',
  'Algo con ruedas', 'Un animal del mar', 'Algo que hay en una boda', 'Un regalo típico de Navidad',
  'Algo que se hace en Nochevieja', 'Un villancico', 'Algo que da miedo', 'Un planeta', 'Algo amarillo',
  'Algo que se abre y se cierra', 'Un insecto', 'Una herramienta', 'Algo de la fruta del supermercado',
];

/** La bomba: palabra con la que empieza la cadena */
export const BOMBA_WORDS = [
  'NAVIDAD', 'TURRÓN', 'CAMELLO', 'REGALO', 'PELOTA', 'MANZANA', 'ZAPATO', 'CHOCOLATE', 'MONTAÑA', 'PALOMA',
  'VENTANA', 'BICICLETA', 'TELÉFONO', 'CAMISA', 'MARIPOSA', 'GALLETA', 'PATATA', 'ESTRELLA', 'COCINA',
  'TORTUGA', 'PIZARRA', 'CARAMELO', 'PELUCHE', 'TOMATE', 'CABALLO', 'SEMANA', 'CORONA', 'MESA', 'NUBE', 'ROSA',
];

/** Busca tu pareja: parejas y tríos famosos (los tríos solo si hay jugadores impares) */
export const PAIRS: string[][] = [
  ['Sal', 'Pimienta'], ['Batman', 'Robin'], ['Romeo', 'Julieta'], ['Mario', 'Luigi'], ['Café', 'Leche'],
  ['Pan', 'Mantequilla'], ['Don Quijote', 'Sancho Panza'], ['Zipi', 'Zape'], ['Mortadelo', 'Filemón'],
  ['Barbie', 'Ken'], ['Shrek', 'Fiona'], ['Tom', 'Jerry'], ['Papá Noel', 'Rudolph'], ['Sol', 'Luna'],
  ['Aguja', 'Hilo'], ['Llave', 'Cerradura'], ['Cepillo de dientes', 'Pasta de dientes'], ['Calcetín', 'Zapato'],
  ['Churros', 'Chocolate'], ['Sherlock Holmes', 'Watson'], ['Bob Esponja', 'Patricio'], ['Mickey', 'Minnie'],
  ['Astérix', 'Obélix'], ['Timón', 'Pumba'], ['Pinocho', 'Geppetto'], ['Hansel', 'Gretel'], ['Lápiz', 'Goma'],
  ['Martillo', 'Clavo'], ['Tenedor', 'Cuchillo'], ['Arco', 'Flecha'], ['Woody', 'Buzz Lightyear'],
  ['Caperucita', 'El lobo'], ['Huevos', 'Patatas fritas'], ['Ratón', 'Queso'], ['Abeja', 'Miel'],
];
export const TRIOS: string[][] = [
  ['Melchor', 'Gaspar', 'Baltasar'], ['Piedra', 'Papel', 'Tijera'], ['Juanito', 'Jorgito', 'Jaimito'],
  ['Athos', 'Porthos', 'Aramis'], ['Desayuno', 'Comida', 'Cena'], ['Oro', 'Plata', 'Bronce'],
];

/** Reto del orden: cada uno escribe su número y hay que ponerse en fila de menor a mayor sin hablar */
export const ORDEN_CHALLENGES: { q: string; unit?: string; hint?: string }[] = [
  { q: '¿Qué número de pie calzas?' },
  { q: '¿Qué día del mes es tu cumpleaños?', hint: 'Del 1 al 31' },
  { q: '¿En qué mes es tu cumpleaños?', hint: 'Del 1 (enero) al 12 (diciembre)' },
  { q: '¿Cuántos hermanos tienes?' },
  { q: '¿A qué hora te has levantado hoy?', hint: 'Por ejemplo 8,30' },
  { q: '¿Cuánto mides?', unit: 'cm' },
  { q: '¿Cuántos países has visitado?' },
  { q: '¿Cuánta batería le queda a tu móvil?', unit: '%' },
  { q: 'Del 1 al 10, ¿cuánto te gusta el turrón?' },
  { q: '¿Cuántas veces has ido al cine este año?' },
  { q: '¿Cuál es tu número de la suerte?' },
  { q: '¿Cuántas apps tienes en el móvil (más o menos)?' },
  { q: '¿Cuántos años llevas viviendo en tu casa?' },
  { q: 'Del 1 al 10, ¿cuánto te gusta madrugar?' },
  { q: '¿A cuántas bodas has ido?' },
  { q: '¿Cuántos primos tienes?' },
];

/** Dibujo en 10 segundos */
export const DRAW_WORDS = [
  'Reno', 'Muñeco de nieve', 'Árbol de Navidad', 'Papá Noel', 'Regalo', 'Estrella', 'Campana', 'Gato', 'Perro',
  'Casa', 'Coche', 'Avión', 'Bicicleta', 'Pizza', 'Helado', 'Sol', 'Castillo', 'Dragón', 'Sirena', 'Robot',
  'Cohete', 'Elefante', 'Jirafa', 'Pulpo', 'Tortuga', 'Guitarra', 'Abuela', 'Fantasma', 'Dinosaurio', 'Unicornio',
  'Barco pirata', 'Montaña', 'Piña', 'Zapato', 'Gafas', 'Teléfono', 'Reloj', 'Tarta de cumpleaños', 'Cerdito',
  'Pollito', 'Turrón', 'Uvas', 'Chimenea', 'Trineo', 'Bombilla', 'Paraguas', 'Caracol', 'Mariposa', 'Tiburón', 'Rey',
];

/** ¿Mentira o verdad? (v = es verdad) */
export const TRUTHS: { t: string; v: boolean }[] = [
  { t: 'Los pulpos tienen tres corazones.', v: true },
  { t: 'La miel bien guardada puede durar miles de años sin estropearse.', v: true },
  { t: 'Botánicamente, el plátano es una baya y la fresa no.', v: true },
  { t: 'En Venus, un día dura más que un año.', v: true },
  { t: 'La Torre Eiffel puede crecer unos centímetros en verano por el calor.', v: true },
  { t: 'El animal nacional de Escocia es el unicornio.', v: true },
  { t: 'Los flamencos son rosas por lo que comen.', v: true },
  { t: 'Australia es más ancha que la Luna.', v: true },
  { t: 'Cleopatra vivió más cerca de nuestra época que de cuando se construyó la Gran Pirámide.', v: true },
  { t: 'Las jirafas tienen las mismas vértebras en el cuello que las personas: siete.', v: true },
  { t: 'Los tiburones existían antes que los árboles.', v: true },
  { t: 'Un rayo está más caliente que la superficie del Sol.', v: true },
  { t: 'El desierto más grande del mundo es la Antártida.', v: true },
  { t: 'Los dálmatas nacen completamente blancos.', v: true },
  { t: 'Las cebras tienen la piel negra debajo de las rayas.', v: true },
  { t: 'El sonido viaja más rápido por el agua que por el aire.', v: true },
  { t: 'Las nutrias marinas se dan la mano para no separarse mientras duermen.', v: true },
  { t: 'Las huellas dactilares de los koalas se parecen muchísimo a las humanas.', v: true },
  { t: 'La Gran Muralla China se ve a simple vista desde la Luna.', v: false },
  { t: 'Los murciélagos son ciegos.', v: false },
  { t: 'Los toros embisten porque el color rojo les pone furiosos.', v: false },
  { t: 'Solo usamos el 10 % de nuestro cerebro.', v: false },
  { t: 'Los peces de colores solo tienen tres segundos de memoria.', v: false },
  { t: 'Los camellos guardan agua en la joroba.', v: false },
  { t: 'El pelo y las uñas siguen creciendo después de morir.', v: false },
  { t: 'Un rayo nunca cae dos veces en el mismo sitio.', v: false },
  { t: 'Los avestruces esconden la cabeza bajo tierra cuando tienen miedo.', v: false },
  { t: 'Un chicle tragado tarda siete años en digerirse.', v: false },
  { t: 'Los vikingos llevaban cascos con cuernos.', v: false },
  { t: 'Comer zanahorias te hace ver de noche.', v: false },
  { t: 'Los pingüinos viven en el Polo Norte.', v: false },
  { t: 'La sangre de las venas es azul.', v: false },
  { t: 'Napoleón medía alrededor de 1,50 m.', v: false },
  { t: 'Los elefantes beben agua por la trompa como si fuera una pajita.', v: false },
  { t: 'Las vacas duermen siempre de pie.', v: false },
  { t: 'El ser humano tiene más de 200 huesos de adulto.', v: true },
];

/** ¿Quién lo dijo? */
export const QUIEN_QUESTIONS = [
  '¿Qué te llevarías a una isla desierta?', '¿Cuál es tu comida favorita?', '¿Qué superpoder elegirías?',
  '¿Qué harías si te toca la lotería?', '¿Qué es lo que más miedo te da?', '¿Cuál es tu película favorita?',
  '¿Cuál ha sido tu peor regalo de Navidad?', '¿Qué querías ser de mayor cuando eras pequeño?',
  '¿Cuál es tu canción para el karaoke?', '¿Qué es lo que no soportas?', '¿Cuál es tu manía más rara?',
  '¿A qué famoso invitarías a cenar?', '¿Dónde vivirías si pudieras elegir?', '¿Cuál es tu mejor recuerdo de Navidad?',
  '¿Qué comida no probarías nunca?', '¿Qué apodo tenías de pequeño?', '¿Qué te hace reír siempre?',
  '¿Qué pedirías a los Reyes este año?', '¿Cuál es tu talento oculto?', '¿Qué animal serías?',
  '¿Qué propósito de Año Nuevo nunca cumples?', '¿Qué serie volverías a ver entera?',
  '¿Cuál es tu plan perfecto de domingo?', '¿Qué objeto salvarías de un incendio?', '¿Qué es lo primero que haces al despertarte?',
];
