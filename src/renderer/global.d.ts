export {};
declare global { interface Window { qg: {
 isOrder:(text:string)=>Promise<boolean>; agentOpinion:(id:string)=>Promise<string>;
 onDataChanged:(cb:()=>void)=>()=>void; mcpList:()=>Promise<any[]>; mcpAdd:(input:any)=>Promise<any[]>; mcpRemove:(id:string)=>Promise<any[]>; mcpEnable:(id:string,on:boolean)=>Promise<any[]>; mcpReconnect:(id:string)=>Promise<any[]>; mcpAllow:(id:string,tool:string,on:boolean)=>Promise<any[]>;
 ollamaStatus:()=>Promise<{connected:boolean;models:string[];error?:string}>; ollamaChat:(payload:{model:string;messages:{role:string;content:string}[]})=>Promise<string>;
 loadData:()=>Promise<any>; saveMessages:(messages:any[])=>Promise<boolean>; saveSettings:(settings:any)=>Promise<any>; createMission:(goal:string)=>Promise<any>; runMission:(id:string)=>Promise<any>;
 workspacePath:()=>Promise<string>; openWorkspace:()=>Promise<string>; connectorSettings:(settings:any)=>Promise<any>; readFile:(path:string)=>Promise<string>; writeFile:(path:string,content:string)=>Promise<boolean>;
} } }
