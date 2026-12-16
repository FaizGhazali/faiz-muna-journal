// The Calendar's picture: a blue mosque by a lake at dusk, from the Calendar.html mock-up. Decorative only (aria-hidden).
export function calScene(){
const tower=(x,y)=>`<g transform="translate(${x} ${y})"><path fill="#faf4dd" d="M-2 0l-1 88h6L2 0Z"/><path d="M0-14V-6m-3 30h6m-6 28h6M-3 7h6M-3 26h6M-3 54h6"/><path fill="#767dba" d="M-2 0l2-9 2 9Z"/></g>`;
const trees=(n,x,y,fill)=>Array.from({length:n},(_,i)=>`<circle cx="${x+i*14}" cy="${y+Math.sin(i*23)*5}" r="${10+5*Math.cos(i*7)}" fill="${fill}"/>`).join('');
return `<svg viewBox="0 0 380 142" class="cal-scene" focusable="false" aria-hidden="true" preserveAspectRatio="xMidYMax slice">
<rect width="380" height="142" fill="#eaeaf7"/><circle cx="100" cy="64" r="31" fill="#ffcb78"/>
<g fill="#fffcf3"><path d="M-6 45h102q-3-7-16-6-2-11-16-9-10-17-24-11t-14 13q-20-1-32 13M267 51h118V24q-11-3-18 6-24-22-44 5-15-3-21 9-18-4-35 7M106 22h57q-9-5-16-4-11-17-25-2-11-1-16 6"/></g>
<path d="M0 70Q33 51 75 73t85-3q37-15 92 4t128-15v80H0Z" fill="#cbcbe5"/>
<path d="M0 77Q58 51 116 89t115-6q57-25 149-1v54H0Z" fill="#a6acd1"/>
<path d="M0 91Q69 64 148 100Q240 67 380 89v52H0Z" fill="#afc7ad"/>
<g fill="none" stroke="#54587e" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.2"><path d="M126 42q4-2 7 2 1-5 6-6m-24-5q3-2 6 1 1-4 5-5m21 25q4-2 6 2 1-4 5-5"/>
${tower(181,43)}${tower(205,34)}${tower(258,34)}${tower(282,43)}
<path d="M231 39v12m3-12a3.5 3.5 0 1 1-4-5 3 3 0 0 0 4 5Z" fill="#e7ac47"/>
<path fill="#808bca" d="M202 84q-4-18 13-25l16-9 16 9q17 7 13 25Z"/>
<path d="M212 82q-3-19 19-32-13 14-11 32m30 0q3-19-19-32 13 14 11 32m-11-32v32" stroke="#54587e"/>
<path fill="#fff7e2" d="M199 91V80h64v11m-73 25V90h82v26Z"/>
<path fill="#b0b4e2" d="M188 90h86l-11-5h-64Z"/>
${Array.from({length:10},(_,i)=>`<path fill="#8589b5" d="M${193+8*i} 111V98l2.5-3 2.5 3v13Z"/>`).join('')}</g>
<g>${trees(9,-4,104,'#789b85')}${trees(6,290,100,'#799885')}${trees(8,100,110,'#91ad84')}${trees(10,237,115,'#9cb581')}</g>
<path d="M0 114q163-9 380 1v29H0Z" fill="#b3cdd5"/><path d="M76 117h66m-19 6h49m-62 6h77m-6-12h45m-10 5h29m-14 11h55m-107 4h49" stroke="#f6f5e7" stroke-width="1.6" stroke-linecap="round"/>
<path d="M0 88q25-1 35 17 30-6 37 11 42-2 72 18l-26 9H0m380-43q-18-12-41 4-23 0-31 16-20-1-56 21h128" fill="#567b71"/>
<g fill="#3d5863"><path d="M29 132Q64 85 46 60q-20 3-30 22 1-25 26-27Q23 42 3 46q20-14 40 4Q31 31 18 26q26 2 31 24 12-23 43-20-25 8-39 24 30-10 45 15-23-13-43-9 19 5 20 27Q65 68 50 63q19 32-12 72Z"/><path d="M352 135q-30-25-17-63-17 4-26 18 1-19 23-22-17-10-34-6 16-14 34 2-2-14-15-23 18 2 20 22 16-24 38-20-22 3-34 24 19-8 35 11-19-10-35-6 18 3 22 22-16-19-24-19-11 32 19 60Z"/><path d="M0 103q29-3 33 17 38-6 59 21H0m380-29q-33-4-45 15-31-4-41 15h86Z"/></g>
<path d="M17 142q-1-12-11-20 14 1 19 15 1-14 14-21-2 16-10 26m320 0q3-20 22-25-4 11-13 18 13-7 25-6v13" fill="#94af8c"/></svg>`}

