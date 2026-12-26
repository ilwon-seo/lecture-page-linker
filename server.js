'use strict';

const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

// Parse CLI arguments (--config, --root, --port, --host)
function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--config' && argv[i + 1]) {
      args.config = argv[++i];
    } else if (arg === '--root' && argv[i + 1]) {
      args.root = argv[++i];
    } else if (arg === '--port' && argv[i + 1]) {
      args.port = Number(argv[++i]);
    } else if (arg === '--host' && argv[i + 1]) {
      args.host = argv[++i];
    } else if (arg === '--help' || arg === '-h') {
      args.help = true;
    }
  }
  return args;
}

function loadConfigFile(configPath) {
  if (!fs.existsSync(configPath)) {
    return { data: {}, loaded: false };
  }
  try {
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('JSON root must be an object');
    }
    return { data: parsed, loaded: true };
  } catch (err) {
    console.error(`Failed to read config file (${configPath}): ${err.message}`);
    process.exit(1);
  }
}

const cli = parseArgs(process.argv);
if (cli.help) {
  console.log(`
Language Lecture Web Player Server (Zero-dependency Node.js)

Usage:
  node server.js [--config <file>] [--root <path>] [--port <number>] [--host <addr>]

Priority:
  CLI options > Environment variables > config.json > Built-in defaults

Options:
  --config  Path to config JSON file (env: CONFIG_PATH, default: ./config.json)
  --root    Media root directory (env: MEDIA_ROOT, default: ./media)
  --port    Server port (env: PORT, default: 8080)
  --host    Bind address (env: HOST, default: 127.0.0.1; use 0.0.0.0 for LAN)
`);
  process.exit(0);
}

const CONFIG_PATH = path.resolve(cli.config || process.env.CONFIG_PATH || path.join(__dirname, 'config.json'));
const configResult = loadConfigFile(CONFIG_PATH);
const fileCfg = configResult.data;

const MEDIA_ROOT = path.resolve(
  cli.root || process.env.MEDIA_ROOT || fileCfg.mediaRoot || path.join(__dirname, 'media')
);
const PORT = Number(cli.port || process.env.PORT || fileCfg.port || 8080);
const HOST = cli.host || process.env.HOST || fileCfg.host || '127.0.0.1';
const CUSTOM_SUBJECTS = (fileCfg.subjects && typeof fileCfg.subjects === 'object') ? fileCfg.subjects : {};
const PUBLIC_DIR = path.join(__dirname, 'public');

const MEDIA_MIME = {
  '.m4a': 'audio/mp4',
  '.mp4': 'video/mp4',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
  '.aac': 'audio/aac',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
};

const STATIC_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const LANG_PATTERNS = [
  { key: 'eng', label: 'English', tokens: ['eng', 'english'] },
  { key: 'jpn', label: 'Japanese', tokens: ['jpn', 'japanese'] },
  { key: 'zho', label: 'Chinese', tokens: ['zho', 'chn', 'chinese'] },
];

