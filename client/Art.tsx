import React from 'react'

const round = 'M64 0C151 -4 148 158 64 158C-22 161 -23 3 64 0ZM64 51C44 51 46 110 64 108C82 108 83 51 64 51Z'
const g = 'M119 46L78 60Q74 45 61 49C38 54 41 113 65 113Q80 113 80 99L61 99L61 70L124 68C138 180 -2 191 0 80C-3 -11 95 -26 119 46Z'
const letters = [
  ['translate(223 62) rotate(-10 70 80)', 'M0 152L36 0H99L137 153H85L81 130H54L50 155ZM61 93H76L68 48Z'],
  ['translate(357 38) rotate(-5 45 70)', 'M0 0H53L50 106H95L98 157H0Z'],
  ['translate(449 25) rotate(3 60 80)', g],
  ['translate(575 33) rotate(-3 60 80)', 'M0 0H51V92Q51 113 63 110Q75 110 75 92L74 0H125V96C125 184 0 181 0 96Z'],
  ['translate(700 48) rotate(9 85 80)', 'M0 154L7 2H64L86 64L109 0H164L174 154H121L119 92L100 147H71L54 93L51 154Z'],
  ['translate(267 206) rotate(6 60 80) scale(1.19)', 'M19 0H126V94C128 181 -2 181 0 91L47 84Q47 115 64 108Q73 107 73 91V48H19Z'],
  ['translate(413 201) rotate(-6 70 70) scale(1.15)', round],
  ['translate(559 192) rotate(4 70 80) scale(1.21)', g],
  ['translate(709 210) rotate(-8 65 80) scale(1.1)', round]
]
function Eyes() {
  return <g fill="var(--paper)" strokeWidth="4">
    {[0,35].map(x=><g key={x} transform={'translate('+x+' 0)'}>
      <ellipse rx="19" ry="29"/><ellipse cx="6" cy="3" rx="8" ry="15" fill="currentColor"/>
      <circle cx="8" cy="-5" r="3" stroke="none"/>
    </g>)}
  </g>
}
function Mascot({mint=false}) {
  return <g transform={mint ? 'translate(1110 173) scale(-1 1)' : 'translate(3 142)'}>
    <ellipse cx="123" cy="251" rx="68" ry="8" opacity=".18" fill="currentColor" stroke="none"/>
    <g className={mint?'buddy second':'buddy'}>
      <path d="M94 146Q65 212 101 219M134 144Q141 200 171 192M49 99Q-7 125 34 158M172 94Q222 84 199 43" fill="none" strokeWidth="12"/>
      <g fill="var(--paper)">
        <path d="M75 206Q100 216 114 203Q146 195 150 227Q155 240 142 241H76Q62 239 68 222ZM154 190Q172 181 174 164Q202 145 218 177L175 219Q163 217 154 190Z"/>
        <path d="M67 231H149M168 211L213 167M105 206L109 216M117 204L121 214" fill="none" strokeWidth="4"/>
        <path d="M20 150Q5 169 23 179Q40 194 51 175Q65 155 45 144Q33 137 20 150ZM187 53Q162 43 171 33Q176 27 185 33Q162 8 179 6L195 21Q184 -4 201 0L211 20Q211 0 222 11Q239 39 205 54Z"/>
      </g>
      <g transform={mint?'rotate(-13 110 110)':'rotate(12 110 110)'}>
        <path fill={mint?'var(--mint)':'var(--pink)'} d={mint?
        'M27 157L35 87C43 -9 187 -8 194 86L199 160Q201 196 168 176L147 161Q120 207 91 164Q80 155 64 174Q24 206 27 157Z':
        'M26 104Q-6 50 55 64Q38 2 94 38Q129 -24 144 44Q208 22 181 81Q248 101 183 130Q217 189 151 164Q134 224 98 172Q44 210 51 151Q-15 161 26 104Z'}/>
        <g transform="translate(104 88)"><Eyes/></g>
        {mint ? <path d="M91 123Q124 148 153 119" fill="none"/> :
          <path d="M103 125Q121 134 154 120Q149 157 120 148Q105 144 103 125Z" fill="currentColor"/>}
        <path d="M71 113l-6 9m17-7-5 9m95-19-4 10m14-11-4 9" strokeWidth="4"/>
      </g>
    </g>
  </g>
}

export function Art() {
  return <svg className="art" viewBox="0 0 1120 450" stroke="currentColor" strokeWidth="6" strokeLinejoin="round" strokeLinecap="round" fill="none" aria-hidden="true">
    <path d="M122 89l-12-36m32 43 14-34m-53 48L72 94M953 120l21-32m-3 49 38-9" />
    <path fill="var(--yellow)" d="M905 26Q906 67 942 73Q906 82 902 115Q895 79 862 74Q900 69 905 26Z"/>
    <path fill="var(--paper)" d="M247 335Q252 367 277 370Q249 376 246 406Q239 375 218 372Q245 364 247 335Z"/>
    <g transform="rotate(-3 560 220)" fillRule="evenodd">
      {[true,false].map(shadow=><g key={String(shadow)} transform={shadow?'translate(2 13)':undefined}>
        {letters.map(([transform,d],i)=><path key={i} transform={transform} d={d} strokeWidth={shadow?10:7}
          fill={shadow?'currentColor':i<5?'var(--paper)':'var(--yellow)'}/>)}
      </g>)}
    </g>
    <Mascot/><Mascot mint/>
  </svg>
}
