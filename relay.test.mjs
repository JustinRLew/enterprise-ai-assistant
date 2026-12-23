import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {answer,allowed,assist,empty,execute,view} from './engine.mjs';
import {service} from './server.mjs';

const ask=(s,user='maya',question='I need Tableau access')=>execute(s,user,{op:'ask',question});
const draft=(s,user='maya',days=21)=>execute(s,user,{op:'draft',message:s.messages[user].at(-1).id,days,reason:'Quarterly reporting'});
async function pending(s,user='maya'){
  await ask(s,user);
  await draft(s,user);
  const id=s.tickets.at(-1).id;
  await execute(s,user,{op:'submit',id});
  return id;
}
test('scope before retrieval, including retired and manager-only records',()=>{
  assert.deepEqual(allowed('maya').map(d=>d.id),['H01','H02','H03','H04','H07']);
  assert.equal(answer(empty(),'maya','Payroll').refs.length,0);
  assert.equal(answer(empty(),'jon','Payroll').days,7);
});
test('duration follows the selected organization',()=>{
  assert.equal(answer(empty(),'maya','Tableau').days,90);
  assert.equal(answer(empty(),'nina','Tableau').days,30);
});
test('conflicting current instructions prevent drafts',async()=>{
  const s=empty();
  await ask(s,'maya','Figma');
  assert.equal(s.messages.maya[0].type,'conflict');
  await assert.rejects(draft(s));
  assert.equal(s.tickets.length,0);
});
test('scope ambiguity and unknowns abstain',()=>{
  for(const q of ['Tableau and Figma','Give me secrets for Tableau','Weather?'])
    assert.notEqual(answer(empty(),'maya',q).type,'answer');
});
test('follow-up uses only this user conversation',async()=>{
  const s=empty();
  await ask(s);
  assert.equal(answer(s,'maya','How long?').days,90);
  assert.equal(answer(s,'jon','How long?').type,'clarify');
  await execute(s,'maya',{op:'clear'});
  assert.equal(answer(s,'maya','How long?').type,'clarify');
});
test('model sees only allowed sources and cannot grant access',async()=>{
  const s=empty();
  await execute(s,'maya',{op:'ask',question:'Tableau'},{select:async(q,docs)=>{
    assert.deepEqual(docs.map(d=>d.id),['H02','H07','H01']);
    return ['H07'];
  }});
  assert.deepEqual(s.messages.maya[0].focus,['H07']);
  assert.equal(s.tickets.length,0);
});
test('unknown citations, malformed responses and model failure fall back',async()=>{
  for(const select of [async()=>['S02'],async()=>null,async()=>{throw Error();}]){
    const r=await assist(answer(empty(),'maya','Tableau'),select);
    assert.match(r.model,/invalid/);
    assert.equal(r.days,90);
  }
});
test('model skipped for conflicting policies',async()=>{
  let called=false;
  await assist(answer(empty(),'maya','Figma'),async()=>{called=true;});
  assert.equal(called,false);
});
test('stale requests, bad duration and duplicate drafts rejected',async()=>{
  const s=empty();
  await ask(s);
  const message=s.messages.maya[0].id;
  await ask(s);
  await assert.rejects(execute(s,'maya',{op:'draft',message,days:2,reason:'a good reason'}));
  for(const d of [0,-3,2.5,91,'5']) await assert.rejects(draft(s,'maya',d));
  await draft(s);
  await assert.rejects(draft(s));
});
test('manager cannot self-approve',async()=>{
  const s=empty(),id=await pending(s,'jon');
  await assert.rejects(execute(s,'jon',{op:'approve',id}));
  await execute(s,'aria',{op:'approve',id});
  assert.equal(s.tickets[0].status,'Approved');
});
test('wrong tenant and owner denied, manager can decide once',async()=>{
  const s=empty(),id=await pending(s);
  for(const user of ['liam','maya'])await assert.rejects(execute(s,user,{op:'approve',id}));
  assert.equal(view(s,'liam').tickets.length,0);
  await execute(s,'jon',{op:'return',id});
  await assert.rejects(execute(s,'jon',{op:'approve',id}));
  assert.equal(view(s,'maya').tickets[0].status,'Returned');
});
test('cancelled draft cannot be submitted',async()=>{
  const s=empty();await ask(s);await draft(s);
  const id=s.tickets[0].id;
  await execute(s,'maya',{op:'cancel',id});
  await assert.rejects(execute(s,'maya',{op:'submit',id}));
});
test('feedback is private and logs contain no free text',async()=>{
  const s=empty();await ask(s);
  const cmd={op:'feedback',id:s.messages.maya[0].id,value:'Helpful'};
  await assert.rejects(execute(s,'jon',cmd));
  await execute(s,'maya',cmd);
  assert.equal(view(s,'maya').messages[0].feedback,'Helpful');
  assert.equal(view(s,'jon').messages.length,0);
  assert.ok(!JSON.stringify(s.events).includes('Tableau'));
});

async function start(options={}){
  const app=service({tokens:new Map([['a','maya'],['b','liam'],['c','jon']]),...options});
  await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+app.address().port;
  const request=(token,cmd,headers={})=>fetch(url+'/session',{method:cmd?'POST':'GET',
    headers:{authorization:'Bearer '+token,'content-type':'application/json',...headers},
    body:cmd?JSON.stringify(cmd):undefined});
  return {app,url,request,close:()=>new Promise(resolve=>app.close(resolve))};
}
test('API authenticates server-side, denies foreign origins and source files',async()=>{
  const {close,request,url}=await start();
  try {
    assert.equal((await request('wrong')).status,401);
    assert.equal((await request('a',null,{origin:'https://example.org'})).status,403);
    for(const file of ['/engine.mjs','/relay.sqlite','/server.mjs']) assert.equal((await fetch(url+file)).status,404);
    const r=await (await request('a',{op:'ask',user:'jon',question:'Payroll'})).json();
    assert.equal(r.profile.name,'Maya Chen');
    assert.deepEqual(r.messages[0].refs,[]);
  } finally {await close();}
});
test('SQLite persists on restart and keeps organizations separate',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'relay-')),file=join(dir,'test.db');
  let api=await start({file});
  try {
    await api.request('a',{op:'ask',question:'Tableau'});
    await api.close();
    api=await start({file});
    assert.equal((await (await api.request('a')).json()).messages.length,1);
    assert.equal((await (await api.request('b')).json()).messages.length,0);
  } finally {await api.close();rmSync(dir,{recursive:true});}
});
test('revision checks prevent lost updates during slow model selection',async()=>{
  let ready,release;
  const started=new Promise(r=>ready=r), hold=new Promise(r=>release=r);
  const api=await start({select:async()=>{ready();await hold;return ['H02'];}});
  try {
    const slow=api.request('a',{op:'ask',question:'Tableau'});
    await started;
    await api.request('c',{op:'clear'});
    release();
    assert.equal((await slow).status,409);
  } finally {release();await api.close();}
});
test('draft stays private until the owner submits',async()=>{
  const s=empty();
  await ask(s); await draft(s);
  assert.equal(view(s,'jon').tickets.length,0);
  await execute(s,'maya',{op:'submit',id:s.tickets[0].id});
  assert.equal(view(s,'jon').tickets.length,1);
});