function formatTitleFromFolder(folderName) {
  return folderName
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function inferSubjectMeta(folderName) {
  const custom = CUSTOM_SUBJECTS[folderName];
  if (custom && typeof custom === 'object') {
    const lang = custom.lang || 'etc';
    const langEntry = LANG_PATTERNS.find((l) => l.key === lang);
    return {
      title: custom.title || formatTitleFromFolder(folderName),
      lang,
      langLabel: custom.langLabel || (langEntry ? langEntry.label : 'Other'),
      level: custom.level || '',
    };
  }

  const tokens = folderName.toLowerCase().split(/[-_]+/);
  let lang = 'etc';
  let langLabel = 'Other';
  for (const entry of LANG_PATTERNS) {
    if (entry.tokens.some((tok) => tokens.includes(tok))) {
      lang = entry.key;
      langLabel = entry.label;
      break;
    }
  }

  return {
    title: formatTitleFromFolder(folderName),
    lang,
    langLabel,
    level: '',
  };
}

function parseEpisodeFilename(filename, fallbackMonth) {
  const base = path.parse(filename).name;
  // Pattern: <subject>-YYYY-MM-DD+Day+KSTHHMM (or optional timezone/time suffix)
  const match = base.match(/(\d{4}-\d{2}-\d{2})(?:\+([A-Za-z]{3}))?(?:\+[A-Z]{2,4}(\d{2})(\d{2}))?/);
  if (match) {
    const date = match[1];
    const day = match[2] || '';
    const hour = match[3] || '';
    const minute = match[4] || '';
    const time = hour && minute ? `${hour}:${minute}` : '';
    const month = date.slice(0, 7);
    const displayLabel = `${date}${day ? ` (${day})` : ''}`;
    return { date, month, day, time, displayLabel };
  }

  // Fallback: YYYY-MM-DD anywhere in filename
  const dateOnly = base.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (dateOnly) {
    const date = `${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}`;
    return {
      date,
      month: `${dateOnly[1]}-${dateOnly[2]}`,
      day: '',
      time: '',
      displayLabel: date,
    };
  }

  return {
    date: '',
    month: fallbackMonth || 'Other',
    day: '',
    time: '',
    displayLabel: base,
  };
}

let catalogCache = null;

async function scanCatalog() {
  const startedAt = Date.now();
  const subjects = [];
  let totalEpisodes = 0;

  let rootEntries;
  try {
    rootEntries = await fsp.readdir(MEDIA_ROOT, { withFileTypes: true });
  } catch (err) {
    return {
      root: MEDIA_ROOT,
      error: `Unable to read media directory: ${err.message}`,
      scannedAt: new Date().toISOString(),
      scanMs: Date.now() - startedAt,
      totalSubjects: 0,
      totalEpisodes: 0,
      subjects: [],
    };
  }

  const subjectDirs = rootEntries
    .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
    .sort((a, b) => a.name.localeCompare(b.name));

  for (const subjEntry of subjectDirs) {
    const subjName = subjEntry.name;
    const subjPath = path.join(MEDIA_ROOT, subjName);
    const monthMap = new Map();

    async function walk(dirPath, currentMonthFolder) {
      let entries;
      try {
        entries = await fsp.readdir(dirPath, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (entry.name.startsWith('.')) continue;
        const fullPath = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
          const monthCandidate = /^\d{4}-\d{2}$/.test(entry.name) ? entry.name : currentMonthFolder;
          await walk(fullPath, monthCandidate);
        } else if (entry.isFile()) {
          const ext = path.extname(entry.name).toLowerCase();
          if (!MEDIA_MIME[ext]) continue;
          let stat;
          try {
            stat = await fsp.stat(fullPath);
          } catch {
            continue;
          }
          const relPath = path.relative(MEDIA_ROOT, fullPath).split(path.sep).join('/');
          const parsed = parseEpisodeFilename(entry.name, currentMonthFolder || 'Other');
          const monthKey = currentMonthFolder && /^\d{4}-\d{2}$/.test(currentMonthFolder)
            ? currentMonthFolder
            : parsed.month;

          if (!monthMap.has(monthKey)) {
            monthMap.set(monthKey, []);
          }
          monthMap.get(monthKey).push({
            id: relPath,
            relPath,
            filename: entry.name,
            ext,
            isVideo: ext === '.mp4' || ext === '.webm' || ext === '.mkv',
            size: stat.size,
            mtime: stat.mtimeMs,
            date: parsed.date,
            day: parsed.day,
            time: parsed.time,
            label: parsed.displayLabel,
            subject: subjName,
            month: monthKey,
          });
        }
      }
    }

    await walk(subjPath, '');

    if (monthMap.size === 0) continue;

    const months = Array.from(monthMap.entries())
      .sort((a, b) => b[0].localeCompare(a[0])) // latest month first
      .map(([month, episodes]) => {
        episodes.sort((a, b) => {
          const cmp = (a.date || a.filename).localeCompare(b.date || b.filename);
          return cmp !== 0 ? cmp : a.filename.localeCompare(b.filename);
        });
        // Assign sequential episode number within the month
        const numbered = episodes.map((ep, idx) => ({ ...ep, episodeNo: idx + 1 }));
        return {
          month,
          count: numbered.length,
          episodes: numbered,
        };
      });

    const episodeCount = months.reduce((sum, m) => sum + m.count, 0);
    totalEpisodes += episodeCount;
    const meta = inferSubjectMeta(subjName);
    subjects.push({
      id: subjName,
      title: meta.title,
      lang: meta.lang,
      langLabel: meta.langLabel,
      level: meta.level,
      monthCount: months.length,
      episodeCount,
      latestMonth: months[0]?.month || '',
      earliestMonth: months[months.length - 1]?.month || '',
      months,
    });
  }

  catalogCache = {
    root: MEDIA_ROOT,
    scannedAt: new Date().toISOString(),
    scanMs: Date.now() - startedAt,
    totalSubjects: subjects.length,
    totalEpisodes,
    subjects,
  };
  return catalogCache;
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

// Prevent path traversal outside baseDir
function resolveSafePath(baseDir, relPath) {
  const normalized = path.normalize(relPath).replace(/^([/\\])+/, '');
  const resolved = path.resolve(baseDir, normalized);
  const baseWithSep = baseDir.endsWith(path.sep) ? baseDir : baseDir + path.sep;
  if (resolved !== baseDir && !resolved.startsWith(baseWithSep)) {
    return null;
  }
  return resolved;
}

async function handleMediaRequest(req, res, relParam) {
  if (!relParam) {
    return sendJson(res, 400, { error: 'Missing path parameter' });
  }
  const filePath = resolveSafePath(MEDIA_ROOT, relParam);
  if (!filePath) {
    return sendJson(res, 403, { error: 'Forbidden path' });
  }

  const ext = path.extname(filePath).toLowerCase();
  const mime = MEDIA_MIME[ext];
  if (!mime) {
    return sendJson(res, 415, { error: 'Unsupported media type' });
  }

  let stat;
  try {
    stat = await fsp.stat(filePath);
    if (!stat.isFile()) {
      return sendJson(res, 404, { error: 'File not found' });
    }
  } catch {
    return sendJson(res, 404, { error: 'File not found' });
  }

  const totalSize = stat.size;
  const rangeHeader = req.headers.range;

  if (rangeHeader) {
    const match = rangeHeader.match(/bytes=(\d*)-(\d*)/);
    if (!match) {
      res.writeHead(416, { 'Content-Range': `bytes */${totalSize}` });
      return res.end();
    }
    const start = match[1] ? parseInt(match[1], 10) : 0;
    const end = match[2] ? Math.min(parseInt(match[2], 10), totalSize - 1) : totalSize - 1;

    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= totalSize) {
      res.writeHead(416, { 'Content-Range': `bytes */${totalSize}` });
      return res.end();
    }

    const chunkSize = end - start + 1;
    if (req.method === 'HEAD') {
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${totalSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': mime,
        'Cache-Control': 'private, max-age=3600',
      });
      return res.end();
    }

    // Wait for stream 'open' before writing headers so read errors return proper HTTP codes
    const stream = fs.createReadStream(filePath, { start, end });
    stream.on('open', () => {
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${totalSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': mime,
        'Cache-Control': 'private, max-age=3600',
      });
      stream.pipe(res);
    });
    stream.on('error', (err) => {
      console.error('Media stream error:', err.code || err.message, filePath);
      if (!res.headersSent) {
        sendJson(res, err.code === 'EACCES' || err.code === 'EPERM' ? 403 : 500, {
          error: `Unable to read file (${err.code || 'ERROR'})`,
        });
      } else {
        res.destroy();
      }
    });
    return;
  }

  if (req.method === 'HEAD') {
    res.writeHead(200, {
      'Accept-Ranges': 'bytes',
      'Content-Length': totalSize,
      'Content-Type': mime,
      'Cache-Control': 'private, max-age=3600',
    });
    return res.end();
  }

  const stream = fs.createReadStream(filePath);
  stream.on('open', () => {
    res.writeHead(200, {
      'Accept-Ranges': 'bytes',
      'Content-Length': totalSize,
      'Content-Type': mime,
      'Cache-Control': 'private, max-age=3600',
    });
    stream.pipe(res);
  });
  stream.on('error', (err) => {
    console.error('Media stream error:', err.code || err.message, filePath);
    if (!res.headersSent) {
      sendJson(res, err.code === 'EACCES' || err.code === 'EPERM' ? 403 : 500, {
        error: `Unable to read file (${err.code || 'ERROR'})`,
      });
    } else {
      res.destroy();
    }
  });
}

