/**
 * Build-time SEO Prerender & Sitemap Generator
 * Fetches live portfolio metadata from Supabase (with safe fallback if offline)
 * and embeds static SEO meta tags, Open Graph, Schema.org JSON-LD, and crawler
 * summary directly into dist/index.html so search engines see full verified info
 * before client JavaScript executes.
 */
import fs from "node:fs";
import path from "node:path";

const DEFAULT_CANONICAL_ORIGIN = "https://pkportfolioapp.netlify.app";

function loadEnvMap() {
  const env = { ...process.env };
  const envPath = path.resolve(process.cwd(), ".env");
  if (fs.existsSync(envPath)) {
    const raw = fs.readFileSync(envPath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const idx = trimmed.indexOf("=");
      if (idx === -1) continue;
      const key = trimmed.slice(0, idx).trim();
      const value = trimmed.slice(idx + 1).trim();
      if (!env[key]) env[key] = value;
    }
  }
  return env;
}

function parseCsvRows(csvText) {
  const rows = [];
  let row = [];
  let current = "";
  let inQuotes = false;
  const normalized = csvText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    const nextCh = normalized[i + 1];
    if (inQuotes) {
      if (ch === '"') {
        if (nextCh === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(current);
      current = "";
    } else if (ch === "\n") {
      row.push(current);
      rows.push(row);
      row = [];
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.length > 0 || row.length > 0) {
    row.push(current);
    rows.push(row);
  }
  return rows;
}

function parseKvCsv(csvText) {
  const map = {};
  const rows = parseCsvRows(csvText);
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.length === 0) continue;
    const field = (row[0] || "").trim();
    if (!field) continue;
    map[field] = row.slice(1).join(",").trim();
  }
  return map;
}

function escapeHtml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

