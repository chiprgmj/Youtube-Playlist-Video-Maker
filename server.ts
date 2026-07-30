import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';
import { exec } from 'child_process';
import fs from 'fs';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '50mb' }));

// Ensure downloads folder exists and serve statically
const downloadsDir = path.join(__dirname, 'downloads');
if (!fs.existsSync(downloadsDir)) {
  fs.mkdirSync(downloadsDir, { recursive: true });
}
app.use('/media/downloads', express.static(downloadsDir));

// Utility: ISO 8601 Duration string (PT3M45S) to seconds
function parseIso8601Duration(duration: string): number {
  const match = duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 180;
  const hours = parseInt(match[1] || '0', 10);
  const minutes = parseInt(match[2] || '0', 10);
  const seconds = parseInt(match[3] || '0', 10);
  return hours * 3600 + minutes * 60 + seconds;
}

// Utility: Parse Title & Artist from YouTube raw titles with channel fallback
function parseArtistAndTitle(rawTitle: string, channelFallback?: string): { title: string; artist: string } {
  // Remove leading numbers e.g. "01. ", "1 - "
  let cleaned = rawTitle
    .replace(/^(\d{1,2}\.|\d{1,2}\s*-\s*)/, '')
    .replace(/\[(MV|M\/V|Official|Visualizer|Live|Lyric|Lyrics|Audio|HD|4K|Special Video|Performance Video)\]/gi, '')
    .replace(/\((Official|Music Video|Audio|Video|Lyrics|Lyric|Visualizer|Live|MV|M\/V|HD|4K)\)/gi, '')
    .replace(/\[(가사|자막)\]|\((가사|자막)\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Try separators: ' - ', ' – ', ' — ', ' | ', ' : ', ' _ '
  const separators = [' - ', ' – ', ' — ', ' | ', ' : ', ' _ '];
  for (const sep of separators) {
    if (cleaned.includes(sep)) {
      const parts = cleaned.split(sep);
      const possibleArtist = parts[0].trim();
      const possibleTitle = parts.slice(1).join(sep).trim();
      if (possibleArtist && possibleTitle) {
        return { artist: possibleArtist, title: possibleTitle };
      }
    }
  }

  // Fallback to channel title or videoOwnerChannelTitle if available
  let cleanedChannel = channelFallback ? channelFallback.replace(/ - Topic| Official|VEVO|MUSIC/gi, '').trim() : '';

  if (cleanedChannel && !/youtube/i.test(cleanedChannel) && !/unknown/i.test(cleanedChannel)) {
    return { artist: cleanedChannel, title: cleaned };
  }

  return { artist: 'Unknown Artist', title: cleaned };
}

// Fetch YouTube Playlist via YouTube Data API v3
async function fetchYouTubePlaylist(playlistId: string, apiKey: string) {
  // 1. Fetch Playlist Metadata (Title)
  let playlistTitle = 'YouTube Playlist';
  try {
    const metaUrl = `https://www.googleapis.com/youtube/v3/playlists?part=snippet&id=${playlistId}&key=${apiKey}`;
    const metaRes = await fetch(metaUrl);
    if (metaRes.ok) {
      const metaData = await metaRes.json();
      if (metaData.items && metaData.items.length > 0) {
        playlistTitle = metaData.items[0].snippet?.title || playlistTitle;
      }
    }
  } catch (e) {
    console.warn('Failed to fetch playlist metadata title, using default/fallback', e);
  }

  // 2. Fetch Playlist Items
  const url = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&maxResults=50&playlistId=${playlistId}&key=${apiKey}`;
  const res = await fetch(url);
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData?.error?.message || `YouTube API returned status ${res.status}`);
  }
  const data = await res.json();
  const items = data.items || [];

  if (items.length === 0) {
    throw new Error('유튜브 플레이리스트에서 영상을 찾을 수 없습니다.');
  }

  // Get Video Durations
  const videoIds = items.map((i: any) => i.contentDetails?.videoId).filter(Boolean).join(',');
  let durationMap: Record<string, number> = {};

  if (videoIds) {
    const videoUrl = `https://www.googleapis.com/youtube/v3/videos?part=contentDetails,snippet&id=${videoIds}&key=${apiKey}`;
    const videoRes = await fetch(videoUrl);
    if (videoRes.ok) {
      const videoData = await videoRes.json();
      (videoData.items || []).forEach((v: any) => {
        durationMap[v.id] = parseIso8601Duration(v.contentDetails?.duration || '');
      });
    }
  }

  const tracks = items.map((item: any, idx: number) => {
    const snippet = item.snippet;
    const rawTitle = snippet?.title || `Track ${idx + 1}`;
    const channelFallback = snippet?.videoOwnerChannelTitle || snippet?.channelTitle || snippet?.playlistOwnerChannelTitle;
    const { title, artist } = parseArtistAndTitle(rawTitle, channelFallback);
    const videoId = item.contentDetails?.videoId;
    const duration = durationMap[videoId] || 180;

    return {
      id: `yt-${videoId || idx}-${Date.now()}`,
      title,
      artist,
      duration,
      youtubeUrl: videoId ? `https://www.youtube.com/watch?v=${videoId}` : undefined,
      genre: 'YouTube Import',
      bitrate: 1411,
      audioFormat: 'WAV',
    };
  });

  if (playlistTitle === 'YouTube Playlist' && items[0]?.snippet?.channelTitle) {
    playlistTitle = `${items[0].snippet.channelTitle} Playlist`;
  }

  return {
    playlistTitle,
    playlistDescription: `YouTube Data API를 통해 정상 수집된 총 ${tracks.length}곡의 플레이리스트입니다.`,
    coverPrompt: `Aesthetic wallpaper artwork for ${playlistTitle}, cozy mood, 16:9 ratio, high resolution`,
    tracks,
    sourceMethod: 'YouTube Data API v3',
  };
}

// Fetch Spotify Playlist via Spotify Web API
async function fetchSpotifyPlaylist(playlistId: string, clientId: string, clientSecret: string) {
  // 1. Get Client Credentials Access Token
  const authHeader = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const tokenRes = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      'Authorization': `Basic ${authHeader}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });

  if (!tokenRes.ok) {
    throw new Error('Spotify API 인증(Access Token) 발급에 실패했습니다. Client ID/Secret을 확인해 주세요.');
  }
  const tokenData = await tokenRes.json();
  const accessToken = tokenData.access_token;

  // 2. Fetch Playlist Info & Tracks
  const playlistRes = await fetch(`https://api.spotify.com/v1/playlists/${playlistId}`, {
    headers: { 'Authorization': `Bearer ${accessToken}` },
  });

  if (!playlistRes.ok) {
    throw new Error(`Spotify Playlist API 호출 실패 (상태: ${playlistRes.status})`);
  }

  const playlistData = await playlistRes.json();
  const rawItems = playlistData.tracks?.items || [];

  const tracks = rawItems.map((item: any, idx: number) => {
    const track = item.track;
    if (!track) return null;
    const title = track.name || `Track ${idx + 1}`;
    const artist = track.artists?.map((a: any) => a.name).join(', ') || 'Unknown Artist';
    const duration = Math.round((track.duration_ms || 180000) / 1000);

    return {
      id: `sp-${track.id || idx}-${Date.now()}`,
      title,
      artist,
      duration,
      genre: 'Spotify Import',
      bitrate: 1411,
      audioFormat: 'WAV',
    };
  }).filter(Boolean);

  return {
    playlistTitle: playlistData.name || 'Spotify Playlist',
    playlistDescription: playlistData.description || `Spotify API를 통해 동기화된 ${tracks.length}곡 리스트입니다.`,
    coverPrompt: `Aesthetic album cover art for ${playlistData.name || 'Music Playlist'}, vibrant lighting, 16:9 ratio`,
    tracks,
    sourceMethod: 'Spotify Web API',
  };
}

