const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');

const baseHtmlFiles = [
  'index.html',
  'about.html',
  'contact.html',
  'ammunition.html',
  'viper.html',
  'dsr-1.html'
];

const baseCanonicalUrls = {
  'index.html': 'https://imperialarmoury.com/',
  'about.html': 'https://imperialarmoury.com/about-imperial-armoury/',
  'contact.html': 'https://imperialarmoury.com/contact-us/',
  'ammunition.html': 'https://imperialarmoury.com/ammunition/',
  'viper.html': 'https://imperialarmoury.com/weapon/viper-small-arm/',
  'dsr-1.html': 'https://imperialarmoury.com/weapon/dsr-1-sniper-rifle/'
};

/**
 * Adjust relative asset paths (favicons, manifest, assets, CSS, JS) for a target directory depth.
 */
function normalizeAssetPathsForDepth(content, depth) {
  const prefix = depth === 0 ? '' : '../'.repeat(depth);
  let modified = content;

  // 1. Favicons & manifest
  modified = modified.replace(/href="(?:\.\.\/|\/|\.\/)*favicon\.ico"/g, `href="${prefix}favicon.ico"`);
  modified = modified.replace(/href="(?:\.\.\/|\/|\.\/)*site\.webmanifest"/g, `href="${prefix}site.webmanifest"`);

  // 2. Assets (images, icons, video, SVG xlink:href, inline CSS url())
  modified = modified.replace(/(xlink:href|href|src)="(?:\.\.\/|\/|\.\/)*assets\//g, `$1="${prefix}assets/`);
  modified = modified.replace(/url\(['"]?(?:\.\.\/|\/|\.\/)*assets\//g, (match) => {
    if (match.includes("'")) return `url('${prefix}assets/`;
    if (match.includes('"')) return `url("${prefix}assets/`;
    return `url(${prefix}assets/`;
  });

  // 3. CSS (strip cache-bust query strings if present)
  modified = modified.replace(/href="(?:\.\.\/|\/|\.\/)*css\/style\.css(?:\?v=[^"]*)?"/g, `href="${prefix}css/style.css"`);

  // 4. JS references (preserve external scripts such as gtag.js)
  modified = modified.replace(/src="(?:\.\.\/|\/|\.\/)*js\//g, `src="${prefix}js/`);

  return modified;
}

/**
 * Adjust internal site navigation and CTA <a href="..."> links inside <body>
 * to depth-aware relative paths (depth 0: "./", "about-imperial-armoury/", etc.;
 * depth >= 1: "../", "../../") without touching external, mailto, tel, or # links,
 * and without touching <head> SEO tags.
 */
function normalizeInternalLinksForDepth(content, depth) {
  const prefix = depth === 0 ? '' : '../'.repeat(depth);
  const bodyMatch = content.match(/<body\b[^>]*>/i);
  if (!bodyMatch) return content;

  const splitIdx = bodyMatch.index;
  const headPart = content.slice(0, splitIdx);
  const bodyPart = content.slice(splitIdx);

  const updatedBody = bodyPart.replace(
    /(<a\b[^>]*\bhref=")([^"]+)(")/gi,
    (fullMatch, before, href, after) => {
      if (/^(?:https?:|mailto:|tel:|#|javascript:)/i.test(href)) {
        return fullMatch;
      }

      const cleanPath = href.replace(/^(?:\.\.\/|\.\/|\/)+/, '');

      if (depth === 0) {
        return `${before}${cleanPath === '' ? './' : cleanPath}${after}`;
      }
      return `${before}${prefix}${cleanPath}${after}`;
    }
  );

  return headPart + updatedBody;
}

/**
 * Update <link rel="canonical"> and <meta property="og:url"> to match the target live URL.
 */
function setCanonicalAndOgUrl(content, targetUrl) {
  let modified = content;

  if (/<link\s+rel="canonical"[^>]*>/i.test(modified)) {
    modified = modified.replace(
      /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
      `<link rel="canonical" href="${targetUrl}">`
    );
  } else {
    modified = modified.replace('</head>', `    <link rel="canonical" href="${targetUrl}">\n</head>`);
  }

  if (/<meta\s+property="og:url"[^>]*>/i.test(modified)) {
    modified = modified.replace(
      /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:url" content="${targetUrl}">`
    );
  } else {
    modified = modified.replace('</head>', `    <meta property="og:url" content="${targetUrl}">\n</head>`);
  }

  return modified;
}

// 1. Normalize root base HTML files (depth = 0)
for (const file of baseHtmlFiles) {
  const filePath = path.join(rootDir, file);
  if (fs.existsSync(filePath)) {
    const original = fs.readFileSync(filePath, 'utf8');
    let updated = normalizeAssetPathsForDepth(original, 0);
    updated = normalizeInternalLinksForDepth(updated, 0);
    if (baseCanonicalUrls[file]) {
      updated = setCanonicalAndOgUrl(updated, baseCanonicalUrls[file]);
    }
    fs.writeFileSync(filePath, updated, 'utf8');
  }
}
console.log('Normalized base HTML files (depth 0) with depth-aware relative links.');

