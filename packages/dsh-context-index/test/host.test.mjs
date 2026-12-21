// Real Cordis, Prompt, Tools, scope and PTC registry. Stand-ins for model step,
// persistence, working directory and program runtime. Never execute generated code.
import test from 'node:test'
import assert from 'node:assert/strict'
import {Context} from '@deepseek-ai/cordis'
import Prompt from '@deepseek-ai/dsh-system-prompt'
import Tools,{defineTool,RUN_CODE_NAME} from '@deepseek-ai/dsh-tools'
import {createScope} from '@deepseek-ai/dsh-scope'
import {createPlugin,FINDER} from '../index.mjs'
const fixture=(name,text='irrelevant '.repeat(100))=>defineTool({
  name,description:text,parameters:{field:{type:'string'}},
  output:{schema:{type:'string'},render:(_,text)=>[{type:'text',text}]},
  async execute(){return 'fixture response'}
})
async function setup(t,count=50,defaultMode) {
  const c=new Context(), reports=[], log=[]
  t.after(async()=>{await c.fiber.dispose()})
  let invoke
  c.provide('sessionProjections',{register:async()=>({})})
  c.provide('workingDirectory',{ensure:async()=>process.cwd()})
  c.provide('ptcRuntime',{language:'typescript',programFormat:'function-body',
    resolve:r=>({...r,timeoutMs:null}), release:async()=>{},
    async run(spec){await invoke(spec.bindings[0].functions); return {output:[]}}})
  await c.plugin(Prompt,{})
  await c.plugin(Tools,{})
  const plug=createPlugin({report:s=>reports.push(s),providers:[
    a=>a.id==='a'?[{id:'ref/intent',description:'workflow',read:()=>'local reference'},
      {id:'manual/demo',description:'optional reference',advisory:{name:'fixture-reference',text:'User-facing reference. '.repeat(120)}}]:[]
  ]})
  if (defaultMode) await c.plugin(await import('../index.mjs'),{index:{enabled:defaultMode==='on',sdkBytes:6500}})
  else await c.plugin(plug,{index:{sdkBytes:6500,pin:['hot']}})
  const add=(n,d)=>c.tools.register(fixture(n,d))
  add('hot','pinned')
  for(let i=0;i<count;i++) add('temporary_'+i)
  c.systemPrompt.section({name:'fixture-rule',text:'保留约束',order:1})
  function agent(id) {
    const a={id,session:{id,append:(type,data)=>log.push({type,name:data.name})}}
    a.ctx=createScope(c,a).ctx
    return a
  }
  async function prepare(a) {
    const declarations=c.tools.getAll(a)
    const step={agent:a,declarations,declares:d=>declarations.includes(d)}
    const assembly=await c.systemPrompt.assemble({scope:a,toolStep:step})
    return {step,assembly,text:assembly.sections.map(s=>s.text).join('\n')}
  }
  async function call({step},args,binding=FINDER) {
    let result
    invoke=async f=>{result=await f[binding](args)}
    const batch=await c.tools.execute({agent:step.agent,toolStep:step,signal:new AbortController().signal,
      calls:[{id:'call',name:RUN_CODE_NAME,type:'tool-call',arguments:JSON.stringify({code:'fixture',description:'test'})}]})
    const r=batch.results[0].result
    assert.ok(!r.isError,JSON.stringify(r.content))
    return binding===FINDER?JSON.parse(result):result
  }
  return {c,add,agent,prepare,call,log,reports}
}

test('budget, rule retention, fixed prefix, deferred calls and native dispatch events',async t=>{
  const {agent,prepare,call,reports,log}=await setup(t)
  const a=agent('a'), view=await prepare(a)
  assert.equal(view.assembly.tools.length,1)
  assert.equal(view.assembly.tools[0].name,RUN_CODE_NAME)
  assert.match(view.text,/保留约束/)
  assert.match(view.text,/context_index/)
  assert.match(view.text,/hot:/)
  assert.doesNotMatch(view.text,/temporary_49:/)
  const doc=await call(view,{id:'tool/temporary_49'})
  assert.equal(JSON.parse(doc.text).parameters.properties.field.type,'string')
  assert.equal(await call(view,{},'temporary_49'),'fixture response')
  assert.ok(log.some(e=>e.type==='tool/ptc-dispatch' && e.name===FINDER))
  assert.equal((await prepare(a)).text,view.text)
  assert.equal(reports[0].reason,'projected')
  assert.ok(reports[0].after<=6500)
  console.log('SDK',reports[0])
})
test('scoped denial and per-agent resource isolation',async t=>{
  const {agent,prepare,call}=await setup(t)
  const a=agent('a'), b=agent('b')
  await b.ctx.plugin({inject:['tools'],apply(ctx){ctx.tools.restrict({deny:['hot']})}})
  const first=await prepare(a),second=await prepare(b)
  assert.equal((await call(first,{id:'ref/intent'})).text,'local reference')
  for(const id of ['tool/hot','ref/intent']) assert.equal((await call(second,{id})).error,'unavailable')
  assert.doesNotMatch(second.text,/hot:/)
  assert.equal((await call(first,{query:'hot'})).results[0].id,'tool/hot')
})
test('late, withdrawn and replaced bindings cannot leak from cached lookup',async t=>{
  const {agent,prepare,call,add}=await setup(t)
  const a=agent('a'), remove=add('dynamic','old'), view=await prepare(a)
  remove()
  add('dynamic','new')
  add('late','new')
  for (const id of ['tool/dynamic','tool/late']) assert.equal((await call(view,{id})).error,'unavailable')
  const doc=await call(await prepare(a),{id:'tool/dynamic'})
  assert.equal(JSON.parse(doc.text).description,'new')
})
test('no finder or foreign renderer preserves the full SDK',async t=>{
  const {c,agent,prepare}=await setup(t)
  const a=agent('a')
  await a.ctx.plugin({inject:['tools'],apply(ctx){ctx.tools.restrict({deny:[FINDER]})}})
  assert.match((await prepare(a)).text,/temporary_49:/)
  c.on('system-prompt/assemble',async (_s,_c,next)=>{
    const view=await next()
    return {...view,sections:view.sections.map(s=>({...s,text:s.text+' added'}))}
  })
  assert.match((await prepare(agent('b'))).text,/temporary_49:/)
})
test('small catalog stays whole',async t=>{
  const {prepare,agent,reports}=await setup(t,1)
  assert.match((await prepare(agent('a'))).text,/temporary_0:/)
  assert.equal(reports[0].reason,'fits')
})

