import { contextBridge, ipcRenderer } from 'electron';
contextBridge.exposeInMainWorld('qg', {
 ollamaStatus:()=>ipcRenderer.invoke('qg:ollama-status'), ollamaChat:(payload:any)=>ipcRenderer.invoke('qg:ollama-chat',payload),
 loadData:()=>ipcRenderer.invoke('qg:load-data'), saveMessages:(messages:any)=>ipcRenderer.invoke('qg:save-messages',messages), saveSettings:(settings:any)=>ipcRenderer.invoke('qg:save-settings',settings),
 createMission:(goal:string)=>ipcRenderer.invoke('qg:create-mission',goal), runMission:(id:string)=>ipcRenderer.invoke('qg:run-mission',id),
 workspacePath:()=>ipcRenderer.invoke('qg:workspace-path'), openWorkspace:()=>ipcRenderer.invoke('qg:open-workspace'),
 onDataChanged:(cb:()=>void)=>{const f=()=>cb();ipcRenderer.on('qg:data-changed',f);return()=>{ipcRenderer.removeListener('qg:data-changed',f);};},
 mcpList:()=>ipcRenderer.invoke('qg:mcp-list'), mcpAdd:(input:any)=>ipcRenderer.invoke('qg:mcp-add',input), mcpRemove:(id:string)=>ipcRenderer.invoke('qg:mcp-remove',id),
 mcpEnable:(id:string,on:boolean)=>ipcRenderer.invoke('qg:mcp-enable',id,on), mcpReconnect:(id:string)=>ipcRenderer.invoke('qg:mcp-reconnect',id), mcpAllow:(id:string,tool:string,on:boolean)=>ipcRenderer.invoke('qg:mcp-allow',id,tool,on),
 isOrder:(text:string)=>ipcRenderer.invoke('qg:is-order',text), agentOpinion:(id:string)=>ipcRenderer.invoke('qg:agent-opinion',id),
 connectorSettings:(settings:any)=>ipcRenderer.invoke('qg:connector-settings',settings), readFile:(path:string)=>ipcRenderer.invoke('qg:read-file',path), writeFile:(path:string,content:string)=>ipcRenderer.invoke('qg:write-file',path,content)
});
