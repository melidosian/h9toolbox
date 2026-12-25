// Build the same read-only directory the radio's voice pack installer uses.
import {buildDirectory,completeBlock,COMPLETE_OFFSET} from '../../dist/doom/upload.mjs';
import {validateVoicePack} from '../module-loader/speech/install.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
const base=new URL('../../dist/simulator/',import.meta.url);
const pack=readFileSync(new URL('voice.h9say',base));
validateVoicePack(pack);
const {sector}=await buildDirectory(pack,'H9 speech v1');
sector.set(completeBlock(),COMPLETE_OFFSET);
writeFileSync(new URL('voice.dir',base),sector);
