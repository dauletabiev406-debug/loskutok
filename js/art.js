'use strict';
/* Собственные рисунки-примеры. Все нарисованы в одной системе координат куклы 400×1000,
   поэтому box одновременно задаёт и вырезку картинки, и место вещи на кукле. */
const SKIN = '#e9b48f', SKIN2 = '#d99a74', HAIR = '#8a3b22';

const SAMPLES = [
  { id: 's-doll', kind: 'doll', name: 'Кукла Тая', box: [30, 30, 340, 950], svg: `
    <path d="M200 48C105 48 92 130 96 215c2 40 18 52 40 50h128c22 2 38-10 40-50C308 130 295 48 200 48Z" fill="${HAIR}"/>
    <g fill="none" stroke="${SKIN}" stroke-linecap="round" stroke-linejoin="round">
      <path d="M143 340Q100 430 78 560" stroke-width="40"/><path d="M257 340Q300 430 322 560" stroke-width="40"/>
      <path d="M168 560L164 915" stroke-width="58"/><path d="M232 560L236 915" stroke-width="58"/>
    </g>
    <ellipse cx="74" cy="580" rx="21" ry="28" fill="${SKIN}"/><ellipse cx="326" cy="580" rx="21" ry="28" fill="${SKIN}"/>
    <ellipse cx="156" cy="940" rx="38" ry="24" fill="${SKIN}"/><ellipse cx="244" cy="940" rx="38" ry="24" fill="${SKIN}"/>
    <path d="M180 235h40v70h-40z" fill="${SKIN2}"/>
    <path d="M132 322Q200 288 268 322L260 440Q258 500 266 570H134Q142 500 140 440Z" fill="${SKIN}"/>
    <path d="M146 350Q200 376 254 350L260 440Q258 500 266 590Q232 612 200 606Q168 612 134 590Q142 500 140 440Z" fill="#2f7d74"/>
    <path d="M150 354L160 308M250 354L240 308" stroke="#2f7d74" stroke-width="10"/>
    <ellipse cx="200" cy="170" rx="82" ry="90" fill="${SKIN}"/>
    <path d="M116 176C112 98 150 70 200 70s88 28 84 106C262 150 250 120 236 112 206 140 150 138 116 176Z" fill="${HAIR}"/>
    <ellipse cx="168" cy="182" rx="9" ry="12" fill="#2b2320"/><ellipse cx="232" cy="182" rx="9" ry="12" fill="#2b2320"/>
    <circle cx="171" cy="178" r="3" fill="#fff"/><circle cx="235" cy="178" r="3" fill="#fff"/>
    <circle cx="148" cy="208" r="13" fill="#e58f77" opacity=".55"/><circle cx="252" cy="208" r="13" fill="#e58f77" opacity=".55"/>
    <path d="M180 222Q200 240 220 222" fill="none" stroke="#a5452f" stroke-width="5" stroke-linecap="round"/>` },
  { id: 's-dress', kind: 'cloth', name: 'Платье', box: [70, 296, 260, 470], svg: `
    <path d="M138 312L84 424l42 20 22-40-6 72L76 744q124 34 248 0L258 476l-6-72 22 40 42-20-54-112q-22-10-34-10-28 34-56 0-12 0-34 10Z" fill="#e2603c"/>
    <path d="M142 470q58 20 116 0l5 20q-63 22-126 0Z" fill="#f4c542"/>
    <path d="M170 520l-34 220M200 524v228M230 520l34 220" stroke="#b9431f" stroke-width="4" fill="none" opacity=".6"/>
    <path d="M78 734q122 34 244 0" stroke="#f4c542" stroke-width="9" fill="none"/>` },
  { id: 's-tee', kind: 'cloth', name: 'Футболка', box: [66, 296, 268, 250], svg: `
    <path d="M138 312L78 430l48 22 18-34-8 118q64 14 128 0l-8-118 18 34 48-22-60-118q-22-10-34-10-28 30-56 0-12 0-34 10Z" fill="#f3f0e6"/>
    <path d="M140 420h120M139 456h122M137 492h126" stroke="#2c4f8f" stroke-width="13"/>
    <path d="M172 302q28 34 56 0" fill="none" stroke="#2c4f8f" stroke-width="7"/>
    <path d="M78 430l48 22M322 430l-48 22" stroke="#2c4f8f" stroke-width="8"/>` },
  { id: 's-skirt', kind: 'cloth', name: 'Юбка', box: [96, 488, 208, 230], svg: `
    <path d="M138 500h124l36 196q-98 28-196 0Z" fill="#7a5aa6"/><path d="M136 496h128v24H136z" fill="#5d4286"/>
    <path d="M160 522l-20 180M187 522l-7 188M213 522l7 188M240 522l20 180" stroke="#5d4286" stroke-width="5"/>` },
  { id: 's-pants', kind: 'cloth', name: 'Брюки', box: [112, 488, 176, 434], svg: `
    <path d="M136 498h128l18 412h-72l-10-270-10 270h-72Z" fill="#3b6ea5"/><path d="M134 494h132v24H134z" fill="#29507c"/>
    <path d="M120 886h70M210 886h70" stroke="#29507c" stroke-width="6"/><path d="M200 520v110" stroke="#29507c" stroke-width="4"/>
    <path d="M146 530q4 34 32 34M254 530q-4 34-32 34" stroke="#29507c" stroke-width="4" fill="none"/>` },
  { id: 's-hat', kind: 'acc', name: 'Панама', box: [70, 28, 260, 104], svg: `
    <path d="M128 104q4-70 72-70t72 70Z" fill="#f4c542"/><path d="M78 118q122-46 244 0-122 22-244 0Z" fill="#dca91f"/>
    <path d="M128 92q72-18 144 0v12q-72-18-144 0Z" fill="#2f7d74"/>` },
  { id: 's-shoes', kind: 'acc', name: 'Ботинки', box: [104, 862, 192, 112], svg: `
    <path d="M134 868h60v74q0 24-24 24h-46q-16 0-14-18 2-14 24-26ZM266 868h-60v74q0 24 24 24h46q16 0 14-18-2-14-24-26Z" fill="#9b3d2b"/>
    <path d="M110 954h84M206 954h84" stroke="#f3f0e6" stroke-width="9"/><path d="M150 890h40M150 908h40M210 890h40M210 908h40" stroke="#f4c542" stroke-width="5"/>` },
  { id: 's-bag', kind: 'acc', name: 'Сумка', box: [286, 540, 100, 170], svg: `
    <path d="M308 626q-4-76 28-76t28 76" fill="none" stroke="#6b3a1e" stroke-width="8"/>
    <rect x="292" y="616" width="88" height="82" rx="16" fill="#b5713a"/><path d="M292 640h88" stroke="#6b3a1e" stroke-width="6"/><circle cx="336" cy="642" r="8" fill="#f4c542"/>` },
];
const svgURL = (body, box) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(' ')}" width="${box[2] * 3}" height="${box[3] * 3}">${body}</svg>`);

