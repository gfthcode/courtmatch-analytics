import {it,expect} from 'vitest';
import {teamLabelPositions} from './team-plot';

for(const [width,height,w,h] of [[270,520,37,31],[336,520,38,31],[1250,590,46,38]]){
  it('keeps crowded team labels visible and apart at '+width+'px',()=>{
    const positions=Array.from({length:30},(_,i)=>({x:width*.53+(i%5),y:height*.42+Math.floor(i/5)}));
    const initial=structuredClone(positions);
    const labels=teamLabelPositions(positions,width,height,w,h);
    expect(labels).toHaveLength(30);
    expect(positions).toEqual(initial);
    for (const [i,p] of labels.entries()) {
      expect(p.x>=w/2&&p.y>=h/2&&p.x<=width-w/2&&p.y<=height-h/2).toBe(true);
      for (const other of labels.slice(i+1))expect(Math.abs(other.x-p.x)>=w||Math.abs(other.y-p.y)>=h).toBe(true);
    }
  });
}
