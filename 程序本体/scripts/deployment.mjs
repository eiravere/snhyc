import {readFileSync} from 'node:fs';
import {join} from 'node:path';
export function deploymentOrigin(){
 let config;try{config=JSON.parse(readFileSync(process.env.SHINIAN_CONFIG_DIR?join(process.env.SHINIAN_CONFIG_DIR,'deployment.json'):new URL('../.local/deployment.json',import.meta.url),'utf8'));}catch(e){if(e.code==='ENOENT')return '';throw e;}
 const origin=config.publicOrigin;if(typeof origin!=='string'||new URL(origin).origin!==origin||!origin.startsWith('https://'))throw new Error('正式域名配置无效');return origin;
}
