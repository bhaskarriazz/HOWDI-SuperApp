import manifest from '../../../../../shared/music/catalogue.json';
import {createCatalogue} from '../../../../../shared/music/catalogue.mjs';
export const musicCatalogue=createCatalogue(manifest);
export const searchMusic=async options=>musicCatalogue.search(options);
export const curatedMusicVersion=manifest.version;