// API Endpoint 1: Parse Spotify / YouTube link or prompt into structured playlist tracks
app.post('/api/playlist/parse', async (req, res) => {
  try {
    const { urlOrPrompt } = req.body;
    if (!urlOrPrompt || typeof urlOrPrompt !== 'string') {
      res.status(400).json({ error: 'URL 또는 검색어를 입력해 주세요.' });
      return;
    }

    const input = urlOrPrompt.trim();

    // Check YouTube Playlist URL
    const ytPlaylistMatch = input.match(/[?&]list=([a-zA-Z0-9_-]+)/);
    const isYouTubeUrl = input.includes('youtube.com') || input.includes('youtu.be');
    const rawYoutubeApiKey = process.env.YOUTUBE_API_KEY || process.env.VITE_YOUTUBE_API_KEY;
    const youtubeApiKey = rawYoutubeApiKey ? rawYoutubeApiKey.trim().replace(/^["']|["']$/g, '') : undefined;

    if (isYouTubeUrl || ytPlaylistMatch) {
      if (!ytPlaylistMatch) {
        res.status(400).json({ error: '올바른 유튜브 플레이리스트 URL이 아닙니다. (?list=... 포함 필수)' });
        return;
      }
      if (!youtubeApiKey) {
        res.status(400).json({ error: '유튜브 API 키(YOUTUBE_API_KEY)가 설정되어 있지 않아 플레이리스트 정보를 불러올 수 없습니다. API 키를 등록해 주세요.' });
        return;
      }
      const playlistId = ytPlaylistMatch[1];
      try {
        const ytResult = await fetchYouTubePlaylist(playlistId, youtubeApiKey);
        res.json(ytResult);
        return;
      } catch (ytErr: any) {
        res.status(500).json({ error: `유튜브 플레이리스트 수집 실패: ${ytErr.message}` });
        return;
      }
    }

    // Check Spotify Playlist URL
    const spotifyPlaylistMatch = input.match(/spotify\.com\/playlist\/([a-zA-Z0-9]+)/);
    const isSpotifyUrl = input.includes('spotify.com');
    const spotifyClientId = process.env.SPOTIFY_CLIENT_ID;
    const spotifyClientSecret = process.env.SPOTIFY_CLIENT_SECRET;

    if (isSpotifyUrl || spotifyPlaylistMatch) {
      if (!spotifyPlaylistMatch) {
        res.status(400).json({ error: '올바른 스포티파이 플레이리스트 URL이 아닙니다.' });
        return;
      }
      if (!spotifyClientId || !spotifyClientSecret) {
        res.status(400).json({ error: '스포티파이 API 인증 키(SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET)가 설정되어 있지 않아 정보를 불러올 수 없습니다. API 키를 등록해 주세요.' });
        return;
      }
      const playlistId = spotifyPlaylistMatch[1];
      try {
        const spotifyResult = await fetchSpotifyPlaylist(playlistId, spotifyClientId, spotifyClientSecret);
        res.json(spotifyResult);
        return;
      } catch (spErr: any) {
        res.status(500).json({ error: `스포티파이 플레이리스트 수집 실패: ${spErr.message}` });
        return;
      }
    }

    // If neither YouTube nor Spotify URL
    res.status(400).json({ error: '유효한 유튜브(?list=...) 또는 스포티파이(spotify.com/playlist/...) 플레이리스트 URL을 입력해 주세요.' });
    return;
  } catch (err: any) {
    console.error('Error parsing playlist:', err);
    res.status(500).json({ error: err.message || '플레이리스트 정보를 파싱하는 데 실패했습니다.' });
  }
});

// Helper function for Fisher-Yates PRNG seeded shuffle
function seededShuffle<T>(arr: T[], seed: number): T[] {
  const result = [...arr];
  let s = Math.abs(seed) || 12345;
  for (let i = result.length - 1; i > 0; i--) {
    s = (s * 9301 + 49297) % 233280;
    const j = Math.floor((s / 233280) * (i + 1));
    const temp = result[i];
    result[i] = result[j];
    result[j] = temp;
  }
  return result;
}

// API Endpoint 3: Real-Time Dynamic Image Search Engine
app.get('/api/images/search', async (req, res) => {
  try {
    const rawQuery = (req.query.query as string || 'music playlist aesthetic').trim();
    const reqPage = Math.max(1, parseInt((req.query.page as string || '1'), 10));
    const reqSeed = parseInt((req.query.seed as string || Date.now().toString()), 10);

    // Dictionary for common Korean to English keywords
    const krToEnMap: Record<string, string> = {
      '도쿄': 'tokyo japan city',
      '일본': 'japan aesthetic',
      '교토': 'kyoto japan',
      '후지산': 'mount fuji japan',
      '고양이': 'cute cat kitten',
      '강아지': 'cute dog puppy',
      '바다': 'ocean sea beach',
      '노을': 'sunset sky glow',
      '하늘': 'sky clouds',
      '우주': 'space galaxy cosmos',
      '음악': 'music vinyl record',
      '카페': 'cozy coffee shop',
      '커피': 'espresso coffee',
      '비': 'rain rainy window',
      '숲': 'deep forest trees',
      '산': 'mountain peak landscape',
      '야경': 'night city lights skyline',
      '자동차': 'sports car automobile',
      '차': 'car vehicle',
      '꽃': 'flower blossom bloom',
      '사이버펑크': 'cyberpunk neon city',
      '네온': 'neon lights street',
      '피아노': 'piano keyboard',
      '기타': 'acoustic guitar',
      '달': 'full moon night sky',
      'kpop': 'kpop concert stage',
      '케이팝': 'kpop idol stage',
      '에펠탑': 'eiffel tower paris',
      '파리': 'paris france city',
      '뉴욕': 'new york city skyline',
      '런던': 'london city big ben',
    };

    let englishQuery = rawQuery;
    const lowerRaw = rawQuery.toLowerCase();
    for (const [kr, en] of Object.entries(krToEnMap)) {
      if (lowerRaw.includes(kr)) {
        englishQuery = en;
        break;
      }
    }

    const liveResults: Array<{ id: string; name: string; url: string; tag: string }> = [];

    // Method 1. Try Unsplash Public NAPI with page & seed shuffle
    try {
      const unsplashPage = ((reqPage - 1) % 10) + 1;
      const napiUrl = `https://unsplash.com/napi/search/photos?query=${encodeURIComponent(englishQuery)}&page=${unsplashPage}&per_page=30`;
      const napiRes = await fetch(napiUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
          'Accept': 'application/json',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });

      if (napiRes.ok) {
        const napiData = await napiRes.json();
        if (napiData.results && napiData.results.length > 0) {
          // Shuffle with PRNG seed so every click yields different ordering
          const shuffledNapi = seededShuffle(napiData.results, reqSeed) as any[];

          for (const item of shuffledNapi) {
            if (item.urls?.regular || item.urls?.full || item.urls?.small) {
              const imgUrl = item.urls.regular || item.urls.full || item.urls.small;
              liveResults.push({
                id: `unsplash-live-${item.id}-${reqSeed}`,
                name: item.alt_description || item.description || `${rawQuery} Photo`,
                url: imgUrl,
                tag: item.user?.name ? `@${item.user.name}` : rawQuery,
              });
            }
          }
        }
      }
    } catch (e) {
      console.warn('[Unsplash Live Search] NAPI attempt failed:', e);
    }

    // Method 2. Try Wikimedia Commons Open API for real photos matching query
    if (liveResults.length < 6) {
      try {
        const wikiSearchQuery = `${englishQuery} filetype:bitmap`;
        const wikiUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(wikiSearchQuery)}&gsrnamespace=6&gsrlimit=20&prop=imageinfo&iiprop=url|mime&format=json&origin=*`;
        const wikiRes = await fetch(wikiUrl, {
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0' },
        });

        if (wikiRes.ok) {
          const wikiData = await wikiRes.json();
          if (wikiData.query && wikiData.query.pages) {
            const pages = Object.values(wikiData.query.pages) as any[];
            const shuffledPages = seededShuffle(pages, reqSeed);
            for (const p of shuffledPages) {
              const info = p.imageinfo?.[0];
              if (info && info.url && info.mime && info.mime.startsWith('image/')) {
                const urlLower = info.url.toLowerCase();
                if (urlLower.endsWith('.jpg') || urlLower.endsWith('.jpeg') || urlLower.endsWith('.png') || urlLower.endsWith('.webp')) {
                  const titleClean = p.title ? p.title.replace(/^File:/i, '').replace(/\.[^/.]+$/, '') : rawQuery;
                  liveResults.push({
                    id: `wiki-${p.pageid}-${reqSeed}`,
                    name: `${rawQuery} - ${titleClean.slice(0, 30)}`,
                    url: info.url,
                    tag: 'Wikimedia',
                  });
                }
              }
            }
          }
        }
      } catch (e) {
        console.warn('[Wikimedia Search] attempt failed:', e);
      }
    }

    // Method 3. High Quality Fast Unsplash Source Fallback (guaranteed instantly loading images with keyword & seed)
    const fallbackPhotoIds = [
      '1518609878373-06d740f60d8b', '1511671782779-c97d3d27a1d4', '1514525253161-7a46d19cd819',
      '1508700115892-45ecd05ae2ad', '1470225620780-dba8ba36b745', '1493225457124-a3eb161ffa5f',
      '1511379938547-c1f69419868d', '1501386761578-eac5c94b800a', '1465847899084-d164df4dedc6',
      '1526470608268-f674ce90ebd4', '1507525428034-b723cf961d3e', '1519681393784-d120267933ba',
      '1492691527719-9d1e07e534b4', '1480714378408-67cf0d13bc1b', '1519501025264-65ba15a82390',
      '1493976040374-85c8e12f0c0e', '1503023345310-bd7c1de61c7d', '1534447677768-be436bb09401'
    ];
    const shuffledFallbacks = seededShuffle(fallbackPhotoIds, reqSeed + reqPage * 77);

    while (liveResults.length < 6) {
      const idx = liveResults.length;
      const pid = shuffledFallbacks[idx % shuffledFallbacks.length];
      const sig = (reqSeed + idx * 31 + reqPage * 101) % 9999;
      liveResults.push({
        id: `unsplash-fallback-${pid}-${sig}`,
        name: `${rawQuery} 추천 고화질 이미지 #${idx + 1}`,
        url: `https://images.unsplash.com/photo-${pid}?auto=format&fit=crop&w=1200&q=80&sig=${sig}`,
        tag: rawQuery,
      });
    }

    // Return top 6 unique items
    const finalResults = liveResults.slice(0, 6);

    res.json({ query: rawQuery, page: reqPage, results: finalResults });
  } catch (err: any) {
    console.error('Error in image search endpoint:', err);
    res.status(500).json({ error: '이미지를 검색하지 못했습니다.' });
  }
});

