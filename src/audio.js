// Procedural ambience: traffic hum, wind that grows with height, birds by day.
export function makeAudio(){
 let ctx,master,hum,wind,chirpAt=0,on=false;
 function noise(type,freq){
  const len=ctx.sampleRate*3,buf=ctx.createBuffer(1,len,ctx.sampleRate),d=buf.getChannelData(0);
  let last=0;for(let i=0;i<len;i++){last=(last+.02*(Math.random()*2-1))/1.02;d[i]=last*3.5;}
  const src=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain();
  src.buffer=buf;src.loop=true;f.type=type;f.frequency.value=freq;g.gain.value=0;
  src.connect(f).connect(g).connect(master);src.start();return g;
 }
 return {
  toggle(){
   if(!ctx){ctx=new (window.AudioContext||window.webkitAudioContext)();master=ctx.createGain();master.connect(ctx.destination);hum=noise('lowpass',260);wind=noise('bandpass',700);}
   on=!on;ctx.resume();master.gain.value=on?.6:0;return on;
  },
  update(t,altitude,night){
   if(!on)return;const high=Math.min(altitude/400,1);
   hum.gain.setTargetAtTime((1-high*.8)*(1-night*.55),ctx.currentTime,.3);
   wind.gain.setTargetAtTime(.12+high*.7,ctx.currentTime,.3);
   if(night<.4&&high<.5&&t>chirpAt){chirpAt=t+1+Math.random()*4;
    const o=ctx.createOscillator(),g=ctx.createGain(),n=ctx.currentTime,f=2500+Math.random()*1500;
    o.frequency.setValueAtTime(f,n);o.frequency.exponentialRampToValueAtTime(f*1.4,n+.09);
    g.gain.setValueAtTime(.05,n);g.gain.exponentialRampToValueAtTime(.001,n+.14);
    o.connect(g).connect(master);o.start(n);o.stop(n+.15);}
  }
 };
}
