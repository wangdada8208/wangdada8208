#!/usr/bin/env node
/**
 * Generates bespoke dual-theme (Light / Dark) editorial SVGs and refreshes
 * dynamic numbers in README.md for https://github.com/wangdada8208.
 *
 * Zero external dependencies — runs locally (via `gh auth token` or GITHUB_TOKEN)
 * and daily inside GitHub Actions.
 */

import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const ASSETS_DIR = resolve(ROOT, 'assets');
const USERNAME = 'wangdada8208';

const SERVICES = [
  { id: '00', name: 'Personal Site', host: 'wangdada8208.xyz', url: 'https://wangdada8208.xyz' },
  { id: '01', name: 'FinHot Intelligence', host: 'finhot.wangdada8208.xyz', url: 'https://finhot.wangdada8208.xyz/en' },
  { id: '02', name: 'DeckBar macOS', host: 'deckbar.wangdada8208.xyz', url: 'https://deckbar.wangdada8208.xyz/' },
  { id: '03', name: 'Parlor Agent Room', host: 'hub.wangdada8208.xyz', url: 'https://hub.wangdada8208.xyz' },
  { id: '04', name: 'CS Org Lab', host: 'jz.wangdada8208.xyz', url: 'https://jz.wangdada8208.xyz' },
  { id: '05', name: 'Value Investor Radar', host: 'invest.wangdada8208.xyz', url: 'https://invest.wangdada8208.xyz' },
  { id: '06', name: 'HENU Freshman Guide', host: 'henu.wangdada8208.xyz', url: 'https://henu.wangdada8208.xyz' },
  { id: '07', name: 'Wangdada Labs', host: 'hosting.wangdada8208.xyz', url: 'https://hosting.wangdada8208.xyz' },
];

const THEMES = {
  light: {
    paper: '#f4f0e7',
    card: '#fffdf8',
    grid: 'rgba(24,23,20,0.075)',
    border: '#d6cfc1',
    borderSoft: '#e5dfd2',
    ink: '#181714',
    ink2: '#35322c',
    muted: '#6e695f',
    orange: '#f24b12',
    blue: '#2147d9',
    green: '#167a4c',
    amber: '#b9770e',
    orbit: 'rgba(24,23,20,0.18)',
    pillBg: '#fffdf8',
    barTrack: '#e7e1d4',
  },
  dark: {
    paper: '#131210',
    card: '#1b1a17',
    grid: 'rgba(244,240,231,0.072)',
    border: '#35312a',
    borderSoft: '#282520',
    ink: '#f4f0e7',
    ink2: '#d2cbbd',
    muted: '#979185',
    orange: '#ff5a24',
    blue: '#6b8fff',
    green: '#2ec47b',
    amber: '#f0b429',
    orbit: 'rgba(244,240,231,0.18)',
    pillBg: '#1e1d19',
    barTrack: '#2c2923',
  },
};

