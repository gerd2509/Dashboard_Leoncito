function rgb2hsl(r,g,b){r/=255;g/=255;b/=255;const M=Math.max(r,g,b),m=Math.min(r,g,b),l=(M+m)/2,d=M-m;if(!d)return[0,0,l];const s=l>.5?d/(2-M-m):d/(M+m);let h=M===r?((g-b)/d+6)%6:M===g?(b-r)/d+2:(r-g)/d+4;return[h*60,s,l]}
function hsl2rgb(h,s,l){h=((h%360)+360)%360;const c=(1-Math.abs(2*l-1))*s,x=c*(1-Math.abs(h/60%2-1)),m=l-c/2;const[a,b,e]=h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x];return[(a+m)*255,(b+m)*255,(e+m)*255]}
const ss=(a,b,v)=>{v=Math.max(0,Math.min(1,(v-a)/(b-a)));return v*v*(3-2*v)};
function recolor(p,w,h,modo){
  for(let i=0;i<p.length;i+=4){ if(!p[i+3])continue;
    let [H,S,L]=rgb2hsl(p[i],p[i+1],p[i+2]); const y=(i/4/w|0)/h;
    if(modo==='bronce'){ if(y>.27)continue; // solo la corona
      const C=(Math.max(p[i],p[i+1],p[i+2])-Math.min(p[i],p[i+1],p[i+2]))/255;
      const tono=ss(12,22,H)*(1-ss(66,85,H)), alto=1-ss(.150,.172,y), metal=ss(.10,.20,C)*(1-ss(.215,.25,y)*ss(.45,.6,L));
      const k=Math.max(tono*metal, alto*Math.max(tono,1-ss(.05,.10,C))); if(k<=0)continue;
      const [r,g,b]=hsl2rgb(22,.30+.34*Math.min(1,C*2.2),Math.pow(L,1.15)*.80);
      p[i]+=(r-p[i])*k;p[i+1]+=(g-p[i+1])*k;p[i+2]+=(b-p[i+2])*k;
    } else { // nitro: rojo -> violeta
      const d=H>180?H-360:H, k=ss(-40,-24,d)*(1-ss(16,27,d))*ss(.28,.5,S); if(k<=0)continue;
      const [r,g,b]=hsl2rgb(272+d*.5,Math.min(.85,S*.95),Math.min(.9,L*1.04));
      p[i]+=(r-p[i])*k;p[i+1]+=(g-p[i+1])*k;p[i+2]+=(b-p[i+2])*k;
    }}}
