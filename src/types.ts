export type Anime = { id: number; title: string; cover: string; banner?: string; description?: string; genres: string[]; score?: number; episodes?: number; status?: string; season?: string; year?: number; idMal?: number; duration?: number; altTitles?: string[]; official?: { title: string; thumbnail: string; url: string; site: string }[]; published?: boolean; addedAt?: number; locked?: boolean; related?: { id: number; title: string; relation: string }[]; nextEpisode?: number; nextAiringAt?: number }
export type Source = {
  label: string; type: 'file' | 'youtube'; url: string
  provider?: string; videoId?: string; embedUrl?: string; audio?: string; status?: 'ok' | 'broken'; checkedAt?: number
  animeId?: number; seasonId?: number; episode?: number
  format?: 'mp4' | 'hls'; rightsBy?: string; rightsAt?: number
}
export type Episode = { number: number; title: string; airDate?: string; sources: Source[]; subtitle?: string; published: boolean; thumbnail?: string; watchUrl?: string; watchSite?: string }
export type Entry = { animeId: number; title: string; cover: string; episode?: number; position?: number; duration?: number; at: number }
export type User = { uid: string; email: string; name: string; admin: boolean; mod: boolean; blocked: boolean }
export type Doc = { id: string; [k: string]: any }
export type Review = { id: string; animeId: number; uid: string; name: string; text: string; parent: string; at: number }
export type Kind = 'favorites' | 'watchlist' | 'history'
export type Profile = { name?: string; bio?: string; avatar?: string; banner?: string; createdAt?: number }
export type Collection = { id: string; name: string; items: { id: number; title: string; cover: string }[]; at: number }
export type Ticket = { id: string; uid: string; email: string; category: string; message: string; status?: string; reply?: string; at: number }
