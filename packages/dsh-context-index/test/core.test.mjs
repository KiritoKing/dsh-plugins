import test from 'node:test'
import assert from 'node:assert/strict'
import {lookup,policy,project,search} from '../core.mjs'
const entries=['a/one','b/two','c/three'].map((id,i)=>({id,description:['部署流水线','搜索文件','openSession'][i],read:()=> '开🌱'.repeat(424)}))
test('multilingual, deterministic, no positive score means no matches',()=>{
  assert.equal(search(entries,'流水线')[0].id,'a/one')
  assert.equal(search(entries,'session')[0].id,'c/three')
  assert.deepEqual(search(entries,'xyz'),[])
  assert.deepEqual(search(entries.slice().reverse()),entries)
})
test('paging, opaque ids and complete recovery',()=>{
  const opts=policy({pageChars:256,hits:1})
  const page=o=>JSON.parse(lookup(entries,o,opts))
  assert.equal(page({offset:1}).results[0].id,'b/two')
  let offset=0, all=''
  do {const item=page({id:'a/one',offset});all+=item.text;offset=item.next} while(offset!=null)
  assert.equal(all,entries[0].read())
  assert.equal(page({id:'../../etc'}).error,'unavailable')
  assert.throws(()=>page({offset:-1}))
  assert.throws(()=>lookup([...entries,entries[1]],{},opts))
})
test('bad config fails explicitly',()=>{
  for (const item of [{sdkBytes:0},{pin:[1]},{hits:33},{x:true}]) assert.throws(()=>policy(item))
})
const render=ss=>ss.map(x=>x.name+' '+x.description).sort().join('\n')
const schemas=Array.from({length:100},(_,i)=>({name:'r'+i,description:'示例'.repeat(i%10+2)}))
const p={schemas,original:render(schemas),render,finder:'r0',options:policy({sdkBytes:600,pin:['r99']}),note:'lookup'}
test('byte ceiling, pinning and invariant to registration order',()=>{
  const result=project(p)
  assert.ok(result.after<=600 && result.after===Buffer.byteLength(result.text))
  assert.ok(result.text.includes('r99 ') && result.text.includes('r0 '))
  assert.equal(project({...p,schemas:schemas.slice().reverse()}).text,result.text)
})
test('unknown renderer, missing finder or impossible budget preserve original',()=>{
  for (const patch of [{finder:'?'},{render:()=>''},{options:policy({sdkBytes:256,pin:schemas.slice(0,50).map(s=>s.name)})}])
    assert.equal(project({...p,...patch}).text,p.original)
})

import {configurePtcResponses,checkPtcDeclaration} from '../responses.mjs'
test('only the selected Responses model opts in, without mutating the route',()=>{
  const route={api:'openai-responses',models:[{id:'unrelated'},{id:'test',compat:{supportsMaxOutputTokens:true}}]}
  const snapshot=structuredClone(route)
  const fresh=configurePtcResponses(route,'test')
  assert.deepEqual(route,snapshot)
  assert.equal(fresh.models[0],route.models[0])
  assert.deepEqual(fresh.models[1].compat,{supportsMaxOutputTokens:true,supportsStrictMode:true})
  assert.deepEqual(configurePtcResponses(fresh,'test'),fresh)
  for(const patch of [{api:'openai-completions'},{models:[]},{models:[{id:'test'},{id:'test'}]},
    {compat:{supportsStrictMode:false}},{models:[{id:'test',compat:{supportsStrictMode:false}}]}])
    assert.throws(()=>configurePtcResponses({...route,...patch},'test'))
})
test('verify on-wire optionality, not just profile syntax',()=>{
  const s={type:'string'}
  const tool={name:'run_code',type:'function',strict:false,parameters:{
    properties:{code:s,description:s,justification:s},required:['description','code']}}
  assert.equal(checkPtcDeclaration([tool]),true)
  for(const cases of [[],[tool,tool],[{...tool,strict:true}],[{...tool,strict:undefined}],
    [{...tool,parameters:{...tool.parameters,required:['description','code','justification']}}]])
    assert.throws(()=>checkPtcDeclaration(cases))
})
