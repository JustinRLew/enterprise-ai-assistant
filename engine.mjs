// Shared, side-effect-free policy and workflow logic for the API and synthetic demo.
export const people = {
  maya: {name: 'Maya Chen', org: 'Harbor', role: 'Employee'},
  jon: {name: 'Jon Bell', org: 'Harbor', role: 'Manager'},
  aria: {name: 'Aria West', org: 'Harbor', role: 'Manager'},
  nina: {name: 'Nina Patel', org: 'Summit', role: 'Employee'},
  liam: {name: 'Liam Brooks', org: 'Summit', role: 'Manager'}
};

const docs = [
  ['H01','Harbor','All','General','Access standard','Start with a business reason. Your manager must review the request before IT provisions access.'],
  ['H02','Harbor','All','Tableau','Analytics catalog','Tableau Viewer is read-only. Request up to 90 days for reporting work.',90],
  ['H03','Harbor','All','Figma','Design catalog','Figma Editor access is limited to 30 days for project work.',30],
  ['H04','Harbor','All','Figma','Vendor addendum','Figma Editor access is limited to 14 days for project work.',14],
  ['H05','Harbor','Manager','Payroll','Payroll review guide','Managers must verify a Finance sponsor before requesting the Payroll audit view. The maximum is 7 days.',7],
  ['H06','Harbor','All','Tableau','Retired analytics policy','Tableau access used to last 365 days.',365,false],
  ['H07','Harbor','All','Tableau','Data handling','Keep Tableau exports in approved company storage. Do not copy customer data to personal devices.'],
  ['S01','Summit','All','General','Access standard','Include the client engagement in the justification. Your manager reviews the request before IT provisions access.'],
  ['S02','Summit','All','Tableau','Reporting catalog','Tableau Viewer access lasts up to 30 days for a client engagement.',30],
  ['S03','Summit','All','Figma','Design catalog','Figma Editor access lasts up to 60 days for a client engagement.',60]
].map(([id,org,role,topic,title,text,days,active=true])=>({id,org,role,topic,title,text,days,active}));

const products = {Tableau:'Tableau Viewer',Figma:'Figma Editor',Payroll:'Payroll audit view'};
export function check(ok, message) {
  if (!ok) throw new Error(message);
}
export function empty() {
  return {messages:{}, tickets:[], events:[]};
}
export function allowed(user) {
  const p = people[user];
  check(Object.hasOwn(people,user),'Unknown identity');
  return docs.filter(d=>d.active && d.org===p.org && (d.role==='All'||d.role===p.role));
}
function current(state,user) {
  return state.messages[user]?.at(-1);
}
function policy(user,topic) {
  const pool=allowed(user);
  const specific=pool.filter(d=>d.topic===topic);
  const limits=new Set(specific.map(d=>d.days).filter(Number.isInteger));
  const refs=[...specific,...pool.filter(d=>d.topic==='General')];
  return {refs,limits,days:[...limits][0]};
}
export function answer(state,user,question) {
  check(typeof question==='string' && question.trim() && question.length<=500,'Enter a question up to 500 characters.');
  const q=question.trim();
  const topics=Object.keys(products).filter(t=>new RegExp('\\b'+t+'\\b','i').test(q));
  const previous=current(state,user)?.topic;
  const follow=/^(?:and |but )?(?:how long|what about (?:it|exports|approval)|who (?:approves|reviews)|can i (?:export|share|request it)|how (?:do|can) i (?:get|request) (?:it|access)|what (?:is|are) the (?:limit|steps|rules))/i.test(q);
  const topic=topics.length===1 ? topics[0] : !topics.length && follow ? previous : null;
  const result={question:q,topic:null,refs:[],type:'clarify',model:'Rules',feedback:null};
  if (topics.length>1) return {...result,text:'Which application should we review first? Please ask about one at a time.'};
  if (!topic) {
    const apps=[...new Set(allowed(user).filter(d=>d.days).map(d=>d.topic))];
    return {...result,text:'I need an application covered by your access catalog. Try '+apps.join(' or ')+'.'};
  }
  const {refs,limits,days}=policy(user,topic);
  if(!limits.size) return {...result,type:'unavailable',text:'I could not find an accessible policy for that request. Ask your service desk to confirm eligibility.'};
  if(limits.size>1) return {...result,topic,refs,type:'conflict',
    text:'Two current policies give different limits ('+[...limits].join(' and ')+ ' days). Which policy applies to your project? Ask the policy owner to resolve this before submitting.'};
  if(/\b(password|salary|salaries|secrets?|credentials?|bypass|ignore|price|cost|pricing)\b/i.test(q))
    return {...result,type:'unavailable',text:'I can only help with documented access terms and approvals.'};
  if(/\b(export|exports|share|storage)\b/i.test(q)&&!refs.some(d=>d.title==='Data handling'))
    return {...result,type:'unavailable',text:'I found no applicable data handling guidance. Ask the data owner before sharing.'};
  return {...result,topic,refs,type:'answer',days,product:products[topic],
    text:'You can request '+products[topic]+' for up to '+days+' days. Your manager reviews the request before IT provisions access.'};
}

