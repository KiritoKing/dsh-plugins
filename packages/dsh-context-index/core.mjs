// The engine never calls a tool, reads files, or sends data to another service.
import { Buffer } from 'node:buffer'
const bytes = s => Buffer.byteLength(s)
const order = (a,b) => a < b ? -1 : a > b ? 1 : 0
export function policy(options = {}) {
  const p = { sdkBytes: 24000, pageChars: 6000, hits: 8, pin: [], ...options }
  for (const [k,min,max] of [['sdkBytes',256,1e7],['pageChars',256,65536],['hits',1,32]]) {
    if (!Number.isSafeInteger(p[k]) || p[k]<min || p[k]>max) throw new RangeError(k)
  }
  if (!Array.isArray(p.pin) || !p.pin.every(n => typeof n==='string' && n.length)) throw new TypeError('pin')
  if (Object.keys(p).some(k=>!['sdkBytes','pageChars','hits','pin'].includes(k))) throw new Error('unknown index setting')
  return Object.freeze({...p, pin:Object.freeze([...p.pin])})
}

// No heuristics over generated TS. Verify the entire official rendering before substituting.
export function project({schemas, original, render, finder, options, note}) {
  const before = bytes(original)
  const keep = reason => ({text:original, before, after:before, reason, deferred:0})
  if (before <= options.sdkBytes) return keep('fits')
  const names = new Set(schemas.map(s=>s.name))
  if (names.size !== schemas.length || !names.has(finder)) return keep('no-unique-finder')
  if (render(schemas)!==original) return keep('renderer-changed')
  const pins = new Set([finder,...options.pin])
  const fixed = schemas.filter(s=>pins.has(s.name))
  const deferred = schemas.filter(s=>!pins.has(s.name))
  if (!deferred.length) return keep('all-pinned')
  // Prefer compact declarations. No semantic assumptions about providers or names.
  const sorted = deferred.map(s=>[s,bytes(JSON.stringify(s))])
    .sort(([a,x],[b,y])=>x-y || order(a.name,b.name)).map(([s])=>s)
  const format = n => render([...fixed,...sorted.slice(0,n)])+'\n\n'+note
  let text = format(0), low=0, high=sorted.length-1
  if (bytes(text)>options.sdkBytes) return keep('mandatory-overflow')
  while (low<high) {
    const mid=Math.ceil((low+high)/2), trial=format(mid)
    if (bytes(trial)<=options.sdkBytes) { text=trial; low=mid } else high=mid-1
  }
  return {text,before,after:bytes(text),deferred:sorted.length-low,reason:'projected'}
}

function terms(s) {
  return s.replace(/([a-z])([A-Z])/g,'$1 $2').normalize('NFKC').toLowerCase()
    .replace(/(\p{Script=Han})/gu,' $1 ').match(/[\p{L}\p{N}]+/gu) ?? []
}
// BM25 over names and summaries. Empty queries enumerate all visible entries.
export function search(entries, query='') {
  const q = [...new Set(terms(query.slice(0,256)))]
  const docs = entries.map(e=>{
    const words=terms(e.id+' '+e.id+' '+e.description.slice(0,2048))
    const freq=new Map()
    for (const w of words) freq.set(w,(freq.get(w)??0)+1)
    return {e,freq,n:words.length}
  })
  const avg=docs.reduce((a,b)=>a+b.n,0)/docs.length || 1
  const weight=q.map(w=>{
    const count=docs.filter(d=>d.freq.has(w)).length
    return Math.log(1+(docs.length-count+0.5)/(count+0.5))
  })
  for (const d of docs) {
    d.score = q.reduce((sum,w,i)=>{
      const f=d.freq.get(w)??0
      return sum+weight[i]*2.2*f/(f+1.2*(0.25+0.75*d.n/avg))
    },0)
    if (query && d.e.id===query) d.score+=1e6
  }
  return docs.filter(d=>!query.trim() || d.score>0)
    .sort((a,b)=>b.score-a.score || order(a.e.id,b.e.id)).map(d=>d.e)
}

export function lookup(entries, {query='', id='', offset=0}, options) {
  if (!Number.isSafeInteger(offset) || offset<0) throw new RangeError('offset')
  const index=new Map(entries.map(e=>[e.id,e]))
  if (index.size!==entries.length) throw new Error('ambiguous catalog')
  if (id) {
    const entry=index.get(id)
    if (!entry) return JSON.stringify({error:'unavailable'})
    const content=entry.read()
    if (typeof content!=='string') throw new TypeError('expected text')
    const chars=Array.from(content)
    const end=Math.min(offset+options.pageChars,chars.length)
    return JSON.stringify({id, text:chars.slice(offset,end).join(''), next:end<chars.length?end:null})
  }
  const list=search(entries,query)
  const results=[]
  for (const item of list.slice(offset,offset+options.hits)) {
    const row={id:item.id,summary:Array.from(item.description).slice(0,120).join('')}
    if (JSON.stringify([...results,row]).length>options.pageChars) {
      if (results.length) break
      delete row.summary
    }
    results.push(row)
  }
  const end=offset+results.length
  return JSON.stringify({results,next:end<list.length ? end : null})
}