// Helper: Download audio stream from URL and save to local downloadsDir
async function saveAudioStream(streamUrl: string, filenameId: string, extHint: string = 'mp3'): Promise<{ audioUrl: string; format: string }> {
  const response = await fetch(streamUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch audio stream: ${response.statusText}`);
  }

  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  
  // Determine file extension
  let ext = extHint;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('audio/webm') || contentType.includes('webm')) ext = 'webm';
  else if (contentType.includes('audio/mp4') || contentType.includes('m4a')) ext = 'm4a';
  else if (contentType.includes('audio/mpeg') || contentType.includes('mp3')) ext = 'mp3';
  else if (contentType.includes('audio/ogg') || contentType.includes('opus')) ext = 'opus';

  const fileName = `${filenameId}.${ext}`;
  const filePath = path.join(downloadsDir, fileName);
  fs.writeFileSync(filePath, buffer);

  return { audioUrl: `/media/downloads/${fileName}`, format: ext.toUpperCase() };
}

// Cookie file helper for YouTube yt-dlp authentication
const cookiesTxtPath = path.join(process.cwd(), 'cookies.txt');
const altCookiesTxtPath = path.join(process.cwd(), 'youtube_cookies.txt');

function getCookieFilePath(): string | null {
  if (process.env.YOUTUBE_COOKIES_CONTENT && !fs.existsSync(cookiesTxtPath)) {
    try {
      fs.writeFileSync(cookiesTxtPath, process.env.YOUTUBE_COOKIES_CONTENT, 'utf-8');
      console.log('[Cookies] Auto-created cookies.txt from process.env.YOUTUBE_COOKIES_CONTENT');
    } catch (e: any) {
      console.error('[Cookies] Failed to write env cookies:', e.message);
    }
  }

  if (process.env.YOUTUBE_COOKIES_PATH && fs.existsSync(process.env.YOUTUBE_COOKIES_PATH)) {
    return process.env.YOUTUBE_COOKIES_PATH;
  }
  if (fs.existsSync(cookiesTxtPath)) {
    return cookiesTxtPath;
  }
  if (fs.existsSync(altCookiesTxtPath)) {
    return altCookiesTxtPath;
  }
  return null;
}

// API Endpoints for Cookie Management
app.get('/api/youtube/cookies', (req, res) => {
  const cookiePath = getCookieFilePath();
  if (cookiePath && fs.existsSync(cookiePath)) {
    const stats = fs.statSync(cookiePath);
    res.json({
      hasCookies: true,
      path: cookiePath,
      size: stats.size,
      updatedAt: stats.mtime,
    });
  } else {
    res.json({ hasCookies: false });
  }
});

app.post('/api/youtube/cookies', express.text({ limit: '10mb' }), (req, res) => {
  try {
    let content = typeof req.body === 'string' ? req.body : req.body.cookiesContent;
    if (!content || typeof content !== 'string' || content.trim().length === 0) {
      res.status(400).json({ error: '올바른 쿠키 텍스트 내용이 필요합니다.' });
      return;
    }

    content = content.trim();

    // If input is raw header string like "VISITOR_INFO1_LIVE=xxx; SID=yyy;" or document.cookie
    if (!content.startsWith('# Netscape HTTP Cookie File')) {
      const expiry = Math.floor(Date.now() / 1000) + 86400 * 365; // 1 year
      const pairs = content.split(';').map(p => p.trim()).filter(Boolean);
      
      const convertedLines: string[] = [
        '# Netscape HTTP Cookie File',
        '# HttpOnly_youtube.com\tTRUE\t/\tFALSE\t' + expiry + '\tLOGIN_INFO\tautogenerated',
      ];

      for (const pair of pairs) {
        const eqIdx = pair.indexOf('=');
        if (eqIdx > 0) {
          const name = pair.substring(0, eqIdx).trim();
          const val = pair.substring(eqIdx + 1).trim();
          if (name && val) {
            convertedLines.push(`.youtube.com\tTRUE\t/\tFALSE\t${expiry}\t${name}\t${val}`);
          }
        }
      }

      if (convertedLines.length > 2) {
        content = convertedLines.join('\n');
        console.log(`[Cookies] Converted raw cookie string into Netscape format (${convertedLines.length - 2} cookies)`);
      }
    }

    fs.writeFileSync(cookiesTxtPath, content, 'utf-8');
    console.log(`[Cookies] Successfully updated cookies.txt (${content.length} bytes)`);
    res.json({ success: true, message: '쿠키가 성공적으로 저장되었습니다.', size: content.length });
  } catch (err: any) {
    console.error('[Cookies] Save error:', err);
    res.status(500).json({ error: '쿠키 파일 저장 중 오류 발생: ' + err.message });
  }
});

app.delete('/api/youtube/cookies', (req, res) => {
  try {
    if (fs.existsSync(cookiesTxtPath)) fs.unlinkSync(cookiesTxtPath);
    if (fs.existsSync(altCookiesTxtPath)) fs.unlinkSync(altCookiesTxtPath);
    res.json({ success: true, message: '쿠키가 삭제되었습니다.' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Helper 1: Extract audio using Cobalt API
async function downloadViaCobalt(targetUrl: string, filenameId: string): Promise<{ audioUrl: string; format: string }> {
  console.log(`[Cobalt API] Attempting audio extraction for ${targetUrl}`);
  const cobaltInstances = ['https://api.cobalt.tools/api/json'];
  
  for (const instance of cobaltInstances) {
    try {
      const res = await fetch(instance, {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
        },
        body: JSON.stringify({
          url: targetUrl,
          downloadMode: 'audio',
          audioFormat: 'mp3',
        }),
        signal: AbortSignal.timeout(5000),
      });

      if (!res.ok) continue;
      const data = await res.json();
      const directAudioUrl = data.url || data.audio;
      
      if (directAudioUrl) {
        console.log(`[Cobalt API] Success! Direct audio stream found.`);
        return await saveAudioStream(directAudioUrl, filenameId, 'mp3');
      }
    } catch (e: any) {
      // Proceed to next instance quietly
    }
  }
  throw new Error('Cobalt API audio extraction failed');
}

// Helper 2: Extract audio using Piped API
async function downloadViaPiped(videoId: string, filenameId: string): Promise<{ audioUrl: string; format: string }> {
  console.log(`[Piped API] Attempting audio stream extraction for videoId: ${videoId}`);
  const pipedInstances = [
    'https://pipedapi.kavin.rocks',
    'https://pipedapi.privacy.com.de',
    'https://api-piped.mha.fi',
  ];

  for (const domain of pipedInstances) {
    try {
      const res = await fetch(`${domain}/streams/${videoId}`, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) continue;

      const data = await res.json();
      const audioStreams = data.audioStreams || [];
      
      // Sort audio streams by bitrate descending
      audioStreams.sort((a: any, b: any) => (parseInt(b.bitrate || '0') - parseInt(a.bitrate || '0')));

      if (audioStreams.length > 0 && audioStreams[0].url) {
        const bestAudio = audioStreams[0];
        console.log(`[Piped API] Success via ${domain}! Bitrate: ${bestAudio.bitrate}`);
        const mime = bestAudio.mimeType || '';
        const ext = mime.includes('webm') ? 'webm' : mime.includes('m4a') || mime.includes('mp4') ? 'm4a' : 'mp3';
        return await saveAudioStream(bestAudio.url, filenameId, ext);
      }
    } catch (e: any) {
      // Quiet fail to try next instance
    }
  }
  throw new Error('Piped API audio extraction failed');
}

// Helper 3: Extract audio using Invidious Instances
async function downloadViaInvidious(videoId: string, filenameId: string): Promise<{ audioUrl: string; format: string }> {
  console.log(`[Invidious API] Attempting audio stream extraction for videoId: ${videoId}`);
  const invidiousInstances = [
    'https://inv.tux.pizza',
    'https://invidious.nerdvpn.de',
  ];

  for (const domain of invidiousInstances) {
    try {
      const res = await fetch(`${domain}/api/v1/videos/${videoId}`, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) continue;

      const data = await res.json();
      const adaptiveFormats = data.adaptiveFormats || [];
      
      // Find highest bitrate audio format
      const audioFormats = adaptiveFormats
        .filter((f: any) => f.type && f.type.startsWith('audio/'))
        .sort((a: any, b: any) => (parseInt(b.bitrate || '0') - parseInt(a.bitrate || '0')));

      if (audioFormats.length > 0 && audioFormats[0].url) {
        const bestAudio = audioFormats[0];
        console.log(`[Invidious API] Success via ${domain}! Bitrate: ${bestAudio.bitrate}`);
        const ext = bestAudio.type.includes('webm') ? 'webm' : bestAudio.type.includes('mp4') ? 'm4a' : 'mp3';
        return await saveAudioStream(bestAudio.url, filenameId, ext);
      }
    } catch (e: any) {
      // Quiet fail to try next instance
    }
  }
  throw new Error('Invidious API audio extraction failed');
}

// Helper: Search video ID via Piped API
async function searchVideoViaPiped(query: string): Promise<string | null> {
  const pipedInstances = [
    'https://pipedapi.kavin.rocks',
    'https://pipedapi.privacy.com.de',
  ];
  for (const domain of pipedInstances) {
    try {
      const res = await fetch(`${domain}/search?q=${encodeURIComponent(query)}&filter=music_songs`, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(3500),
      });
      if (!res.ok) continue;
      const data = await res.json();
      const items = data.items || [];
      const firstStream = items.find((item: any) => item.type === 'stream' && item.url);
      if (firstStream) {
        const match = firstStream.url.match(/(?:v=|\/watch\?v=)([a-zA-Z0-9_-]{11})/);
        return match ? match[1] : firstStream.url.replace('/watch?v=', '');
      }
    } catch (e: any) {
      // Quiet fail to try next instance
    }
  }
  return null;
}

// Helper: Master audio extraction manager with multi-engine fallback
async function downloadAudioWithFallback(target: string, filenameId: string, fallbackSearch?: string): Promise<{ audioUrl: string; format: string }> {
  // Check if file already exists in cache
  const existingFiles = fs.readdirSync(downloadsDir).filter(f => f.startsWith(filenameId + '.'));
  if (existingFiles.length > 0) {
    const existing = existingFiles[0];
    const ext = path.extname(existing).replace('.', '').toUpperCase();
    return { audioUrl: `/media/downloads/${existing}`, format: ext };
  }

  // Extract YouTube Video ID if present
  let videoId: string | null = null;
  const match = target.match(/(?:v=|\/embed\/|\/shorts\/|youtu\.be\/|\/v\/)([a-zA-Z0-9_-]{11})/);
  if (match && match[1]) {
    videoId = match[1];
  }

  // If no videoId directly from target URL, but we have search query (e.g. artist + song name)
  if (!videoId && (target.startsWith('ytsearch1:') || fallbackSearch)) {
    const query = fallbackSearch || target.replace('ytsearch1:', '');
    console.log(`[Piped Search] Searching video ID for query: "${query}"`);
    const searchedId = await searchVideoViaPiped(query);
    if (searchedId) {
      videoId = searchedId;
      console.log(`[Piped Search] Found video ID: ${videoId}`);
    }
  }

  // Engine 1: yt-dlp (Primary & fastest engine using local/system binary & cookies)
  try {
    return await downloadViaYtDlp(target, filenameId, fallbackSearch);
  } catch (err: any) {
    console.log('[Fallback Pipeline] yt-dlp failed. Trying Piped API...', err?.message || err);
  }

  // Engine 2: Piped API
  if (videoId) {
    try {
      return await downloadViaPiped(videoId, filenameId);
    } catch (err: any) {
      console.log('[Fallback Pipeline] Piped API failed. Trying Cobalt API...');
    }
  }

  // Engine 3: Cobalt API
  try {
    const cobaltTarget = videoId ? `https://www.youtube.com/watch?v=${videoId}` : target;
    return await downloadViaCobalt(cobaltTarget, filenameId);
  } catch (err: any) {
    console.log('[Fallback Pipeline] Cobalt API failed. Trying Invidious API...');
  }

  // Engine 4: Invidious API
  if (videoId) {
    try {
      return await downloadViaInvidious(videoId, filenameId);
    } catch (err: any) {
      console.log('[Fallback Pipeline] Invidious API failed.');
    }
  }

  const cookiePath = getCookieFilePath();
  const hasCookieMessage = cookiePath ? '설정된 쿠키가 만료되었거나 올바르지 않을 수 있습니다.' : 'YouTube 로봇 확인(429/Sign-in) 차단을 우회하기 위해 [YouTube 쿠키 설정]에서 cookies.txt를 등록해주세요.';
  throw new Error(`모든 추출 엔진이 차단되었습니다. ${hasCookieMessage}`);
}