/* Комнаты 1200×900 */
const ROOMS = {
  bedroom: ['Спальня', `<rect width="1200" height="900" fill="#cfe0dc"/><rect y="690" width="1200" height="210" fill="#c59a6d"/><path d="M0 690h1200" stroke="#fff" stroke-width="22"/>
    <rect x="90" y="110" width="230" height="280" rx="10" fill="#fff"/><rect x="106" y="126" width="94" height="248" fill="#9fd0ea"/><rect x="210" y="126" width="94" height="248" fill="#9fd0ea"/>
    <path d="M820 420h330v320H820z" fill="#8c5a3a"/><rect x="800" y="560" width="370" height="150" rx="26" fill="#f1d9c4"/><rect x="830" y="510" width="150" height="80" rx="24" fill="#fff"/><path d="M800 640h370v90H800z" fill="#e2603c"/>
    <ellipse cx="600" cy="815" rx="330" ry="55" fill="#f4e6c8"/>`],
  studio: ['Мастерская', `<rect width="1200" height="900" fill="#efe3cd"/><rect y="700" width="1200" height="200" fill="#8a9a8e"/>
    <path d="M60 170h330M60 330h330" stroke="#8c5a3a" stroke-width="16"/><g stroke-width="2"><rect x="80" y="90" width="50" height="72" fill="#e2603c"/><rect x="140" y="110" width="60" height="52" fill="#2f7d74"/><rect x="214" y="80" width="46" height="82" fill="#f4c542"/><rect x="290" y="100" width="70" height="62" fill="#7a5aa6"/><circle cx="120" cy="290" r="32" fill="#3b6ea5"/><circle cx="200" cy="290" r="32" fill="#f4c542"/><circle cx="280" cy="290" r="32" fill="#e2603c"/></g>
    <rect x="800" y="520" width="350" height="26" fill="#8c5a3a"/><path d="M830 546v220M1120 546v220" stroke="#8c5a3a" stroke-width="22"/><path d="M880 520v-90h180v40h-120v50Z" fill="#22352f"/><circle cx="1072" cy="452" r="22" fill="#f4c542"/>`],
  garden: ['Сад', `<rect width="1200" height="900" fill="#bfe3f2"/><circle cx="1020" cy="140" r="70" fill="#f8d55c"/><path d="M0 560q300-160 620-30t580-60v430H0Z" fill="#8dbf6a"/><path d="M0 700q500-90 1200 0v200H0Z" fill="#6fa552"/>
    <rect x="170" y="330" width="44" height="300" fill="#8c5a3a"/><circle cx="190" cy="290" r="130" fill="#4e8a49"/><circle cx="110" cy="350" r="80" fill="#5b9a54"/><g fill="#e2603c"><circle cx="900" cy="720" r="14"/><circle cx="960" cy="760" r="14"/><circle cx="1060" cy="720" r="14"/></g><g fill="#fff"><circle cx="300" cy="800" r="12"/><circle cx="1010" cy="810" r="12"/><circle cx="380" cy="750" r="12"/></g>`],
};

