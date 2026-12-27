import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {notices} from './notices.js'

export default {
  root: 'client',
  build: { outDir: '../dist/public', emptyOutDir: true,
    rollupOptions:{input:{main:resolve('client/index.html'),creditos:resolve('client/creditos.html')}} },
  plugins:[{
    name:'creditos-dev',apply:'serve',
    configureServer(server){
      server.middlewares.use('/confeitaria',(_,res)=>{res.statusCode=404;res.end()})
    },
    transformIndexHtml(html){
      return html.replace('<!-- notices -->',()=>notices(['react','react-dom','qrcode.react','socket.io-client']))
    }
  },{
    name:'creditos',apply:'build',enforce:'post',
    generateBundle(_,bundle){
      const credits=bundle['creditos.html']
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
      this.emitFile({type:'asset',fileName:'confeitaria/sw.js',source:readFileSync('client/confeitaria/retire.js','utf8')})
    }
  }]
}
