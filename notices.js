import {readFileSync,readdirSync} from 'node:fs'
const read=file=>readFileSync(file,'utf8').trim()
const escape=text=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const section=(name,text)=>'<details><summary>'+escape(name)+'</summary><pre>'+escape(text)+'</pre></details>'

// Pull the copyright and permission notices from the installed versions.
export function notices(packages){
  const mit=read('LICENSE')
  const parts=[section('Algum Jogo · MIT',mit)]
  for(const name of packages){
    const dir='node_modules/'+name+'/'
    const file=readdirSync(dir).find(f=>/^licen[cs]e(\.md|\.txt)?$/i.test(f))
    if(!file)throw Error('Verifique a licença de '+name)
    const {version,license}=JSON.parse(read(dir+'package.json'))
    parts.push(section(name+' '+version+' · '+license,read(dir+file)))
  }
  if(packages.includes('qrcode.react')){
    parts.push(section('QR Code Generator · MIT',mit.replace(/^Copyright.*$/m,'Copyright (c) Project Nayuki.')))
  }
  parts.push(section('Vite · MIT',read('node_modules/vite/LICENSE.md').split('# Licenses of bundled dependencies')[0]))
  return parts.join('\n')
}