const ICONS = {
  move: 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3',
  mesh: 'M4 5q8 3 16 0v14q-8-3-16 0ZM4 12q8 1 16 0M12 6.500v11',
  erase: 'M8 20h12M5 14l8-9 7 6-8 9H8Z M9 10l7 6',
  hand: 'M7 12V6.500a1.500 1.500 0 0 1 3 0V11V4.500a1.500 1.500 0 0 1 3 0V11V6a1.500 1.500 0 0 1 3 0v6-2a1.500 1.500 0 0 1 3 0v5q0 6-6 6-4 0-6-4l-3-5q1-2 3 0Z',
  undo: 'M9 5L4 10l5 5M4 10h10q6 0 6 6v2', redo: 'M15 5l5 5-5 5M20 10H10q-6 0-6 6v2',
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5M9 9h6v6H9Z',
  full: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500L19 19M5 19l1.500-1.500M17.500 6.500L19 5',
  down: 'M12 4v11M7 11l5 5 5-5M5 20h14', shirt: 'M8 4L3 8l3 4 2-1v9h8v-9l2 1 3-4-5-4q-4 4-8 0Z', layers: 'M12 4l9 5-9 5-9-5ZM3 14l9 5 9-5',
  up1: 'M6 15l6-6 6 6', dn1: 'M6 9l6 6 6-6', top: 'M5 4h14M6 14l6-6 6 6M12 8v12', bottom: 'M5 20h14M6 10l6 6 6-6M12 4v12',
  flip: 'M12 3v18M9 7L3 18h6ZM15 7l6 11h-6Z', copy: 'M9 9h11v11H9ZM5 15H4V4h11v1', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
  paste: 'M8 5H5v16h14V5h-3M9 3h6v4H9ZM12 11v6M9 14l3 3 3-3',
  lock: 'M6 11h12v9H6ZM8.500 11V8a3.500 3.500 0 0 1 7 0v3', unlock: 'M6 11h12v9H6ZM8.500 11V7a3.500 3.500 0 0 1 6.800-1', eye: 'M2 12q10-14 20 0-10 14-20 0ZM12 9.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5Z',
  eyeoff: 'M2 12q10-14 20 0-10 14-20 0ZM4 20L20 4', close: 'M6 6l12 12M18 6L6 18', tab: 'M4 20V10l4-6h8l4 6v10M4 11h16', straight: 'M4 12h16M12 8v8M4 6v12M20 6v12', pin: 'M9 3h6l-1 7 4 4H6l4-4ZM12 14v7', page: 'M6 3h9l4 4v14H6ZM15 3v4h4', edit: 'M4 20l1-5L16 4l4 4L9 19Z',
};
const icon = n => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n]}"/></svg>`;
