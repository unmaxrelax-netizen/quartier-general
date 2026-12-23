import { useState } from 'react';
import { bondName, pairKey } from '../main/life';

const pick = (id: string, salt: number, list: string[]) => list[[...id].reduce((h, c) => (h * 31 + c.charCodeAt(0) + salt) >>> 0, salt) % list.length];
const NOW: Record<string, string> = { coffee: 'Prend un café', chat: 'Discute avec un collègue', relax: 'Fait une pause', meeting: 'En réunion' };

export default function Card({ id, data, demo, onClose }: { id: string; data: any; demo: boolean; onClose: () => void }) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');
  const director = id === 'director';
  const a = director ? { id, name: 'Directeur', role: 'Directeur de l’équipe', department: 'Direction', status: 'available', memory: [] as string[] } as any : data.agents.find((x: any) => x.id === id);
  if (!a) return null;
  const tasks = (data.missions ?? []).flatMap((m: any) => m.tasks.filter((t: any) => director || t.agentId === id).map((t: any) => ({ ...t, goal: m.goal })));
  const bonds = data.agents.filter((o: any) => o.id !== id && data.relations?.[pairKey(id, o.id)])
    .map((o: any) => ({ name: o.name, score: data.relations[pairKey(id, o.id)].score })).sort((x: any, y: any) => y.score - x.score).slice(0, 5);
  const talks = (data.chats ?? []).filter((c: any) => c.a === id || c.b === id).slice(0, 3);
  const name = (i: string) => data.agents.find((x: any) => x.id === i)?.name ?? '?';

  async function ask() {
    setAsking(true); setError('');
    try { await window.qg.agentOpinion(id); } catch (e) { setError(String(e)); } finally { setAsking(false); }
  }

  return <aside className="id-card">
    <button className="id-close" onClick={onClose} aria-label="Fermer">×</button>
    <h3>{a.name}</h3>
    <small>{a.role} · {a.department}{a.model ? ` · ${a.model}` : ''}</small>
    <h4>Sa vie <em>(personnage inventé)</em></h4>
    <p>{22 + [...id].reduce((s, c) => s + c.charCodeAt(0), 0) % 30} ans · boit {pick(id, 1, ['un allongé', 'un thé vert', 'un chocolat chaud', 'un expresso serré'])} · aime {pick(id, 2, ['le ping-pong', 'les plantes', 'la photo', 'la cuisine', 'la randonnée', 'les jeux rétro'])} · plutôt {pick(id, 3, ['calme', 'bavard', 'méticuleux', 'optimiste', 'curieux'])}.</p>
    <p>{a.status === 'working' ? 'Au travail' : a.status === 'error' ? 'Bloqué sur une erreur' : a.life ? NOW[a.life.kind] : 'Disponible'}</p>
    {a.needs && <div className="id-needs">{([['energy', 'Énergie'], ['social', 'Lien'], ['fun', 'Détente']] as const).map(([k, label]) => <label key={k}>{label}<meter min={0} max={100} low={40} high={60} optimum={100} value={a.needs[k]} /></label>)}</div>}
    <h4>Travaille sur</h4>
    <p>{a.currentTask ?? 'Rien en ce moment.'}{a.activity ? ` (${a.activity})` : ''}</p>
    {tasks.slice(0, 4).map((t: any) => <details key={t.id}><summary>{t.status === 'done' ? '✓' : t.status === 'error' ? '!' : '◷'} {t.title}</summary><p>{t.result ?? t.goal}</p></details>)}
    <h4>Ses opinions</h4>
    <p>{a.opinions ?? 'Pas encore exprimées.'}</p>
    {!demo && !director && <button className="id-ask" disabled={asking} onClick={ask}>{asking ? 'Réfléchit…' : 'Demander son avis'}</button>}
    {error && <p className="mcp-error">{error}</p>}
    <h4>Relations et discussions</h4>
    {bonds.length === 0 && <p>Pas encore de lien.</p>}
    {bonds.map((b: any) => <p key={b.name}>{b.name} · {bondName(b.score)}</p>)}
    {talks.map((c: any) => <details key={c.id}><summary>Avec {name(c.a === id ? c.b : c.a)}</summary>{c.lines.map((l: any, i: number) => <p key={i}><b>{name(l.who)} :</b> {l.text}</p>)}</details>)}
  </aside>;
}
