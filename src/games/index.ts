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

export const GAMES: GameDef[] = [impostor, sintonia, quien, mentira, dibujo, pareja, orden, bomba];

export const gameDef = (id: GameId): GameDef => GAMES.find((g) => g.id === id) ?? GAMES[0];
