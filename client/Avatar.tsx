import React from 'react'

export function contrast(color:string) {
  const [r,g,b] = color.slice(1).match(/../g)!.map(hex=>{
    const v = parseInt(hex,16)/255
    return v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4
  })
  return r*.2126+g*.7152+b*.0722 > .179 ? '#000' : '#fff'
}

export function Avatar({color}:{color:string}) {
  return <svg className="avatar" aria-hidden="true" viewBox="0 0 80 80"
    style={{background:color,fill:contrast(color)}}>
    <circle cx="40" cy="28" r="16"/>
    <path d="M8 80C8 35 72 35 72 80Z"/>
  </svg>
}
