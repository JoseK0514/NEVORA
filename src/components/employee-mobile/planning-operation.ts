import {parsePlanningCommand,parsePlanningResult,planningRequestId,type PlanningCommand,type PlanningResult} from '@/lib/employee-planning';
type Send=(command:PlanningCommand)=>Promise<PlanningResult>;
/** One original intent owns every uncertain retry. Availability has state readback, not a fabricated receipt. */
export class PlanningOperation{
 private command:PlanningCommand|null=null;
 private restoredRequestId:string|null=null;
 pending=false;
 result:PlanningResult|null=null;
 private version=0;
 private listeners=new Set<()=>void>();
 get original(){return this.command;}
 get restored(){return this.restoredRequestId!==null;}
 get uncertain(){return (this.command!==null||this.restored)&&this.result?.state==='unknown';}
 subscribe=(listener:()=>void)=>{this.listeners.add(listener);return()=>{this.listeners.delete(listener);};};
 snapshot=()=>this.version;
 private notify(){this.version++;for(const listener of this.listeners)listener();}
 private async run(send:()=>Promise<PlanningResult>,expected:string|null,allowed:()=>boolean){
  if(!allowed())return;
  this.pending=true;this.notify();
  try{const result=parsePlanningResult(await send());this.result=result.requestId===expected?result:{state:'unknown',requestId:expected};}catch{this.result={state:'unknown',requestId:expected};}
  finally{this.pending=false;this.notify();}
 }
 restoreRequest(requestId:string){
  if(this.command||this.result||!planningRequestId(requestId))return;
  this.restoredRequestId=requestId;
  this.result={state:'unknown',requestId};
  this.notify();
 }
 async checkRestoredRequest(check:(id:string)=>Promise<PlanningResult>,allowed:()=>boolean){
  const id=this.restoredRequestId;
  if(!id||this.pending||!this.uncertain)return;
  await this.run(()=>check(id),id,allowed);
 }
 async submit(input:PlanningCommand,send:Send,allowed:()=>boolean){
  if(this.pending||this.uncertain||this.result?.state==='complete'||!allowed())return;
  const parsed=parsePlanningCommand(input);if(!parsed)return;
  if(this.restoredRequestId&&(this.result?.state!=='missing'||parsed.kind!=='request'||parsed.requestId!==this.restoredRequestId))return;
  this.restoredRequestId=null;
  this.command=structuredClone(parsed);if(this.command.kind==='availability'){this.command.windows.forEach(Object.freeze);Object.freeze(this.command.windows);Object.freeze(this.command.changedDays);}Object.freeze(this.command);
  const command=this.command;
  await this.run(()=>send(command),command.kind==='availability'?null:command.requestId,allowed);
 }
 async retry(reconcile:Send,send:Send,allowed:()=>boolean){
  const command=this.command;
  if(!command||this.pending||!this.uncertain||!allowed())return;
  const id=command.kind==='availability'?null:command.requestId;
  await this.run(()=>reconcile(command),id,allowed);
  if(this.result?.state==='missing'){
   if(allowed())await this.run(()=>send(command),id,allowed);
   else{this.result={state:'unknown',requestId:id};this.notify();}
  }
 }
}

export class PlanningOperations {
 private operations=new Map<string,PlanningOperation>();
 for(selection:string){let operation=this.operations.get(selection);if(!operation){operation=new PlanningOperation();this.operations.set(selection,operation);}return operation;}
 /** The operation for a request, if this page already has one; never creates one. */
 peek(selection:string){return this.operations.get(selection);}
 reset(selection:string){this.operations.set(selection,new PlanningOperation());}
 other(selection:string){return [...this.operations.entries()].find(([key,op])=>key!==selection&&(op.pending||op.uncertain));}
}
