import { app, BrowserWindow, ipcMain, safeStorage } from 'electron';
import path from 'node:path';
import fs from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { McpManager } from './mcp';
import { completePlan, isCode, isOrder } from './director';
import { bond, bondName, pairKey, smallTalk, tick, type Chat, type Life, type Needs, type Relations } from './life';

let mainWindow: BrowserWindow | null = null;
const workspace = () => path.join(app.getPath('documents'), 'QuartierGeneral-Workspace');
const dataFile = () => path.join(app.getPath('userData'), 'qg-data.json');
type Agent = { id:string; name:string; department:string; role:string; model:string; status:'available'|'working'|'blocked'|'error'; memory:string[]; currentTask?:string; activity?:string; needs?:Needs; life?:Life; calmUntil?:number; opinions?:string };
type Task = { id:string; title:string; department:string; agentId:string; status:'queued'|'running'|'done'|'error'; result?:string };
type Mission = { id:string; goal:string; status:'planning'|'running'|'done'|'error'|'paused'; createdAt:string; tasks:Task[]; report?:string; meeting?:{at:number;done:boolean;lines:{who:string;name:string;text:string}[]} };
type Store = { missions:Mission[]; agents:Agent[]; messages:{role:'user'|'assistant';content:string}[]; settings:{model:string;life?:boolean;aiChats?:boolean}; relations?:Relations; chats?:Chat[]; connectors:{filesystem:boolean;terminal:boolean;web:boolean} };
let mcp:McpManager;
// Les secrets MCP sont chiffrés par le système (DPAPI sous Windows).
const codec={
 encode:(v:string)=>{if(!safeStorage.isEncryptionAvailable())throw new Error('Chiffrement système indisponible : secret non enregistré.');return safeStorage.encryptString(v).toString('base64');},
 decode:(v:string)=>safeStorage.decryptString(Buffer.from(v,'base64')),
};
const defaults:Store = { missions:[], agents:[], messages:[], settings:{model:'qwen3:4b'}, connectors:{filesystem:true,terminal:false,web:true} };
// Une seule copie des données en mémoire : une mission en cours et les réglages ne s'écrasent plus.
let cache:Promise<Store>|null=null;
function readData():Promise<Store>{
 return cache??=(async()=>{
  let raw:string;
  try{raw=await fs.readFile(dataFile(),'utf8');}
  catch(e:any){if(e?.code==='ENOENT')return structuredClone(defaults);cache=null;throw e;}
  try{return {...structuredClone(defaults),...JSON.parse(raw)};}
  catch{await fs.copyFile(dataFile(),`${dataFile()}.abime-${Date.now()}`);return structuredClone(defaults);}
 })();
}
let persistenceQueue:Promise<unknown>=Promise.resolve();
async function writeData(data:Store){
 const write=persistenceQueue.catch(()=>{}).then(async()=>{
  const snapshot=JSON.stringify(data,null,2);
  await fs.mkdir(path.dirname(dataFile()),{recursive:true});
  await fs.writeFile(dataFile()+'.tmp',snapshot,'utf8');
  await fs.rename(dataFile()+'.tmp',dataFile());
 });
 persistenceQueue=write;
 await write; mainWindow?.webContents.send('qg:data-changed'); return data;
}
function safePath(relative:string){const root=path.resolve(workspace());const target=path.resolve(root,relative||'.');if(target!==root&&!target.startsWith(root+path.sep))throw new Error('Accès refusé : le chemin doit rester dans le Workspace QG.');return target;}
async function ollama(model:string,messages:any[],tools?:any[],format?:'json'){const r=await fetch('http://127.0.0.1:11434/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model,messages,stream:false,options:{num_ctx:8192},...(tools?.length?{tools}:{}),...(format?{format}:{})}),signal:AbortSignal.timeout(180000)});if(!r.ok)throw new Error(`Ollama ${r.status}: ${await r.text()}`);return await r.json() as any;}
const toolSpecs=[
 {type:'function',function:{name:'workspace_list',description:'Lister les fichiers du Workspace QG.',parameters:{type:'object',properties:{path:{type:'string'}},required:[]}}},
 {type:'function',function:{name:'workspace_read',description:'Lire un fichier texte du Workspace QG.',parameters:{type:'object',properties:{path:{type:'string'}},required:['path']}}},
 {type:'function',function:{name:'workspace_write',description:'Créer ou remplacer un fichier texte dans le Workspace QG.',parameters:{type:'object',properties:{path:{type:'string'},content:{type:'string'}},required:['path','content']}}},
 {type:'function',function:{name:'web_search',description:'Effectuer une recherche web via DuckDuckGo HTML et retourner les principaux résultats.',parameters:{type:'object',properties:{query:{type:'string'}},required:['query']}}},
 {type:'function',function:{name:'terminal_run',description:'Exécuter une commande de développement autorisée dans le Workspace QG. Commandes permises : node, npm, npm.cmd, git, python, python3.',parameters:{type:'object',properties:{command:{type:'string'}},required:['command']}}}
];
function realUrl(href:string){const m=href.match(/[?&]uddg=([^&]+)/);return m?decodeURIComponent(m[1]):href;}
async function executeTool(name:string,args:any,connectors:Store['connectors']){if(name.startsWith('workspace_')&&!connectors.filesystem)throw new Error('Connecteur fichiers désactivé.');if(name==='web_search'&&!connectors.web)throw new Error('Connecteur web désactivé.');if(name==='terminal_run'&&!connectors.terminal)throw new Error('Connecteur terminal désactivé dans Paramètres.');
 if(name==='workspace_list'){const dir=safePath(args.path||'.');await fs.mkdir(workspace(),{recursive:true});return (await fs.readdir(dir,{withFileTypes:true})).map(x=>({name:x.name,type:x.isDirectory()?'directory':'file'}));}
 if(name==='workspace_read'){return await fs.readFile(safePath(args.path),'utf8');}
 if(name==='workspace_write'){const p=safePath(args.path);await fs.mkdir(path.dirname(p),{recursive:true});await fs.writeFile(p,String(args.content),'utf8');return `Fichier écrit : ${args.path}`;}
 if(name==='web_search'){const url='https://html.duckduckgo.com/html/?q='+encodeURIComponent(args.query);const res=await fetch(url,{headers:{'User-Agent':'Mozilla/5.0 QG-local-assistant'},signal:AbortSignal.timeout(20000)});const html=await res.text();const links=[...html.matchAll(/class="result__a"[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/g)].slice(0,6).map(m=>({url:realUrl(m[1]),title:m[2].replace(/<[^>]+>/g,'')}));return links.length?links:'Aucun résultat exploitable.';}
 if(name==='terminal_run'){const cmd=String(args.command||'').trim();const first=cmd.split(/[\s&|;]/)[0].toLowerCase();if(!['node','npm','npm.cmd','git','python','python3'].includes(first))throw new Error('Commande refusée. Seuls node, npm, git et python sont autorisés.');if(/[;&|<>`$()\n\r]/.test(cmd))throw new Error('Commande refusée : caractères shell spéciaux interdits.');const parts=cmd.slice(first.length).trim().split(/\s+/).filter(Boolean);if(parts.some((x:string)=>!/^[a-zA-Z0-9_./:@+=,-]+$/.test(x)))throw new Error('Arguments de commande non autorisés.');return await new Promise((resolve,reject)=>{const isWin=process.platform==='win32';// Sans NoDefaultCurrentDirectoryInExePath, cmd.exe lancerait un « git.bat » déposé dans le Workspace à la place du vrai git.
   const child=spawn(isWin&&first==='npm'?'npm.cmd':first,parts,{cwd:workspace(),shell:isWin,env:{...process.env,NoDefaultCurrentDirectoryInExePath:'1'},windowsHide:true,timeout:120000});let out='';child.stdout.on('data',d=>out+=d);child.stderr.on('data',d=>out+=d);child.on('error',reject);child.on('close',code=>resolve(`Code ${code}\n${out.slice(-12000)}`));});}
 throw new Error('Outil inconnu : '+name);
}
const written=new Map<string,string[]>();
async function runAgentTask(task:Task,agent:Agent,goal:string,store:Store){agent.status='working';agent.life=undefined;agent.currentTask=task.title;
 // Gemma 3 ne prend pas en charge les appels d'outils Ollama. Les agents doivent
 // utiliser un modèle compatible ; qwen3:4b est le modèle local prévu par QG.
 if(agent.model==='gemma3:4b') agent.model=store.settings.model && store.settings.model!=='gemma3:4b' ? store.settings.model : 'qwen3:4b';
 await writeData(store);
 const system=`Tu es ${agent.name}, ${agent.role} du département ${agent.department} dans Quartier Général. Tu exécutes réellement ta tâche. Utilise les outils disponibles si cela aide. Tout fichier doit être créé dans le Workspace QG. Ne prétends jamais avoir fait une action si tu ne l'as pas faite. Termine par un compte rendu concret et les chemins des livrables. Mémoire personnelle utile : ${agent.memory.slice(-8).join('\n')}`;
 const mission=store.missions.find(m=>m.tasks.includes(task));
 const shared=(mission?.tasks??[]).filter(t=>t!==task&&t.status==='done').map(t=>`- ${store.agents.find(a=>a.id===t.agentId)?.name??'Un collègue'} (${t.title}) : ${(t.result??'').slice(0,600)}`).join('\n');
 const external=await mcp.toolset();const tools=[...toolSpecs,...external.specs];
 const plan=mission?.meeting?.lines.map(l=>`${l.name} : ${l.text}`).join('\n')??'';
 const files=mission?written.get(mission.id)??[]:[];if(mission)written.set(mission.id,files);
 const codeRules=isCode(goal)?`Consignes pour le code : écris des fichiers COMPLETS et jouables ou utilisables avec workspace_write, dans le dossier ${mission?.id}. Toutes les fonctions attendues doivent marcher (contrôles clavier, score, règles, fin de partie pour un jeu). ${files.length?`Fichiers déjà écrits : ${files.join(', ')}. Lis-les avec workspace_read, cherche les fonctions manquantes et les bugs, puis réécris le fichier complet corrigé.`:''}\n`:'';
 let msgs:any[]=[{role:'system',content:system},{role:'user',content:`Objectif global : ${goal}\nTa tâche : ${task.title}\n${shared?`Travaux déjà rendus par tes collègues :\n${shared}\n`:''}${plan?`Plan décidé en réunion :\n${plan}\n`:''}${codeRules}Fais le travail et fournis un résultat exploitable.`}];let final='';
 for(let i=0;i<6;i++){let response:any;try{response=await ollama(agent.model,msgs,tools);}catch(err){const message=err instanceof Error?err.message:String(err);if(message.includes('does not support tools') && agent.model!=='qwen3:4b'){agent.model='qwen3:4b';await writeData(store);response=await ollama(agent.model,msgs,tools);}else{throw err;}}const m=response.message||{};if(m.content)final+=m.content+'\n';if(!m.tool_calls?.length)break;msgs.push(m);for(const call of m.tool_calls){let result='';const name=call.function.name;const remote=external.calls.get(name);agent.activity=remote?.label||name;await writeData(store);try{result=remote?await remote.run(call.function.arguments||{}):JSON.stringify(await executeTool(name,call.function.arguments||{},store.connectors));}catch(e){result='ERREUR OUTIL : '+(e instanceof Error?e.message:String(e));}if(name==='workspace_write'&&!result.startsWith('ERREUR')){const f=String(call.function.arguments?.path);if(!files.includes(f))files.push(f);}agent.activity=undefined;await writeData(store);msgs.push({role:'tool',tool_name:name,content:result});}
  if(i===5){const last=await ollama(agent.model,[...msgs,{role:'user',content:'Limite d’outils atteinte. Fais le compte rendu et dis ce qui reste à faire.'}]);final+=(last.message?.content||'')+'\n';}}
 if(mission&&isCode(goal)){await saveCodeBlocks(final,mission,files);
  for(const f of files.filter(x=>x.endsWith('.py'))){const error=await pythonErrors(f);if(!error)continue;
   const fix=await ollama(agent.model,[...msgs,{role:'user',content:`Le fichier ${f} a une erreur de syntaxe :\n${error}\nContenu actuel :\n${await fs.readFile(safePath(f),'utf8')}\nRenvoie UNIQUEMENT le fichier complet corrigé dans un bloc \`\`\`python.`}]);
   const code=String(fix.message?.content||'').match(/```(?:python|py)?\n([\s\S]*?)```/)?.[1];if(code)await fs.writeFile(safePath(f),code,'utf8');
   if(await pythonErrors(f))final+=`\nAttention : ${f} contient encore une erreur de syntaxe.`;}}
 agent.memory.push(`Mission ${task.id}: ${task.title}\n${final.slice(0,1800)}`);agent.status='available';agent.currentTask=undefined;agent.activity=undefined;agent.calmUntil=Date.now()+25000;return final.trim()||'Tâche terminée sans compte rendu.';
}
/* ---------- vie de bureau ---------- */
const TICK=5;let generating=false,lastAiChat=0,missionsRunning=0;
const lastWork=(a:Agent)=>[...a.memory].reverse().find(m=>m.startsWith('Mission '))?.split('\n')[0].replace(/^Mission [^:]+: /,'');
function remember(a:Agent,text:string){a.memory.push(text);if(a.memory.length>50)a.memory.splice(0,a.memory.length-50);}
async function lifeTick(){
 const store=await readData();if(store.settings.life===false||!store.agents.length)return;
 store.relations??={};store.chats??=[];
 const now=Date.now();
 for(const [a,b] of tick(store.agents,store.relations,now,TICK) as [Agent,Agent][]){
  const chat:Chat={id:`chat-${now}-${a.id}`,a:a.id,b:b.id,at:now,ai:false,lines:[]};
  // Le modèle local n'écrit qu'une discussion à la fois, rarement, et jamais pendant une mission.
  if(store.settings.aiChats!==false&&!generating&&!missionsRunning&&now-lastAiChat>120000){generating=true;lastAiChat=now;void writeChat(store,chat,a,b);}
  else{chat.lines=smallTalk(a,b,lastWork(a),lastWork(b));store.chats=[chat,...store.chats].slice(0,30);}
 }
 await writeData(store);
}
async function writeChat(store:Store,chat:Chat,a:Agent,b:Agent){
 try{
  const who=(x:Agent)=>`${x.name}, ${x.role} (${x.department}). Derniers travaux : ${x.memory.filter(m=>m.startsWith('Mission ')).slice(-2).join(' / ').slice(0,700)||'aucun'}`;
  const r=await ollama(store.settings.model,[{role:'system',content:'Écris une discussion de bureau naturelle en français, 4 répliques courtes (90 caractères maximum), entre deux collègues. N’invente aucun travail absent de leur description. Réponds en JSON : {"lines":[{"who":"prénom","text":"..."}]}'},
   {role:'user',content:`${who(a)}\n${who(b)}\nRelation : ${bondName(store.relations![pairKey(a.id,b.id)]?.score??0)}`}],undefined,'json');
  const lines=JSON.parse(r.message.content).lines.slice(0,6).map((l:any,i:number)=>({who:l.who===a.name&&a.name!==b.name?a.id:l.who===b.name&&a.name!==b.name?b.id:i%2?b.id:a.id,text:String(l.text||'').slice(0,120)})).filter((l:any)=>l.text);
  if(!lines.length)throw new Error('vide');
  chat.lines=lines;chat.ai=true;
  for(const [me,other] of [[a,b],[b,a]])remember(me,`Discussion informelle (non vérifiée) avec ${other.name} : ${lines.map((l:any)=>l.text).join(' ').slice(0,200)}`);
 }catch{chat.lines=smallTalk(a,b,lastWork(a),lastWork(b));}
 finally{generating=false;}
 chat.at=Date.now();store.chats=[chat,...(store.chats??[])].slice(0,30);await writeData(store);
}
async function createMission(goal:string){const store=await readData();const model=store.settings.model||'qwen3:4b';const planner=`Tu es le Directeur opérationnel de QG. Décompose la demande en 2 à 5 tâches concrètes qui peuvent être exécutées par des agents. Réponds UNIQUEMENT en JSON valide : {"tasks":[{"title":"...","department":"Recherche|Marketing|Création|Développement|Finance|Administration|Automatisation|Sécurité|Direction","role":"spécialité précise"}]}. Les tâches doivent produire des livrables, pas des conseils.`;
 const p=await ollama(model,[{role:'system',content:planner},{role:'user',content:goal}],undefined,'json');
 const raw=String(p.message?.content||'');let parsed:any;try{parsed=JSON.parse(raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1));}catch{parsed={};}
 const plan={tasks:completePlan(parsed,goal)};
 const taken=new Set<string>();
 const tasks=plan.tasks.map((t:any,i:number)=>{
  const stamp=Date.now()+'-'+i;const id='task-'+stamp;const department=String(t.department||'Direction');
  const names=['Milo','Nora','Sacha','Lina','Noé','Iris','Adam','Zoé'];
  let agent=store.agents.find(x=>x.department===department&&x.status!=='working'&&!taken.has(x.id));
  if(agent){agent.role=String(t.role||agent.role);if(store.settings.model&&store.settings.model!=='gemma3:4b')agent.model=store.settings.model;}
  else{agent={id:'agent-'+stamp,name:names[store.agents.length%names.length],department,
   role:String(t.role||'Agent polyvalent'),
   model:store.settings.model && store.settings.model!=='gemma3:4b' ? store.settings.model : 'qwen3:4b',
   status:'available',memory:[]};store.agents.push(agent);}
  taken.add(agent.id);
  return {id,title:String(t.title||'Tâche sans titre'),department,agentId:agent.id,status:'queued' as const};
 });
 const mission:Mission={id:'mission-'+Date.now(),goal,status:'running',createdAt:new Date().toISOString(),tasks};store.missions.unshift(mission);await writeData(store);return mission;
}
const running=new Set<string>();
async function runMission(id:string){
 if(running.has(id))throw new Error('Cette mission est déjà en cours.');
 running.add(id);missionsRunning++;try{return await executeMission(id);}finally{running.delete(id);missionsRunning--;}
}
const say=(store:Store,content:string)=>{store.messages.push({role:'assistant',content});};
const clean=(text:string,max:number)=>text.replace(/<think>[\s\S]*?<\/think>/g,'').replace(/\s+/g,' ').trim().slice(0,max);
const pause=(ms:number)=>new Promise(r=>setTimeout(r,process.env.QG_FAST?0:ms));
/** Le Directeur réunit l'équipe : chacun dit comment il compte faire, avant de travailler. */
async function holdMeeting(store:Store,mission:Mission){
 const team=mission.tasks.map(t=>({t,a:store.agents.find(x=>x.id===t.agentId)!})).filter(x=>x.a);
 const meeting:NonNullable<Mission['meeting']>={at:Date.now(),done:false,lines:[]};mission.meeting=meeting;
 team.forEach(({a},i)=>{a.status='available';a.life={kind:'meeting',spot:i,until:Date.now()+600000};});
 const speak=async(who:string,name:string,text:string)=>{meeting.lines.push({who,name,text});say(store,`${name} (réunion) : ${text}`);await writeData(store);await pause(4000);};
 say(store,`Je convoque ${[...new Set(team.map(x=>x.a.name))].join(', ')} en salle de réunion.`);await writeData(store);await pause(7000);
 await speak('director','Directeur',clean(`Objectif : ${mission.goal}`,200));
 for(const {t,a} of team){
  let idea='';
  try{const r=await ollama(a.model,[{role:'system',content:`Tu es ${a.name}, ${a.role}, en réunion. En deux phrases courtes en français, dis comment tu vas faire ta tâche et ce que tu attends de tes collègues. Pas de liste.`},
    {role:'user',content:`Objectif : ${mission.goal}\nTa tâche : ${t.title}\nDéjà dit : ${meeting.lines.slice(1).map(l=>`${l.name} : ${l.text}`).join(' / ')||'rien'}`}]);idea=clean(String(r.message?.content||''),320);}catch{/* la réunion continue */}
  await speak(a.id,a.name,idea||`Je m'occupe de : ${t.title}`);
 }
 await speak('director','Directeur','Plan validé. Au travail !');
 meeting.done=true;for(const {a} of team)a.life=undefined;await writeData(store);
}
/** Si l'agent a seulement recopié son code dans sa réponse, on l'enregistre pour lui. */
async function saveCodeBlocks(text:string,mission:Mission,written:string[]){
 if(written.length)return;
 const block=[...text.matchAll(/```(python|py|javascript|js|html)\n([\s\S]*?)```/g)].sort((a,b)=>b[2].length-a[2].length)[0];
 if(!block||block[2].length<80)return;
 const ext:{[k:string]:string}={python:'py',py:'py',javascript:'js',js:'js',html:'html'};
 const name=`${mission.id}/programme.${ext[block[1]]}`;const target=safePath(name);
 await fs.mkdir(path.dirname(target),{recursive:true});await fs.writeFile(target,block[2],'utf8');written.push(name);
}
/** Vérifie la syntaxe Python sans exécuter le programme. Vide = rien à signaler (ou Python absent). */
function pythonErrors(file:string){return new Promise<string>(resolve=>{
 const child=spawn(process.platform==='win32'?'python':'python3',['-I','-c',"import ast,sys;ast.parse(open(sys.argv[1],encoding='utf-8').read(),'programme')",safePath(file)],{windowsHide:true,timeout:15000});
 let err='';child.stderr.on('data',d=>err+=d);child.on('error',()=>resolve(''));child.on('close',code=>resolve(code===1&&/Error/.test(err)?err.slice(-800):''));
});}
async function executeMission(id:string){
 const store=await readData();const mission=store.missions.find(m=>m.id===id);
 if(!mission)throw new Error('Mission introuvable.');
 mission.status='running';
 for(const task of mission.tasks){if(task.status==='error')task.status='queued';const a=store.agents.find(x=>x.id===task.agentId);if(a&&a.status==='error')a.status='available';}
 await writeData(store);
 if(!mission.meeting?.done)await holdMeeting(store,mission);
 // Une tâche à la fois : chacun lit le travail du précédent, et le PC ne fait tourner qu'un modèle.
 const pending=mission.tasks.filter(t=>t.status!=='done');let cursor=0;
 const worker=async()=>{while(cursor<pending.length){const task=pending[cursor++];const agent=store.agents.find(a=>a.id===task.agentId);
  if(!agent){task.status='error';task.result='Agent introuvable';await writeData(store);continue;}
  task.status='running';await writeData(store);
  try{task.result=await runAgentTask(task,agent,mission.goal,store);task.status='done';}
  catch(e){task.status='error';task.result=e instanceof Error?e.message:String(e);agent.status='error';agent.activity=undefined;}
  await writeData(store);
 }};
 await worker();
 mission.status=mission.tasks.every(t=>t.status==='done')?'done':'error';
 store.relations??={};const team=[...new Set(mission.tasks.filter(t=>t.status==='done').map(t=>t.agentId))];
 for(let i=0;i<team.length;i++)for(let j=i+1;j<team.length;j++)bond(store.relations,team[i],team[j],10);
 mission.report=mission.tasks.map(t=>`${t.department} — ${t.title}\n${t.result||''}`).join('\n\n');
 const files=[...(written.get(mission.id)??[])];
 say(store,mission.status==='done'?`Mission terminée.${files.length?` Fichiers dans le Workspace : ${files.join(', ')}. Essaie-les : je ne les ai pas exécutés.`:' Le détail est dans la page Missions.'}`:'La mission a rencontré une erreur. Ouvre la page Missions pour voir laquelle.');
 await writeData(store);return mission;
}
function createWindow(){mainWindow=new BrowserWindow({width:1600,height:980,minWidth:1120,minHeight:720,backgroundColor:'#182b35',title:'Quartier Général',webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false}});if(!app.isPackaged)mainWindow.loadURL('http://localhost:5173');else mainWindow.loadFile(path.join(__dirname,'../dist/index.html'));}
ipcMain.handle('qg:ollama-status',async()=>{try{const r=await fetch('http://127.0.0.1:11434/api/tags',{signal:AbortSignal.timeout(2500)});if(!r.ok)return{connected:false,models:[],error:`Ollama ${r.status}`};const d=await r.json() as any;return{connected:true,models:(d.models||[]).map((m:any)=>m.name)};}catch{return{connected:false,models:[],error:'Ollama introuvable.'};}});
ipcMain.handle('qg:ollama-chat',async(_e,p)=>{const r=await ollama(p.model,p.messages);return r.message?.content||'';});
ipcMain.handle('qg:is-order',(_e,text:string)=>isOrder(String(text)));
ipcMain.handle('qg:agent-opinion',async(_e,id:string)=>{const d=await readData();const a=d.agents.find(x=>x.id===id);if(!a)throw new Error('Agent introuvable.');
 const bonds=d.agents.filter(x=>x.id!==id&&d.relations?.[pairKey(id,x.id)]).map(x=>`${x.name} (${bondName(d.relations![pairKey(id,x.id)].score)})`).join(', ');
 const r=await ollama(a.model,[{role:'system',content:`Tu joues ${a.name}, ${a.role}, un personnage de bureau. Donne en français, à la première personne et en 4 phrases maximum, ton avis sur ton travail, tes collègues et ce qu'on pourrait améliorer. N'invente aucun travail.`},
  {role:'user',content:`Tes souvenirs : ${a.memory.slice(-5).join('\n').slice(0,3000)||'aucun travail pour le moment'}\nTes collègues : ${bonds||'personne encore'}`}]);
 a.opinions=clean(String(r.message?.content||''),700);await writeData(d);return a.opinions;});
ipcMain.handle('qg:load-data',()=>readData());
ipcMain.handle('qg:save-settings',async(_e,settings)=>{const d=await readData();d.settings={...d.settings,...settings};await writeData(d);return d;});
ipcMain.handle('qg:save-messages',async(_e,messages)=>{const d=await readData();d.messages=Array.isArray(messages)?messages:[];await writeData(d);return true;});
ipcMain.handle('qg:create-mission',async(_e,goal:string)=>createMission(goal));
ipcMain.handle('qg:run-mission',async(_e,id:string)=>runMission(id));
ipcMain.handle('qg:workspace-path',async()=>{await fs.mkdir(workspace(),{recursive:true});return workspace();});
ipcMain.handle('qg:open-workspace',async()=>{await fs.mkdir(workspace(),{recursive:true});return await import('electron').then(({shell})=>shell.openPath(workspace()));});
ipcMain.handle('qg:connector-settings',async(_e,connectors)=>{const d=await readData();d.connectors={...d.connectors,...connectors};await writeData(d);return d.connectors;});
ipcMain.handle('qg:read-file',async(_e,p:string)=>fs.readFile(safePath(p),'utf8'));
ipcMain.handle('qg:write-file',async(_e,p:string,c:string)=>{const target=safePath(p);await fs.mkdir(path.dirname(target),{recursive:true});await fs.writeFile(target,c,'utf8');return true;});
ipcMain.handle('qg:mcp-list',()=>mcp.list());
ipcMain.handle('qg:mcp-add',async(_e,input)=>{await mcp.add(input);return mcp.list();});
ipcMain.handle('qg:mcp-remove',async(_e,id)=>{await mcp.remove(id);return mcp.list();});
ipcMain.handle('qg:mcp-enable',async(_e,id,on)=>{await mcp.setEnabled(id,!!on);return mcp.list();});
ipcMain.handle('qg:mcp-reconnect',async(_e,id)=>{await mcp.connect(id);return mcp.list();});
ipcMain.handle('qg:mcp-allow',async(_e,id,tool,on)=>{await mcp.setAllowed(id,tool,!!on);return mcp.list();});
// Après une fermeture en pleine mission, personne ne travaille plus : on le dit.
async function resetInterrupted(){const d=await readData();let changed=false;
 for(const a of d.agents)if(a.status==='working'){a.status='available';a.currentTask=undefined;a.activity=undefined;changed=true;}
 for(const m of d.missions){for(const t of m.tasks)if(t.status==='running'){t.status='queued';changed=true;}if(m.status==='running'){m.status='paused';changed=true;}}
 if(changed)await writeData(d);}
app.on('will-quit',()=>{void mcp?.closeAll();});
app.whenReady().then(async()=>{await fs.mkdir(workspace(),{recursive:true});mcp=new McpManager(path.join(app.getPath('userData'),'qg-mcp.json'),codec);await resetInterrupted();createWindow();setInterval(()=>{lifeTick().catch(e=>console.error('Vie de bureau',e));},TICK*1000);mcp.connectAll().catch(e=>console.error('MCP',e));app.on('activate',()=>{if(BrowserWindow.getAllWindows().length===0)createWindow();});});app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit();});