/**
 * Inject route-specific <head> SEO metadata (robots, title, description, OG, Twitter, JSON-LD)
 * strictly for generated route output without mutating base source files.
 */
function applyRouteSeo(content, seo) {
  let modified = content;

  if (seo.robots) {
    const robotsTag = `<meta name="robots" content="${seo.robots}" />`;
    if (/<meta\s+name="robots"[^>]*>/i.test(modified)) {
      modified = modified.replace(/<meta\s+name="robots"[^>]*>/i, robotsTag);
    } else {
      modified = modified.replace(
        /(<meta\s+name="viewport"[^>]*>)/i,
        `$1\n    ${robotsTag}`
      );
    }
  }

  if (seo.title) {
    modified = modified.replace(/<title>[\s\S]*?<\/title>/i, `<title>${seo.title}</title>`);
  }

  if (seo.description) {
    modified = modified.replace(
      /<meta\s+name="description"[\s\S]*?content="[^"]*"\s*\/?>/i,
      `<meta name="description"\n        content="${seo.description}" />`
    );
  }

  if (seo.og || seo.twitter) {
    const socialLines = ['<!-- Open Graph / Facebook / Twitter -->'];
    if (seo.og) {
      socialLines.push(`<meta property="og:locale" content="${seo.og.locale}" />`);
      socialLines.push(`<meta property="og:type" content="${seo.og.type}" />`);
      socialLines.push(`<meta property="og:title" content="${seo.og.title}" />`);
      socialLines.push(`<meta property="og:description" content="${seo.og.description}" />`);
      socialLines.push(`<meta property="og:url" content="${seo.og.url}" />`);
      socialLines.push(`<meta property="og:site_name" content="${seo.og.siteName}" />`);
      if (seo.og.articlePublisher) {
        socialLines.push(`<meta property="article:publisher" content="${seo.og.articlePublisher}" />`);
      }
      socialLines.push(`<meta property="og:image" content="${seo.og.image}" />`);
    }
    if (seo.twitter) {
      socialLines.push(`<meta name="twitter:card" content="${seo.twitter.card}" />`);
      socialLines.push(`<meta name="twitter:title" content="${seo.twitter.title}" />`);
      socialLines.push(`<meta name="twitter:description" content="${seo.twitter.description}" />`);
      socialLines.push(`<meta name="twitter:image" content="${seo.twitter.image}" />`);
    }
    const socialBlock = socialLines.join('\n    ');

    if (/<!-- Open Graph \/ Facebook \/ Twitter -->[\s\S]*?(?=\r?\n\s*(?:<!-- JSON-LD|<!-- Google tag|<\/head>))/i.test(modified)) {
      modified = modified.replace(
        /<!-- Open Graph \/ Facebook \/ Twitter -->[\s\S]*?(?=\r?\n\s*(?:<!-- JSON-LD|<!-- Google tag|<\/head>))/i,
        socialBlock
      );
    } else {
      modified = modified.replace(/(\s*<!-- Google tag \(gtag\.js\) -->)/i, `\n    ${socialBlock}\n$1`);
    }
  }

  if (seo.schema) {
    const schemaJson = JSON.stringify(seo.schema, null, 2)
      .split('\n')
      .map((line) => `    ${line}`)
      .join('\n');
    const schemaBlock = `<!-- JSON-LD Schema -->\n    <script type="application/ld+json">\n${schemaJson}\n    </script>`;

    if (/<!-- JSON-LD Schema -->[\s\S]*?<\/script>/i.test(modified)) {
      modified = modified.replace(/<!-- JSON-LD Schema -->[\s\S]*?<\/script>/i, schemaBlock);
    } else if (/<script\s+type="application\/ld\+json"[\s\S]*?<\/script>/i.test(modified)) {
      modified = modified.replace(/<script\s+type="application\/ld\+json"[\s\S]*?<\/script>/i, schemaBlock);
    } else {
      modified = modified.replace(/(\s*<!-- Google tag \(gtag\.js\) -->)/i, `\n\n    ${schemaBlock}\n$1`);
    }
  }

  return modified;
}

function prepareHtmlForSubdirectory(htmlContent, canonicalUrl, depth, seo) {
  let modified = normalizeAssetPathsForDepth(htmlContent, depth);
  modified = normalizeInternalLinksForDepth(modified, depth);
  if (seo) {
    modified = applyRouteSeo(modified, seo);
  }
  if (canonicalUrl) {
    modified = setCanonicalAndOgUrl(modified, canonicalUrl);
  }
  return modified;
}