async function handleStatic(req, res, pathname) {
  const target = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const filePath = resolveSafePath(PUBLIC_DIR, target);
  if (!filePath) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  try {
    const stat = await fsp.stat(filePath);
    if (!stat.isFile()) {
      res.writeHead(404);
      return res.end('Not Found');
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': STATIC_MIME[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300',
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(filePath).pipe(res);
  } catch {
    res.writeHead(404);
    res.end('Not Found');
  }
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405);
      return res.end('Method Not Allowed');
    }

    const reqUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = reqUrl.pathname;

    if (pathname === '/api/health') {
      const cat = catalogCache || (await scanCatalog());
      return sendJson(res, 200, {
        status: 'ok',
        root: MEDIA_ROOT,
        totalSubjects: cat.totalSubjects,
        totalEpisodes: cat.totalEpisodes,
        scannedAt: cat.scannedAt,
      });
    }

    if (pathname === '/api/catalog') {
      const refresh = reqUrl.searchParams.get('refresh') === '1';
      const cat = !refresh && catalogCache ? catalogCache : await scanCatalog();
      return sendJson(res, 200, cat);
    }

    if (pathname === '/api/media') {
      const rel = reqUrl.searchParams.get('path');
      return await handleMediaRequest(req, res, rel);
    }

    return await handleStatic(req, res, pathname);
  } catch (err) {
    console.error('Server error:', err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: 'Internal Server Error' });
    }
  }
});

server.listen(PORT, HOST, async () => {
  const cat = await scanCatalog();
  console.log('==============================================');
  console.log(' Language Lecture Web Player Server Started');
  console.log(` - Config:     ${configResult.loaded ? CONFIG_PATH : '(none - using defaults/flags)'}`);
  console.log(` - URL:        http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  console.log(` - Media Root: ${MEDIA_ROOT}`);
  console.log(` - Indexed:    ${cat.totalSubjects} subjects / ${cat.totalEpisodes} files (${cat.scanMs}ms)`);
  if (cat.error) {
    console.log(` - Warning:    ${cat.error}`);
  }
  console.log(' - Stop:       Ctrl + C');
  console.log('==============================================');
});
