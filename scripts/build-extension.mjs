// Generate a Manifest V3 editor from the standalone source without inline JS.
import {readFileSync, writeFileSync, copyFileSync} from 'node:fs';
const root=new URL('../',import.meta.url);
const file=name=>new URL(name,root);
const source=readFileSync(file('index.html'),'utf8');
const parts=source.split(/<script>([\s\S]*?)<\/script>/);
if(parts.length!==3)throw Error('Expected exactly one inline editor script');
const html=parts[0].replace("script-src 'unsafe-inline'", "script-src 'self'")+
  '<script src="editor.js"></script>\n<script src="receive.js"></script>'+parts[2];
writeFileSync(file('extension/editor.html'),html);
writeFileSync(file('extension/editor.js'),parts[1].trim()+'\n');
copyFileSync(file('icon-192.png'),file('extension/icon.png'));