// Read updated base files
const aboutHtml = fs.readFileSync(path.join(rootDir, 'about.html'), 'utf8');
const contactHtml = fs.readFileSync(path.join(rootDir, 'contact.html'), 'utf8');
const ammunitionHtml = fs.readFileSync(path.join(rootDir, 'ammunition.html'), 'utf8');
const viperHtml = fs.readFileSync(path.join(rootDir, 'viper.html'), 'utf8');
const dsr1Html = fs.readFileSync(path.join(rootDir, 'dsr-1.html'), 'utf8');

// Route-specific SEO overrides (applied only when generating the target subdirectory file)
const weaponHubSeo = {
  robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
  title: 'Best Weapon Manufacturer in India - Imperial Armoury',
  description: 'Discover unparalleled quality and innovation with Imperial Armoury, the leading weapon manufacturer in India. Explore Now!',
  og: {
    locale: 'en_US',
    type: 'article',
    title: 'Best Weapon Manufacturer in India - Imperial Armoury',
    description: 'Discover unparalleled quality and innovation with Imperial Armoury, the leading weapon manufacturer in India. Explore Now!',
    url: 'https://imperialarmoury.com/weapon/',
    siteName: 'Imperial Armoury',
    articlePublisher: 'https://facebook.com/imperialarmoury/',
    image: 'https://imperialarmoury.com/assets/images/Weapons-01.webp'
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Best Weapon Manufacturer in India - Imperial Armoury',
    description: 'Discover unparalleled quality and innovation with Imperial Armoury, the leading weapon manufacturer in India. Explore Now!',
    image: 'https://imperialarmoury.com/assets/images/Weapons-01.webp'
  },
  schema: {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': 'https://imperialarmoury.com/weapon/',
        url: 'https://imperialarmoury.com/weapon/',
        name: 'Best Weapon Manufacturer in India - Imperial Armoury',
        isPartOf: { '@id': 'https://imperialarmoury.com/#website' },
        about: { '@id': 'https://imperialarmoury.com/#organization' },
        description: 'Discover unparalleled quality and innovation with Imperial Armoury, the leading weapon manufacturer in India. Explore Now!',
        breadcrumb: { '@id': 'https://imperialarmoury.com/weapon/#breadcrumb' },
        inLanguage: 'en-US'
      },
      {
        '@type': 'BreadcrumbList',
        '@id': 'https://imperialarmoury.com/weapon/#breadcrumb',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: 'https://imperialarmoury.com/'
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Weapons'
          }
        ]
      },
      {
        '@type': 'WebSite',
        '@id': 'https://imperialarmoury.com/#website',
        url: 'https://imperialarmoury.com/',
        name: 'Imperial Armoury',
        publisher: { '@id': 'https://imperialarmoury.com/#organization' },
        inLanguage: 'en-US'
      },
      {
        '@type': 'Organization',
        '@id': 'https://imperialarmoury.com/#organization',
        name: 'Imperial Armoury',
        url: 'https://imperialarmoury.com/',
        logo: {
          '@type': 'ImageObject',
          inLanguage: 'en-US',
          '@id': 'https://imperialarmoury.com/#/schema/logo/image/',
          url: 'https://imperialarmoury.com/assets/images/headerlogo.webp',
          contentUrl: 'https://imperialarmoury.com/assets/images/headerlogo.webp',
          width: 1200,
          height: 134,
          caption: 'Imperial Armoury'
        },
        image: { '@id': 'https://imperialarmoury.com/#/schema/logo/image/' },
        sameAs: [
          'https://facebook.com/imperialarmoury/',
          'https://www.instagram.com/imperial.armoury/',
          'https://www.linkedin.com/company/imperial-armoury/'
        ]
      }
    ]
  }
};

// 2. Generate ONLY the 6 canonical live WordPress subdirectories
const routes = [
  { dir: 'about-imperial-armoury', content: aboutHtml, canonical: 'https://imperialarmoury.com/about-imperial-armoury/', depth: 1 },
  { dir: 'weapon', content: viperHtml, canonical: 'https://imperialarmoury.com/weapon/', depth: 1, seo: weaponHubSeo },
  { dir: 'weapon/dsr-1-sniper-rifle', content: dsr1Html, canonical: 'https://imperialarmoury.com/weapon/dsr-1-sniper-rifle/', depth: 2 },
  { dir: 'weapon/viper-small-arm', content: viperHtml, canonical: 'https://imperialarmoury.com/weapon/viper-small-arm/', depth: 2 },
  { dir: 'ammunition', content: ammunitionHtml, canonical: 'https://imperialarmoury.com/ammunition/', depth: 1 },
  { dir: 'contact-us', content: contactHtml, canonical: 'https://imperialarmoury.com/contact-us/', depth: 1 }
];

for (const route of routes) {
  const targetDir = path.join(rootDir, route.dir);
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }
  const processedHtml = prepareHtmlForSubdirectory(route.content, route.canonical, route.depth, route.seo);
  fs.writeFileSync(path.join(targetDir, 'index.html'), processedHtml, 'utf8');
  console.log('Created route:', route.dir + '/index.html (depth ' + route.depth + ')');
}

console.log('Canonical static route directories built successfully!');
