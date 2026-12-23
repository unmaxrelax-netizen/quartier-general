import { COLS, GAP, GRID_W, ROOMS, ROWS, RH, RW, SEATS, WORLD_H, WORLD_W, origin, route, type Pt, type Room } from './layout';
import type { Chat, Life, Needs } from '../../main/life';
export { ROOMS };

export type CampusAgent = { id: string; name: string; department: string; status?: string; currentTask?: string; activity?: string; needs?: Needs; life?: Life };
type Talk = { chat: Chat; i: number; wait: number; age: number };
type Stop = { room: Room; at: Pt; wait: number; say?: string };
type Actor = {
  data: CampusAgent; home: Room; seat: number; pos: Pt; room: Room; path: Pt[]; plan: Stop[]; wait: number;
  say: string; sayFor: number; look: number;
};

const TW = 16, TH = 8; // demi-largeur et demi-hauteur d'une case, en pixels d'art
const iso = (x: number, y: number) => ({ x: (x - y) * TW, y: (x + y) * TH });
const BOUNDS = { x: -WORLD_H * TW - 30, y: -60, w: (WORLD_W + WORLD_H) * TW + 60, h: (WORLD_W + WORLD_H) * TH + 110 };
const SKIN = ['#f0c29a', '#c98d62', '#8d5a3b', '#e8b186'];
const HAIR = ['#3a2a24', '#7a4a28', '#d9a441', '#1f1f2a', '#a8432f'];
const SHIRT = ['#3d6fb4', '#c25b4e', '#4d9a68', '#7b5fb3', '#d99a3d', '#2f8f98', '#59606e'];
const CAFE = ROOMS.find(r => r.kind === 'cafe')!;
const PAUSE = ROOMS.find(r => r.kind === 'pause')!;
const MEETING = ROOMS.find(r => r.kind === 'meeting')!;
const DIRECTOR: CampusAgent = { id: 'director', name: 'Directeur', department: 'Direction', status: 'available' };
export type Line = { who: string; text: string };