// Identity stamps and the passed-day crosses, taken as they are from calendar-preview.html (16 Dec 2026). Decorative
// (aria-hidden): every cell and the day panel say the same thing in words.
const STAMP = {
  success: `<path d="M24 3l-.5 6M24 39l1 6M3 23l6 1M39 24l6-1M8 8l5 5M35 35l5 5M8 40l5-5M35 13l5-5" stroke="#9b7335" stroke-width="1.8" stroke-linecap="round"/><circle cx="24" cy="24" r="12" fill="#f4d183" stroke="#9b7335" stroke-width="1.8"/><path d="M19 27q5 6 10-1" stroke="#9b7335" stroke-width="1.8" stroke-linecap="round"/><path d="M19 21h.1M29 21h.1" stroke="#9b7335" stroke-width="3" stroke-linecap="round"/>`,
  gloomy: `<path d="M12 34C2 34 2 21 12 20c0-9 13-15 21-4 12-2 17 17 4 18Z" fill="#c5c9dc" stroke="#777e99" stroke-width="1.7" stroke-linejoin="round"/><path d="M19 27h10" stroke="#777e99" stroke-width="1.8" stroke-linecap="round"/>`,
  failed: `<path d="M11 28C1 28 3 15 12 15c2-11 17-13 23-2 11 0 13 15 2 15Z" fill="#c7c6d2" stroke="#857889" stroke-width="1.7"/><path d="m15 33-3 7m13-7-4 9m14-9-3 7" stroke="#847b9b" stroke-width="2.5" stroke-linecap="round"/>`,
  normal: `<circle cx="24" cy="24" r="13" stroke="#a49d90" stroke-width="1.8" stroke-dasharray="3 4"/><path d="M18 24h12" stroke="#a49d90" stroke-width="1.8" stroke-linecap="round"/>`,
};
export const stampArt = (kind) => STAMP[kind] ? `<svg viewBox="0 0 48 48" fill="none" focusable="false" aria-hidden="true">${STAMP[kind]}</svg>` : "";

// Six hand-drawn X's (two strokes of uneven weight, plus a faint second pass of the pen), stretched corner to corner.
// Inked in currentColor, which the stylesheet makes a warning red (--cross-ink, lighter at night).
const CROSS = [
  ["M5 9 C25 25 45 54 96 92", "M95 5 C69 29 35 74 6 95"],
  ["M7 5 Q51 47 93 95", "M96 8 C74 23 34 69 4 92"],
  ["M4 12 C35 35 68 72 96 94", "M92 4 Q56 49 7 97"],
  ["M9 4 C37 30 61 65 95 96", "M96 11 C63 38 42 66 4 91"],
  ["M4 6 Q46 44 94 93", "M91 5 C68 38 31 65 8 96"],
  ["M7 10 C32 29 68 75 93 96", "M96 6 Q53 48 5 94"],
];
export function crossArt(n) {
  const [a, b] = CROSS[(n - 1) % CROSS.length];
  return `<svg viewBox="0 0 100 100" preserveAspectRatio="none" fill="none" focusable="false" aria-hidden="true"><g stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="${a}" stroke-width="4.1"/><path d="${b}" stroke-width="3.5"/><path d="${a}" stroke-width=".8" opacity=".35" transform="translate(1 -1)"/></g></svg>`;
}
