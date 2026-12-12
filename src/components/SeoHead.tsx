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

function toDisplayCase(value: string): string {
  return value
    .trim()
    .split(/\s+/)
    .map((word) =>
      word.length <= 1
        ? word.toUpperCase()
        : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
    )
    .join(" ");
}

function buildNameVariants(rawName: string): {
  displayName: string;
  alternateNames: string[];
  searchTerms: string[];
} {
  const cleaned = rawName.trim().replace(/\s+/g, " ");
  const displayName = cleaned === cleaned.toUpperCase() ? toDisplayCase(cleaned) : cleaned;
  const parts = displayName.split(" ").filter(Boolean);
  const alts = new Set<string>();

  if (cleaned && cleaned !== displayName) alts.add(cleaned);
  if (parts.length >= 3) {
    // e.g. "Prem Kumar K" -> "Premkumar K", "Prem Kumar", "Premkumar"
    const mergedFirstTwo = `${parts[0]}${parts[1].toLowerCase()}`;
    const rest = parts.slice(2).join(" ");
    alts.add(`${mergedFirstTwo} ${rest}`);
    alts.add(`${parts[0]} ${parts[1]}`);
    alts.add(mergedFirstTwo);
  } else if (parts.length === 2) {
    alts.add(`${parts[0]}${parts[1].toLowerCase()}`);
    alts.add(parts[0]);
  }

  const alternateNames = Array.from(alts).filter(
    (item) => item.toLowerCase() !== displayName.toLowerCase()
  );

  const searchTerms: string[] = [
    displayName,
    ...alternateNames,
    `${displayName} portfolio`,
    `${displayName} developer`,
  ];
  for (const alt of alternateNames.slice(0, 2)) {
    searchTerms.push(`${alt} portfolio`);
    searchTerms.push(`${alt} developer`);
  }

  return { displayName, alternateNames, searchTerms };
}

function addUniqueTerms(target: string[], seen: Set<string>, candidates: Array<string | undefined | null>) {
  for (const raw of candidates) {
    const term = (raw || "").trim().replace(/\s+/g, " ");
    if (!term) continue;
    const key = term.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    target.push(term);
  }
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

    const rawName = (data?.name || "Prem Kumar K").trim();
    const { displayName, alternateNames, searchTerms } = buildNameVariants(rawName);
    const name = displayName;
    const roleTitle = (data?.title || "Full Stack Developer").trim();
    const specialization = (data?.specialization || "").trim();
    const canonicalBase = (data?.seoCanonicalUrl || DEFAULT_CANONICAL_ORIGIN).replace(/\/+$/, "");
    const canonicalUrl = `${canonicalBase}/`;

    const computedTitle =
      (data?.seoTitle || "").trim() || `${name} | ${roleTitle} | Portfolio`;

    const allSkills: string[] = [];
    const skillSeen = new Set<string>();
    addUniqueTerms(allSkills, skillSeen, [
      ...(data?.heroTags || []),
      ...((data?.skillsList || []).flatMap((cat) => cat.skills || [])),
      ...((data?.projects || []).flatMap((proj) => proj.tech || [])),
      ...((data?.experiences || []).flatMap((exp) => exp.tags || [])),
    ]);
    const knowsAbout = allSkills.slice(0, 45);

    const computedDescription =
      (data?.seoDescription || "").trim() ||
      (data?.bioSummary || "").trim() ||
      `Explore ${name}'s portfolio as a ${roleTitle}${specialization ? ` (${specialization})` : ""}, featuring projects, experience, and technical expertise.`;

    const keywordList: string[] = [];
    const keywordSeen = new Set<string>();

    // Custom admin keywords first so user additions always lead without losing verified profile terms
    if (data?.seoKeywords) {
      addUniqueTerms(
        keywordList,
        keywordSeen,
        data.seoKeywords.split(",").map((s) => s.trim())
      );
    }

    const educationTerms: string[] = [];
    const primaryEduParts = (data?.education || "")
      .split("|")
      .map((s) => s.trim())
      .filter(Boolean);
    const collegeEdu = (data?.educationList || []).find((e) => /degree|b\.?tech|srm/i.test(`${e.type} ${e.degree} ${e.institution}`));
    const eduJoined = `${data?.education || ""} ${collegeEdu?.institution || ""} ${collegeEdu?.degree || ""}`.toLowerCase();
    if (eduJoined.includes("srm")) {
      educationTerms.push(
        "SRM student",
        "SRM Ramapuram",
        "SRM Institute Of Science And Technology",
        "SRM IST",
        `${name} SRM`
      );
    }
    if (eduJoined.includes("computer science")) {
      educationTerms.push("B.Tech CSE", "B.Tech Computer Science And Engineering", "Computer Science Engineering student");
    }
    educationTerms.push(...primaryEduParts);
    if (collegeEdu?.institution) educationTerms.push(collegeEdu.institution);
    if (collegeEdu?.degree) educationTerms.push(collegeEdu.degree);

    const locationParts = (data?.address || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const locationTerms: string[] = [...locationParts];
    if (locationParts.some((p) => /chennai/i.test(p))) {
      locationTerms.push("Chennai developer", "India developer", "India");
    }

    const roleSearchTerms: string[] = [
      roleTitle,
      "Software Developer",
      "Web Developer",
      "Full Stack Web Developer",
      "Backend Developer",
      "Frontend Developer",
    ];
    if (allSkills.some((s) => /^python$/i.test(s))) roleSearchTerms.push("Python Developer");
    if (allSkills.some((s) => /^react$/i.test(s))) roleSearchTerms.push("React Developer");
    if (allSkills.some((s) => /^fastapi$/i.test(s))) roleSearchTerms.push("FastAPI Developer");
    if (allSkills.some((s) => /^flask$/i.test(s))) roleSearchTerms.push("Flask Developer");
    if (specialization) roleSearchTerms.push(specialization);

    const projectAndCertTerms: string[] = [];
    for (const proj of data?.projects || []) {
      if (proj.title) projectAndCertTerms.push(proj.title);
      if (proj.category) projectAndCertTerms.push(proj.category);
    }
    for (const cert of data?.certifications || []) {
      if (cert.title) projectAndCertTerms.push(cert.title);
      if (cert.provider) projectAndCertTerms.push(cert.provider);
    }

    addUniqueTerms(keywordList, keywordSeen, [
      ...searchTerms,
      ...roleSearchTerms,
      ...educationTerms,
      ...locationTerms,
      ...allSkills,
      ...projectAndCertTerms,
    ]);

    const computedKeywords = keywordList.slice(0, 85).join(", ");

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
      ...(alternateNames.length > 0 ? { alternateName: alternateNames } : {}),
      url: canonicalUrl,
      image: ogImage,
      jobTitle: roleTitle,
      description: computedDescription,
      ...(sameAs.length > 0 ? { sameAs } : {}),
      ...(knowsAbout.length > 0 ? { knowsAbout } : {}),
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
