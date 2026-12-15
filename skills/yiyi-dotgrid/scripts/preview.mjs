import fs from 'node:fs';
import {verifyBuild,inside,serve,isMain,parseArgs,allowArgs} from './runtime-tools.mjs';
export async function previewProject({project,port=0}) {
  const built=verifyBuild(project);
  if(!fs.existsSync(inside(built.root,'preview.html'))||!built.receipt.file_hashes['preview.html'])throw Error('Locked preview.html is missing; rebuild with the current builder');
  const server=await serve(built.root,{port:Number(port)});
  return {...server,url:server.url+'/preview.html',project:built.root,ui_opened:false,installed_draft_written:false};
}
if(isMain(import.meta.url)) {
  try {
    const args=parseArgs();allowArgs(args,['project','port']);
    if(args.help)console.log('node scripts/preview.mjs --project PROJECT [--port 8080]');
    else {
      const server=await previewProject(args);console.log(JSON.stringify({url:server.url,project:server.project,ui_opened:false,stop:'Ctrl-C'},null,2));
      let closing=false;const close=async()=>{if(closing)return;closing=true;await server.close();process.exitCode=0;};
      process.once('SIGINT',close);process.once('SIGTERM',close);
    }
  }catch(error){console.error(error.message);process.exitCode=1;}
}
