// Vie de bureau : besoins, relations, discussions. Module pur, partagé avec le mode démo.
export type Needs = { energy: number; social: number; fun: number };
export type Life = { kind: 'coffee' | 'chat' | 'relax' | 'meeting'; partner?: string; spot: number; until: number };
export type Person = { id: string; name: string; status: string; needs?: Needs; life?: Life; calmUntil?: number };
export type Relation = { score: number; chats: number };
export type Relations = Record<string, Relation>;
export type Chat = { id: string; a: string; b: string; at: number; ai: boolean; lines: { who: string; text: string }[] };

export const pairKey = (a: string, b: string) => [a, b].sort().join('|');
export const bondName = (score: number) => score < 20 ? 'Connaissances' : score < 45 ? 'Collègues' : score < 70 ? 'Complices' : 'Binôme';
export function bond(relations: Relations, a: string, b: string, points: number, chat = false) {
  const r = relations[pairKey(a, b)] ??= { score: 0, chats: 0 };
  r.score = Math.min(100, r.score + points); if (chat) r.chats++;
}

// Points perdus par minute : au travail, l'énergie part plus vite.
const DECAY = { energy: 5, social: 7, fun: 4 };
const DURATION = { coffee: 30, chat: 45, relax: 35, meeting: 600 };
const clamp = (v: number) => Math.max(0, Math.min(100, v));

/** Avance la simulation de `seconds`. Renvoie les discussions qui commencent. */
export function tick(people: Person[], relations: Relations, now: number, seconds: number, random = Math.random) {
  const started: [Person, Person][] = [];
  for (const p of people) {
    p.needs ??= { energy: 45 + random() * 55, social: 35 + random() * 65, fun: 45 + random() * 55 };
    const work = p.status === 'working';
    p.needs.energy = clamp(p.needs.energy - (DECAY.energy * (work ? 2.5 : 1) * seconds) / 60);
    p.needs.social = clamp(p.needs.social - (DECAY.social * seconds) / 60);
    p.needs.fun = clamp(p.needs.fun - (DECAY.fun * (work ? 1.5 : 1) * seconds) / 60);
    if (p.status !== 'available') p.life = undefined; // le vrai travail passe avant tout
    else if (p.life && now >= p.life.until) {
      if (p.life.kind === 'coffee') p.needs.energy = 95;
      if (p.life.kind === 'relax') p.needs.fun = 95;
      if (p.life.kind === 'chat') p.needs.social = 95;
      p.life = undefined;
    }
  }
  const free = () => people.filter(p => p.status === 'available' && !p.life && (p.calmUntil ?? 0) <= now);
  const spotFor = (kind: Life['kind']) => { const used = new Set(people.filter(p => p.life?.kind === kind).map(p => p.life!.spot)); let s = 0; while (used.has(s)) s++; return s; };
  for (const p of free()) {
    if (p.life) continue; // déjà invité à discuter
    const n = p.needs!;
    const [need, value] = (Object.entries(n) as [keyof Needs, number][]).sort((a, b) => a[1] - b[1])[0];
    if (value >= 40) continue;
    if (need === 'social') {
      // On va plutôt vers quelqu'un qu'on apprécie, sans s'y enfermer.
      const partner = free().filter(q => q.id !== p.id)
        .map(q => ({ q, w: (relations[pairKey(p.id, q.id)]?.score ?? 0) * 0.5 + (100 - q.needs!.social) + random() * 40 }))
        .sort((a, b) => b.w - a.w)[0]?.q;
      const spot = spotFor('chat');
      if (!partner || spot > 5) continue;
      p.life = { kind: 'chat', partner: partner.id, spot, until: now + DURATION.chat * 1000 };
      partner.life = { kind: 'chat', partner: p.id, spot, until: now + DURATION.chat * 1000 };
      bond(relations, p.id, partner.id, 6, true);
      started.push([p, partner]);
    } else {
      const kind = need === 'energy' ? 'coffee' : 'relax';
      p.life = { kind, spot: spotFor(kind), until: now + DURATION[kind] * 1000 };
    }
  }
  return started;
}

export function smallTalk(a: Person, b: Person, topicA?: string, topicB?: string, random = Math.random): Chat['lines'] {
  const pick = <T,>(l: T[]) => l[Math.floor(random() * l.length)];
  return [
    { who: a.id, text: topicA ? `J'ai bossé sur « ${topicA.slice(0, 26)} ».` : pick(['Tu as deux minutes ?', 'Alors, cette journée ?']) },
    { who: b.id, text: topicB ? `Moi sur « ${topicB.slice(0, 26)} ».` : pick(['Oui, avec plaisir.', 'Ça va, et toi ?']) },
    { who: a.id, text: pick(['On compare nos notes ?', 'Dis-moi si je peux aider.', 'Il me fallait une pause.']) },
    { who: b.id, text: pick(['Bonne idée.', 'Ça marche !', 'Moi aussi, franchement.']) },
  ];
}
