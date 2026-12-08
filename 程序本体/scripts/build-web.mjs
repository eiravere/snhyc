import {build} from 'esbuild';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=dirname(dirname(fileURLToPath(import.meta.url)));
await build({absWorkingDir:root,entryPoints:['web/app.js','web/admin.js','web/anchor.js'],outdir:join(root,'web','built'),bundle:true,format:'iife',platform:'browser',target:'es2017',charset:'utf8',legalComments:'none',logLevel:'info'});
