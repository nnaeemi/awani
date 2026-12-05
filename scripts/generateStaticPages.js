// =============================================================================
// STATIC PAGE GENERATOR
// =============================================================================

const fs = require('fs');
const path = require('path');

// Read the built index.html
const distPath = path.resolve(__dirname, '../dist');
const indexPath = path.resolve(distPath, 'index.html');

if (!fs.existsSync(indexPath)) {
  console.error('❌ Built index.html not found. Please run "npm run build" first.');
  process.exit(1);
}

const indexHtml = fs.readFileSync(indexPath, 'utf8');

// Pages to generate
const pages = [
  { path: '/', file: 'index.html' },
  { path: '/about', file: 'about/index.html' },
  { path: '/collections', file: 'collections/index.html' },
  { path: '/contact', file: 'contact/index.html' },
  { path: '/terms', file: 'terms/index.html' },
  { path: '/privacy', file: 'privacy/index.html' },
  { path: '/404', file: '404.html' }
];

// SEO data for each page
const seoData = {
  '/': {
    title: 'Awani - Luxury Alpaca Wool Clothing | Sustainable High-End Fashion',
    description: 'Discover luxury custom clothing made from the finest organic alpaca wool. Timeless designs, sustainable practices, and exceptional craftsmanship. Shop our ponchos, kimonos, pants, and leather accessories.',
    keywords: 'alpaca wool, luxury clothing, sustainable fashion, organic fibers, custom clothing, high-end fashion, alpaca sweaters, sustainable luxury, ethical fashion, handmade clothing, natural fibers, Peruvian alpaca, Sacred Valley'
  },
  '/about': {
    title: 'About Awani - Sustainable Luxury Fashion | Our Story',
    description: 'Learn about Awani\'s commitment to creating luxury clothing from organic alpaca wool. Discover our story, values, and the Peruvian artisans who bring our designs to life in the Sacred Valley.',
    keywords: 'Awani, sustainable fashion, luxury clothing, alpaca wool, ethical fashion, organic fibers, artisan craftsmanship, sustainable luxury, fashion brand, Peruvian artisans, Sacred Valley'
  },
  '/collections': {
    title: 'Awani Collections - Luxury Alpaca Wool Clothing Catalog',
    description: 'Explore our curated catalog of luxury alpaca wool clothing. Handcrafted ponchos, kimono garments with rare shalina weavings, alpaca wool pants, and hand-stitched leather accessories. Each piece is one-of-a-kind.',
    keywords: 'alpaca wool clothing, luxury collections, ponchos, kimono garments, alpaca pants, leather accessories, sustainable fashion, organic alpaca, luxury sweaters, handmade clothing, Peruvian craftsmanship'
  },
  '/contact': {
    title: 'Contact Awani - Start Your Custom Order or Ask Questions',
    description: 'Get in touch with Awani to start your custom order, ask questions about our collections, or learn more about our luxury alpaca wool clothing. Contact me to pay and reserve. Delivery in mid-September.',
    keywords: 'contact Awani, custom order, alpaca wool clothing, luxury fashion inquiry, fashion consultation, clothing questions, reserve clothing, custom alpaca wool'
  },
  '/terms': {
    title: 'Terms of Service - Awani Luxury Fashion',
    description: 'Terms of service for Awani. Read our terms and conditions for purchasing luxury alpaca wool clothing, custom orders, and returns.',
    keywords: 'terms of service, terms and conditions, Awani terms, fashion brand terms, clothing purchase terms, luxury clothing terms'
  },
  '/privacy': {
    title: 'Privacy Policy - Awani Luxury Fashion',
    description: 'Privacy policy for Awani. Learn how we collect, use, and protect your personal information when you shop with us or place a custom order.',
    keywords: 'privacy policy, data protection, Awani privacy, fashion brand privacy, clothing store privacy'
  },
  '/404': {
    title: '404 - Page Not Found | Awani',
    description: 'The page you\'re looking for doesn\'t exist. Browse our luxury alpaca wool collections or contact us for custom orders.',
    keywords: '404, page not found, Awani, luxury clothing'
  }
};

