import { bondName, type Chat, type Relations } from '../main/life';

export default function Social({ data, onSetting }: { data: any; onSetting: (s: { life?: boolean; aiChats?: boolean }) => void }) {
  const name = (id: string) => data.agents.find((a: any) => a.id === id)?.name ?? '?';
  const pairs = Object.entries((data.relations ?? {}) as Relations).sort((a, b) => b[1].score - a[1].score).slice(0, 12);
  const chats = ((data.chats ?? []) as Chat[]).slice(0, 8);
  return <section className="social">
    <h2>Vie de bureau</h2>
    <label><input type="checkbox" checked={data.settings?.life !== false} onChange={e => onSetting({ life: e.target.checked })} /> Besoins et déplacements (énergie, discussion, détente)</label>
    <label><input type="checkbox" checked={data.settings?.aiChats !== false} onChange={e => onSetting({ aiChats: e.target.checked })} /> Discussions écrites par le modèle local (au plus une toutes les 2 minutes, jamais pendant une mission)</label>
    <h3>Relations</h3>
    {pairs.length === 0 && <p>Elles naîtront des discussions et des missions réussies ensemble.</p>}
    {pairs.map(([key, r]) => { const [a, b] = key.split('|'); return <div className="relation" key={key}><b>{name(a)} et {name(b)}</b><span>{bondName(r.score)} · {r.chats} discussion(s)</span><meter min={0} max={100} value={r.score} /></div>; })}
    <h3>Dernières discussions</h3>
    {chats.length === 0 && <p>Personne n’a encore discuté.</p>}
    {chats.map(c => <details key={c.id}><summary>{name(c.a)} et {name(c.b)} · {new Date(c.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} · {c.ai ? 'écrite par le modèle' : 'phrases toutes faites'}</summary>{c.lines.map((l, i) => <p key={i}><b>{name(l.who)} :</b> {l.text}</p>)}</details>)}
  </section>;
}
