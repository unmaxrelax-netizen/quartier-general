import { useEffect, useRef, useState } from 'react';
import { CampusEngine, ROOMS, type CampusAgent } from './campus/engine';
import Card from './Card';
import { smallTalk, tick, type Chat, type Person, type Relations } from '../main/life';

const DEMO: CampusAgent[] = ROOMS.filter(r => r.kind === 'team' || r.kind === 'boss').flatMap((r, i) =>
  [0, 1, 2, 3].slice(0, 3 + (i % 2)).map(k => ({ id: `demo-${i}-${k}`, name: ['Milo', 'Nora', 'Sacha', 'Lina', 'Noé', 'Iris', 'Adam', 'Zoé'][(i * 3 + k) % 8], department: r.name, status: 'available' })));

const NEEDS = [['energy', 'Énergie'], ['social', 'Lien'], ['fun', 'Détente']] as const;

export default function Campus({ data }: { data: any }) {
  const agents: CampusAgent[] = data.agents ?? [];
  const chats: Chat[] | undefined = data.chats;
  const [picked, setPicked] = useState('');
  const [fakeChats, setFakeChats] = useState<Chat[]>([]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<CampusEngine | null>(null);
  const [selected, setSelected] = useState('Direction');
  const [demo, setDemo] = useState(false);
  const [fake, setFake] = useState<CampusAgent[]>(DEMO);

  useEffect(() => {
    const e = new CampusEngine(canvas.current!, setSelected, setPicked);
    engine.current = e;
    return () => { e.destroy(); engine.current = null; };
  }, []);

  // Démonstration : agents fictifs dont l'état change, jamais mêlés aux vrais.
  useEffect(() => {
    if (!demo) return;
    let n = 0;
    const jobs = ['rédige la note de veille', 'teste le module', 'prépare le budget', 'dessine le visuel', 'trie les sources'];
    const relations: Relations = {};
    let crew: (CampusAgent & Person)[] = DEMO.map(a => ({ ...a, status: 'available' }));
    const step = () => {
      n++;
      crew = crew.map((a, i) => (i * 7 + n) % 9 < 2
        ? { ...a, status: 'working', currentTask: jobs[(i + Math.floor(i / 5)) % jobs.length] }
        : { ...a, status: 'available', currentTask: undefined });
      // Temps accéléré : 30 secondes de besoins à chaque pas.
      const now = Date.now();
      const born = tick(crew, relations, now, 30).map(([a, b]): Chat => ({ id: `demo-${now}-${a.id}`, a: a.id, b: b.id, at: now, ai: false, lines: smallTalk(a, b) }));
      if (born.length) setFakeChats(born);
      setFake(crew.map(a => ({ ...a, needs: a.needs && { ...a.needs }, life: a.life && { ...a.life } })));
    };
    step();
    const t = window.setInterval(step, 7000);
    return () => clearInterval(t);
  }, [demo]);

  useEffect(() => { engine.current?.setAgents(demo ? fake : agents, demo); }, [agents, demo, fake]);
  useEffect(() => { engine.current?.setChats(demo ? fakeChats : chats ?? []); }, [chats, demo, fakeChats]);

  useEffect(() => {
    const m = data.missions?.find((x: any) => x.meeting);
    if (m && !demo) engine.current?.setMeeting(m.id, m.meeting.lines, !m.meeting.done);
  }, [data, demo]);

  const room = ROOMS.find(r => r.name === selected) ?? ROOMS[0];
  const members = (demo ? fake : agents).filter(a => a.department === room.name);

  return <div className="qg-campus">
    <canvas ref={canvas} tabIndex={0} aria-label="Campus isométrique des agents" />
    <div className="phaser-controls">
      <button onClick={() => engine.current?.zoomBy(1.2)}>＋</button>
      <button onClick={() => engine.current?.zoomBy(1 / 1.2)}>－</button>
      <button onClick={() => engine.current?.fit()}>Vue globale</button>
      <button className={demo ? 'demo-on' : ''} onClick={() => setDemo(!demo)}>{demo ? 'Quitter la démo' : 'Voir la démo'}</button>
    </div>
    {demo && <div className="demo-banner">DÉMO · agents fictifs, aucune tâche réelle</div>}
    <div className="phaser-room-info">
      <b>{room.name}</b><span>{room.desc}</span>
      {members.slice(-6).map(a => <div key={a.id} className="need-row" onClick={() => setPicked(a.id)}>
        <small>{a.name} · {a.status === 'working' ? a.activity ?? a.currentTask ?? 'au travail' : a.status === 'error' ? 'en erreur' : a.life ? { coffee: 'café', chat: 'discute', relax: 'pause', meeting: 'en réunion' }[a.life.kind] : 'disponible'}</small>
        {a.needs && <div>{NEEDS.map(([k, label]) => <meter key={k} min={0} max={100} low={40} optimum={100} high={60} value={a.needs![k]} title={`${label} : ${Math.round(a.needs![k])} %`} />)}</div>}
      </div>)}
      {members.length === 0 && <small>Aucun agent affecté</small>}
    </div>
    <div className="phaser-hint">Glisser ou ZQSD : se déplacer · Molette : zoom · Clic : un pôle ou un personnage</div>
    {picked && <Card id={picked} data={demo ? { agents: fake, missions: [], chats: fakeChats } : data} demo={demo} onClose={() => setPicked('')} />}
  </div>;
}
