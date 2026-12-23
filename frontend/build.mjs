import fs from 'fs';
import { execSync } from 'child_process';
import { transformSync } from '@babel/core';

const read = p => fs.readFileSync(p, 'utf8');
const esc = s => s.replace(/<\/script/gi, '<\\/script');
const files = fs.readdirSync('src').filter(f => /^\d+_.*\.jsx$/.test(f)).sort();
const logo = 'data:image/png;base64,' + fs.readFileSync('assets/logo_small.png').toString('base64');
const source = files.map(f => read('src/' + f)).join('\n');
const withLogo = `const DEFAULT_LOGO = ${JSON.stringify(logo)};\n` + source;

execSync('npx tailwindcss -c tailwind.config.js -i src/input.css -o dist/app.css --minify', { stdio:'inherit' });
const out = transformSync(withLogo, { presets:[['@babel/preset-react', { runtime:'classic' }]], configFile:false, babelrc:false, compact:false, sourceType:'script' });

let html = read('src/template.html');
const put = (key, val) => { html = html.split(`/*__${key}__*/`).join('\u0000'+key+'\u0000'); html = html.replace('\u0000'+key+'\u0000', () => val).split('\u0000'+key+'\u0000').join(''); };
put('CSS', read('dist/app.css'));
put('REACT', esc(read('node_modules/react/umd/react.production.min.js')));
put('REACTDOM', esc(read('node_modules/react-dom/umd/react-dom.production.min.js')));
put('CHART', esc(read('node_modules/chart.js/dist/chart.umd.js')));
put('JSPDF', esc(read('node_modules/jspdf/dist/jspdf.umd.min.js')));
put('APP', esc(out.code));
put('SOURCE', esc(source));
fs.mkdirSync('dist', { recursive:true });
fs.mkdirSync('../backend/app/static', { recursive:true });
fs.writeFileSync('../backend/app/static/index.html', html);
console.log('built backend/app/static/index.html', (html.length / 1024).toFixed(0) + ' KB');