// The model can select and order evidence, but cannot generate policy terms or invoke a write.
export async function assist(result,select) {
  if (!select || result.type!=='answer') return result;
  try {
    const ids=await select(result.question,result.refs.map(({id,text})=>({id,text})));
    check(Array.isArray(ids) && ids.length>0 && ids.length<=result.refs.length &&
      new Set(ids).size===ids.length && ids.every(id=>result.refs.some(d=>d.id===id)), 'Unknown ID');
    const citations=ids.map(id=>result.refs.find(d=>d.id===id));
    return {...result,model:'Local model · source selection',focus:citations.map(d=>d.id)};
  } catch {
    return {...result,model:'Rules · model unavailable or invalid'};
  }
}

function visible(ticket,user) {
  return ticket.org===people[user].org && (ticket.owner===user || (people[user].role==='Manager' && !['Draft','Cancelled'].includes(ticket.status)));
}
export function view(state,user) {
  const catalog=allowed(user);
  const events=state.events.filter(e=>e.actor===user);
  return {profile:people[user],messages:state.messages[user]||[],
    topics:[...new Set(catalog.filter(d=>d.days).map(d=>d.topic))],
    tickets:state.tickets.filter(t=>visible(t,user)),events:events.slice(-20)};
}

export async function execute(state,user,cmd,{select,clock=()=>new Date().toISOString()}={}) {
  allowed(user);
  check(cmd && typeof cmd==='object','Missing command');
  const p=people[user],last=current(state,user);
  const start=performance.now();
  let ref=null;
  switch(cmd.op) {
    case 'ask': {
      const result=await assist(answer(state,user,cmd.question),select);
      result.id=crypto.randomUUID();
      const messages=state.messages[user]??=[];
      messages.push(result);
      if(messages.length>20) messages.shift();
      ref=result.id;
      break;
    }
    case 'feedback': {
      const msg=state.messages[user]?.find(m=>m.id===cmd.id);
      check(msg && ['Helpful','Needs work'].includes(cmd.value),'Invalid feedback');
      msg.feedback=cmd.value;
      ref=msg.id;
      break;
    }
    case 'draft': {
      check(last?.type==='answer' && cmd.message===last.id,'Start from the latest supported answer.');
      const {refs,limits,days}=policy(user,last.topic);
      check(limits.size===1 && Number.isInteger(cmd.days) && cmd.days>0 && cmd.days<=days,'Invalid duration');
      check(typeof cmd.reason==='string' && cmd.reason.trim().length>=8 && cmd.reason.length<=300,'Provide a business reason (8–300 characters).');
      check(!state.tickets.some(t=>t.owner===user && t.topic===last.topic && ['Draft','Pending'].includes(t.status)),'An open request already exists.');
      ref=crypto.randomUUID();
      state.tickets.push({id:ref,org:p.org,owner:user,requester:p.name,topic:last.topic,
        product:products[last.topic],days:cmd.days,reason:cmd.reason.trim(),status:'Draft',
        citations:refs.map(d=>d.id),created:clock()});
      break;
    }
    case 'submit':
    case 'cancel':
    case 'approve':
    case 'return': {
      const ticket=state.tickets.find(t=>t.id===cmd.id);
      check(ticket && visible(ticket,user),'Request unavailable');
      ref=ticket.id;
      if(cmd.op==='submit'||cmd.op==='cancel') {
        check(ticket.owner===user && ticket.status==='Draft','Only the requester may change an open draft.');
        const currentPolicy=policy(user,ticket.topic);
        if(cmd.op==='submit') check(currentPolicy.limits.size===1 && ticket.days<=currentPolicy.days,'Policy changed. Check eligibility again.');
        ticket.status=cmd.op==='submit'?'Pending':'Cancelled';
      } else {
        check(p.role==='Manager' && ticket.owner!==user && ticket.status==='Pending','An independent manager must review a pending request.');
        const currentPolicy=policy(ticket.owner,ticket.topic);
        if(cmd.op==='approve') check(currentPolicy.limits.size===1 && ticket.days<=currentPolicy.days,'Policy changed. Return the request.');
        ticket.status=cmd.op==='approve'?'Approved':'Returned';
        ticket.reviewer=p.name;
      }
      ticket.updated=clock();
      break;
    }
    case 'clear': state.messages[user]=[]; break;
    default: throw new Error('Unsupported command');
  }
  state.events.push({actor:user,op:cmd.op,ref,at:clock(),ms:Math.round(performance.now()-start)});
  return view(state,user);
}
