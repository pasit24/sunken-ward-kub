import { useEffect } from 'react'
import markup from './arcade/layout.html?raw'
import './arcade/style.css'

export default function GuestArcade() {
  useEffect(() => {
    void import('./arcade/main.js')
  }, [])
  return <div dangerouslySetInnerHTML={{ __html: markup }} />
}
