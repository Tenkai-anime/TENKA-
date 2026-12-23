export type Anime = { id: number; title: string; cover: string; banner?: string; description?: string; genres: string[]; score?: number; episodes?: number; status?: string; season?: string; year?: number; published?: boolean; addedAt?: number; locked?: boolean; related?: { id: number; title: string; relation: string }[]; nextEpisode?: number; nextAiringAt?: number }
export type Source = { label: string; type: 'file' | 'youtube'; url: string }
export type Episode = { number: number; title: string; airDate?: string; sources: Source[]; subtitle?: string; published: boolean }
export type Entry = { animeId: number; title: string; cover: string; episode?: number; position?: number; duration?: number; at: number }
export type User = { uid: string; email: string; name: string; admin: boolean; mod: boolean; blocked: boolean }
export type Doc = { id: string; [k: string]: any }
export type Review = { id: string; animeId: number; uid: string; name: string; text: string; parent: string; at: number }
export type Kind = 'favorites' | 'watchlist' | 'history'
