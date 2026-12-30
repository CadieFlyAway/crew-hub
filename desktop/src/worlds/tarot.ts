/** The daily card: the 22 Major Arcana, with original drawings on a 100 by 100 field. */
import { venatHead } from "./venat";

export const many = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i)).join("");

const I='fill="none" stroke="#2a1f4d" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"',G='fill="#c9922e"',Q='fill="#6a4fb0"',ray=(n: number,a: number,b: number)=>many(n,i=>{const t=i*2*Math.PI/n;return`M${(50+a*Math.cos(t)).toFixed(1)} ${(50+a*Math.sin(t)).toFixed(1)}L${(50+b*Math.cos(t)).toFixed(1)} ${(50+b*Math.sin(t)).toFixed(1)}`});
const st5=(x: number,y: number,q: number)=>`<path d="M${many(10,i=>{const a=i*Math.PI/5-Math.PI/2,k=i%2?q*.42:q;return`${(x+k*Math.cos(a)).toFixed(1)} ${(y+k*Math.sin(a)).toFixed(1)} `})}z" ${G}/>`;

// In card order. The Empress is played by Venat, so hers is empty.
export const GLYPHS = [
`<circle cx="74" cy="24" r="12" ${G}/><path d="M6 84h44l8 12M34 84V58l-10-14 14-8 12 10M34 58l12 26" ${I}/><circle cx="34" cy="26" r="9" ${Q}/>`,
`<path d="M30 28c0-16 20-16 20 0s20 16 20 0-20-16-20 0-20 16-20 0z" ${I}/><path d="M12 62h76M22 62v32M78 62v32M50 50v12" ${I}/><circle cx="32" cy="54" r="6" ${G}/><path d="M62 46h12v14H62z" ${Q}/>`,
`<path d="M20 92V24M80 92V24M12 24h16M72 24h16" ${I}/><path d="M50 26a22 22 0 100 44 28 28 0 010-44z" ${G}/><circle cx="50" cy="82" r="6" ${Q}/>`,
'',
`<path d="M24 92V34h52v58M24 62h52" ${I}/><path d="M28 30l4-20 18 12 18-12 4 20z" ${G}/><circle cx="50" cy="48" r="7" ${Q}/>`,
`<path d="M50 8v84M34 24h32M28 40h44" ${I}/><path d="M22 92l16-22M78 92L62 70" ${I}/><circle cx="22" cy="68" r="7" ${G}/><circle cx="78" cy="68" r="7" ${G}/>`,
`<path d="M50 84C6 54 18 20 38 22c8 0 12 8 12 12 0-4 4-12 12-12 20-2 32 32-12 62z" ${G}/><path d="M18 88L84 14M84 14l-14 2M84 14l-2 14" ${I}/>`,
`<path d="M22 44h56v28H22zM22 44L30 14h40l8 30" ${I}/><circle cx="32" cy="82" r="11" ${G}/><circle cx="68" cy="82" r="11" ${G}/>${st5(50,30,10)}`,
`<path d="M${many(28,i=>{const a=i*Math.PI/14,k=i%2?25:36;return`${(50+k*Math.cos(a)).toFixed(1)} ${(56+k*Math.sin(a)).toFixed(1)} `})}z" ${G}/><circle cx="50" cy="56" r="20" fill="#f6ecd2"/><path d="M42 50v3M58 50v3M50 64v4q-6 5-9 1M50 68q6 5 9 1" ${I} style="stroke-width:3.500"/><path d="M44 59h12l-6 6z" ${Q}/><path d="M34 8c0-9 16-9 16 0s16 9 16 0-16-9-16 0-16 9-16 0z" ${I} style="stroke-width:4"/>`,
`<path d="M34 42h32v36H34zM42 42V30h16v12M50 30V14M30 78h40" ${I}/>${st5(50,60,14)}`,
`<circle cx="50" cy="50" r="38" ${I}/><circle cx="50" cy="50" r="12" ${G}/><path d="${ray(8,14,36)}" ${I}/>`,
`<path d="M50 12v78M32 90h36M18 28h64M18 28L8 58h20zM82 28L72 58h20z" ${I}/><path d="M6 58h24q-12 16-24 0zM70 58h24q-12 16-24 0z" ${G}/>`,
`<path d="M14 12h72M50 12v26M50 38v26M50 48L36 60l14 6M34 72l16-8 16 8" ${I}/><circle cx="50" cy="82" r="10" ${G}/>`,
`<path d="M8 74h84M50 74V44" ${I}/><path d="M22 74a28 28 0 0156 0z" ${G}/><path d="M50 46c-16-4-18-18-10-28 4 8 6 8 10-6 4 14 6 14 10 6 8 10 6 24-10 28z" ${Q}/><path d="M20 88h60" ${I}/>`,
`<path d="M12 20h28l-6 26H18zM60 58h28l-6 28H66z" ${G}/><path d="M12 20h28l-6 26H18zM60 58h28l-6 28H66z" ${I}/><path d="M36 36q22 0 36 24" ${I} style="stroke:#6a4fb0"/>`,
`<path d="M24 34L16 10l20 14h28l20-14-8 24" ${I}/><circle cx="50" cy="44" r="22" ${Q}/><path d="M22 80a9 9 0 1018 0 9 9 0 10-18 0M60 80a9 9 0 1018 0 9 9 0 10-18 0M40 80h20" ${I}/>`,
`<path d="M34 92V36h32v56z" ${Q}/><path d="M28 36h44M32 36l18-20 18 20M20 92h60" ${I}/><path d="M86 6L66 30h12L62 54" ${I} style="stroke:#c9922e"/>`,
`${st5(50,38,28)}${st5(16,20,8)}${st5(84,20,8)}${st5(14,58,7)}${st5(86,58,7)}<path d="M20 80q15-10 30 0t30 0M20 92q15-10 30 0t30 0" ${I}/>`,
`<circle cx="50" cy="38" r="26" ${G}/><path d="M58 14a24 24 0 100 48 30 30 0 010-48z" ${Q}/><path d="M12 92l8-24 8 24M72 92l8-24 8 24M40 92q10-14 20 0" ${I}/>`,
`<circle cx="50" cy="50" r="20" ${G}/><path d="${ray(12,27,43)}" ${I}/>`,
`<path d="M14 40l50-22v44zM14 32v18M64 14v52" ${I}/><path d="M20 40l42-18v36z" ${G}/><path d="M72 28l16-8M74 40h18M72 52l16 8M18 92h20M48 92h32" ${I}/>`,
`<ellipse cx="50" cy="50" rx="34" ry="43" ${I}/><g ${G}>${many(14,i=>{const a=i*Math.PI/7;return`<ellipse transform="translate(${(50+34*Math.cos(a)).toFixed(1)} ${(50+43*Math.sin(a)).toFixed(1)}) rotate(${(i*360/14+45).toFixed(0)})" rx="8" ry="3.600"/>`})}</g><circle cx="50" cy="50" r="19" ${Q}/><path d="M31 50h38M50 31v38M50 31q-20 19 0 38M50 31q20 19 0 38" fill="none" stroke="#f6ecd2" stroke-width="2.500"/>`];

