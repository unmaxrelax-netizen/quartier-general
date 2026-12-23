export type RoomKind = 'team' | 'boss' | 'cafe' | 'pause' | 'meeting';
export type Room = { name: string; label: string; kind: RoomKind; col: number; row: number; color: string; floor: string; desc: string };

export const RW = 10, RH = 8, GAP = 3;
export const COLS = 4, ROWS = 3, PARK = 13;
/** GRID_W : la partie bâtie ; le parc occupe le reste, à droite. */
export const GRID_W = COLS * (RW + GAP) + GAP;
export const WORLD_W = GRID_W + PARK, WORLD_H = ROWS * (RH + GAP) + GAP;

const r = (col: number, row: number, name: string, kind: RoomKind, color: string, floor: string, desc: string, label = name): Room =>
  ({ col, row, name, kind, color, floor, desc, label });

export const ROOMS: Room[] = [
  r(0, 0, 'Direction', 'boss', '#8a7358', '#c99a6b', 'Bureau du Directeur : coordination et décisions.', 'Direction générale'),
  r(1, 0, 'Recherche', 'team', '#2fa595', '#8fd6c9', 'Veille, études et vérification des sources.'),
  r(2, 0, 'Marketing', 'team', '#e07a45', '#f3b98e', 'Stratégie, communication et acquisition.'),
  r(0, 1, 'Développement', 'team', '#4f86cf', '#a5c3ea', 'Programmation, tests et intégration.'),
  r(2, 1, 'Café', 'cafe', '#a9774a', '#f0dfbd', 'La machine à café et les imprimantes.', "Café d'Hector"),
  r(3, 0, 'Création', 'team', '#8d62c9', '#c3a9e6', 'Identité visuelle et contenus.'),
  r(3, 1, 'Administration', 'team', '#5f9d4f', '#b4d99a', 'Organisation, documents et suivi.'),
  r(2, 2, 'Finance', 'team', '#5a68c4', '#aab2e8', 'Budgets, coûts et analyses.'),
  r(3, 2, 'Pause', 'pause', '#7d6aa8', '#bdb0d8', 'Canapé et ping-pong entre deux tâches.', 'Box & pause'),
  r(0, 2, 'Automatisation', 'team', '#d8922f', '#f2c47c', 'Flux de travail et scripts.'),
  r(1, 2, 'Sécurité', 'team', '#cc5577', '#efa3b8', 'Contrôles et permissions.'),
  r(1, 1, 'Réunion', 'meeting', '#8a8f9c', '#d8dbe2', 'Grande table pour les points d’équipe.', 'Salle de réunion'),
];

export type Pt = { x: number; y: number };
export const origin = (room: Room): Pt => ({ x: GAP + room.col * (RW + GAP), y: GAP + room.row * (RH + GAP) });

/** Six postes par pôle : deux rangées de trois. */
export const SEATS: Pt[] = [{ x: 2.2, y: 1.6 }, { x: 5, y: 1.6 }, { x: 7.8, y: 1.6 }, { x: 2.2, y: 4.6 }, { x: 5, y: 4.6 }, { x: 7.8, y: 4.6 }];

/** Trajet par les couloirs : on sort et on entre par la porte (côté avant de la pièce). */
export function route(from: Pt, fromRoom: Room, to: Pt, toRoom: Room): Pt[] {
  if (fromRoom === toRoom) return [to];
  const a = origin(fromRoom), b = origin(toRoom);
  const ya = a.y + RH + GAP / 2, yb = b.y + RH + GAP / 2;
  const doorA = a.x + RW / 2, doorB = b.x + RW / 2;
  const aisle = (fromRoom.col <= toRoom.col ? a.x + RW : a.x - GAP) + GAP / 2;
  const path: Pt[] = [{ x: doorA, y: from.y }, { x: doorA, y: ya }];
  if (ya !== yb) path.push({ x: aisle, y: ya }, { x: aisle, y: yb });
  path.push({ x: doorB, y: yb }, { x: doorB, y: to.y }, to);
  return path;
}