test('1000 unpinned definitions stay under the SDK budget and are discoverable',async t=>{
  const {prepare,agent,reports,call}=await setup(t,1000)
  const view=await prepare(agent('a'))
  assert.ok(reports[0].after<=6500 && reports[0].deferred>900)
  assert.equal(JSON.parse((await call(view,{id:'tool/temporary_999'})).text).name,'temporary_999')
  console.log('large SDK',reports[0])
})
test('only exact, explicitly optional text is projected, with full recovery',async t=>{
  const {c,agent,prepare,call}=await setup(t)
  const a=agent('a'), b=agent('b')
  const text='User-facing reference. '.repeat(120)
  c.systemPrompt.section({name:'fixture-reference',text,order:3,interpolate:false})
  const v=await prepare(a)
  assert.ok(!v.text.includes(text) && v.text.includes('manual/demo'))
  assert.ok((await prepare(b)).text.includes(text))
  assert.equal((await call(v,{id:'manual/demo'})).text,text)
  c.systemPrompt.section({name:'fixture-reference',text:text+'UPDATE',order:3,interpolate:false})
  assert.ok((await prepare(a)).text.includes(text+'UPDATE'))
})
test('metadata discovery cannot bypass a live host execution guard',async t=>{
  const {prepare,c,agent,call}=await setup(t)
  const view=await prepare(agent('a'))
  const target='temporary_49'
  assert.equal(JSON.parse((await call(view,{id:'tool/'+target})).text).name,target)
  c.tools.guard(exec=>exec.name===target?'fixture-denied':undefined)
  await assert.rejects(call(view,{},target),/fixture-denied/)
})
test('plain plugin entry and explicit native rollback',async t=>{
  for (const mode of ['on','off']) {
    const {agent,prepare}=await setup(t,50,mode)
    const view=await prepare(agent('a'))
    assert.equal(view.text.includes(FINDER),mode==='on')
    assert.equal(view.text.includes('temporary_49:'),mode==='off')
  }
})

test('action guidance stays in projected SDK and preserves delegated parameters',async t=>{
  const {agent,c,prepare,reports}=await setup(t)
  const a=agent('a')
  const before=JSON.stringify(c.tools.getAll(a)[0].parameters)
  const view=await prepare(a)
  assert.equal(reports[0].reason,'projected')
  assert.match(view.text,/one short action phrase/)
  assert.equal(view.text.split('close the string immediately').length,2)
  assert.equal(JSON.stringify(c.tools.getAll(a)[0].parameters),before)
  assert.equal(JSON.stringify(view.assembly.tools[0].parameters),before)
  const small=await setup(t,1)
  assert.doesNotMatch((await small.prepare(small.agent('b'))).text,/one short action phrase/)
  const off=await setup(t,50,'off')
  assert.doesNotMatch((await off.prepare(off.agent('c'))).text,/one short action phrase/)
})
test('permission hint requires both live fields and never fabricates access',async()=>{
  const {programHint}=await import('../index.mjs')
  const string={type:'string'}
  const hint=properties=>programHint({name:'run_code',parameters:{properties}})
  const fields={code:string,description:string}
  for(const f of [{},fields,{...fields,justification:string},{...fields,sandbox_permissions:string}])
    assert.doesNotMatch(hint(f),/sandbox_permissions|justification/)
  const both=hint({...fields,sandbox_permissions:string,justification:string})
  assert.match(both,/omit sandbox_permissions and justification together/)
  assert.match(both,/Never send an empty justification/)
  assert.match(both,/after a denial, subject to approval/)
  assert.doesNotMatch(both,/danger-full-access|workspace-write/)
})

test('file verification is an independent opt-in with Cordis disposal',async t=>{
  for(const mode of ['on','off']){
    const {c,agent,prepare}=await setup(t,50,mode)
    const a=agent('a')
    const original=(await prepare(a)).text
    assert.doesNotMatch(original,/read back the saved deliverables/)
    const plugin=await import('../verify-delivery.mjs')
    const fiber=await c.plugin(plugin,{})
    const text=(await prepare(a)).text
    assert.equal(text.split('read back the saved deliverables').length,2)
    assert.ok(text.includes('保留约束'))
    assert.equal(text.includes(FINDER),mode==='on')
    await fiber.dispose()
    assert.equal((await prepare(a)).text,original)
  }
})
