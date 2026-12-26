import { useState } from 'react';
import { Copy,Download,Share2 } from 'lucide-react';
import { Button } from './ui/button';
import { format,type Opponent } from '../lib/tracking';

type Props={names:[string,string];rows:[Opponent|undefined,Opponent|undefined];period:string;date:string;en:boolean};
export function DuelCard({names,rows,period,date,en}:Props){
 const [status,setStatus]=useState('');
 const t=(a:string,b:string)=>en?a:b;
 function make(){
   const canvas=document.createElement('canvas');canvas.width=1440;canvas.height=860;
   const c=canvas.getContext('2d');if(!c)throw Error('Canvas');
   const text=(value:string,x:number,y:number,size:number,color='#202429',weight=700,width=1320)=>{
     c.font=weight+' '+size+'px Manrope, sans-serif';c.fillStyle=color;c.fillText(value,x,y,width);
   };
   c.fillStyle='#f4f0e8';c.fillRect(0,0,1440,860);
   c.fillStyle='#ff592b';c.fillRect(0,0,1440,11);
   text('COURT',60,79,44);text('MATCH',226,79,44,'#ed4e22');text(period,920,76,30,'#444',700,450);
   text(names.join('   ×   '),60,174,61);
   for(let i=0;i<2;i++){
    const y=222+i*252,row=rows[i];c.fillStyle='#fffdf8';c.fillRect(60,y,1320,227);
    text(t('ATTACK  ','进攻  ')+names[i]+'   →   '+t('DEFENSE  ','防守  ')+names[1-i],90,y+57,30,'#bc3812',700,1250);
    if(!row){text(t('No tracked possessions','该方向无可用样本'),90,y+155,32);continue}
    const vals=[[t('Possessions','追踪回合'),format(row.possessions,'possessions')],[t('Points','得分'),String(row.points)],[t('FG','投篮'),row.fgm+'/'+row.fga],[t('Turnovers','失误'),String(row.turnovers)],[t('Matchup PPP','对位效率'),format(row.ppp,'ppp')],[t('Per 100','每百回合得分'),format(row.per100,'per100')]];
    vals.forEach(([label,v],j)=>{text(label,90+j*213,y+117,23,'#656971',600,206);text(v,90+j*213,y+181,44,'#202429',800,204)});
   }
   text(t('Snapshot · ','数据快照 · ')+date+'   /   NBA Stats · SportsDataverse',60,777,24,'#606671');
   text('gfthcode.github.io/courtmatch-analytics',60,821,23);
   return new Promise<Blob>((ok,no)=>canvas.toBlob(b=>b?ok(b):no(Error()),'image/png'));
 }
 async function send(action:string){
   setStatus('');
   try{
    const image=make();
    const name='CourtMatch-'+period.slice(0,7)+'.png';
    if(action==='copy'&&navigator.clipboard?.write&&typeof ClipboardItem!=='undefined'){
     try{await navigator.clipboard.write([new ClipboardItem({'image/png':image})]);setStatus(t('Image copied','图片已复制'));return}catch{/* Download below. */}
    }
    const file=new File([await image],name,{type:'image/png'});
    if(action==='share'&&navigator.share&&navigator.canShare?.({files:[file]})){
     try{await navigator.share({files:[file],title:names.join(' vs ')});return}catch(e){if(e instanceof DOMException&&e.name==='AbortError')return}
    }
    const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
    setStatus(action==='save'?t('Saved','已保存'):t('Sharing unavailable. Image downloaded.','当前环境不支持该操作，已下载图片。'));
   }catch{setStatus(t('Image unavailable. Try CSV.','图片生成失败，请尝试导出表格。'))}
 }
 return <div className="mt-actions"><Button onClick={()=>void send('save')}><Download size={14}/>{t('Save card','保存对位卡')}</Button><Button onClick={()=>void send('copy')}><Copy size={14}/>{t('Copy card','复制图片')}</Button><Button onClick={()=>void send('share')}><Share2 size={14}/>{t('Share','分享')}</Button><small role="status">{status}</small></div>
}
