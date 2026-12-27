import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {notices} from './notices.js'

export default {
  root: 'client',
  build: { outDir: '../dist/public', emptyOutDir: true,
    rollupOptions:{input:{main:resolve('client/index.html'),confeitaria:resolve('client/confeitaria/index.html'),
      creditos:resolve('client/confeitaria/creditos.html')}} },
  plugins:[{
    name:'creditos-dev',apply:'serve',
    transformIndexHtml(html){
      return html.replace('<!-- notices -->',()=>notices(['react','react-dom','qrcode.react','socket.io-client']))
    }
  },{
    name:'confeitaria-offline',apply:'build',enforce:'post',
    generateBundle(_,bundle){
      const credits=bundle['confeitaria/creditos.html']
      const packages=new Set()
      for(const chunk of Object.values(bundle))if(chunk.type==='chunk'){
        for(const id of Object.keys(chunk.modules)){
          const path=id.replaceAll('\\','/')
          if(!path.includes('/node_modules/'))continue
          const name=path.split('/node_modules/').at(-1)
          packages.add(name.split('/').slice(0,name.startsWith('@')?2:1).join('/'))
        }
      }
      credits.source=credits.source.replace('<!-- notices -->',()=>notices([...packages].sort()))
      const files=new Set(['confeitaria/index.html','confeitaria/creditos.html'])
      function visit(file){
        if(files.has(file))return
        files.add(file)
        const chunk=bundle[file]
        if(chunk?.type!=='chunk')return
        for(const dep of [...chunk.imports,...chunk.viteMetadata.importedCss,...chunk.viteMetadata.importedAssets])visit(dep)
      }
      for(const item of Object.values(bundle))if(item.type==='chunk'&&item.isEntry&&item.name==='confeitaria')visit(item.fileName)
      if(files.size<4)throw Error('Pacote offline incompleto')
      const worker=readFileSync('client/confeitaria/worker.js','utf8')
      const urls=JSON.stringify([...files].map(f=>'/'+f))
      const version=createHash('sha256').update(worker+urls).update(credits.source).update(bundle['confeitaria/index.html'].source).digest('hex').slice(0,16)
      this.emitFile({type:'asset',fileName:'confeitaria/sw.js',source:
        'const urls='+urls+', version="confeitaria-'+version+'"\n'+worker})
    }
  }]
}
