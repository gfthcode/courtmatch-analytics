import { useState } from 'react';
import { useLanguage } from '../i18n';

/** Only the site's own vector plots. Resolve theme tokens before rasterizing. */
export function SeasonChartSave({target,title,caption,filename}:{target:string;title:string;caption:string;filename:string}){
 const [failed,setFailed]=useState(false);
 const en=useLanguage().language==='en';
 async function save(){
   setFailed(false);
   const svg=document.getElementById(target);
   if(!(svg instanceof SVGSVGElement)){setFailed(true);return}
   let url='';
   try{
     const clone=svg.cloneNode(true) as SVGSVGElement;
     const style=getComputedStyle(svg);
     for(const el of [clone,...clone.querySelectorAll('*')]){
       for(const prop of ['stroke','fill']){
         const raw=el.getAttribute(prop);
         if(raw==='currentColor')el.setAttribute(prop,style.color);
         const token=raw?.match(/^var\((--[a-z-]+)\)$/)?.[1];
         if(token)el.setAttribute(prop,style.getPropertyValue(token).trim());
       }
     }
     const {width,height}=svg.viewBox.baseVal;
     clone.setAttribute('width',String(width*2));
     clone.setAttribute('height',String(height*2));
     clone.setAttribute('color',style.color);
     clone.setAttribute('font-family','system-ui, sans-serif');
     url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)],{type:'image/svg+xml;charset=utf-8'}));
     const img=new Image();
     img.src=url;
     await img.decode();
     const canvas=document.createElement('canvas');
     canvas.width=width*2+120;canvas.height=height*2+245;
     const c=canvas.getContext('2d');
     if(!c)throw Error('No canvas');
     c.fillStyle=style.getPropertyValue('--panel').trim();
     c.fillRect(0,0,canvas.width,canvas.height);
     c.fillStyle=style.getPropertyValue('--accent').trim();
     c.font='800 26px system-ui';c.fillText('COURTMATCH  /  NBA',60,55);
     c.fillStyle=style.color;c.font='800 44px system-ui';
     c.fillText(title,60,120,canvas.width-120);
     c.drawImage(img,60,144);
     c.font='600 26px system-ui';
     c.fillText(caption,60,canvas.height-46,canvas.width-120);
     const a=document.createElement('a');
     a.href=canvas.toDataURL('image/png');
     a.download=filename+'.png';a.click();
   }catch{setFailed(true)}finally{if(url)URL.revokeObjectURL(url)}
 }
 return <><button type="button" onClick={save}>{en?'Save chart · PNG':'保存图表 · PNG'}</button>{failed&&<span role="alert">{en?'Could not create the chart.':'图片生成失败。'}</span>}</>
}
