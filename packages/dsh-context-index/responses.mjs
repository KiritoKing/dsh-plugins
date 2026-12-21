// Opt in at composition time on one confirmed openai-responses route only.
// This pure helper never loads, logs or writes a profile.
export function configurePtcResponses(provider, modelId) {
  if (provider?.api !== 'openai-responses' || !Array.isArray(provider.models))
    throw new TypeError('expected an openai-responses provider with explicit models')
  if (typeof modelId !== 'string' || !modelId.trim() ||
      provider.models.filter(m=>m?.id===modelId).length !== 1)
    throw new Error('expected one explicit target model')
  const models=provider.models.map(m=>{
    if (m.id!==modelId) return m
    if (m.api!==undefined && m.api!==provider.api) throw new Error('different model API')
    for(const compat of [provider.compat,m.compat]) {
      if (compat!==undefined && (!compat || typeof compat!=='object' || Array.isArray(compat)))
        throw new TypeError('invalid compat profile')
      if (compat?.supportsStrictMode!==undefined && compat.supportsStrictMode!==true)
        throw new Error('explicit compatibility setting conflicts with this profile')
    }
    return {...m,compat:{...m.compat,supportsStrictMode:true}}
  })
  return {...provider,models}
}

// Inspect only the outgoing function declaration. No prompts, arguments or credentials.
export function checkPtcDeclaration(declarations) {
  const found=declarations?.filter(d=>d?.name==='run_code' && d.type==='function')
  if (found?.length!==1 || found[0].strict!==false)
    throw new Error('expected one run_code declaration with explicit strict=false')
  const {required,properties}=found[0].parameters??{}
  if (!Array.isArray(required) || required.length!==2 ||
      !['code','description'].every(k=>required.includes(k) && properties?.[k]?.type==='string'))
    throw new Error('unexpected run_code contract')
  return true
}