// Helper: Download via yt-dlp with cookie authentication and multiple client bypasses
async function downloadViaYtDlp(target: string, filenameId: string, fallbackSearch?: string): Promise<{ audioUrl: string; format: string }> {
  return new Promise((resolve, reject) => {
    const outputPattern = path.join(downloadsDir, `${filenameId}.%(ext)s`);
    const isWin = process.platform === 'win32';
    const localBinaryName = isWin ? 'yt-dlp.exe' : 'yt-dlp';
    const ytDlpPath = path.join(__dirname, localBinaryName);

    if (fs.existsSync(ytDlpPath) && !isWin) {
      try {
        fs.chmodSync(ytDlpPath, 0o755);
      } catch (e: any) {
        console.warn('[yt-dlp] chmod failed:', e.message);
      }
    }

    const cookiePath = getCookieFilePath();

    const runCmd = (cmdTarget: string, clientIndex: number = 0, binaryChoice: string = fs.existsSync(ytDlpPath) ? `"${ytDlpPath}"` : 'yt-dlp') => {
      const clients = [
        'android,web',
        'ios,web',
        'mweb,tvhtml5',
        'ios,web_embedded',
        'tv,mweb',
        'web_creator,mweb'
      ];
      const currentClient = clients[clientIndex] || 'android,web';

      let cookieFlag = '';
      if (cookiePath && fs.existsSync(cookiePath)) {
        cookieFlag = `--cookies "${cookiePath}"`;
      }

      const cmd = `${binaryChoice} ${cookieFlag} --extractor-args "youtube:player_client=${currentClient}" -f "ba/b" -x --no-playlist -o "${outputPattern}" "${cmdTarget}"`;
      console.log(`[yt-dlp] Executing (Client: ${currentClient}, Binary: ${binaryChoice}): ${cmdTarget}`);

      exec(cmd, { timeout: 120000 }, (error, stdout, stderr) => {
        const cleanStderr = (stderr || '')
          .split('\n')
          .filter(line => !line.includes('Deprecated Feature') && !line.includes('WARNING:'))
          .join('\n')
          .trim();

        if (error) {
          const errText = cleanStderr || error.message;
          console.error(`yt-dlp error (client ${currentClient}):`, errText);

          // Check if audio file was actually downloaded despite postprocessing error (e.g. missing ffmpeg)
          const downloadedFiles = fs.readdirSync(downloadsDir).filter(f => f.startsWith(filenameId + '.'));
          if (downloadedFiles.length > 0) {
            const match = downloadedFiles[0];
            const ext = path.extname(match).replace('.', '').toUpperCase();
            console.log(`[yt-dlp] Audio file successfully retrieved despite error/warning: ${match}`);
            return resolve({ audioUrl: `/media/downloads/${match}`, format: ext });
          }

          // If ffmpeg/ffprobe is missing on Windows, retry direct audio download without -x conversion
          if ((errText.includes('ffmpeg') || errText.includes('ffprobe')) && cmd.includes('-x')) {
            console.log('[yt-dlp] ffmpeg missing. Retrying with direct audio download (no ffmpeg required)...');
            const directCmd = `${binaryChoice} ${cookieFlag} --extractor-args "youtube:player_client=${currentClient}" -f "ba/b" --no-playlist -o "${outputPattern}" "${cmdTarget}"`;
            return exec(directCmd, { timeout: 120000 }, () => {
              const files = fs.readdirSync(downloadsDir).filter(f => f.startsWith(filenameId + '.'));
              if (files.length > 0) {
                const match = files[0];
                const ext = path.extname(match).replace('.', '').toUpperCase();
                return resolve({ audioUrl: `/media/downloads/${match}`, format: ext });
              }
              return reject(new Error('ffmpeg이 설치되어 있지 않고 직다운로드에 실패했습니다.'));
            });
          }

          // If local binary failed (e.g. wrong OS format, missing .exe, permission error, not recognized command), retry with system 'yt-dlp'
          const isLocalBinaryError = binaryChoice !== 'yt-dlp' && (
            errText.includes('Permission denied') ||
            errText.includes('SyntaxError') ||
            errText.includes('내부 또는 외부 명령') ||
            errText.includes('is not recognized') ||
            errText.includes('ENOENT') ||
            error.code === 126 ||
            error.code === 127
          );

          if (isLocalBinaryError) {
            console.log('[yt-dlp] Local binary execution failed. Retrying with system yt-dlp...');
            return runCmd(cmdTarget, clientIndex, 'yt-dlp');
          }

          const isBotBlocked = cleanStderr.includes('Sign in to confirm') || cleanStderr.includes('bot') || cleanStderr.includes('429') || cleanStderr.includes('HTTP Error 429');

          if (isBotBlocked && clientIndex < clients.length - 1) {
            console.log(`YouTube client ${currentClient} blocked. Retrying with next client combination...`);
            return runCmd(cmdTarget, clientIndex + 1, binaryChoice);
          }

          if (isBotBlocked && fallbackSearch && !cmdTarget.startsWith('ytsearch1:')) {
            console.log(`YouTube direct link bot-blocked. Retrying via search query: ${fallbackSearch}`);
            return runCmd(`ytsearch1:${fallbackSearch}`, 0);
          }

          return reject(new Error(`yt-dlp 추출 실패: ${errText}`));
        }

        const files = fs.readdirSync(downloadsDir).filter(f => f.startsWith(filenameId + '.'));
        if (files.length > 0) {
          const match = files[0];
          const ext = path.extname(match).replace('.', '').toUpperCase();
          resolve({ audioUrl: `/media/downloads/${match}`, format: ext });
        } else {
          reject(new Error('생성된 오디오 파일을 찾을 수 없습니다.'));
        }
      });
    };

    runCmd(target);
  });
}

// API Endpoint 4: Download Audio Track via yt-dlp (Single or Batch)
app.post('/api/playlist/download-audio', async (req, res) => {
  try {
    const { trackId, targetUrl, title, artist } = req.body;
    if (!trackId) {
      res.status(400).json({ error: 'trackId가 필요합니다.' });
      return;
    }

    const sanitizedId = String(trackId).replace(/[^a-zA-Z0-9가-힣_-]/g, '_');
    let target = targetUrl;
    const fallbackSearch = (artist || title) ? `${artist ? artist + ' ' : ''}${title || ''}` : undefined;

    if (!target) {
      if (!title) {
        res.status(400).json({ error: 'targetUrl 또는 곡 제목(title)이 필요합니다.' });
        return;
      }
      target = `ytsearch1:${fallbackSearch}`;
    }

    const { audioUrl, format } = await downloadAudioWithFallback(target, sanitizedId, fallbackSearch);
    res.json({ success: true, trackId, audioUrl, bitrate: format === 'OPUS' ? 160 : format === 'M4A' ? 256 : 320, audioFormat: format });
  } catch (err: any) {
    console.error('Error downloading audio:', err);
    res.status(500).json({ error: err.message || '오디오 추출에 실패했습니다.' });
  }
});

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();