function getToken() {
  if (process.env.GH_TOKEN) return process.env.GH_TOKEN.trim();
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN.trim();
  try {
    return execSync('gh auth token', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    throw new Error('No GitHub token found. Set GH_TOKEN / GITHUB_TOKEN or sign in with `gh auth login`.');
  }
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function fmtNum(n) {
  return Number(n || 0).toLocaleString('en-US');
}

async function fetchGitHubStats(token) {
  const query = `
    query($login: String!) {
      user(login: $login) {
        contributionsCollection {
          totalCommitContributions
          totalPullRequestContributions
          totalIssueContributions
          contributionCalendar {
            totalContributions
          }
        }
        repositories(first: 100, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
          totalCount
          nodes {
            name
            stargazerCount
            forkCount
            languages(first: 8, orderBy: { field: SIZE, direction: DESC }) {
              edges {
                size
                node {
                  name
                  color
                }
              }
            }
          }
        }
      }
    }
  `;

  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'wangdada8208-profile-generator',
    },
    body: JSON.stringify({ query, variables: { login: USERNAME } }),
  });

  if (!res.ok) {
    throw new Error(`GitHub GraphQL error: ${res.status} ${await res.text()}`);
  }
  const json = await res.json();
  if (json.errors) {
    throw new Error(`GitHub GraphQL errors: ${JSON.stringify(json.errors)}`);
  }

  const user = json.data.user;
  const contrib = user.contributionsCollection;
  const repos = user.repositories.nodes;

  const repoStars = {};
  const langBytes = {};
  const langColors = {};
  let totalStars = 0;

  for (const r of repos) {
    totalStars += r.stargazerCount;
    repoStars[r.name] = r.stargazerCount;
    for (const edge of r.languages.edges) {
      const name = edge.node.name;
      langBytes[name] = (langBytes[name] || 0) + edge.size;
      if (edge.node.color) langColors[name] = edge.node.color;
    }
  }

  const totalBytes = Object.values(langBytes).reduce((a, b) => a + b, 0) || 1;
  const sortedLangs = Object.entries(langBytes)
    .sort((a, b) => b[1] - a[1]);

  const topFive = sortedLangs.slice(0, 5).map(([name, bytes]) => ({
    name,
    bytes,
    pct: (bytes / totalBytes) * 100,
    color: langColors[name] || '#8b857a',
  }));
  const otherBytes = sortedLangs.slice(5).reduce((sum, [, b]) => sum + b, 0);
  if (otherBytes > 0) {
    topFive.push({
      name: 'Other',
      bytes: otherBytes,
      pct: (otherBytes / totalBytes) * 100,
      color: '#8c8578',
    });
  }

  return {
    contributions: contrib.contributionCalendar.totalContributions,
    commits: contrib.totalCommitContributions,
    prs: contrib.totalPullRequestContributions,
    issues: contrib.totalIssueContributions,
    originalPublicRepos: user.repositories.totalCount,
    totalStars,
    repoStars,
    languages: topFive,
  };
}

async function probeService(svc) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(svc.url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': 'wangdada8208-profile-healthcheck/1.0' },
    });
    const ok = res.status >= 200 && res.status < 400;
    return { ...svc, online: ok, status: res.status };
  } catch {
    return { ...svc, online: false, status: 0 };
  } finally {
    clearTimeout(timer);
  }
}

