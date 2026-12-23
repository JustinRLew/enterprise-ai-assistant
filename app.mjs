const $=id=>document.getElementById(id);
const put=(id,text)=>{$(id).textContent=text;};
function el(tag,value='',cls=''){
  const element=document.createElement(tag);
  element.textContent=value;
  element.className=cls;
  return element;
}
function button(label,handler,cls=''){
  const b=el('button',label,cls);
  b.type='button';
  b.onclick=handler;
  return b;
}
const demo=document.documentElement.dataset.mode==='demo';
const engine=demo?await import('./engine.mjs'):null;
let store,identity='maya',token='',data,screen='chat',busy=false;
async function command(cmd){
  if(demo)return cmd?engine.execute(store,identity,cmd):engine.view(store,identity);
  const response=await fetch('./session',{method:cmd?'POST':'GET',cache:'no-store',
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    body:cmd?JSON.stringify(cmd):undefined});
  const result=await response.json();
  if(!response.ok)throw Error(result.error);
  return result;
}
async function run(cmd,next=screen){
  if(busy)return;
  busy=true;
  put('error','');
  document.querySelectorAll('button,select').forEach(b=>b.disabled=true);
  if(cmd?.op==='ask')put('footer','Checking current policies…');
  try {
    data=await command(cmd);
    if(cmd?.op==='ask')$('question').value='';
    $('login').hidden=true;
    $('workspace').hidden=false;
    screen=next;
    render();
  }catch(e){
    put('error',e.message);
    if(!demo && cmd) {
      try {data=await command();render();} catch { $('login').hidden=false;$('workspace').hidden=true; }
    }
  }finally{
    busy=false;
    document.querySelectorAll('button,select').forEach(b=>b.disabled=false);
    put('footer',demo?'Synthetic demo · Roles are simulated. Reset or reload to clear this tab. No software access is granted.':
      'Local workspace · Changes persist in SQLite. No external account is provisioned.');
  }
}
function requestDraft(m){
  put('product',m.product);
  put('rule','Up to '+m.days+' days. Review the duration and explain why you need access.');
  $('days').max=m.days;
  $('days').value=Math.min(30,m.days);
  $('reason').value='';
  $('modal').showModal();
}
function renderChat(){
  const last=data.messages.at(-1);
  const thread=$('thread');
  thread.replaceChildren();
  if(!last)thread.append(el('h2','Which application do you need?'),el('p','Ask for access requirements, check who approves a request or select an example below.'));
  for(const m of data.messages){
    const block=el('div','','reply');
    const by=el('div','','byline');
    by.append(el('b','R'),el('strong','Relay'),el('span',m.model));
    block.append(by,el('p',m.text,m.type==='conflict'?'warn':''));
    const citations=el('div');
    for(const d of m.refs){
      const ref=el('details');
      ref.append(el('summary',d.id+' · '+d.title),el('p',d.text));
      citations.append(ref);
    }
    if(m.focus){
      for(const id of m.focus){
        const d=m.refs.find(r=>r.id===id);
        block.append(el("p",d.id+" · "+d.text));
      }
    }
    if(m===last){
      for(const ref of m.refs)block.append(el('code',ref.id));
    }else block.append(citations);
    const actions=el('div','','actions');
    if(m===last && m.type==='answer'){
      const open=data.tickets.find(t=>t.requester===data.profile.name && t.topic===m.topic && ['Draft','Pending'].includes(t.status));
      actions.append(open?button('View request',()=>run(null,'requests'),'primary'):
        button('Draft request',()=>requestDraft(m),'primary'));
    }
    for(const value of ['Helpful','Needs work']){
      const b=button(value,()=>run({op:'feedback',id:m.id,value}));
      b.setAttribute('aria-pressed',m.feedback===value);
      actions.append(b);
    }
    block.append(actions);
    thread.append(el('p',m.question,'question'),block);
  }
  thread.scrollTop=thread.scrollHeight;
  $('chips').replaceChildren(...['How do I get Tableau access?','Who approves it?','What are the Figma rules?'].map(q=>
    button(q,()=>run({op:'ask',question:q}))));
  const refs=last?.refs||[];
  put('count',refs.length+' current');
  $('refs').replaceChildren();
  for(const d of refs){
    const card=el('article'),title=el('h3');
    title.append(el('code',d.id),d.title);
    card.append(title,el('p',d.text));
    if(last.focus?.includes(d.id))card.append(el('small','MODEL SELECTION'));
    $('refs').append(card);
  }
  put('hint','Your catalog: '+data.topics.join(', ')+'. Sources reflect the latest question and selected identity.');
}
function renderRequests(){
  const list=$('list');
  list.replaceChildren();
  const head=el('div','','bar');
  head.append(el('h2','Access requests'),button('Refresh',()=>run(null)));
  list.append(head,el('p','Only an independent manager can approve a submitted request. Approval records a decision and does not provision access.'));
  if(!data.tickets.length)list.append(el('p','No requests yet. Ask about Tableau and choose Draft request.'));
  for(const t of [...data.tickets].reverse()){
    const card=el('article'),bar=el('div','','bar'),actions=el('div','','actions');
    bar.append(el('h3',t.product+' · '+t.days+' days'),el('span',t.status,'pill'));
    card.append(bar,el('p',t.requester+' · '+t.org+' · '+t.citations.join(', ')),el('p',t.reason));
    const act=op=>()=>run({op,id:t.id});
    const own=t.requester===data.profile.name;
    if(own && t.status==='Draft')actions.append(button('Submit for review',act('submit'),'primary'),button('Cancel draft',act('cancel')));
    if(!own && data.profile.role==='Manager' && t.status==='Pending')
      actions.append(button('Approve',act('approve'),'primary'),button('Return to requester',act('return')));
    if(t.reviewer)card.append(el('p','Reviewed by '+t.reviewer));
    card.append(actions);
    list.append(card);
  }
}
function renderActivity(){
  const list=$('list');
  list.replaceChildren(el('h2','My activity'),el('p','Latest 20 successful actions. Elapsed time covers the policy engine and optional model selection, excluding transport and storage.'));
  for(const e of [...data.events].reverse()){
    const row=el('article','','bar');
    row.append(el('strong',e.op),el('span',e.at),el('code',e.ms+' ms'));
    list.append(row);
  }
}
function render(){
  put('org',data.profile.org.toUpperCase()+' / '+data.profile.role.toUpperCase());
  put('local',data.profile.name);
  put('requestTab','Requests ('+data.tickets.length+')');
  for(const [id,name] of [['chat','chat'],['request','requests'],['activity','activity']])
    $(id+'Tab').setAttribute('aria-pressed',screen===name);
  $('chat').hidden=screen!=='chat';
  $('list').hidden=screen==='chat';
  if(screen==='chat')renderChat();
  if(screen==='requests')renderRequests();
  if(screen==='activity')renderActivity();
}
$('ask').onsubmit=e=>{e.preventDefault();run({op:'ask',question:$('question').value});};
$('clear').onclick=()=>run({op:'clear'});
$('chatTab').onclick=()=>run(null,'chat');
$('requestTab').onclick=()=>run(null,'requests');
$('activityTab').onclick=()=>run(null,'activity');
$('close').onclick=()=>$('modal').close();
$('create').onsubmit=e=>{
  e.preventDefault();
  if($('reason').value.trim().length<8)return $('reason').focus();
  $('modal').close();
  run({op:'draft',message:data.messages.at(-1).id,days:Number($('days').value),reason:$('reason').value},'requests');
};
$('reset').onclick=()=>location.reload();
if(demo){
  put('mode','Synthetic demo');
  store=engine.empty();
  for(const [id,p] of Object.entries(engine.people))
    $('identity').append(new Option(p.name+' · '+p.org+' '+p.role,id));
  $('identity').onchange=()=>{
    identity=$('identity').value;
    $('question').value='';
    run(null,screen==='requests'?'requests':'chat');
  };
  await run({op:'ask',question:'How do I get Tableau access?'});
}else{
  put('mode','Local API');
  put('reset','Sign out');
  $('profile').hidden=true;
  $('local').hidden=false;
  $('login').hidden=false;
  $('signin').onsubmit=e=>{
    e.preventDefault();
    token=$('token').value.trim();
    $('token').value='';
    run(null,'chat');
  };
}
