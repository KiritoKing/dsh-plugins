// Run against an existing DSH node_modules tree without writing into it.
import {copyFileSync,mkdtempSync,mkdirSync,realpathSync,rmSync,symlinkSync,readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
const inputs=process.argv.slice(2)
if (!inputs.length) throw new Error('Usage: node verify.mjs <DSH node_modules> [...]')
function run(file) {
  const result=spawnSync(process.execPath,['--test','--test-reporter=spec',file],{stdio:'inherit'})
  if (result.status!==0) process.exitCode=1
}
run(fileURLToPath(new URL('./test/core.test.mjs',import.meta.url)))
for (const input of inputs) {
  const folder=mkdtempSync(join(tmpdir(),'context-index-'))
  try {
    const modules=realpathSync(input)
    const packages=['dsh-tools','dsh-system-prompt','dsh-tool-registry-ptc','dsh-scope','cordis']
    const versions=packages.map(p=>JSON.parse(readFileSync(join(modules,'@deepseek-ai',p,'package.json'),'utf8')).version)
    console.log('test packages',Object.fromEntries(packages.map((p,i)=>[p,versions[i]])))
    if (new Set(versions.slice(0,4)).size!==1) throw new Error('Inconsistent DSH package set')
    symlinkSync(modules,join(folder,'node_modules'),'dir')
    mkdirSync(join(folder,'test'))
    for (const file of ['core.mjs','index.mjs','verify-delivery.mjs','test/host.test.mjs'])
      copyFileSync(new URL(file,import.meta.url),join(folder,file))
    run(join(folder,'test/host.test.mjs'))
  } catch (error) {
    console.error(error.message)
    process.exitCode=1
  } finally {
    // Remove only this invocation's private temp directory and link, never its target.
    rmSync(folder,{recursive:true,force:true})
  }
}
