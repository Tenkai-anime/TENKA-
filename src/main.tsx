import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.tsx'
import { reportError } from './data/store.ts'
import './style.css'
window.addEventListener('error', e => reportError(e.message))
window.addEventListener('unhandledrejection', e => reportError(String(e.reason)))
createRoot(document.getElementById('root')!).render(<BrowserRouter><App /></BrowserRouter>)
