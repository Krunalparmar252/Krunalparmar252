const fs = require('node:fs/promises');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const LOGIN = 'Krunalparmar252';
const DISPLAY_NAME = 'Krunal Parmar';
const HEADLINE = 'Full-stack & AI/ML engineer. I build web apps and AI systems that actually ship.';
const SELECTED_REPOS = ['cybersecurity-analyst-ai', 'devboard-ai', 'portfolio'];
const RESERVED_PROJECT = 'RAG-based AI research agent';
const EMAIL = 'krunalparmar090306@gmail.com';
const API = 'https://api.github.com';

function githubToken() {
  const envToken = process.env.PROFILE_TOKEN || process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (envToken) return envToken.trim();

  const result = spawnSync('gh', ['auth', 'token', '--hostname', 'github.com'], {
    encoding: 'utf8',
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  return result.status === 0 ? result.stdout.trim() : '';
}

const token = githubToken();
const headers = {
  Accept: 'application/vnd.github+json',
  'User-Agent': `${LOGIN}-profile-readme-generator`,
  ...(token ? { Authorization: `Bearer ${token}` } : {}),
};

async function requestJson(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { ...headers, ...options.headers } });
  const body = await response.text();
  const data = body ? JSON.parse(body) : null;
  if (!response.ok) {
    const detail = data?.message || response.statusText;
    throw new Error(`GitHub API request failed (${response.status}): ${detail}`);
  }
  return data;
}

