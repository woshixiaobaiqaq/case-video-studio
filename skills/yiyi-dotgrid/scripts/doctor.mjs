import {doctor,isMain,parseArgs,allowArgs} from './runtime-tools.mjs';
export {doctor};
if(isMain(import.meta.url)) {
  try{const args=parseArgs();allowArgs(args,[]);if(args.help)console.log('node scripts/doctor.mjs');else{const report=await doctor();console.log(JSON.stringify(report,null,2));if(!report.ok)process.exitCode=1;}}
  catch(error){console.error(error.message);process.exitCode=1;}
}