function renderHeroSvg(mode) {
  const t = THEMES[mode];
  const SERIF = `'Songti SC', 'STSong', 'Noto Serif CJK SC', 'Source Han Serif SC', Georgia, serif`;
  const SANS = `'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`;
  const MONO = `'SFMono-Regular', ui-monospace, 'Cascadia Code', Menlo, Consolas, monospace`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="320" viewBox="0 0 1000 320" role="img" aria-label="王锦翔 (wangdada8208) — AI Native Builder">
  <defs>
    <clipPath id="hero-clip">
      <rect x="0.5" y="0.5" width="999" height="319" rx="14" />
    </clipPath>
    <pattern id="swiss-grid-${mode}" width="40" height="40" patternUnits="userSpaceOnUse">
      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="${t.grid}" stroke-width="1" />
    </pattern>
  </defs>
  <style>
    @keyframes pulseDot {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.35; }
    }
    .pulse { animation: pulseDot 2.8s ease-in-out infinite; }
  </style>

  <!-- Canvas + Swiss Paper Grid -->
  <g clip-path="url(#hero-clip)">
    <rect x="0" y="0" width="1000" height="320" fill="${t.paper}" />
    <rect x="0" y="0" width="1000" height="320" fill="url(#swiss-grid-${mode})" />

    <!-- Top-Right Orbital Emblem (signature motif from wangdada8208.xyz) -->
    <g>
      <circle cx="878" cy="84" r="168" fill="none" stroke="${t.orbit}" stroke-width="1" />
      <circle cx="878" cy="84" r="114" fill="none" stroke="${t.orange}" stroke-width="11" />
      <text x="878" y="130" text-anchor="middle" font-family="${SERIF}" font-size="136" font-weight="600" fill="${t.blue}">王</text>
    </g>

    <!-- Top Brand Row -->
    <g transform="translate(46, 34)">
      <g transform="rotate(-7, 15, 15)">
        <rect x="0" y="0" width="30" height="30" rx="3" fill="${t.orange}" />
        <text x="15" y="21" text-anchor="middle" font-family="${SERIF}" font-size="16" font-weight="700" fill="#fffdf8">王</text>
      </g>
      <text x="44" y="20" font-family="${MONO}" font-size="13" font-weight="800" letter-spacing="2.2" fill="${t.ink}">WANG / DADA</text>
      <text x="174" y="20" font-family="${MONO}" font-size="11.5" font-weight="600" letter-spacing="0.8" fill="${t.muted}">· @wangdada8208</text>
    </g>

    <!-- Live Status Pill (clear of orbital ring) -->
    <g transform="translate(432, 35)">
      <rect x="0" y="0" width="248" height="28" rx="14" fill="${t.pillBg}" stroke="${t.border}" stroke-width="1" />
      <circle cx="17" cy="14" r="4" fill="${t.green}" class="pulse" />
      <text x="29" y="18" font-family="${MONO}" font-size="10" font-weight="700" letter-spacing="1.1" fill="${t.ink2}">BUILDING IN PUBLIC · KAIFENG</text>
    </g>

    <!-- Editorial Serif Headline -->
    <text x="46" y="130" font-family="${SERIF}" font-size="38" font-weight="700" letter-spacing="1" fill="${t.ink}">把复杂的问题，</text>
    <text x="46" y="180" font-family="${SERIF}" font-size="38" font-weight="700" letter-spacing="1" fill="${t.ink}">做成真正<tspan fill="${t.orange}">能用</tspan>的产品。</text>

    <!-- Cobalt Accent Rule -->
    <line x1="46" y1="206" x2="348" y2="206" stroke="${t.blue}" stroke-width="2" />

    <!-- Identity & Positioning -->
    <text x="46" y="236" font-family="${SANS}" font-size="15.5" font-weight="600" fill="${t.ink2}">王锦翔（王大大） · AI Native 开发者 · 河南大学网络工程专业本科生</text>
    <text x="46" y="260" font-family="${SANS}" font-size="12.5" font-weight="400" fill="${t.muted}">Wang Jinxiang — Turning complex workflows into live, open-source, and verifiable systems.</text>

    <!-- Bottom Pillar Strip -->
    <text x="46" y="294" font-family="${MONO}" font-size="10.5" font-weight="700" letter-spacing="1.4" fill="${t.blue}">AI AGENTS &amp; MCP  /  SYSTEMS &amp; NATIVE APPS  /  FINANCIAL INTELLIGENCE  /  CS EDUCATION</text>
    <text x="954" y="294" text-anchor="end" font-family="${MONO}" font-size="10.5" font-weight="700" letter-spacing="1.2" fill="${t.muted}">WANGDADA8208.XYZ ↗</text>
  </g>

  <!-- Crisp Outer Border -->
  <rect x="0.5" y="0.5" width="999" height="319" rx="14" fill="none" stroke="${t.border}" stroke-width="1" />
