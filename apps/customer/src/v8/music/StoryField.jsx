import {HowdiStoryMusicField} from '../../components/HowdiStoryMusic.jsx';
import MusicBoundary from './MusicBoundary.jsx';import {moduleSessionReady} from '../zen/sessionRequest.mjs';
function Field({ctx,params}) {
 if(!ctx.user||typeof params.onChange!=='function')return <p>Reopen the Story composer to select music.</p>;
 return <div className="hm-story-field"><HowdiStoryMusicField value={params.value || ''} onChange={value=>{if(moduleSessionReady(ctx))params.onChange(value)}} onFindMore={()=>{if(moduleSessionReady(ctx))params.onFindMore?.()}}/></div>;
}
export default function StoryFieldEntry(props){return <MusicBoundary {...props} title="Story music" component={Field}/>;}
