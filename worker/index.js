import {runScheduled} from '../server/sync.js';
export default {
 async scheduled(event,env,ctx){ctx.waitUntil(runScheduled(env.DB));},
 fetch(){return new Response('Not found',{status:404});}
};