</svg>
`;
}

function renderTelemetrySvg(mode, stats, dateStr) {
  const t = THEMES[mode];
  const SANS = `'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`;
  const MONO = `'SFMono-Regular', ui-monospace, 'Cascadia Code', Menlo, Consolas, monospace`;

  const barX = 556;
  const barY = 58;
  const barW = 410;
  const barH = 11;

  let cursor = barX;
  const barSegments = stats.languages.map((lang, idx) => {
    const isLast = idx === stats.languages.length - 1;
    const rawW = (lang.pct / 100) * barW;
    const w = isLast ? Math.max(0, barX + barW - cursor) : Math.max(2, rawW);
    const seg = `<rect x="${cursor.toFixed(1)}" y="${barY}" width="${w.toFixed(1)}" height="${barH}" fill="${lang.color}" />`;
    cursor += w;
    return seg;
  }).join('\n      ');

  const legendItems = stats.languages.map((lang, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 556 + col * 222;
    const pctAnchorX = col === 0 ? 188 : 188;
    const y = 100 + row * 28;
    const pctText = `${lang.pct.toFixed(1)}%`;
    return `<g transform="translate(${x}, ${y})">
      <circle cx="5" cy="-4" r="4.2" fill="${lang.color}" />
      <text x="16" y="0" font-family="${SANS}" font-size="12.5" font-weight="600" fill="${t.ink}">${escapeXml(lang.name)}</text>
      <text x="${pctAnchorX}" y="0" text-anchor="end" font-family="${MONO}" font-size="11.5" font-weight="600" fill="${t.muted}">${pctText}</text>
    </g>`;
  }).join('\n    ');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="222" viewBox="0 0 1000 222" role="img" aria-label="GitHub Telemetry and Language Composition">
  <defs>
    <clipPath id="bar-clip-${mode}">
      <rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="5.5" />
    </clipPath>
  </defs>

  <rect x="0.5" y="0.5" width="999" height="221" rx="14" fill="${t.card}" stroke="${t.border}" stroke-width="1" />

  <!-- Panel Divider -->
  <line x1="520" y1="24" x2="520" y2="198" stroke="${t.borderSoft}" stroke-width="1" />

  <!-- Left Panel: GitHub Activity -->
  <text x="34" y="38" font-family="${MONO}" font-size="10.5" font-weight="700" letter-spacing="1.4" fill="${t.muted}">01 / GITHUB ACTIVITY · PAST 12 MONTHS</text>

  <!-- 2x2 Metric Grid -->
  <line x1="34" y1="126" x2="486" y2="126" stroke="${t.borderSoft}" stroke-width="1" />
  <line x1="258" y1="56" x2="258" y2="196" stroke="${t.borderSoft}" stroke-width="1" />

  <!-- Metric 1: Contributions -->
  <g transform="translate(34, 92)">
    <text x="0" y="0" font-family="${MONO}" font-size="30" font-weight="800" fill="${t.ink}">${fmtNum(stats.contributions)}</text>
    <text x="0" y="21" font-family="${MONO}" font-size="10" font-weight="700" letter-spacing="1.2" fill="${t.muted}">CONTRIBUTIONS (1Y)</text>
  </g>

  <!-- Metric 2: Commits -->
  <g transform="translate(278, 92)">
    <text x="0" y="0" font-family="${MONO}" font-size="30" font-weight="800" fill="${t.ink}">${fmtNum(stats.commits)}</text>
    <text x="0" y="21" font-family="${MONO}" font-size="10" font-weight="700" letter-spacing="1.2" fill="${t.muted}">COMMITS</text>
  </g>

  <!-- Metric 3: Pull Requests -->
  <g transform="translate(34, 170)">
    <text x="0" y="0" font-family="${MONO}" font-size="30" font-weight="800" fill="${t.blue}">${fmtNum(stats.prs)}</text>
    <text x="0" y="21" font-family="${MONO}" font-size="10" font-weight="700" letter-spacing="1.2" fill="${t.muted}">PULL REQUESTS</text>
  </g>

  <!-- Metric 4: Original Public Repos + Stars -->
  <g transform="translate(278, 170)">
    <text x="0" y="0" font-family="${MONO}" font-size="30" font-weight="800" fill="${t.orange}">${fmtNum(stats.originalPublicRepos)}<tspan font-size="15" font-weight="700" fill="${t.muted}">  ·  ${fmtNum(stats.totalStars)} ★</tspan></text>
    <text x="0" y="21" font-family="${MONO}" font-size="10" font-weight="700" letter-spacing="1.2" fill="${t.muted}">ORIGINAL PUBLIC REPOS</text>
  </g>

  <!-- Right Panel: Codebase Mix -->
  <text x="556" y="38" font-family="${MONO}" font-size="10.5" font-weight="700" letter-spacing="1.4" fill="${t.muted}">02 / CODEBASE MIX · ORIGINAL PUBLIC REPOS</text>

  <rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="5.5" fill="${t.barTrack}" />
  <g clip-path="url(#bar-clip-${mode})">
      ${barSegments}
  </g>

  ${legendItems}

  <text x="556" y="196" font-family="${MONO}" font-size="10" font-weight="600" letter-spacing="0.6" fill="${t.muted}">Forks excluded · Auto-synced ${escapeXml(dateStr)} UTC via GitHub Actions</text>
