// Grow's illustrations: the trail scene on a run's next-move card (adapted from the Grow mock-up, 15 Dec 2026).
// Hand-drawn SVG artwork with its own colours, like the crochet drawings; night mode dims it in styles.css.
export function trailArt() {

 const tree=(x,y,r,c)=>`<g transform="translate(${x} ${y}) scale(${r})" fill="${c}"><path d="M0 0L-1-10L-12-9L-6-19l-4 2 6-12-4 1L0-47l7 19-3-1 6 12-5-2 7 10-11-1L1 0Z"/></g>`
 const trees=(x,y,n,h,c)=>Array.from({length:n},(_,j)=>tree(x+j*6,y-j*h,.32+(j*7%11)*.046,c)).join('')
 return `<svg viewBox="0 0 400 240" preserveAspectRatio="xMidYMax slice" class="g-scene" aria-hidden="true" focusable="false"><defs><linearGradient id="g-haze" x1="0" y1="0" x2=".28" y2="1"><stop stop-color="#eef0fc"/><stop offset="1" stop-color="#e2e7f5"/></linearGradient><linearGradient id="g-wash"><stop stop-color="#edeffc"/><stop offset=".48" stop-color="#edeffc" stop-opacity="0"/></linearGradient></defs>
 <path fill="url(#g-haze)" d="M0 0h400v240H0z"/><circle cx="316" cy="78" r="35" fill="#f8d4a2"/>
 <path d="M231 78h57c5 0 4-4-4-5-5-8-19-8-25-1-10-1-13 0-17 3l-11 1zm101-22h60q-7-6-19-5-11-15-25-3-8-2-16 8" fill="#fffaf0" opacity=".8"/>
 <path d="M259 44q6-1 9 4 2-6 9-7m-33 17q4-1 7 3 2-5 7-5m14-25q3-1 5 2 2-4 6-4" stroke="#596287" stroke-width="1.45" fill="none" stroke-linecap="round"/>
 <path d="m130 169 65-42 16-5 40-25 25 12 27-13 24-9 21 8 30-23 22-7v175H130Z" fill="#c2c9e4"/>
 <path d="M120 187q71-39 119-57t79-13q46 4 82-24v147H120Z" fill="#a3b6d1"/>
 <path d="M170 190Q227 133 298 136T400 104V240H170Z" fill="#869abb"/>
 ${trees(314,144,16,1.7,'#7286aa')}<path d="M0 222Q140 161 233 159T400 119v121H0Z" fill="#7588aa"/>
 <path d="M0 207Q118 150 209 164T400 208v32H0Z" fill="#b4c7bb"/>
 <path d="M0 213Q76 180 161 191Q253 201 400 156v84H0Z" fill="#799b90"/>
 <path d="M0 202Q93 187 169 203Q284 232 400 172v68H0Z" fill="#5a817c"/>
 <path d="M275 155Q232 160 276 167C366 183 235 185 228 204C223 216 282 223 300 240H197C116 189 348 182 269 169Q229 158 275 155Z" fill="#f8e9cf"/>
 <path d="M315 240Q347 187 400 183v57Z" fill="#384d67"/>${trees(344,210,12,2.9,'#3c5367')}${tree(366,208,1.5,'#425977')}${tree(386,202,2.24,'#354667')}
 <path d="M0 191Q99 200 177 240H0Z" fill="#8496b7"/><path d="M0 206Q86 215 126 240H0Z" fill="#697da0"/><path d="M0 0h220v240H0Z" fill="url(#g-wash)"/>
 <g transform="translate(268 192) rotate(8)" stroke="#293553" stroke-width="3.2" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="m0-13-5 7-10-5m15-2 6 5-2 8M6-20l7 2 3-5M4-23l-7 2-3 6"/><path d="M1-14 5-23" stroke="#cf673e" stroke-width="6"/><circle cx="7" cy="-28" r="3.6" stroke="none" fill="#293553"/><path d="M3-31h7l2 2H3Z" fill="#fbf1d9" stroke="none"/></g>
 </svg>`
}
