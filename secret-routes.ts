import * as T from "three";
import { borePose, boreTicks, clamp, flightTicks, pose, secretEntries, secrets, type Driver } from "./game.ts";
import { coasts } from "./coast.ts";

// Build the tunnel skin, illuminated ribs and take-off chevrons in one batch.
export function secretRoutes(track: number) {
  const {rim, light, sea} = coasts[track];
  const positions: number[] = [], colors: number[] = [];
  type XYZ = {x:number; y:number; z:number};
  function quad(a:XYZ,b:XYZ,c:XYZ,d:XYZ,hex:string) {
    const color=new T.Color(hex);
    for (const p of [a,b,c,a,c,d]) {
      positions.push(p.x,p.y,p.z);
      colors.push(color.r,color.g,color.b);
    }
  }
  const facets = [12,8,6,16,10,8][track];
  function wall(v:number, j:number, inset=0) {
    const a=2*Math.PI*j/facets;
    const p=borePose(v,track,Math.sin(a)*(4.1-inset));
    p.y += 3.25 - Math.cos(a)*(3.45-inset);
    return p;
  }
  for(let i=0;i<32;i++) {
    const v=i/32, end=(i+1)/32;
    for(let j=0;j<facets;j++) {
      // Start the full tube beyond the shoulder so passing karts stay clear.
      if (i<14 && j!==0 && j!==facets-1) continue;
      const barrel=i>=26;
      const band=i%4===2 || i===31;
      const color=band ? (barrel?light:rim) : barrel ? "#16132c" : j%2 ? sea : "#211933";
      quad(wall(v,j),wall(v,j+1),wall(end,j+1),wall(end,j),color);
      if(i===14 || i===26 || i===31) {
        const lip=i===31 ? end : v;
        quad(wall(lip,j),wall(lip,j+1),wall(lip,j+1,-.28),wall(lip,j,-.28),'#a3a29d');
        quad(wall(v,j,-.28),wall(v,j+1,-.28),wall(end,j+1,-.28),wall(end,j,-.28),'#505762');
      }
      if (i>=14 && (j===1 || j===facets-2))
        quad(wall(v,j,.07),wall(v,j+.16,.07),wall(end,j+.16,.07),wall(end,j,.07),light);
    }
  }
  // Saddles meet the lower tube and continue below the waterline.
  for(const v of [.5,.69,.91]) {
    const corners=[[-.48,-.008],[.48,-.008],[.48,.008],[-.48,.008]].map(([x,d])=>{
      const top=borePose(v+d,track,x);
      return [top,{...top,y:-4}];
    });
    for(let i=0;i<4;i++) {
      const [a,b]=corners[i], [c,d]=corners[(i+1)%4];
      quad(a,b,d,c,i%2?'#625f5c':'#857e73');
    }
  }
  // Distinct silhouettes on the launch tube: pier hoops, exhaust fins,
  // crystal teeth, signal panels, pressure vanes and polar starbursts.
  const fins = [6, 9, 6, 4, 12, 8][track];
  for(let i=0;i<fins;i++) {
    const a=facets*i/fins;
    const width=facets/fins*.35;
    const reach=[1,2.4,3.8,2,1.8,3.2][track];
    const tip=track===2 || track===5 ? .03 : width*.65;
    const twist=track===4 ? .42 : 0;
    const color=i%2 ? light : rim;
    for (const v of [.85,.98]) {
      quad(wall(v,a-width),wall(v,a+width),wall(v,a+twist+tip,-reach),wall(v,a+twist-tip,-reach),color);
    }
    quad(wall(.85,a+twist-tip,-reach),wall(.85,a+twist+tip,-reach),wall(.98,a+twist+tip,-reach),wall(.98,a+twist-tip,-reach),sea);
  }
  for (const [index,entry] of secretEntries(track).entries()) {
    for(let i=0;i<4;i++) {
      const s=entry.s-12+i*3;
      for (const sign of [-1,1]) {
        const corner=(x:number,z:number)=>{
          const p=pose(s+z,entry.x+sign*x,track);
          p.y+=.13;
          return p;
        };
        quad(corner(0,1.3),corner(2,0),corner(2,.72),corner(0,2.02),i%2?light:rim);
      }
    }
    if(index) {
      for(const sign of [-1,1]) {
        const edge=(x:number,z:number)=>{
          const p=pose(entry.s+z,entry.x+sign*x,track);
          p.y+=.1+z*.35;
          return p;
        };
        quad(edge(0,0),edge(2.2,0),edge(2.2,4),edge(0,4),sea);
        quad(edge(2.2,0),edge(2.5,0),edge(2.5,4),edge(2.2,4),rim);
        const foot=edge(2.5,4);
        foot.y-=1.4;
        quad(edge(2.5,0),edge(2.5,4),foot,{...edge(2.5,0),y:edge(2.5,0).y-.1},'#494957');
      }
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  return new T.Mesh(geometry,new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true}));
}

// Network progress stays in lap coordinates. The physical arc cuts straight
// across the bend and meets the chosen lane at exactly the same simulation tick.
export function routePose(f: NonNullable<Driver["flight"]>, tick:number, track:number) {
  if (f.kind === "bore") return borePose((tick-f.t)/boreTicks,track);
  const start=f.kind === "shot" ? borePose(1,track) : pose(f.s,f.x,track);
  const end=pose(f.s+f.distance,f.exit,track);
  const u=clamp((tick-f.t)/flightTicks,0,1);
  const height=secrets[track].height*(f.kind === "shot" ? 1 : .55);
  return {
    x:start.x+(end.x-start.x)*u,
    z:start.z+(end.z-start.z)*u,
    y:start.y+(end.y-start.y)*u+4*height*u*(1-u),
    a:Math.atan2(end.x-start.x,end.z-start.z),
  };
}