export interface Arcanum { name: string; up: string; down: string; /** A question to write about. */ ask: string }

export const MAJOR: Arcanum[] = [
  { name: "The Fool", up: "Beginnings, trust, a leap", down: "Hesitation, or leaping without looking", ask: "What would you start if you didn’t have to be good at it yet?" },
  { name: "The Magician", up: "Skill, focus, making it happen", down: "Scattered energy, untapped talent", ask: "What do you already have that you’re forgetting to use?" },
  { name: "The High Priestess", up: "Intuition, stillness, hidden knowledge", down: "Ignored instincts, too much noise", ask: "What do you already know that you haven’t said out loud?" },
  { name: "The Empress", up: "Abundance, comfort, care", down: "Running on empty, forgetting yourself", ask: "Where could you let yourself be looked after?" },
  { name: "The Emperor", up: "Structure, steadiness, authority", down: "Rigidity, too much control", ask: "Which one boundary would make this week easier?" },
  { name: "The Hierophant", up: "Tradition, teaching, shared wisdom", down: "Questioning the rules, your own way", ask: "Who taught you something you still use?" },
  { name: "The Lovers", up: "Connection, values, a true choice", down: "Misalignment, a choice avoided", ask: "What choice feels most like you?" },
  { name: "The Chariot", up: "Drive, direction, willpower", down: "Pulled two ways, stalled", ask: "What are you actually steering toward?" },
  { name: "Strength", up: "Courage, patience, gentleness", down: "Self-doubt, worn-out patience", ask: "Where would being gentle work better than pushing?" },
  { name: "The Hermit", up: "Solitude, reflection, inner light", down: "Isolation, or avoiding the quiet", ask: "What gets clearer when nobody needs you?" },
  { name: "Wheel of Fortune", up: "Cycles, change, turning points", down: "Resistance to change, a rough patch", ask: "What’s turning right now, whether you like it or not?" },
  { name: "Justice", up: "Fairness, truth, accountability", down: "Imbalance, something unsaid", ask: "What would be fair to you here?" },
  { name: "The Hanged Man", up: "Pause, surrender, a new angle", down: "Stuck, or resisting a needed pause", ask: "What looks different if you stop pushing on it?" },
  { name: "Death", up: "Endings that make room, transformation", down: "Holding on past the ending", ask: "What’s finished that you’re still carrying?" },
  { name: "Temperance", up: "Balance, blending, healing", down: "Too much of one thing, impatience", ask: "What needs a little less, and what needs a little more?" },
  { name: "The Devil", up: "Habits, temptation, attachment", down: "Loosening a grip, breaking free", ask: "What has a hold on you that you could loosen a notch?" },
  { name: "The Tower", up: "Sudden change, truth breaking through", down: "A shake-up delayed or feared", ask: "What fell apart that maybe needed to?" },
  { name: "The Star", up: "Hope, renewal, calm after the storm", down: "Faith running low, needing rest", ask: "What gives you a little hope today?" },
  { name: "The Moon", up: "Dreams, uncertainty, the subconscious", down: "Confusion lifting, fears named", ask: "What feeling is asking for attention, even if it’s blurry?" },
  { name: "The Sun", up: "Joy, warmth, clarity", down: "Joy dimmed, but still there", ask: "What was bright today?" },
  { name: "Judgement", up: "Awakening, reckoning, a calling", down: "Self-criticism, ignoring the call", ask: "What would you forgive yourself for?" },
  { name: "The World", up: "Completion, wholeness, arrival", down: "Nearly there, loose ends", ask: "What did you finish that you haven’t celebrated?" },
];