</svg>
`;
}

function renderNetworkSvg(mode, probed, dateStr) {
  const t = THEMES[mode];
  const SANS = `'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`;
  const MONO = `'SFMono-Regular', ui-monospace, 'Cascadia Code', Menlo, Consolas, monospace`;

  const onlineCount = probed.filter((s) => s.online).length;
  const headerColor = onlineCount === probed.length ? t.green : t.amber;

  const tiles = probed.map((svc, idx) => {
    const col = idx % 4;
    const row = Math.floor(idx / 4);
    const x = 30 + col * 238;
    const y = 50 + row * 68;
    const dotColor = svc.online ? t.green : t.amber;
    const statusLabel = svc.online ? 'ONLINE' : 'CHECK';
    return `<g transform="translate(${x}, ${y})">
    <rect x="0" y="0" width="226" height="58" rx="8" fill="${t.card}" stroke="${t.border}" stroke-width="1" />
    <text x="12" y="17" font-family="${MONO}" font-size="9.5" font-weight="700" letter-spacing="0.9" fill="${t.muted}">${escapeXml(svc.id)}</text>
    <circle cx="164" cy="13.5" r="3.2" fill="${dotColor}" />
    <text x="172" y="17" font-family="${MONO}" font-size="9" font-weight="700" letter-spacing="0.8" fill="${dotColor}">${statusLabel}</text>
    <text x="12" y="36" font-family="${SANS}" font-size="12.5" font-weight="700" fill="${t.ink}">${escapeXml(svc.name)}</text>
    <text x="12" y="50" font-family="${MONO}" font-size="9.5" font-weight="500" fill="${t.muted}">${escapeXml(svc.host)}</text>
  </g>`;
  }).join('\n  ');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="190" viewBox="0 0 1000 190" role="img" aria-label="Live Network Services on wangdada8208.xyz">
  <rect x="0.5" y="0.5" width="999" height="189" rx="14" fill="${t.paper}" stroke="${t.border}" stroke-width="1" />

  <text x="30" y="32" font-family="${MONO}" font-size="10.5" font-weight="700" letter-spacing="1.4" fill="${t.muted}">03 / LIVE NETWORK · ONE DOMAIN, REAL RUNNING SYSTEMS</text>
  <text x="970" y="32" text-anchor="end" font-family="${MONO}" font-size="10.5" font-weight="700" letter-spacing="1.1" fill="${headerColor}">${onlineCount}/${probed.length} ONLINE · VERIFIED ${escapeXml(dateStr)}</text>

  ${tiles}
</svg>
`;
}

function updateReadmeMarkers(stats, dateStr) {
  const readmePath = resolve(ROOT, 'README.md');
  if (!existsSync(readmePath)) return;
  let md = readFileSync(readmePath, 'utf8');

  const codexStars = stats.repoStars['codex-cua-jev'] ?? 23;
  md = md.replace(
    /<!-- AUTO:CODEX_STARS_START -->[\s\S]*?<!-- AUTO:CODEX_STARS_END -->/,
    `<!-- AUTO:CODEX_STARS_START -->★ ${codexStars}<!-- AUTO:CODEX_STARS_END -->`,
  );
  md = md.replace(
    /<!-- AUTO:UPDATED_START -->[\s\S]*?<!-- AUTO:UPDATED_END -->/,
    `<!-- AUTO:UPDATED_START -->${dateStr} UTC<!-- AUTO:UPDATED_END -->`,
  );

  writeFileSync(readmePath, md, 'utf8');
}

async function main() {
  mkdirSync(ASSETS_DIR, { recursive: true });
  const token = getToken();
  const dateStr = new Date().toISOString().slice(0, 10);

  console.log(`[profile] Fetching GitHub stats for ${USERNAME}...`);
  const stats = await fetchGitHubStats(token);
  console.log(`[profile] Stats: ${stats.contributions} contribs, ${stats.commits} commits, ${stats.prs} PRs, ${stats.originalPublicRepos} original repos (${stats.totalStars}★)`);

  console.log('[profile] Probing live services on *.wangdada8208.xyz...');
  const probed = await Promise.all(SERVICES.map(probeService));
  for (const s of probed) {
    console.log(`  - ${s.host}: ${s.online ? 'ONLINE' : 'CHECK'} (HTTP ${s.status})`);
  }

  for (const mode of ['light', 'dark']) {
    writeFileSync(resolve(ASSETS_DIR, `hero-${mode}.svg`), renderHeroSvg(mode), 'utf8');
    writeFileSync(resolve(ASSETS_DIR, `telemetry-${mode}.svg`), renderTelemetrySvg(mode, stats, dateStr), 'utf8');
    writeFileSync(resolve(ASSETS_DIR, `network-${mode}.svg`), renderNetworkSvg(mode, probed, dateStr), 'utf8');
  }

  updateReadmeMarkers(stats, dateStr);
  console.log('[profile] Generated 6 SVG assets and updated README markers.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
