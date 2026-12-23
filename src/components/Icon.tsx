const P: Record<string, string> = {
  home: 'M3 11l9-8 9 8v10h-6v-6H9v6H3z', compass: 'M12 2a10 10 0 100 20 10 10 0 000-20zm4 6l-2 6-6 2 2-6z', play: 'M7 4l13 8-13 8z', grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01', heart: 'M12 21C5 15 3 12 3 8.500A4.500 4.500 0 0112 6a4.500 4.500 0 019 2.500c0 3.500-2 6.500-9 12.500z', clock: 'M12 2a10 10 0 100 20 10 10 0 000-20zm0 5v5l4 2',
  bell: 'M6 16v-5a6 6 0 0112 0v5l2 2H4zM10 21h4', help: 'M4 14v-2a8 8 0 0116 0v2M4 14h3v6H5zM20 14h-3v6h2z', spark: 'M12 2l2.500 7.500L22 12l-7.500 2.500L12 22l-2.500-7.500L2 12l7.500-2.500z', search: 'M11 4a7 7 0 100 14 7 7 0 000-14zm5 12l5 5', menu: 'M4 6h16M4 12h16M4 18h16'
}
export default function Icon({ name }: { name: string }) {
  return <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[name]} /></svg>
}
