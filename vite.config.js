import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'

export default {
  root: 'client',
  build: { outDir: '../dist/public', emptyOutDir: true,
    rollupOptions:{input:{main:resolve('client/index.html'),confeitaria:resolve('client/confeitaria/index.html')}} },
  plugins:[{
    name:'confeitaria-offline',apply:'build',enforce:'post',
    generateBundle(_,bundle){
      const files=new Set(['confeitaria/index.html'])
      function visit(file){
        if(files.has(file))return
        files.add(file)
        const chunk=bundle[file]
        if(chunk?.type!=='chunk')return
        for(const dep of [...chunk.imports,...chunk.viteMetadata.importedCss,...chunk.viteMetadata.importedAssets])visit(dep)
      }
      for(const item of Object.values(bundle))if(item.type==='chunk'&&item.isEntry&&item.name==='confeitaria')visit(item.fileName)
      if(files.size<3)throw Error('Pacote offline incompleto')
      const worker=readFileSync('client/confeitaria/worker.js','utf8')
      const urls=JSON.stringify([...files].map(f=>'/'+f))
      const version=createHash('sha256').update(worker+urls).update(bundle['confeitaria/index.html'].source).digest('hex').slice(0,16)
      this.emitFile({type:'asset',fileName:'confeitaria/sw.js',source:
        'const urls='+urls+', version="confeitaria-'+version+'"\n'+worker})
    }
  }]
}
