import fs from 'node:fs/promises';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport, getDefaultEnvironment } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

export type McpInput = { name: string; transport: 'stdio' | 'http'; command?: string; args?: string[]; url?: string; secrets?: Record<string, string> };
type Stored = { id: string; name: string; transport: 'stdio' | 'http'; command?: string; args?: string[]; url?: string; secrets?: string; enabled: boolean; allowed?: string[] };
export type Codec = { encode: (v: string) => string; decode: (v: string) => string };
type Tool = { name: string; description?: string; inputSchema: any };
type Live = { client: Client; tools: Tool[] };

/** Au-delà, aucun outil n'est coché d'office : un petit modèle local ne les gère pas. */
export const AUTO_ALLOW_LIMIT = 12;

export class McpManager {
  private live = new Map<string, Live>();
  private errors = new Map<string, string>();
  constructor(private file: string, private codec: Codec) {}

  private async read(): Promise<Stored[]> {
    try { return JSON.parse(await fs.readFile(this.file, 'utf8')); }
    catch (e: any) { if (e?.code === 'ENOENT') return []; throw e; }
  }
  private async write(list: Stored[]) {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    await fs.writeFile(this.file, JSON.stringify(list, null, 2), 'utf8');
  }

  /** Vue envoyée à l'interface : les secrets n'en sortent jamais. */
  async list() {
    return (await this.read()).map(({ secrets, ...s }) => ({
      ...s, hasSecrets: !!secrets, connected: this.live.has(s.id), error: this.errors.get(s.id),
      tools: (this.live.get(s.id)?.tools ?? []).map(t => ({ name: t.name, description: t.description ?? '', allowed: !!s.allowed?.includes(t.name) })),
    }));
  }

  async add(input: McpInput) {
    const name = input.name?.trim();
    if (!name) throw new Error('Donne un nom au serveur.');
    if (input.transport === 'stdio' && !input.command?.trim()) throw new Error('Indique la commande à lancer.');
    if (input.transport === 'http' && !/^https?:\/\//.test(input.url ?? '')) throw new Error("L'URL doit commencer par http:// ou https://.");
    const list = await this.read();
    const id = 's' + Date.now().toString(36);
    list.push({
      id, name, transport: input.transport, command: input.command?.trim(), args: input.args, url: input.url?.trim(),
      secrets: input.secrets && Object.keys(input.secrets).length ? this.codec.encode(JSON.stringify(input.secrets)) : undefined,
      enabled: true,
    });
    await this.write(list);
    await this.connect(id);
  }

  async connect(id: string) {
    await this.disconnect(id);
    const list = await this.read();
    const s = list.find(x => x.id === id);
    if (!s || !s.enabled) return;
    const client = new Client({ name: 'quartier-general', version: '0.5.0' });
    try {
      const secrets: Record<string, string> = s.secrets ? JSON.parse(this.codec.decode(s.secrets)) : {};
      // stdio : les secrets sont des variables d'environnement ; http : des en-têtes.
      const transport = s.transport === 'stdio'
        ? new StdioClientTransport({ command: s.command!, args: s.args ?? [], env: { ...getDefaultEnvironment(), ...secrets }, stderr: 'ignore' })
        : new StreamableHTTPClientTransport(new URL(s.url!), { requestInit: { headers: secrets } });
      await client.connect(transport, { timeout: 60000 });
      const tools: Tool[] = [];
      let cursor: string | undefined;
      do { const page = await client.listTools({ cursor }); tools.push(...page.tools); cursor = page.nextCursor; } while (cursor);
      // Relire : la liste a pu changer pendant la connexion.
      const fresh = await this.read(); const current = fresh.find(x => x.id === id);
      if (!current?.enabled) { await client.close(); return; }
      if (!current.allowed) { current.allowed = tools.length <= AUTO_ALLOW_LIMIT ? tools.map(t => t.name) : []; await this.write(fresh); }
      this.live.set(id, { client, tools });
      client.onclose = () => { this.live.delete(id); };
      this.errors.delete(id);
    } catch (e: any) {
      this.errors.set(id, String(e?.message ?? e).slice(0, 300));
      await client.close().catch(() => {});
    }
  }

  async connectAll() { for (const s of await this.read()) await this.connect(s.id); }
  async disconnect(id: string) { const l = this.live.get(id); this.live.delete(id); await l?.client.close().catch(() => {}); }
  async closeAll() { for (const id of [...this.live.keys()]) await this.disconnect(id); }

  async remove(id: string) {
    await this.disconnect(id); this.errors.delete(id);
    await this.write((await this.read()).filter(s => s.id !== id));
  }
  async setEnabled(id: string, enabled: boolean) {
    const list = await this.read(); const s = list.find(x => x.id === id); if (!s) return;
    s.enabled = enabled; await this.write(list);
    if (enabled) await this.connect(id); else { await this.disconnect(id); this.errors.delete(id); }
  }
  async setAllowed(id: string, tool: string, allowed: boolean) {
    const list = await this.read(); const s = list.find(x => x.id === id); if (!s) return;
    const set = new Set(s.allowed); if (allowed) set.add(tool); else set.delete(tool);
    s.allowed = [...set]; await this.write(list);
  }

  /** Outils autorisés, au format attendu par Ollama, avec un nom unique par serveur. */
  async toolset() {
    const specs: any[] = [];
    const calls = new Map<string, { label: string; run: (args: any) => Promise<string> }>();
    for (const s of await this.read()) {
      const l = this.live.get(s.id); if (!l || !s.enabled) continue;
      for (const t of l.tools) {
        if (!s.allowed?.includes(t.name)) continue;
        let key = `${s.id}__${t.name}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
        for (let n = 2; calls.has(key); n++) key = key.slice(0, 60) + '_' + n;
        specs.push({ type: 'function', function: { name: key, description: (t.description ?? '').slice(0, 1024), parameters: t.inputSchema } });
        calls.set(key, {
          label: `${s.name} · ${t.name}`,
          run: async args => {
            const r: any = await l.client.callTool({ name: t.name, arguments: args }, undefined, { timeout: 180000 });
            const text = (r.content ?? []).map((c: any) => c.type === 'text' ? c.text : `[${c.type}]`).join('\n').slice(0, 12000);
            if (r.isError) throw new Error(text || "L'outil MCP a signalé une erreur.");
            return text || JSON.stringify(r.structuredContent ?? '');
          },
        });
      }
    }
    return { specs, calls };
  }
}