async function fetchLiveCsv(env) {
  const supabaseUrl = (env.VITE_SUPABASE_URL || "").trim();
  const supabaseKey = (env.VITE_SUPABASE_ANON_KEY || "").trim();
  if (!supabaseUrl || !supabaseKey) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(
      `${supabaseUrl.replace(/\/+$/, "")}/rest/v1/portfolio_data?id=eq.main&select=content`,
      {
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
        },
        signal: controller.signal,
      }
    );
    if (!res.ok) return null;
    const rows = await res.json();
    const content = rows?.[0]?.content;
    return typeof content === "string" && content.trim() ? content : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function run() {
  const distDir = path.resolve(process.cwd(), "dist");
  const indexPath = path.join(distDir, "index.html");
  if (!fs.existsSync(indexPath)) {
    console.warn("[prerender-seo] dist/index.html not found, skipping.");
    return;
  }

  const env = loadEnvMap();
  const liveCsv = await fetchLiveCsv(env);
  const fields = liveCsv ? parseKvCsv(liveCsv) : {};

  const name = fields.name || "Prem Kumar K";
  const roleTitle = fields.title || "Full Stack Developer";
  const specialization = fields.specialization || "";
  const canonicalBase = (fields.seo_canonical_url || DEFAULT_CANONICAL_ORIGIN).replace(/\/+$/, "");
  const canonicalUrl = `${canonicalBase}/`;

  const skills = [];
  if (fields.hero_tags) {
    skills.push(...fields.hero_tags.split(",").map((s) => s.trim()).filter(Boolean));
  }
  for (let i = 1; i <= 15; i++) {
    if (fields[`skill${i}_items`]) {
      skills.push(...fields[`skill${i}_items`].split(",").map((s) => s.trim()).filter(Boolean));
    }
  }
  const uniqueSkills = Array.from(new Set(skills)).slice(0, 14);

  const projects = [];
  for (let i = 1; i <= 15; i++) {
    if (fields[`project${i}_title`]) {
      projects.push({
        title: fields[`project${i}_title`],
        description: fields[`project${i}_description`] || "",
      });
    }
  }

  const seoTitle = fields.seo_title || `${name} | ${roleTitle} | Portfolio`;
  const seoDescription =
    fields.seo_description ||
    fields.bio_summary ||
    `Explore ${name}'s portfolio as a ${roleTitle}${specialization ? ` (${specialization})` : ""}, featuring projects, experience, and technical skills.`;
  const seoKeywords =
    fields.seo_keywords ||
    [name, `${name} portfolio`, `${name} developer`, roleTitle, specialization, ...uniqueSkills]
      .filter(Boolean)
      .join(", ");
  const seoProfileAlt = fields.seo_profile_alt || `${name} - ${roleTitle}`;
  const ogImage =
    fields.seo_og_image && /^https?:\/\//i.test(fields.seo_og_image)
      ? fields.seo_og_image
      : `${canonicalBase}/images/profile.jpg`;

  const sameAs = [fields.github_link, fields.linkedin_link, fields.leetcode_link].filter(
    (link) => link && /^https?:\/\//i.test(link)
  );

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Person",
        "@id": `${canonicalUrl}#person`,
        name,
        url: canonicalUrl,
        image: ogImage,
        jobTitle: roleTitle,
        description: seoDescription,
        ...(sameAs.length > 0 ? { sameAs } : {}),
        ...(uniqueSkills.length > 0 ? { knowsAbout: uniqueSkills } : {}),
        ...(fields.address ? { homeLocation: { "@type": "Place", name: fields.address } } : {}),
        ...(fields.education
          ? {
              alumniOf: {
                "@type": "EducationalOrganization",
                name: fields.education.split("|")[0].trim(),
              },
            }
          : {}),
      },
      {
        "@type": "WebSite",
        "@id": `${canonicalUrl}#website`,
        name: `${name} | Portfolio`,
        url: canonicalUrl,
        publisher: { "@id": `${canonicalUrl}#person` },
      },
      {
        "@type": "ProfilePage",
        "@id": `${canonicalUrl}#profilepage`,
        url: canonicalUrl,
        name: seoTitle,
        description: seoDescription,
        mainEntity: { "@id": `${canonicalUrl}#person` },
        isPartOf: { "@id": `${canonicalUrl}#website` },
      },
    ],
  };

  let html = fs.readFileSync(indexPath, "utf8");
  const jsonLdScript = `  <script id="portfolio-jsonld" type="application/ld+json">${JSON.stringify(jsonLd)}</script>`;

  html = html
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(seoTitle)}</title>`)
    .replace(
      /<meta\s+name="description"[^>]*>/i,
      `<meta name="description" content="${escapeHtml(seoDescription)}" />`
    )
    .replace(
      /<meta\s+name="keywords"[^>]*>/i,
      `<meta name="keywords" content="${escapeHtml(seoKeywords)}" />`
    )
    .replace(
      /<link\s+rel="canonical"[^>]*>/i,
      `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`
    )
    .replace(
      /<meta\s+property="og:title"[^>]*>/i,
      `<meta property="og:title" content="${escapeHtml(seoTitle)}" />`
    )
    .replace(
      /<meta\s+property="og:description"[^>]*>/i,
      `<meta property="og:description" content="${escapeHtml(seoDescription)}" />`
    )
    .replace(
      /<meta\s+property="og:url"[^>]*>/i,
      `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`
    )
    .replace(
      /<meta\s+property="og:image"[^>]*>/i,
      `<meta property="og:image" content="${escapeHtml(ogImage)}" />`
    )
    .replace(
      /<meta\s+property="og:image:alt"[^>]*>/i,
      `<meta property="og:image:alt" content="${escapeHtml(seoProfileAlt)}" />`
    )
    .replace(
      /<meta\s+name="twitter:title"[^>]*>/i,
      `<meta name="twitter:title" content="${escapeHtml(seoTitle)}" />`
    )
    .replace(
      /<meta\s+name="twitter:description"[^>]*>/i,
      `<meta name="twitter:description" content="${escapeHtml(seoDescription)}" />`
    )
    .replace(
      /<meta\s+name="twitter:image"[^>]*>/i,
      `<meta name="twitter:image" content="${escapeHtml(ogImage)}" />`
    );

  if (html.includes('id="portfolio-jsonld"')) {
    html = html.replace(/<script\s+id="portfolio-jsonld"[\s\S]*?<\/script>/i, jsonLdScript);
  } else {
    html = html.replace("</head>", `${jsonLdScript}\n</head>`);
  }

  // Provide clean noscript semantic profile HTML for non-JS crawlers (never visible to JS users)
  const noscriptSummary = `<noscript><main><h1>${escapeHtml(name)}</h1><p>${escapeHtml(roleTitle)}${specialization ? ` - ${escapeHtml(specialization)}` : ""}</p><p>${escapeHtml(seoDescription)}</p>${uniqueSkills.length ? `<p>Skills: ${escapeHtml(uniqueSkills.join(", "))}</p>` : ""}${projects.length ? `<ul>${projects.map((p) => `<li><strong>${escapeHtml(p.title)}</strong>: ${escapeHtml(p.description)}</li>`).join("")}</ul>` : ""}</main></noscript>`;
  html = html.replace(/<div\s+id="root">\s*<\/div>/i, `<div id="root"></div>\n  ${noscriptSummary}`);

  fs.writeFileSync(indexPath, html, "utf8");

  // Refresh dist/sitemap.xml lastmod cleanly
  const today = new Date().toISOString().slice(0, 10);
  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap.xsd" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">\n  <url>\n    <loc>${escapeHtml(canonicalUrl)}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>1.0</priority>\n  </url>\n</urlset>\n`;
  // Standard Google-compliant sitemaps namespace
  const cleanSitemapXml = sitemapXml.replace(
    'xmlns="http://www.sitemaps.org/schemas/sitemap.xsd" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"',
    'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"'
  );
  fs.writeFileSync(path.join(distDir, "sitemap.xml"), cleanSitemapXml, "utf8");

  console.log(
    `[prerender-seo] Injected static SEO & JSON-LD into dist/index.html (source: ${liveCsv ? "Supabase live" : "fallback defaults"}).`
  );
}

run().catch((err) => {
  console.warn("[prerender-seo] Non-fatal warning:", err?.message || err);
});
