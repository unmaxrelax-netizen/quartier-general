import { useEffect, useState } from 'react';

type Server = { id: string; name: string; transport: 'stdio' | 'http'; command?: string; args?: string[]; url?: string; enabled: boolean; connected: boolean; hasSecrets: boolean; error?: string; tools: { name: string; description: string; allowed: boolean }[] };

const lines = (v: string) => v.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
function pairs(v: string) {
  return Object.fromEntries(lines(v).map(l => {
    const m = l.match(/^([^=:]+?)\s*[=:]\s*(.*)$/);
    if (!m) throw new Error('Une ligne secrète doit avoir la forme NOM=valeur (ou NOM: valeur).');
    return [m[1], m[2]];
  }));
}

export default function Mcp() {
  const [servers, setServers] = useState<Server[]>([]);
  const [transport, setTransport] = useState<'stdio' | 'http'>('stdio');
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [args, setArgs] = useState('');
  const [secrets, setSecrets] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function act(f: () => Promise<any[]>) {
    setBusy(true); setMessage('');
    try { setServers(await f()); return true; }
    catch (e) { setMessage(String(e).replace(/^Error: Error invoking remote method '[^']+': /, '')); return false; }
    finally { setBusy(false); }
  }
  useEffect(() => {
    act(() => window.qg.mcpList());
    const t = window.setInterval(() => window.qg.mcpList().then(setServers), 4000);
    return () => clearInterval(t);
  }, []);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const ok = await act(async () => window.qg.mcpAdd({
      name, transport, secrets: pairs(secrets),
      ...(transport === 'stdio' ? { command: target, args: lines(args) } : { url: target }),
    }));
    if (ok) { setName(''); setTarget(''); setArgs(''); setSecrets(''); }
  }

  return <section className="mcp">
    <h2>Serveurs MCP</h2>
    <p>Ajoute des outils à tes agents. Seuls les outils cochés leur sont proposés. Coche-en peu : un petit modèle local se perd vite.</p>
    {servers.map(s => <div className="mcp-card" key={s.id}>
      <div className="mcp-head">
        <div><b>{s.name}</b><small>{s.transport === 'http' ? s.url : [s.command, ...(s.args ?? [])].join(' ')}</small></div>
        <span className={`status ${s.connected ? 'done' : s.enabled ? 'error' : ''}`}>{s.connected ? `${s.tools.filter(t => t.allowed).length}/${s.tools.length} outils` : s.enabled ? 'Non connecté' : 'Désactivé'}</span>
        <button disabled={busy} onClick={() => act(() => window.qg.mcpEnable(s.id, !s.enabled))}>{s.enabled ? 'Désactiver' : 'Activer'}</button>
        {s.enabled && <button disabled={busy} onClick={() => act(() => window.qg.mcpReconnect(s.id))}>Reconnecter</button>}
        <button disabled={busy} onClick={() => { if (confirm(`Supprimer « ${s.name} » ?`)) act(() => window.qg.mcpRemove(s.id)); }}>Supprimer</button>
      </div>
      {s.error && <small className="mcp-error">{s.error}</small>}
      {s.tools.length > 0 && <details><summary>Choisir les outils</summary>{s.tools.map(t =>
        <label key={t.name}><input type="checkbox" checked={t.allowed} onChange={e => act(() => window.qg.mcpAllow(s.id, t.name, e.target.checked))} />
          <span><b>{t.name}</b> {t.description.slice(0, 140)}</span></label>)}</details>}
    </div>)}
    <form className="mcp-form" onSubmit={add}>
      <div>
        <select value={transport} onChange={e => { setTransport(e.target.value as any); setTarget(''); }}>
          <option value="stdio">Programme local (stdio)</option><option value="http">Adresse web (HTTP)</option>
        </select>
        <input value={name} onChange={e => setName(e.target.value)} placeholder="Nom" required />
      </div>
      <input value={target} onChange={e => setTarget(e.target.value)} placeholder={transport === 'stdio' ? 'Commande, ex. npx' : 'https://…/mcp'} required />
      {transport === 'stdio' && <textarea value={args} onChange={e => setArgs(e.target.value)} rows={3} placeholder={'Un argument par ligne, ex.\n-y\nnom-du-paquet'} />}
      <textarea value={secrets} onChange={e => setSecrets(e.target.value)} rows={2} style={{ WebkitTextSecurity: secrets ? 'disc' : 'none' } as any}
        placeholder={transport === 'stdio' ? "Variables secrètes (facultatif) : NOM=valeur" : 'En-têtes (facultatif) : Authorization: Bearer ta_clé'} />
      <button className="secondary-button" disabled={busy}>{busy ? 'Connexion…' : 'Ajouter le serveur'}</button>
    </form>
    {message && <small className="mcp-error">{message}</small>}
    <div className="help-box">Un serveur local est un programme qui tourne sur ton PC avec tes droits : n'ajoute que ceux en qui tu as confiance. Leurs réponses sont lues par les agents et peuvent contenir des instructions piégées.</div>
  </section>;
}
