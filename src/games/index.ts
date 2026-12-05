import type { GameId } from '../lib/types';
import type { GameDef } from './framework';
import { sintonia } from './sintonia';
import { bomba } from './bomba';
import { pareja } from './pareja';
import { orden } from './orden';
import { dibujo } from './dibujo';
import { mentira } from './mentira';
import { quien } from './quien';
import { impostor } from './impostor';
import { mayoria } from './mayoria';
import { trampa } from './trampa';
import { probable } from './probable';
import { subasta } from './subasta';
import { cadena } from './cadena';
import { rapido } from './rapido';

export const GAMES: GameDef[] = [
  impostor, trampa, probable, mayoria, sintonia, quien, mentira, subasta, dibujo, rapido, cadena, pareja, orden, bomba,
];

export const gameDef = (id: GameId): GameDef => GAMES.find((g) => g.id === id) ?? GAMES[0];