// Function to generate HTML with proper SEO meta tags
function generatePageHtml(path, seo) {
  const fullTitle = seo.title.includes('Awani')
    ? seo.title
    : `${seo.title} | Awani`;

  // Add comprehensive SEO meta tags
  let html = indexHtml;

  // Add comprehensive SEO meta tags
  let additionalMeta = `
    <title>${fullTitle}</title>
    <meta name="description" content="${seo.description}">
    <meta name="keywords" content="${seo.keywords}">
    <meta name="author" content="Awani">
    <meta name="robots" content="index,follow">
    <link rel="canonical" href="https://awani.earth${path}">

    <!-- Open Graph Meta Tags -->
    <meta property="og:type" content="website">
    <meta property="og:title" content="${fullTitle}">
    <meta property="og:description" content="${seo.description}">
    <meta property="og:url" content="https://awani.earth${path}">
    <meta property="og:image" content="https://awani.earth/images/logo.png">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta property="og:site_name" content="Awani">
    <meta property="og:locale" content="en_US">

    <!-- Twitter Card Meta Tags -->
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${fullTitle}">
    <meta name="twitter:description" content="${seo.description}">
    <meta name="twitter:image" content="https://awani.earth/images/logo.png">
    <meta name="twitter:site" content="@awani">
    <meta name="twitter:creator" content="@awani">

    <!-- Additional SEO Meta Tags -->
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="Content-Type" content="text/html; charset=utf-8">
    <meta name="language" content="English">
    <meta name="revisit-after" content="7 days">
    <meta name="distribution" content="global">
    <meta name="rating" content="general">`;

  // 404 page is not indexed
  if (path === '/404') {
    additionalMeta += `
    <!-- 404 Specific Meta Tags -->
    <meta name="http-status" content="404">
    <meta name="robots" content="noindex,nofollow">`;
  }

  // Insert additional meta tags before the closing head tag
  html = html.replace('</head>', `${additionalMeta}\n  </head>`);

  return html;
}

// Generate static pages
console.log('🚀 Generating static pages for SEO...');

pages.forEach(({ path: pagePath, file }) => {
  const seo = seoData[pagePath];
  if (!seo) {
    console.warn(`⚠️  No SEO data found for ${pagePath}`);
    return;
  }

  const html = generatePageHtml(pagePath, seo);
  const filePath = path.resolve(distPath, file);
  const dir = path.dirname(filePath);

  // Create directory if it doesn't exist
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  // Write the HTML file
  fs.writeFileSync(filePath, html);
  console.log(`✅ Generated: ${file}`);
});

// Generate sitemap.xml
console.log('🗺️  Generating sitemap.xml...');
const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://awani.earth/</loc>
    <lastmod>${new Date().toISOString().split('T')[0]}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>https://awani.earth/about</loc>
    <lastmod>${new Date().toISOString().split('T')[0]}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.8</priority>
  </url>
  <url>
    <loc>https://awani.earth/collections</loc>
    <lastmod>${new Date().toISOString().split('T')[0]}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.9</priority>
  </url>
  <url>
    <loc>https://awani.earth/contact</loc>
    <lastmod>${new Date().toISOString().split('T')[0]}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.7</priority>
  </url>
  <url>
    <loc>https://awani.earth/terms</loc>
    <lastmod>${new Date().toISOString().split('T')[0]}</lastmod>
    <changefreq>yearly</changefreq>
    <priority>0.3</priority>
  </url>
  <url>
    <loc>https://awani.earth/privacy</loc>
    <lastmod>${new Date().toISOString().split('T')[0]}</lastmod>
    <changefreq>yearly</changefreq>
    <priority>0.3</priority>
  </url>
</urlset>`;

fs.writeFileSync(path.resolve(distPath, 'sitemap.xml'), sitemapXml);
console.log('✅ Generated: sitemap.xml');

// Generate robots.txt
console.log('🤖 Generating robots.txt...');
const robotsTxt = `User-agent: *
Allow: /

# Sitemap
Sitemap: https://awani.earth/sitemap.xml

# Disallow admin and private areas
Disallow: /admin/
Disallow: /private/
Disallow: /api/
Disallow: /functions/

# Allow all other content
Allow: /about/
Allow: /collections/
Allow: /contact/`;

fs.writeFileSync(path.resolve(distPath, 'robots.txt'), robotsTxt);
console.log('✅ Generated: robots.txt');

console.log('🎉 Static page generation complete!');
console.log('📁 All files generated in the dist/ directory');
console.log('🚀 Ready for deployment with proper SEO meta tags');
