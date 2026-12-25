// Each event is [milliseconds from chapter start, key or bench action, hold].
export const tour=[
  ['Choose a channel','The arrow keys step through stored channels. Watch the name and frequency on line A.',3700,[[900,'up'],[2450,'down']]],
  ['Switch to the B side','A/B selects the active line. In VFO mode, type 446.125 MHz and press Menu to tune.',4900,[[380,'ab'],...[...'446125'].map((k,i)=>[1250+320*i,k]),[3500,'menu']]],
  ['Adjust squelch','Return to A. Open Radio settings, select Squelch and raise it one level with the up arrow.',5650,[[350,'ab'],[950,'menu'],[1750,'menu'],[2460,'general'],[3150,'menu'],[4320,'up'],[5050,'menu']]],
  ['Receive a signal','A test station is calling. Follow the signal through squelch and the receive tone filter.',5750,[[100,'back'],[450,'back'],[810,'parent'],[1100,'receive'],[5500,'stop']]],
  ['Hold to talk','PTT switches to transmit. This demo uses recorded speech. Nothing goes over the air.',4100,[[600,'ptt'],[3570,'release']]],
  ['Check status','The top button shows radio status. Change it in Radio Settings → Display & buttons.',4350,[[450,'top'],[4100,'back']]]
];
export const duration=tour.reduce((n,step)=>n+step[2],0);
export const timeline=tour.flatMap((step,i)=>{
  const start=tour.slice(0,i).reduce((n,s)=>n+s[2],0);
  return [[start,'chapter',i],...step[3].map(([ms,...rest])=>[start+ms,...rest])];
});