const ROM=['0','I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII','XIII','XIV','XV','XVI','XVII','XVIII','XIX','XX','XXI'];

/** A card face, or its back when there's no card yet. */
export const drawCard = (n: number | null, rev = false) =>`<svg class="tcard" viewBox="0 0 140 230" role="img" aria-label="${n==null?'A card, face down':MAJOR[n].name+(rev?', reversed':'')}"><g${rev?' transform="rotate(180 70 115)"':''}><rect x="3" y="3" width="134" height="224" rx="12" fill="${n==null?'#2a2058':'#f6ecd2'}" stroke="#c9a24f" stroke-width="5"/><rect x="12" y="12" width="116" height="206" rx="7" fill="none" stroke="#c9a24f" stroke-width="1.500"/>${n==null?`<g transform="translate(20 65)" fill="none" stroke="#e3be6a" stroke-width="2.500"><circle cx="50" cy="50" r="40"/><circle cx="50" cy="50" r="22"/><path d="${ray(16,24,38)}"/></g>${st5(70,115,14)}${st5(70,36,8)}${st5(70,194,8)}`:`<text x="70" y="37" text-anchor="middle" font-size="19" fill="#5a3f13" font-family="Bellefair,serif">${ROM[n]}</text><g transform="translate(14 56) scale(1.120)">${n===3?`<g transform="translate(0 8)">${venatHead(false)}</g>`:GLYPHS[n]}</g><text x="70" y="206" text-anchor="middle" font-size="${MAJOR[n].name.length>14?14:17}" fill="#2a1f4d" font-family="Bellefair,serif">${MAJOR[n].name}</text>`}</g></svg>`;
