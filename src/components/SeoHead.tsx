import React, { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { usePortfolio } from "@/context/PortfolioContext";

const DEFAULT_CANONICAL_ORIGIN = "https://pkportfolioapp.netlify.app";

function upsertMeta(attrName: "name" | "property", attrValue: string, content: string) {
  if (!content) return;
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attrName}="${attrValue}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function upsertLink(rel: string, href: string) {
  if (!href) return;
  let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement("link");
    el.setAttribute("rel", rel);
    document.head.appendChild(el);
  }
  el.setAttribute("href", href);
}

export const SeoHead: React.FC = () => {
  const { data } = usePortfolio();
  const location = useLocation();
  const isAdminRoute = location.pathname.startsWith("/admin");

  useEffect(() => {
    if (isAdminRoute) {
      upsertMeta("name", "robots", "noindex, nofollow");
      return;
    }

    const name = (data?.name || "Prem Kumar K").trim();
    const roleTitle = (data?.title || "Full Stack Developer").trim();
    const specialization = (data?.specialization || "").trim();
    const canonicalBase = (data?.seoCanonicalUrl || DEFAULT_CANONICAL_ORIGIN).replace(/\/+$/, "");
    const canonicalUrl = `${canonicalBase}/`;

    const computedTitle =
      (data?.seoTitle || "").trim() || `${name} | ${roleTitle} | Portfolio`;

    const topSkills = Array.from(
      new Set([
        ...(data?.heroTags || []),
        ...((data?.skillsList || []).flatMap((cat) => cat.skills || [])),
      ])
    )
      .filter(Boolean)
      .slice(0, 12);

    const computedDescription =
      (data?.seoDescription || "").trim() ||
      (data?.bioSummary || "").trim() ||
      `Explore ${name}'s portfolio as a ${roleTitle}${specialization ? ` (${specialization})` : ""}, featuring projects, experience, and technical expertise.`;

    const computedKeywords =
      (data?.seoKeywords || "").trim() ||
      [name, `${name} portfolio`, `${name} developer`, roleTitle, specialization, ...topSkills]
        .filter(Boolean)
        .join(", ");

    const primaryProfile =
      data?.profileImages?.find((p) => p.isPrimary) || data?.profileImages?.[0];
    const configuredOg = (data?.seoOgImage || "").trim();
    const ogImage =
      configuredOg && /^https?:\/\//i.test(configuredOg)
        ? configuredOg
        : primaryProfile?.fileData && /^https?:\/\//i.test(primaryProfile.fileData)
          ? primaryProfile.fileData
          : `${canonicalBase}/images/profile.jpg`;

    const sameAs = [data?.github_link, data?.linkedin_link, data?.leetcode_link].filter(
      (link): link is string => Boolean(link && /^https?:\/\//i.test(link))
    );

    document.title = computedTitle;
    upsertMeta(
      "name",
      "robots",
      "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1"
    );
    upsertMeta("name", "description", computedDescription);
    upsertMeta("name", "keywords", computedKeywords);
    upsertMeta("name", "author", name);
    upsertLink("canonical", canonicalUrl);

    // Open Graph
    upsertMeta("property", "og:title", computedTitle);
    upsertMeta("property", "og:description", computedDescription);
    upsertMeta("property", "og:type", "profile");
    upsertMeta("property", "og:url", canonicalUrl);
    upsertMeta("property", "og:site_name", `${name} Portfolio`);
    upsertMeta("property", "og:image", ogImage);
    upsertMeta(
      "property",
      "og:image:alt",
      (data?.seoProfileAlt || "").trim() || `${name} - ${roleTitle}`
    );

    // Twitter / X
    upsertMeta("name", "twitter:card", "summary_large_image");
    upsertMeta("name", "twitter:title", computedTitle);
    upsertMeta("name", "twitter:description", computedDescription);
    upsertMeta("name", "twitter:image", ogImage);

    // Schema.org JSON-LD (using only verified profile data)
    const personEntity: Record<string, unknown> = {
      "@type": "Person",
      "@id": `${canonicalUrl}#person`,
      name,
      url: canonicalUrl,
      image: ogImage,
      jobTitle: roleTitle,
      description: computedDescription,
      ...(sameAs.length > 0 ? { sameAs } : {}),
      ...(topSkills.length > 0 ? { knowsAbout: topSkills } : {}),
      ...(data?.address
        ? {
            homeLocation: {
              "@type": "Place",
              name: data.address,
            },
          }
        : {}),
      ...(data?.education
        ? {
            alumniOf: {
              "@type": "EducationalOrganization",
              name: data.education.split("|")[0].trim(),
            },
          }
        : {}),
    };

    const jsonLd = {
      "@context": "https://schema.org",
      "@graph": [
        personEntity,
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
          name: computedTitle,
          description: computedDescription,
          mainEntity: { "@id": `${canonicalUrl}#person` },
          isPartOf: { "@id": `${canonicalUrl}#website` },
        },
      ],
    };

    let scriptEl = document.head.querySelector<HTMLScriptElement>('script[id="portfolio-jsonld"]');
    if (!scriptEl) {
      scriptEl = document.createElement("script");
      scriptEl.id = "portfolio-jsonld";
      scriptEl.type = "application/ld+json";
      document.head.appendChild(scriptEl);
    }
    scriptEl.textContent = JSON.stringify(jsonLd);
  }, [data, isAdminRoute]);

  return null;
};
