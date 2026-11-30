import {readFile, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const here = name => new URL(name,import.meta.url);
const target = process.argv[2] || new URL('index.html',import.meta.url);
const [source,styles,core,ui,statements,classify]=await Promise.all(['index.src.html','styles.css','core.js','ui.js','statements.js','classify.js'].map(n=>readFile(here(n),'utf8')));
const deps=process.env.WEALTH_NODE_MODULES || fileURLToPath(here('node_modules'));
const vendor=name=>readFile(`${deps}/${name}`);
const [zip,pdf,pdfWorker]=await Promise.all([
  vendor('jszip/dist/jszip.min.js'),
  vendor('pdfjs-dist/legacy/build/pdf.min.mjs'),
  vendor('pdfjs-dist/legacy/build/pdf.worker.min.mjs')
]);
const analysis='null';
const profile='null';
const runtime=`const loadStatementPdf = (() => {
  let pending;
  async function load(base64) {
    const data = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([data], {type:'text/javascript'}));
    try { return await import(url); } finally { URL.revokeObjectURL(url); }
  }
  return () => pending ||= (async () => {
    globalThis.pdfjsWorker = await load('${pdfWorker.toString('base64')}');
    return load('${pdf.toString('base64')}');
  })();
})();`;
const marker = name => '/'+'* APP_'+name+' *'+'/';
const html=source.replace(marker('CSS'),()=>styles).replace(marker('CORE'),()=>core)
  .replace(marker('CLASSIFY'),()=>classify)
  .replace(marker('ZIP'),()=>zip.toString('utf8').replace(/<\/script/gi,'<\\/script'))
  .replace(marker('PDF'),()=>runtime).replace(marker('STATEMENTS'),()=>statements)
  .replace(marker('ANALYSIS'),()=>analysis).replace(marker('PROFILE'),()=>profile).replace(marker('UI'),()=>ui);
await writeFile(target,html,'utf8');
