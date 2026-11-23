import React,{useLayoutEffect} from 'react';
import './HowdiImageAdapter.css';
let openEditors=0;
import HowdiImageStudio from './HowdiImageStudio.jsx';
import {imageResultForHost} from '../v8/connect/customerScope.mjs';
// No network here. Source is kept separate from the existing form until confirm.
export default function HowdiImageAdapter({source,aspectRatio,scope,onUse,onCancel,onError,inline=false}) {
  useLayoutEffect(()=>{if(inline)return;openEditors++;document.body.classList.add('howdi-image-adapter-open');return()=>{if(--openEditors===0)document.body.classList.remove('howdi-image-adapter-open')}},[inline]);
  const use = async result => { if(!scope.isCurrent())return;try{await onUse(imageResultForHost(result))}catch(e){onError?.(e.message);throw e} };
  return <div onKeyDownCapture={e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();onCancel()}}}>
    <HowdiImageStudio source={source} aspectRatio={aspectRatio} maxDimension={1280} isCurrent={scope.isCurrent} watermark={{handle:scope.handle,enabled:true}} onConfirm={use} onCancel={onCancel} inline={inline}/>
  </div>;
}
