export type Anchor = { x: number; y: number };

/** Prefer empty space near the true point, with a fixed lattice as a last
 * resort on small screens. Keep the statistical positions unchanged. */
export function teamLabelPositions(anchors: Anchor[], width: number, height: number, w: number, h: number) {
  if (anchors.length === 0 || width < w + 4 || height < h + 4) return [];
  const localDensity = (p: Anchor) => anchors.filter(a=>Math.abs(a.x-p.x)<w && Math.abs(a.y-p.y)<h).length;
  const order = anchors.map((p,i)=>({p,i,n:localDensity(p)})).sort((a,b)=>b.n-a.n||a.p.y-b.p.y||a.i-b.i);
  const result: Anchor[] = [];
  const dx = w + 3, dy = h + 3;
  const fits = (a:Anchor) => a.x>=w/2+2 && a.y>=h/2+2 && a.x<=width-w/2-2 && a.y<=height-h/2-2 &&
    !result.some(b=>Math.abs(a.x-b.x)<dx && Math.abs(a.y-b.y)<dy);
  const score = (a:Anchor, p:Anchor) => {
    let cost=(a.x-p.x)**2+(a.y-p.y)**2;
    for (const q of anchors) if (Math.abs(a.x-q.x)<w/2+4 && Math.abs(a.y-q.y)<h/2+4)
      cost+=q===p?20000:12000;
    return cost;
  };
  for (const {p,i} of order) {
    let best:Anchor|undefined, min=Infinity;
    const consider=(a:Anchor)=>{
      if (!fits(a)) return;
      const cost = score(a,p);
      if (cost<min) {best=a;min=cost}
    };
    for(let r=0;r<=130&&r*r<min;r+=4) {
      for(let k=-r;k<=r;k+=4) {
        consider({x:p.x+k,y:p.y-r});consider({x:p.x+k,y:p.y+r});
        consider({x:p.x-r,y:p.y+k});consider({x:p.x+r,y:p.y+k});
      }
    }
    if (!best) {
      const cols=Math.floor((width-1)/dx), lines=Math.floor((height-1)/dy);
      if(cols*lines<anchors.length)return [];
      const slots=Array.from({length:cols*lines},(_,k)=>({
        x:(width-cols*dx)/2+(k%cols+.5)*dx,
        y:(height-lines*dy)/2+(Math.floor(k/cols)+.5)*dy
      }));
      for (const {p,i} of order) {
        slots.sort((a,b)=>score(a,p)-score(b,p));
        result[i]=slots.shift()!;
      }
      return result;
    }
    result[i]=best;
  }
  return result;
}
