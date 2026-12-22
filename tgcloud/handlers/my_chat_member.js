import {forward} from '../lib/relay.js';
export default async function (event,ctx) {
  if(event?.chat?.type==='private')await forward(ctx.update);
}