function shade(hex: string, k: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

export class CampusEngine {
  private ctx: CanvasRenderingContext2D;
  private actors = new Map<string, Actor>();
  private sprites = new Map<string, HTMLImageElement>();
  private talks: Talk[] = []; private heard = new Set<string>();
  private queue: Line[] = []; private queueWait = 0; private meetingId = ''; private meetingSeen = 0;
  private zoom = 1; private cam = { x: 0, y: 0 }; private touched = false;
  private w = 0; private h = 0; private raf = 0; private last = 0; private t = 0;
  private selected = 'Direction'; private demo = false;
  private still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private items: { d: number; draw: () => void }[] = [];
  private cleanup: (() => void)[] = [];

  constructor(private canvas: HTMLCanvasElement, private onSelect: (n: string) => void, private onPick: (id: string) => void = () => {}) {
    this.ctx = canvas.getContext('2d')!;
    const ro = new ResizeObserver(() => this.resize()); ro.observe(canvas);
    this.cleanup.push(() => ro.disconnect());
    this.bind(); this.resize(); this.loadSprites();
    this.raf = requestAnimationFrame(this.frame);
  }
  destroy() { cancelAnimationFrame(this.raf); this.cleanup.forEach(f => f()); }

  /** Sprites PixelLab facultatifs : public/sprites/manifest.json remplace les dessins intégrés. */
  private async loadSprites() {
    try {
      const manifest: Record<string, string> = await (await fetch('./sprites/manifest.json')).json();
      for (const [key, file] of Object.entries(manifest)) {
        const img = new Image();
        img.onload = () => this.sprites.set(key, img);
        img.src = `./sprites/${file}`;
      }
    } catch { /* pas de sprites : dessins intégrés */ }
  }

  private resize() {
    const dpr = devicePixelRatio || 1;
    this.w = this.canvas.clientWidth; this.h = this.canvas.clientHeight;
    this.canvas.width = this.w * dpr; this.canvas.height = this.h * dpr;
    if (!this.touched) this.fit();
  }
  fit() {
    this.touched = false;
    this.zoom = Math.max(0.3, Math.min(this.w / BOUNDS.w, this.h / BOUNDS.h));
    this.cam = { x: BOUNDS.x + BOUNDS.w / 2, y: BOUNDS.y + BOUNDS.h / 2 };
  }
  zoomBy(k: number) { this.touched = true; this.zoom = Math.max(0.3, Math.min(5, this.zoom * k)); }

  private bind() {
    const c = this.canvas;
    let drag: { x: number; y: number; moved: boolean } | null = null;
    const on = (type: string, f: any, opt?: any) => { c.addEventListener(type, f, opt); this.cleanup.push(() => c.removeEventListener(type, f)); };
    on('wheel', (e: WheelEvent) => { e.preventDefault(); this.zoomBy(e.deltaY < 0 ? 1.12 : 1 / 1.12); }, { passive: false });
    on('pointerdown', (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY, moved: false }; c.setPointerCapture(e.pointerId); c.focus(); });
    on('pointermove', (e: PointerEvent) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
      this.touched = true; this.cam.x -= dx / this.zoom; this.cam.y -= dy / this.zoom;
      drag = { x: e.clientX, y: e.clientY, moved: true };
    });
    on('pointerup', (e: PointerEvent) => {
      if (drag && !drag.moved) {
        const b = c.getBoundingClientRect();
        const sx = (e.clientX - b.left - this.w / 2) / this.zoom + this.cam.x;
        const sy = (e.clientY - b.top - this.h / 2) / this.zoom + this.cam.y;
        // Un clic sur un personnage ouvre sa fiche ; le plus proche de l'œil l'emporte.
        const hit = [...this.actors.values()].filter(a => { const p = iso(a.pos.x, a.pos.y); return Math.abs(sx - p.x) < 13 && sy > p.y - 42 && sy < p.y + 6; })
          .sort((a, b) => (b.pos.x + b.pos.y) - (a.pos.x + a.pos.y))[0];
        if (hit) { this.onPick(hit.data.id); drag = null; return; }
        const x = (sx / TW + sy / TH) / 2, y = (sy / TH - sx / TW) / 2;
        const room = ROOMS.find(r => { const o = origin(r); return x >= o.x && x <= o.x + RW && y >= o.y && y <= o.y + RH; });
        if (room) { this.selected = room.name; this.onSelect(room.name); }
      }
      drag = null;
    });
    on('keydown', (e: KeyboardEvent) => {
      const k = e.key.toLowerCase(), s = 40 / this.zoom;
      const move: Record<string, [number, number]> = { z: [0, -1], w: [0, -1], arrowup: [0, -1], s: [0, 1], arrowdown: [0, 1], q: [-1, 0], a: [-1, 0], arrowleft: [-1, 0], d: [1, 0], arrowright: [1, 0] };
      if (move[k]) { e.preventDefault(); this.touched = true; this.cam.x += move[k][0] * s; this.cam.y += move[k][1] * s; }
    });
  }

  /* ---------- comportement : tout déplacement découle d'un état réel ---------- */

  private seatPos(room: Room, seat: number): Pt { const o = origin(room), s = SEATS[seat]; return { x: o.x + s.x, y: o.y + s.y }; }
  private spot(room: Room, x: number, y: number): Pt { const o = origin(room); return { x: o.x + x, y: o.y + y }; }
  private desk(a: Actor, say?: string): Stop { return { room: a.home, at: this.seatPos(a.home, a.seat), wait: 0, say }; }
  private send(a: Actor, stops: Stop[]) {
    // Déjà en marche : on termine le trajet en cours avant d'obéir (sinon on traverse les murs).
    a.plan = a.path.length ? [{ ...a.plan[0], wait: 0, say: undefined }, ...stops] : stops; a.wait = 0;
    if (this.still) { const end = stops[stops.length - 1]; a.path = []; a.pos = { ...end.at }; a.room = end.room; a.plan = []; }
  }

  setAgents(list: CampusAgent[], demo: boolean) {
    if (demo !== this.demo) { this.actors.clear(); this.talks = []; this.demo = demo; }
    const byRoom = new Map<string, CampusAgent[]>();
    const meeting = list.find(a => a.life?.kind === 'meeting')?.life;
    // Le Directeur est en fin de liste : il a toujours un poste.
    for (const a of [...list, { ...DIRECTOR, life: meeting && { ...meeting, spot: 7 } }]) {
      const room = ROOMS.find(r => r.name === a.department && (r.kind === 'team' || r.kind === 'boss')) ?? ROOMS[0];
      byRoom.set(room.name, [...(byRoom.get(room.name) ?? []), a]);
    }
    const keep = new Set<string>();
    for (const [name, members] of byRoom) {
      const room = ROOMS.find(r => r.name === name)!;
      // Six postes : les agents actifs d'abord, puis les plus récents.
      const rank = (a: CampusAgent) => a.status === 'working' || a.status === 'error' ? 0 : 1;
      const shown = [...members].reverse().sort((a, b) => rank(a) - rank(b)).slice(0, SEATS.length);
      const used = new Set(shown.map(a => this.actors.get(a.id)?.seat));
      for (const data of shown) {
        keep.add(data.id);
        let actor = this.actors.get(data.id);
        if (!actor) {
          let seat = 0; while (used.has(seat)) seat++;
          used.add(seat);
          const h = hash(data.id);
          actor = { data, home: room, room, seat, pos: this.seatPos(room, seat), path: [], plan: [], wait: 0, say: '', sayFor: 0, look: h };
          this.actors.set(data.id, actor);
          if (data.status === 'working') this.speak(actor, data.currentTask ?? 'au travail');
          else if (data.life) this.live(actor, data.life);
          continue;
        }
        const before = actor.data; actor.data = data;
        if (data.status === 'working' && before.status !== 'working') { this.send(actor, [this.desk(actor, data.currentTask ?? 'au travail')]); }
        else if (data.status === 'working' && data.activity && data.activity !== before.activity) this.speak(actor, `utilise ${data.activity}`);
        else if (before.status === 'working' && data.status === 'available') {
          // Tâche finie : imprimer le compte rendu, puis café.
          this.send(actor, [
            { room: CAFE, at: this.spot(CAFE, 8 - actor.seat * 0.3, 2.6), wait: 2.5, say: 'imprime son compte rendu' },
            { room: CAFE, at: this.spot(CAFE, 2 + actor.seat * 0.7, 2.6), wait: 4, say: 'un café, bien mérité' },
            this.desk(actor),
          ]);
        } else if (data.status === 'error' && before.status !== 'error') this.send(actor, [this.desk(actor, 'tâche en erreur')]);
        else if (data.status === 'available' && (data.life?.until !== before.life?.until || data.life?.kind !== before.life?.kind)) {
          if (data.life) this.live(actor, data.life); else this.send(actor, [this.desk(actor)]);
        }
      }
    }
    for (const id of this.actors.keys()) if (!keep.has(id)) this.actors.delete(id);
  }
  /** Envoie l'agent là où son besoin du moment le mène. */
  private live(a: Actor, life: Life) {
    if (life.kind === 'meeting') {
      const i = life.spot % 8;
      this.send(a, [{ room: MEETING, at: this.spot(MEETING, 3.1 + (i % 4) * 1.25, i < 4 ? 1.7 : 6), wait: 0 }]);
    } else if (life.kind === 'coffee') this.send(a, [{ room: CAFE, at: this.spot(CAFE, 1.6 + (life.spot % 8) * 0.8, 2.6), wait: 0, say: 'besoin d’un café' }]);
    else if (life.kind === 'relax') this.send(a, [{ room: PAUSE, at: this.spot(PAUSE, 2 + (life.spot % 6) * 1.2, life.spot % 2 ? 4.8 : 6.8), wait: 0, say: 'je souffle un peu' }]);
    else {
      // Trois tables au café, puis trois coins au salon ; les deux se font face.
      const [x, y] = [[2.5, 5.2], [6.5, 5.2], [4.5, 6.9], [2.5, 5.5], [5, 4], [8, 4]][life.spot % 6];
      const room = life.spot % 6 < 3 ? CAFE : PAUSE, side = a.data.id < (life.partner ?? '') ? -0.9 : 1.6;
      this.send(a, [{ room, at: this.spot(room, x + side, y), wait: 0 }]);
    }
  }
  setChats(chats: Chat[]) {
    for (const chat of chats) {
      if (this.heard.has(chat.id)) continue;
      this.heard.add(chat.id);
      if (Date.now() - chat.at < 30000) this.talks.push({ chat, i: 0, wait: 0, age: 0 });
    }
  }
  /** Répliques de la réunion, dites une à une à mesure qu'elles arrivent. */
  setMeeting(id: string, lines: Line[], live: boolean) {
    if (id !== this.meetingId) { this.meetingId = id; this.queue = []; this.meetingSeen = live ? 0 : lines.length; }
    this.queue.push(...lines.slice(this.meetingSeen)); this.meetingSeen = lines.length;
  }
  private speak(a: Actor, text: string) { a.say = text.length > 42 ? text.slice(0, 41) + '…' : text; a.sayFor = 4.5; }

  private step(dt: number) {
    for (const a of this.actors.values()) {
      a.sayFor -= dt;
      if (a.path.length) {
        const to = a.path[0], dx = to.x - a.pos.x, dy = to.y - a.pos.y, d = Math.hypot(dx, dy), v = dt * 4.2;
        if (d <= v) { a.pos = { ...to }; a.path.shift(); if (!a.path.length) { const s = a.plan.shift()!; a.wait = s.wait; a.room = s.room; if (s.say) this.speak(a, s.say); } }
        else { a.pos.x += (dx / d) * v; a.pos.y += (dy / d) * v; }
      } else if (a.wait > 0) a.wait -= dt;
      else if (a.plan.length) {
        const next = a.plan[0];
        if (next.room === a.room && Math.hypot(next.at.x - a.pos.x, next.at.y - a.pos.y) < 0.1) { a.plan.shift(); if (next.say) this.speak(a, next.say); }
        else { a.path = route(a.pos, a.room, next.at, next.room); a.room = next.room; }
      }
    }
    this.queueWait -= dt;
    if (this.queue.length && this.queueWait <= 0) {
      const who = this.actors.get(this.queue[0].who);
      if (!who || !who.path.length) {
        const line = this.queue.shift()!;
        if (who) { for (const a of this.actors.values()) a.sayFor = 0; who.say = line.text.length > 70 ? line.text.slice(0, 69) + '…' : line.text; who.sayFor = 3.8; this.queueWait = 3.8; }
      }
    }
    // Les répliques s'enchaînent une fois les deux collègues arrivés.
    this.talks = this.talks.filter(t => {
      const a = this.actors.get(t.chat.a), b = this.actors.get(t.chat.b);
      if (!a || !b || a.data.status !== 'available' || b.data.status !== 'available') return false;
      t.age += dt; t.wait -= dt;
      if (t.wait > 0 || (t.age < 20 && (a.path.length || b.path.length))) return true;
      const line = t.chat.lines[t.i++]; if (!line) return false;
      const who = line.who === a.data.id ? a : b, other = who === a ? b : a;
      other.sayFor = 0; who.say = line.text.length > 70 ? line.text.slice(0, 69) + '…' : line.text; who.sayFor = 4; t.wait = 4;
      return true;
    });
  }

  /* ---------- dessin ---------- */

  private poly(pts: number[][], fill: string, stroke?: string) {
    const c = this.ctx; c.beginPath();
    pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
    c.closePath(); c.fillStyle = fill; c.fill();
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = 1; c.stroke(); }
  }
  private tile(x: number, y: number, w: number, d: number, fill: string, stroke?: string) {
    const p = [iso(x, y), iso(x + w, y), iso(x + w, y + d), iso(x, y + d)];
    this.poly(p.map(v => [v.x, v.y]), fill, stroke);
  }
  private box(x: number, y: number, w: number, d: number, h: number, color: string, z = 0) {
    const a = iso(x, y), b = iso(x + w, y), c = iso(x + w, y + d), e = iso(x, y + d);
    const up = (p: { x: number; y: number }, k = z + h) => [p.x, p.y - k];
    this.poly([up(e), up(c), up(c, z), up(e, z)], shade(color, 0.78), shade(color, 0.5));
    this.poly([up(c), up(b), up(b, z), up(c, z)], shade(color, 0.62), shade(color, 0.5));
    this.poly([up(a), up(b), up(c), up(e)], color, shade(color, 0.6));
  }
  private add(d: number, draw: () => void) { this.items.push({ d, draw }); }
  private solid(x: number, y: number, w: number, d: number, h: number, color: string, z = 0) {
    this.add(x + y + (w + d) / 2, () => this.box(x, y, w, d, h, color, z));
  }
  /** `height` ramène le sprite à la taille du décor ; `lift` sert à l'animation de marche. */
  private sprite(key: string, x: number, y: number, height?: number, lift = 0) {
    const img = this.sprites.get(key); if (!img) return false;
    const h = height ?? img.height, w = img.width * h / img.height, p = iso(x, y);
    this.ctx.drawImage(img, Math.round(p.x - w / 2), Math.round(p.y - h + 3 - lift), Math.round(w), Math.round(h)); return true;
  }
  private px(color: string, x: number, y: number, w: number, h: number) { this.ctx.fillStyle = color; this.ctx.fillRect(x, y, w, h); }

  private plant(x: number, y: number) {
    this.add(x + y, () => {
      if (this.sprite('plant', x, y, 22)) return;
      const p = iso(x, y), X = Math.round(p.x), Y = Math.round(p.y);
      this.px('#8a5638', X - 4, Y - 5, 8, 7); this.px('#2e7a45', X - 7, Y - 15, 14, 10);
      this.px('#46a355', X - 5, Y - 19, 10, 9); this.px('#7ccc6a', X - 3, Y - 18, 4, 3);
    });
  }
  private person(x: number, y: number, look: number, seated: boolean, walking: boolean) {
    const hop = walking && Math.floor(this.t * 8) % 2 ? 2 : 0;
    if (this.sprites.has(`person-${look % 8}`)) {
      const f = iso(x, y); this.px('#00000030', f.x - 7, f.y - 1, 14, 3);
      this.sprite(`person-${look % 8}`, x, y, 40, hop + (seated ? 3 : 0)); return;
    }
    const p = iso(x, y), X = Math.round(p.x), Y = Math.round(p.y) - (seated ? 3 : 0);
    const c = this.ctx; c.save(); c.translate(X, Y); c.scale(1.4, 1.4); c.translate(-X, -Y);
    const stepping = walking ? (Math.floor(this.t * 8) % 2 ? 2 : -2) : 0;
    const skin = SKIN[look % SKIN.length], hair = HAIR[(look >> 3) % HAIR.length], shirt = SHIRT[(look >> 5) % SHIRT.length];
    this.px('#00000030', X - 7, Y - 1, 14, 3);
    if (!seated) { this.px('#343a48', X - 5, Y - 7 + Math.max(0, stepping), 4, 7 - Math.max(0, stepping)); this.px('#343a48', X + 1, Y - 7 + Math.max(0, -stepping), 4, 7 - Math.max(0, -stepping)); }
    this.px('#2b2630', X - 7, Y - 17, 14, 11); this.px(shirt, X - 6, Y - 16, 12, 10);
    this.px(skin, X - 8, Y - 11, 2, 3); this.px(skin, X + 6, Y - 11, 2, 3);
    this.px('#2b2630', X - 6, Y - 28, 12, 12); this.px(skin, X - 5, Y - 26, 10, 9);
    this.px(hair, X - 6, Y - 29, 12, 5); this.px(hair, X - 6, Y - 25, 2, 6);
    this.px('#222', X - 3, Y - 22, 2, 2); this.px('#222', X + 2, Y - 22, 2, 2);
    c.restore();
  }

  /* ---------- mobilier de l'open space ---------- */

  /** Panneau vertical le long de x (tableau, écran, cloisonnette). */
  private panel(x: number, y: number, w: number, z0: number, z1: number, fill: string, stroke?: string) {
    const a = iso(x, y), b = iso(x + w, y);
    this.poly([[a.x, a.y - z0], [b.x, b.y - z0], [b.x, b.y - z1], [a.x, a.y - z1]], fill, stroke);
  }
  private line(color: string, pts: [number, number, number][], width = 1) {
    const c = this.ctx; c.beginPath();
    pts.forEach(([x, y, z], i) => { const p = iso(x, y); if (i) c.lineTo(p.x, p.y - z); else c.moveTo(p.x, p.y - z); });
    c.strokeStyle = color; c.lineWidth = width; c.stroke();
  }

  private chair(x: number, y: number, color: string) {
    this.add(x + y - 0.6, () => {
      this.box(x - 0.08, y - 0.5, 0.16, 0.16, 5, '#3a3f4c');
      this.box(x - 0.42, y - 0.65, 0.84, 0.6, 2, color, 5);
      this.box(x - 0.42, y - 0.75, 0.84, 0.14, 11, color, 7);
    });
  }

  private desk3d(x: number, y: number, i: number, accent: string, busy: boolean, boss: boolean) {
    this.chair(x, y, boss ? '#6b3f2a' : accent);
    this.add(x + y + 0.9, () => {
      const top = boss ? '#9a5f38' : '#f4ecdc', leg = boss ? '#5d3822' : '#8d93a3', z = 8;
      for (const [dx, dy] of [[-1.05, 0.45], [0.93, 0.45], [-1.05, 1.18], [0.93, 1.18]]) this.box(x + dx, y + dy, 0.12, 0.12, z, leg);
      this.box(x - 1.1, y + 0.4, 2.2, 0.95, 2, top, z);
      const d = z + 2; // dessus du plateau
      const screens = i % 3 === 0 ? [-0.82, 0.08] : [-0.55];
      for (const sx of screens) {
        const w = screens.length > 1 ? 0.74 : 1.1;
        this.box(x + sx + w / 2 - 0.08, y + 1.05, 0.16, 0.12, 3, '#59606e', d);
        this.box(x + sx, y + 1.08, w, 0.12, 8, '#2f3647', d + 3);
        const lit = busy && Math.floor(this.t * 3 + i) % 2;
        this.panel(x + sx + 0.06, y + 1.08, w - 0.12, d + 10, d + 11, busy ? (lit ? '#d6fbff' : '#6fd3ee') : '#8c97ab');
        const p = iso(x + sx + w / 2, y + 1.2); this.px(accent, Math.round(p.x) - 2, Math.round(p.y) - d - 8, 4, 3);
      }
      this.box(x - 0.45, y + 0.55, 0.8, 0.28, 1, '#c9cdd8', d);
      if (i % 2) { this.box(x + 0.68, y + 0.6, 0.24, 0.24, 3, ['#d9564e', '#f5c84c', '#4f86cf'][i % 3], d); }
      else { this.box(x + 0.55, y + 0.55, 0.45, 0.4, 1, '#ffffff', d); this.box(x + 0.62, y + 0.62, 0.45, 0.4, 1, '#f5e9a8', d + 1); }
      if (boss) { this.box(x - 0.98, y + 0.62, 0.22, 0.22, 2, '#d4a73c', d); this.box(x - 0.93, y + 0.67, 0.12, 0.12, 6, '#d4a73c', d + 2); }
    });
  }

  private board(x: number, y: number, accent: string, kind: number) {
    this.add(x + y + 1.2, () => {
      this.box(x + 0.15, y, 0.1, 0.1, 9, '#59606e'); this.box(x + 2.15, y, 0.1, 0.1, 9, '#59606e');
      this.panel(x, y + 0.05, 2.4, 9, 28, '#fbfaf5', '#59606e');
      if (kind % 2) [5, 9, 7, 13].forEach((h, i) => this.panel(x + 0.35 + i * 0.5, y + 0.05, 0.28, 12, 12 + h, i === 3 ? accent : '#9aa1b0'));
      else {
        this.line(accent, [[x + 0.3, y + 0.05, 23], [x + 1.6, y + 0.05, 23]], 1.5);
        this.line('#59606e', [[x + 0.3, y + 0.05, 19], [x + 2.0, y + 0.05, 19]]);
        this.line('#d9564e', [[x + 0.3, y + 0.05, 12], [x + 0.9, y + 0.05, 16], [x + 1.4, y + 0.05, 13], [x + 2.1, y + 0.05, 17]], 1.5);
      }
    });
  }

  private shelf(x: number, y: number) {
    this.add(x + y + 1, () => {
      this.box(x, y, 2, 0.5, 28, '#a87b4f');
      const books = ['#d9564e', '#4f86cf', '#f5c84c', '#4d9a68', '#8d62c9', '#fbfaf5'];
      for (let row = 0; row < 3; row++) {
        this.panel(x + 0.1, y + 0.5, 1.8, 3 + row * 8.5, 10 + row * 8.5, '#6e4d30');
        for (let i = 0; i < 9; i++) this.panel(x + 0.16 + i * 0.19, y + 0.5, 0.14, 3 + row * 8.5, 8 + ((i + row) % 3) + row * 8.5, books[(i + row * 2) % books.length]);
      }
    });
  }

  private rack(x: number, y: number) {
    this.add(x + y + 0.9, () => {
      this.box(x, y, 0.9, 0.8, 30, '#3a4152');
      for (let i = 0; i < 6; i++) {
        this.panel(x + 0.08, y + 0.8, 0.74, 3 + i * 4.4, 5.5 + i * 4.4, '#232936');
        const on = (Math.floor(this.t * 2) + i) % 3; this.panel(x + 0.14, y + 0.8, 0.12, 3.6 + i * 4.4, 5 + i * 4.4, on ? '#5ccf5a' : '#f5c84c');
      }
    });
  }

  private bigPlant(x: number, y: number) {
    this.add(x + y, () => {
      this.box(x - 0.3, y - 0.3, 0.6, 0.6, 8, '#c4714a');
      const p = iso(x, y), X = Math.round(p.x), Y = Math.round(p.y) - 8;
      for (const [dx, dy, w, h, c] of [[-10, -12, 9, 8, '#2f7d46'], [2, -14, 9, 8, '#2f7d46'], [-6, -22, 12, 12, '#3d9a55'], [-3, -27, 7, 7, '#5fb75a'], [-4, -9, 9, 7, '#46a355']] as [number, number, number, number, string][]) {
        this.ctx.beginPath(); this.ctx.ellipse(X + dx + w / 2, Y + dy + h / 2, w / 2 + 1, h / 2 + 1, 0, 0, 7); this.ctx.fillStyle = c; this.ctx.fill();
      }
    });
  }

  private rug(x: number, y: number, w: number, d: number, color: string) {
    this.tile(x, y, w, d, shade(color, 1.28), color);
    this.tile(x + 0.3, y + 0.3, w - 0.6, d - 0.6, 'rgba(255,255,255,.22)', shade(color, 1.1));
  }

  private furnish(room: Room) {
    const o = origin(room), at = (x: number, y: number) => [o.x + x, o.y + y] as const;
    if (room.kind === 'team' || room.kind === 'boss') {
      const boss = room.kind === 'boss';
      SEATS.forEach((s, i) => {
        const [x, y] = at(s.x, s.y);
        const busy = [...this.actors.values()].some(a => a.home === room && a.seat === i && a.data.status === 'working' && !a.path.length);
        this.desk3d(x, y, i, room.color, busy, boss);
      });
      // cloisonnette basse entre les deux rangées, ouverte au milieu
      for (const [x0, w] of [[1.1, 3], [5.9, 3]]) {
        const [x, y] = at(x0, 3.25);
        this.add(x + y + w / 2, () => { this.box(x, y, w, 0.16, 10, room.color); this.box(x, y, w, 0.16, 1, '#fbfaf5', 10); });
      }
      const k = ROOMS.indexOf(room);
      if (room.name === 'Recherche') { this.shelf(...at(1, 0)); this.shelf(...at(3.2, 0)); this.board(...at(6.4, 0.2), room.color, 0); }
      else if (room.name === 'Sécurité') { this.rack(...at(1.2, 0)); this.rack(...at(2.3, 0)); this.rack(...at(3.4, 0)); this.board(...at(6.4, 0.2), room.color, 0); }
      else if (boss) { this.shelf(...at(1, 0)); this.shelf(...at(7, 0)); const [gx, gy] = at(5, 0.4); this.add(gx + gy, () => { this.box(gx - 0.3, gy - 0.3, 0.6, 0.6, 8, '#6e4d30'); const p = iso(gx, gy); const c = this.ctx; c.beginPath(); c.arc(p.x, p.y - 15, 7, 0, 7); c.fillStyle = '#56aee0'; c.fill(); this.px('#5fb75a', p.x - 4, p.y - 19, 5, 4); this.px('#5fb75a', p.x + 1, p.y - 13, 3, 3); }); }
      else { this.board(...at(1.2, 0.2), room.color, k); this.board(...at(6.4, 0.2), room.color, k + 1); }
      this.bigPlant(...at(0.4, 7.3)); this.plant(...at(9.6, 0.5));
      const [cx, cy] = at(9.2, 3); // caisson ou fontaine à eau, selon le pôle
      if (k % 2) this.add(cx + cy + 1, () => { this.box(cx, cy, 0.7, 0.7, 12, '#eef1f4'); this.box(cx + 0.1, cy + 0.1, 0.5, 0.5, 10, '#8fd0ee', 12); });
      else for (let i = 0; i < 2; i++) this.add(cx + cy + i + 1, () => { this.box(cx, cy + i * 0.9, 0.7, 0.8, 14, '#9aa1b0'); this.panel(cx + 0.2, cy + i * 0.9 + 0.8, 0.3, 9, 10, '#3a3f4c'); });
    } else if (room.kind === 'cafe') {
      const [cx, cy] = at(1, 0.6);
      this.add(cx + cy + 3, () => { this.box(cx, cy, 4.8, 0.9, 13, '#8c5a36'); this.box(cx - 0.1, cy - 0.05, 5, 1.05, 2, '#f4ecdc', 13); for (let i = 0; i < 7; i++) this.panel(cx + 0.25 + i * 0.66, cy + 0.9, 0.45, 2, 11, '#a87b4f'); });
      const [mx, my] = at(1.5, 0.8); this.add(mx + my + 3, () => { this.box(mx, my, 0.9, 0.5, 11, '#d9564e', 15); this.box(mx + 0.2, my + 0.45, 0.5, 0.1, 3, '#2f3647', 17); const p = iso(mx + 0.4, my + 0.5); const up = (this.t * 9) % 9; this.px('#ffffffaa', p.x, p.y - 30 - up, 2, 3); });
      for (let i = 0; i < 4; i++) { const [sx, sy] = at(1.6 + i * 1.1, 2); this.add(sx + sy, () => { this.box(sx - 0.07, sy - 0.07, 0.14, 0.14, 7, '#59606e'); this.box(sx - 0.28, sy - 0.28, 0.56, 0.56, 2, '#d9564e', 7); }); }
      const [fx, fy] = at(8.6, 0.4); this.add(fx + fy + 2, () => { this.box(fx, fy, 1.1, 0.9, 30, '#3f6fa8'); this.panel(fx + 0.12, fy + 0.9, 0.6, 9, 27, '#cfe9f7'); for (let r = 0; r < 3; r++) for (let i = 0; i < 3; i++) this.panel(fx + 0.18 + i * 0.18, fy + 0.9, 0.12, 12 + r * 5, 15 + r * 5, ['#d9564e', '#f5c84c', '#4d9a68'][(r + i) % 3]); });
      const [ix, iy] = at(6.6, 0.6); this.add(ix + iy + 1.4, () => { this.box(ix, iy, 1.4, 1, 12, '#dfe3ea'); this.box(ix + 0.25, iy + 0.2, 0.9, 0.6, 4, '#596074', 12); this.box(ix + 0.35, iy + 0.85, 0.7, 0.4, 1, '#ffffff', 8); });
      [[2.5, 4.6], [6.5, 4.6], [4.5, 6.3]].forEach(([x, y]) => {
        const [tx, ty] = at(x, y);
        this.add(tx + ty + 1.2, () => { this.box(tx + 0.45, ty + 0.45, 0.2, 0.2, 8, '#59606e'); this.disc(tx + 0.55, ty + 0.55, 0.1, '#59606e'); const p = iso(tx + 0.55, ty + 0.55); const c = this.ctx; c.beginPath(); c.ellipse(p.x, p.y - 9, 15, 8, 0, 0, 7); c.fillStyle = '#f7f3ea'; c.fill(); c.strokeStyle = '#b89c72'; c.stroke(); this.px('#4f86cf', p.x - 6, p.y - 14, 4, 4); this.px('#f5c84c', p.x + 3, p.y - 12, 4, 3); });
        this.chair(tx - 0.6, ty + 1, '#d9a441'); this.chair(tx + 1.7, ty + 1, '#d9a441');
      });
      this.bigPlant(...at(0.4, 7.3)); this.bigPlant(...at(9.6, 7.3));
    } else if (room.kind === 'pause') {
      this.rug(o.x + 3.6, o.y + 3.6, 6, 4, '#e07a45');
      const [px, py] = at(0.8, 1.2); this.add(px + py + 3, () => { for (const [dx, dy] of [[0.1, 0.1], [3.3, 0.1], [0.1, 1.8], [3.3, 1.8]]) this.box(px + dx, py + dy, 0.18, 0.18, 7, '#3a3f4c'); this.box(px, py, 3.6, 2.1, 2, '#2f8a57', 7); this.line('#ffffff', [[px, py + 1.05, 9], [px + 3.6, py + 1.05, 9]]); this.box(px + 1.76, py - 0.1, 0.08, 2.3, 4, '#f5f5f0', 9); const b = Math.abs(Math.sin(this.t * 3)); this.box(px + 0.5 + ((this.t * 1.6) % 2.6), py + 0.9, 0.14, 0.14, 2, '#f5a13c', 10 + b * 8); });
      const [sx, sy] = at(5.2, 6.4); this.add(sx + sy + 2.5, () => { this.box(sx, sy, 3.4, 1, 6, '#4f86cf'); this.box(sx, sy + 0.8, 3.4, 0.35, 13, '#3d6fb4'); this.box(sx - 0.3, sy, 0.35, 1.15, 10, '#3d6fb4'); this.box(sx + 3.35, sy, 0.35, 1.15, 10, '#3d6fb4'); this.box(sx + 0.3, sy + 0.55, 0.8, 0.2, 5, '#f5c84c', 6); });
      const [tx, ty] = at(6, 4.8); this.add(tx + ty + 1.5, () => { this.box(tx, ty, 1.7, 0.8, 4, '#a87b4f'); this.box(tx + 0.3, ty + 0.2, 0.5, 0.35, 1, '#d9564e', 4); });
      for (const [x, y, col] of [[4.2, 4.6, '#d9564e'], [9, 4.4, '#8d62c9']] as [number, number, string][]) { const [bx, by] = at(x, y); this.add(bx + by, () => { const p = iso(bx, by); const c = this.ctx; c.beginPath(); c.ellipse(p.x, p.y - 4, 11, 8, 0, 0, 7); c.fillStyle = col; c.fill(); c.beginPath(); c.ellipse(p.x, p.y - 7, 6, 4, 0, 0, 7); c.fillStyle = shade(col, 1.2); c.fill(); }); }
      [[6.2, 0.4], [7.8, 0.4]].forEach(([x, y], i) => { const [ax, ay] = at(x, y); this.add(ax + ay + 1.5, () => { this.box(ax, ay, 1.1, 0.9, 26, i ? '#d9564e' : '#8d62c9'); this.panel(ax + 0.15, ay + 0.9, 0.8, 13, 22, '#1f2a3d'); const k = Math.floor(this.t * 4 + i) % 4; this.panel(ax + 0.22 + k * 0.16, ay + 0.9, 0.12, 15, 18, '#7fe08a'); this.box(ax + 0.1, ay + 0.9, 0.9, 0.3, 2, '#3a3f4c', 9); }); });
      this.bigPlant(...at(0.4, 7.3)); this.bigPlant(...at(9.6, 2.4));
    } else {
      this.rug(o.x + 1.4, o.y + 0.8, 7.2, 6.4, '#8a8f9c');
      const [tx, ty] = at(2.5, 2.5); this.add(tx + ty + 3.8, () => { this.box(tx + 0.6, ty + 0.8, 3.8, 1, 8, '#6e4d30'); this.box(tx, ty, 5, 2.6, 2, '#b98155', 8); for (let i = 0; i < 4; i++) { this.box(tx + 0.5 + i * 1.2, ty + 0.4, 0.5, 0.4, 1, '#ffffff', 10); this.box(tx + 0.6 + i * 1.2, ty + 1.8, 0.6, 0.4, 1, '#c9cdd8', 10); } this.box(tx + 2.3, ty + 1.1, 0.4, 0.4, 3, '#3a3f4c', 10); });
      for (let i = 0; i < 4; i++) { const [a, b] = at(3.1 + i * 1.25, 1.9); this.chair(a, b, '#50586c'); const [c, d] = at(3.1 + i * 1.25, 6.1); this.chair(c, d, '#50586c'); }
      const [vx, vy] = at(3.4, 0.1); this.add(vx + vy + 1.6, () => { this.panel(vx, vy, 3.2, 8, 30, '#1f2a3d', '#59606e'); [6, 10, 8, 14, 17].forEach((h, i) => this.panel(vx + 0.35 + i * 0.55, vy, 0.3, 11, 11 + h, i === 4 ? '#f5c84c' : '#56aee0')); });
      this.bigPlant(...at(0.6, 0.8)); this.bigPlant(...at(9.4, 7.2));
    }
  }

  /** Seules la salle de réunion et la direction gardent des parois de verre ; le reste est ouvert. */
  private walls(room: Room) {
    if (room.kind !== 'boss' && room.kind !== 'meeting') return;
    const o = origin(room);
    const wall = (x: number, y: number, w: number, d: number, back: boolean) => {
      this.add(x + y + (w + d) / 2 + (back ? -0.4 : 0.1), () => {
        this.ctx.globalAlpha = back ? 0.4 : 0.22; this.box(x, y, w, d, back ? 24 : 11, '#cfeaf2'); this.ctx.globalAlpha = 1;
        this.box(x, y, Math.min(w, 0.12), Math.min(d, 0.12), back ? 25 : 12, '#59606e');
        this.box(x, y, w, d, 1, '#59606e', back ? 24 : 11);
      });
    };
    for (let i = 0; i < RW; i++) { wall(o.x + i, o.y - 0.12, 1, 0.12, true); if (i < 4 || i > 5) wall(o.x + i, o.y + RH, 1, 0.12, false); }
    for (let i = 0; i < RH; i++) { wall(o.x - 0.12, o.y + i, 0.12, 1, true); wall(o.x + RW, o.y + i, 0.12, 1, false); }
  }

  /** Disque au sol (bassin, place) : un cercle du monde devient une ellipse isométrique. */
  private disc(x: number, y: number, r: number, fill: string, stroke?: string) {
    this.poly(Array.from({ length: 28 }, (_, i) => { const t = i / 28 * Math.PI * 2, p = iso(x + Math.cos(t) * r, y + Math.sin(t) * r); return [p.x, p.y]; }), fill, stroke);
  }

  private ground() {
    const d = 34; // épaisseur de l'île
    const l = iso(0, WORLD_H), b = iso(WORLD_W, WORLD_H), r = iso(WORLD_W, 0);
    this.poly([[l.x - 24, l.y], [b.x, b.y + 12], [b.x, b.y + 12 + d], [l.x - 24, l.y + d]], '#8a5c40');
    this.poly([[b.x, b.y + 12], [r.x + 24, r.y], [r.x + 24, r.y + d], [b.x, b.y + 12 + d]], '#70462f');
    this.tile(-1.5, -1.5, WORLD_W + 3, WORLD_H + 3, '#8cc76c');
    for (let x = 0; x < WORLD_W; x++) for (let y = 0; y < WORLD_H; y++) if ((x + y) % 2) this.tile(x, y, 1, 1, '#94ce73');
    // open space : un seul parquet, des tapis pour repérer les pôles
    this.tile(0, 0, GRID_W, WORLD_H, '#d8b384', '#9c7a50');
    for (let y = 0; y < WORLD_H; y++) {
      this.tile(0, y, GRID_W, 1, y % 2 ? '#dcb98b' : '#d3ac7c');
      for (let x = (y * 3) % 7; x < GRID_W; x += 7) this.tile(x, y, 0.07, 1, '#b78f62');
    }
    for (const room of ROOMS) {
      const o = origin(room);
      if (room.kind === 'cafe') {
        for (let x = 0; x < RW; x++) for (let y = 0; y < RH; y++) this.tile(o.x + x, o.y + y, 1, 1, (x + y) % 2 ? '#f7efdc' : '#d9c8a8');
      } else if (room.kind !== 'meeting') this.rug(o.x, o.y, RW, RH, room.color);
      if (room.name === this.selected) this.tile(o.x + 0.15, o.y + 0.15, RW - 0.3, RH - 0.3, 'rgba(255,246,170,.3)', '#fff6aa');
    }
    // parc : allée, grand bassin et petite mare
    const cx = GRID_W + 6.5, cy = WORLD_H / 2;
    this.tile(GRID_W, cy - 0.8, 3, 1.6, '#d9cdb4');
    this.disc(cx, cy, 5.6, '#d9cdb4', '#a99a7c'); this.disc(cx, cy, 4.4, '#9aa1b0'); this.disc(cx, cy, 4, '#56aee0', '#2f78b8');
    for (let i = 0; i < 7; i++) { const a = this.t * 0.25 + i * 0.9, p = iso(cx + Math.cos(a) * 2.9, cy + Math.sin(a) * 2.9); this.px(i % 2 ? '#e8913c' : '#bfe9f7', Math.round(p.x), Math.round(p.y), 5, 2); }
    this.disc(GRID_W + 9, WORLD_H - 4.5, 2.2, '#cfd5de'); this.disc(GRID_W + 9, WORLD_H - 4.5, 1.9, '#56aee0', '#2f78b8');
  }

  private prop(name: string, x: number, y: number, height?: number) { this.add(x + y, () => this.sprite(name, x, y, height)); }

  private scenery() {
    const cx = GRID_W + 6.5, cy = WORLD_H / 2, g = GRID_W;
    this.prop('fountain', cx + 0.8, cy + 0.8, 72);
    // vergers et massifs du parc
    for (const [x, y] of [[2, 3], [6, 2], [10, 4], [3, 7.5], [11, 9]]) this.prop('cherry', g + x, y);
    for (const [x, y] of [[9.5, 1], [12, 2], [12, 25], [3, 31], [12, 28], [5, 34.5]]) this.prop('pine', g + x, y);
    for (const [x, y] of [[2.5, 26], [5, 28.5], [11, 23]]) this.prop('tree', g + x, y);
    for (const [x, y] of [[1.5, 12], [12, 13], [1.5, 24], [12, 21]]) this.prop('bench', g + x, y);
    for (const [x, y] of [[4, 10], [9, 9.5], [4, 25], [9, 25.5], [6, 6], [2, 20]]) this.prop('flowers', g + x, y);
    for (const [x, y] of [[11, 30], [6.5, 29], [12, 6]]) this.prop('rock', g + x, y);
    for (const [x, y] of [[8, 6], [1.5, 15], [1.5, 19.5], [4, 21]]) this.prop('bush', g + x, y);
    // lisière de l'île
    for (let x = 3, i = 0; x < WORLD_W; x += 4.4, i++) this.prop(['tree', 'pine', 'bush', 'cherry'][i % 4], x, WORLD_H + 0.9);
    for (let y = 2, i = 0; y < WORLD_H; y += 3.8, i++) this.prop(['pine', 'tree', 'bush'][i % 3], WORLD_W + 0.9, y);
  }

  private frame = (now: number) => {
    const dt = Math.min(0.05, (now - (this.last || now)) / 1000); this.last = now; this.t += this.still ? 0 : dt;
    this.step(dt);
    const c = this.ctx, dpr = devicePixelRatio || 1;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const k = this.zoom * dpr;
    c.setTransform(k, 0, 0, k, Math.round(this.canvas.width / 2 - this.cam.x * k), Math.round(this.canvas.height / 2 - this.cam.y * k));
    c.imageSmoothingEnabled = false;
    this.items = [];
    this.ground();
    for (const room of ROOMS) { this.walls(room); this.furnish(room); }
    // mur du fond de l'immeuble, avec fenêtres
    for (let x = 0; x < GRID_W; x += 3) { const w = Math.min(3, GRID_W - x); this.add(x - 1, () => { this.box(x, -0.4, w, 0.4, 46, '#efe3c6'); this.panel(x + 0.25, 0, w - 0.5, 9, 39, '#9fd8ee', '#fbfaf5'); this.line('#fbfaf5', [[x + w / 2, 0, 9], [x + w / 2, 0, 39]], 1.5); this.line('#ffffffaa', [[x + 0.5, 0, 18], [x + 1.1, 0, 34]], 2); }); }
    for (let y = 0; y < WORLD_H; y += 3) { const d = Math.min(3, WORLD_H - y); this.add(y - 1, () => { this.box(-0.4, y, 0.4, d, 46, '#e3d3b0'); const a = iso(0, y + 0.25), b = iso(0, y + d - 0.25); this.poly([[a.x, a.y - 9], [b.x, b.y - 9], [b.x, b.y - 39], [a.x, a.y - 39]], '#8cc8e0', '#fbfaf5'); this.line('#fbfaf5', [[0, y + d / 2, 9], [0, y + d / 2, 39]], 1.5); }); }
    this.scenery();
    for (const a of this.actors.values()) {
      const walking = a.path.length > 0, seated = !walking && a.wait <= 0 && a.room === a.home;
      const bob = a.data.status === 'working' && seated && !this.still && Math.floor(this.t * 6 + a.seat) % 2 ? 0.05 : 0;
      this.add(a.pos.x + a.pos.y + 0.05, () => this.person(a.pos.x - bob, a.pos.y + bob, a.data.id === 'director' ? 7 : a.look, seated, walking));
    }
    this.items.sort((a, b) => a.d - b.d).forEach(i => i.draw());
    this.overlay(dpr);
    this.raf = requestAnimationFrame(this.frame);
  };

  /* étiquettes et bulles, en pixels écran pour rester lisibles */
  private overlay(dpr: number) {
    const c = this.ctx; c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const screen = (x: number, y: number, z = 0) => { const p = iso(x, y); return { x: (p.x - this.cam.x) * this.zoom + this.w / 2, y: (p.y - z - this.cam.y) * this.zoom + this.h / 2 }; };
    const s = Math.max(0.8, Math.min(1.25, this.zoom));
    const pill = (cx: number, cy: number, title: string, sub: string, bg: string, fg: string) => {
      c.font = `800 ${11 * s}px system-ui`; const w1 = c.measureText(title).width;
      c.font = `${9 * s}px system-ui`; const w = Math.max(w1, c.measureText(sub).width) + 16 * s, h = (sub ? 30 : 19) * s;
      c.beginPath(); c.roundRect(cx - w / 2, cy - h / 2, w, h, 9 * s); c.fillStyle = bg; c.fill(); c.lineWidth = 2; c.strokeStyle = '#ffffffcc'; c.stroke();
      c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = `800 ${11 * s}px system-ui`; c.fillText(title, cx, cy - (sub ? 6 * s : 0));
      if (sub) { c.font = `${9 * s}px system-ui`; c.fillText(sub, cx, cy + 7 * s); }
    };
    for (const room of ROOMS) {
      const o = origin(room), p = screen(o.x + 3.4, o.y + RH - 0.2, 4);
      const all = [...this.actors.values()].filter(a => a.home === room);
      const here = all.filter(a => !a.path.length && a.room === room).length;
      pill(p.x, p.y, room.label, all.length ? `${here}/${all.length} au poste` : '', room.color, '#fff');
    }
    for (const a of this.actors.values()) {
      const p = screen(a.pos.x, a.pos.y, 46);
      if (a.data.status === 'error') pill(p.x, p.y, '!', '', '#c4423a', '#fff');
      else if (a.data.status === 'working' && a.sayFor <= 0) { c.beginPath(); c.arc(p.x, p.y + 4, 3.5 * s, 0, 7); c.fillStyle = '#5ccf5a'; c.fill(); }
      if (a.sayFor > 0 && a.say) pill(p.x, p.y - 14 * s, a.data.name.toUpperCase(), a.say, '#fffaf0f2', '#33402f');
    }
  }
}