async function graphql(query, variables) {
  const response = await requestJson(`${API}/graphql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  if (response.errors?.length) {
    throw new Error(`GitHub GraphQL request failed: ${response.errors.map((error) => error.message).join('; ')}`);
  }
  return response.data;
}

async function publicRepositories() {
  const repos = [];
  for (let page = 1; ; page++) {
    const batch = await requestJson(
      `${API}/users/${LOGIN}/repos?per_page=100&type=owner&sort=updated&page=${page}`
    );
    repos.push(...batch.filter((repo) => !repo.fork));
    if (batch.length < 100) break;
  }

  return Promise.all(
    repos.map(async (repo) => ({
      name: repo.name,
      description: repo.description,
      url: repo.html_url,
      language: repo.language,
      stars: repo.stargazers_count,
      languages: await requestJson(`${API}/repos/${repo.full_name}/languages`),
    }))
  );
}

function dateOnly(date) {
  return date.toISOString().slice(0, 10);
}

async function activityData() {
  const today = new Date();
  const end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const start = new Date(end.getTime() - 364 * 24 * 60 * 60 * 1000);
  const query = `
    query($login: String!, $from: DateTime!, $to: DateTime!) {
      user(login: $login) {
        createdAt
        followers { totalCount }
        contributionsCollection(from: $from, to: $to) {
          contributionCalendar {
            weeks { contributionDays { date contributionCount } }
          }
        }
      }
    }
  `;
  const data = await graphql(query, {
    login: LOGIN,
    from: `${dateOnly(start)}T00:00:00Z`,
    to: `${dateOnly(end)}T23:59:59Z`,
  });
  const user = data?.user;
  if (!user) throw new Error(`GitHub returned no user data for ${LOGIN}.`);

  const days = user.contributionsCollection.contributionCalendar.weeks
    .flatMap((week) => week.contributionDays)
    .filter((day) => day.date >= dateOnly(start) && day.date <= dateOnly(end))
    .slice(-365)
    .map((day) => ({ date: day.date, count: day.contributionCount }));

  return {
    days,
    total: days.reduce((sum, day) => sum + day.count, 0),
    createdAt: user.createdAt,
    followers: user.followers.totalCount,
  };
}

function languageShares(repos) {
  const bytes = new Map();
  for (const repo of repos) {
    for (const [language, count] of Object.entries(repo.languages)) {
      bytes.set(language, (bytes.get(language) || 0) + count);
    }
  }
  const total = [...bytes.values()].reduce((sum, count) => sum + count, 0);
  return [...bytes.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({ name, bytes: count, share: total ? count / total : 0 }));
}

function selectedRepositories(allRepos) {
  const byName = new Map(allRepos.map((repo) => [repo.name.toLowerCase(), repo]));
  const selected = SELECTED_REPOS.map((name) => {
    const repo = byName.get(name.toLowerCase());
    return repo
      ? { ...repo, available: true }
      : { name, description: 'Repository is not publicly available.', language: '', stars: 0, url: '', available: false };
  });
  selected.push({
    name: RESERVED_PROJECT,
    description: 'Reserved for the upcoming collaboration; repository not public yet.',
    language: 'Language pending',
    stars: 0,
    url: '',
    available: false,
    reserved: true,
  });
  return selected;
}

function htmlEscape(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function markdownEscape(value) {
  return String(value).replace(/([\\`*_{}\[\]()#+!|>])/g, '\\$1');
}

function picture(dark, light, alt) {
  return [
    '<p align="center">',
    '<picture>',
    `  <source media="(prefers-color-scheme: dark)" srcset="./assets/${dark}">`,
    `  <img alt="${htmlEscape(alt)}" src="./assets/${light}" width="100%">`,
    '</picture>',
    '</p>',
  ].join('\n');
}

function badgeSvg(label, mark, width, theme) {
  const dark = theme === 'dark';
  const bg = dark ? '#211e1b' : '#fffaf2';
  const edge = dark ? '#443b34' : '#ded1c1';
  const fg = dark ? '#f6efe6' : '#2c2622';
  const accent = dark ? '#d99a91' : '#a96660';
  const iconFg = dark ? '#211e1b' : '#fffaf2';
  const xml = htmlEscape(label);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="28" viewBox="0 0 ${width} 28" role="img" aria-label="${xml}"><rect x=".5" y=".5" width="${width - 1}" height="27" rx="6" fill="${bg}" stroke="${edge}"/><path d="M7 1h22v26H7a6.5 6.5 0 0 1-6.5-6.5v-13A6.5 6.5 0 0 1 7 1Z" fill="${accent}"/><text x="18" y="19" text-anchor="middle" fill="${iconFg}" font-family="ui-monospace, SFMono-Regular, Consolas, monospace" font-size="12" font-weight="800">${mark}</text><text x="38" y="18" fill="${fg}" font-family="ui-monospace, SFMono-Regular, Consolas, monospace" font-size="10" font-weight="700" letter-spacing=".8">${xml}</text></svg>\n`;
}

function badgeLink(label, href, file) {
  return `<a href="${htmlEscape(href)}"><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/${file}-dark.svg"><img alt="${htmlEscape(label)}" height="28" src="./assets/${file}-light.svg"></picture></a>`;
}

function renderOpenTabs(repos) {
  const lines = ['#### Open tabs', ''];
  repos.forEach((repo, index) => {
    const tab = `\`TAB ${String(index + 1).padStart(2, '0')}\``;
    const title = repo.available
      ? `**[${markdownEscape(repo.name)}](${repo.url})**`
      : `**${markdownEscape(repo.name)}**`;
    const description = repo.description || 'Description not set on GitHub.';
    lines.push(`- ${tab} ${title} · ${markdownEscape(description)}<br>`);
    const language = repo.language || (repo.reserved ? 'Language pending' : 'Language not set on GitHub');
    lines.push(`  <sub>${htmlEscape(language)} · ★ ${repo.stars}</sub>`);
  });
  lines.push('');
  return lines.join('\n');
}

function renderReadme(profile, featured, numbers) {
  const topEpisode = numbers.episodes[0];
  const starLabel = numbers.stars === 1 ? 'star' : 'stars';
  const episodeText = topEpisode
    ? ` Orange bands mark hyperfocus episodes, the most intense runs of back-to-back busy days. The biggest, HF-1, ran ${topEpisode.length} days and logged ${topEpisode.sum.toLocaleString('en-US')} contributions.`
    : ' No qualifying hyperfocus episode appeared in this 365-day window.';
  const signalAlt =
    `The last 365 days as a seismograph: ${numbers.total.toLocaleString('en-US')} contributions on ${numbers.active.toLocaleString('en-US')} active days` +
    (topEpisode ? `, with the biggest hyperfocus episode lasting ${topEpisode.length} days` : '') +
    `. Longest streak ${numbers.streak} days, ${numbers.stars.toLocaleString('en-US')} ${starLabel}, ${numbers.followers.toLocaleString('en-US')} followers, ${numbers.years} years on GitHub.` +
    (profile.languages.length
      ? ` Languages by bytes: ${profile.languages.slice(0, 5).map((lang) => `${lang.name} ${Math.round(lang.share * 100)}%`).join(', ')}.`
      : ' No language bytes are available yet.');
  const busyDay = numbers.peakDayName
    ? ` (busiest: ${numbers.peakDayName.charAt(0)}${numbers.peakDayName.slice(1).toLowerCase()})`
    : '';

  return [
    picture(
      'adhd-hero-dark.svg',
      'adhd-hero-light.svg',
      `${DISPLAY_NAME}: ${HEADLINE} A cinematic camera monitor locks focus on the name; the sticky note reads “what if I add RAG to this?”`
    ),
    '',
    `<p align="center"><b>Final-year Computer Engineering student at BVM, Nadiad, Gujarat, India.</b></p>`,
    '<p align="center">',
    badgeLink('Portfolio', 'https://krunalparmar252.github.io/portfolio/', 'portfolio-badge'),
    '&nbsp;',
    badgeLink('LinkedIn', 'https://linkedin.com/in/krunal-parmar-7287682b5', 'linkedin-badge'),
    '&nbsp;',
    badgeLink('Email', `mailto:${EMAIL}`, 'email-badge'),
    '</p>',
    '',
    '**In focus.** I build full-stack products and applied AI systems, with internship experience in React/Firebase at Amul and full-stack development at BrainyBeam Info-Tech. My toolkit spans React, Next.js, Firebase, Java, Python, RAG pipelines, LLM integration, and transformers. Certified in NPTEL LLMs and Deep Learning (IIT Ropar).',
    '',
    '**Currently hyperfocused on:** RAG pipelines, LLM integration, transformers, and shipping full-stack apps.',
    '',
    '#### Signal',
    '',
    picture('adhd-signal-dark.svg', 'adhd-signal-light.svg', signalAlt),
    '',
    '<details>',
    '<summary><sub>Reading the signal</sub></summary>',
    '',
    `- **Seismograph:** one swing of the pen per day of the last 365. The bigger the swing, the busier the day.${episodeText}`,
    `- **Time, as experienced:** there are two times, now and not now. The bars under the clock are contributions by weekday${busyDay}.`,
    '- **Counters:** longest streak, contributions in the last 12 months, active days, stars, followers, and years on GitHub.',
    '- **Dopamine by source:** language share by bytes across public, non-fork repositories.',
    '- **The opening shot:** autofocus hunts through the noise, then locks on. The out-of-focus lights behind it are the last 12 months, one per month; bigger and brighter means busier.',
    '',
    '<sub>ADHD is not a shortage of attention. Attention goes where interest is, and when it gets there it locks on hard. Artwork adapted from the ADHD template in <a href="https://github.com/Dr-At0mic/README-Templates">README Templates</a> by Dr-At0mic, commit <code>e76aae0</code>; modified for this profile and distributed under GPL-3.0. CSS-only motion respects <code>prefers-reduced-motion</code>.</sub>',
    '',
    '</details>',
    '',
    renderOpenTabs(featured),
    picture('adhd-end-dark.svg', 'adhd-end-light.svg', "A film slate snaps shut: that's a wrap. Thanks for your attention. I know it's a limited resource."),
    '',
  ].join('\n');
}

async function main() {
  const [{ adhdNumbers, heroSvg, signalSvg, slateSvg }, activity, allRepos] = await Promise.all([
    import('./src/adhd-art.mjs'),
    activityData(),
    publicRepositories(),
  ]);
  const languages = languageShares(allRepos);
  const totalStars = allRepos.reduce((sum, repo) => sum + repo.stars, 0);
  const profile = {
    login: LOGIN.toLowerCase(),
    name: DISPLAY_NAME,
    headline: HEADLINE,
    joinedYear: new Date(activity.createdAt).getUTCFullYear(),
    followers: activity.followers,
    totalStars,
    contributions: { days: activity.days, total: activity.total },
    languages,
    repos: allRepos,
  };
  const options = {
    thought: 'what if I add RAG to this?',
    signoff: 'Thanks for your attention.',
    postscript: 'I know it’s a limited resource.',
  };
  const featured = selectedRepositories(allRepos);
  const numbers = adhdNumbers(profile);
  const assets = {
    'adhd-hero-dark.svg': heroSvg(profile, 'dark', options),
    'adhd-hero-light.svg': heroSvg(profile, 'light', options),
    'adhd-signal-dark.svg': signalSvg(profile, 'dark'),
    'adhd-signal-light.svg': signalSvg(profile, 'light'),
    'adhd-end-dark.svg': slateSvg(profile, 'dark', options),
    'adhd-end-light.svg': slateSvg(profile, 'light', options),
    'portfolio-badge-dark.svg': badgeSvg('PORTFOLIO', '>', 126, 'dark'),
    'portfolio-badge-light.svg': badgeSvg('PORTFOLIO', '>', 126, 'light'),
    'linkedin-badge-dark.svg': badgeSvg('LINKEDIN', 'in', 116, 'dark'),
    'linkedin-badge-light.svg': badgeSvg('LINKEDIN', 'in', 116, 'light'),
    'email-badge-dark.svg': badgeSvg('EMAIL', '@', 96, 'dark'),
    'email-badge-light.svg': badgeSvg('EMAIL', '@', 96, 'light'),
  };
  const assetDir = path.join(__dirname, 'assets');
  await fs.mkdir(assetDir, { recursive: true });
  await Promise.all(
    Object.entries(assets).map(([name, svg]) => fs.writeFile(path.join(assetDir, name), svg, 'utf8'))
  );
  await fs.writeFile(
    path.join(__dirname, 'README.md'),
    renderReadme(profile, featured, numbers),
    'utf8'
  );
  console.log(
    `Updated README.md and ${Object.keys(assets).length} SVGs from GitHub data ` +
      `(${numbers.total} contributions, ${numbers.active} active days, ${numbers.stars} ` +
      `${numbers.stars === 1 ? 'star' : 'stars'}).`
  );
}

main().catch((error) => {
  console.error(`Profile generation failed: ${error.message}`);
  process.exitCode = 1;
});
