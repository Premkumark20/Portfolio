import type { PortfolioData } from "@/lib/csvData";

export type PortfolioSectionKey =
  | "personal"
  | "profileImage"
  | "resumes"
  | "projects"
  | "experience"
  | "education"
  | "services"
  | "skills"
  | "certifications"
  | "stats"
  | "seo"
  | "auth";

const CACHE_META_STORAGE_KEY = "portfolio_section_cache_versions_v1";

/**
 * Fast deterministic FNV-1a 32-bit hash for content/section fingerprinting.
 */
export function hashContent(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

export type SectionDigestMap = Record<PortfolioSectionKey, string>;

export function computeSectionDigests(data: PortfolioData): SectionDigestMap {
  return {
    personal: hashContent(
      JSON.stringify({
        name: data.name,
        title: data.title,
        specialization: data.specialization,
        education: data.education,
        cgpa: data.cgpa,
        email: data.email,
        phone: data.phone,
        address: data.address,
        github_username: data.github_username,
        github_link: data.github_link,
        linkedin_username: data.linkedin_username,
        linkedin_link: data.linkedin_link,
        leetcode_username: data.leetcode_username,
        leetcode_link: data.leetcode_link,
        statusBadge: data.statusBadge,
        heroTags: data.heroTags,
        bioSummary: data.bioSummary,
        about: data.about,
      })
    ),
    profileImage: hashContent(JSON.stringify(data.profileImages || [])),
    resumes: hashContent(JSON.stringify(data.resumes || [])),
    projects: hashContent(JSON.stringify(data.projects || [])),
    experience: hashContent(JSON.stringify(data.experiences || [])),
    education: hashContent(JSON.stringify(data.educationList || [])),
    services: hashContent(JSON.stringify(data.servicesList || [])),
    skills: hashContent(JSON.stringify(data.skillsList || [])),
    certifications: hashContent(JSON.stringify(data.certifications || [])),
    stats: hashContent(JSON.stringify(data.statsList || [])),
    seo: hashContent(
      JSON.stringify({
        seoTitle: data.seoTitle || "",
        seoDescription: data.seoDescription || "",
        seoKeywords: data.seoKeywords || "",
        seoOgImage: data.seoOgImage || "",
        seoProfileAlt: data.seoProfileAlt || "",
        seoCanonicalUrl: data.seoCanonicalUrl || "",
      })
    ),
    auth: hashContent(
      JSON.stringify({
        adminUserHash: data.adminUserHash || "",
        adminPassHash: data.adminPassHash || "",
        tempCredential: data.tempCredential || null,
      })
    ),
  };
}

/**
 * Identifies strictly which portfolio sections differ between two snapshots.
 */
export function diffPortfolioSections(
  prev: PortfolioData | null,
  next: PortfolioData
): PortfolioSectionKey[] {
  const nextDigests = computeSectionDigests(next);
  if (!prev) {
    return Object.keys(nextDigests) as PortfolioSectionKey[];
  }
  const prevDigests = computeSectionDigests(prev);
  return (Object.keys(nextDigests) as PortfolioSectionKey[]).filter(
    (key) => prevDigests[key] !== nextDigests[key]
  );
}

/**
 * Merges only invalidated sections into the active PortfolioData object so unchanged arrays keep referential identity.
 */
export function mergeUpdatedSections(
  current: PortfolioData | null,
  incoming: PortfolioData,
  changedSections: PortfolioSectionKey[]
): PortfolioData {
  if (!current || changedSections.length === 0) {
    return current || incoming;
  }

  const changed = new Set(changedSections);
  const next: PortfolioData = { ...current };

  if (changed.has("personal")) {
    next.name = incoming.name;
    next.title = incoming.title;
    next.specialization = incoming.specialization;
    next.education = incoming.education;
    next.cgpa = incoming.cgpa;
    next.email = incoming.email;
    next.phone = incoming.phone;
    next.address = incoming.address;
    next.github_username = incoming.github_username;
    next.github_link = incoming.github_link;
    next.linkedin_username = incoming.linkedin_username;
    next.linkedin_link = incoming.linkedin_link;
    next.leetcode_username = incoming.leetcode_username;
    next.leetcode_link = incoming.leetcode_link;
    next.statusBadge = incoming.statusBadge;
    next.heroTags = incoming.heroTags;
    next.bioSummary = incoming.bioSummary;
    next.about = incoming.about;
  }
  if (changed.has("profileImage")) next.profileImages = incoming.profileImages;
  if (changed.has("resumes")) next.resumes = incoming.resumes;
  if (changed.has("projects")) next.projects = incoming.projects;
  if (changed.has("experience")) next.experiences = incoming.experiences;
  if (changed.has("education")) next.educationList = incoming.educationList;
  if (changed.has("services")) next.servicesList = incoming.servicesList;
  if (changed.has("skills")) next.skillsList = incoming.skillsList;
  if (changed.has("certifications")) next.certifications = incoming.certifications;
  if (changed.has("stats")) next.statsList = incoming.statsList;
  if (changed.has("seo")) {
    next.seoTitle = incoming.seoTitle;
    next.seoDescription = incoming.seoDescription;
    next.seoKeywords = incoming.seoKeywords;
    next.seoOgImage = incoming.seoOgImage;
    next.seoProfileAlt = incoming.seoProfileAlt;
    next.seoCanonicalUrl = incoming.seoCanonicalUrl;
  }
  if (changed.has("auth")) {
    next.adminUserHash = incoming.adminUserHash;
    next.adminPassHash = incoming.adminPassHash;
    next.tempCredential = incoming.tempCredential;
  }

  return next;
}

export interface CacheVersionRecord {
  updatedAt: number;
  digests: SectionDigestMap;
}

export function recordSectionCacheVersions(data: PortfolioData): void {
  try {
    const record: CacheVersionRecord = {
      updatedAt: Date.now(),
      digests: computeSectionDigests(data),
    };
    localStorage.setItem(CACHE_META_STORAGE_KEY, JSON.stringify(record));
  } catch {
    /* ignore storage quota errors */
  }
}

export function invalidateSectionCache(sections: PortfolioSectionKey[]): void {
  try {
    const raw = localStorage.getItem(CACHE_META_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as CacheVersionRecord;
    if (!parsed?.digests) return;
    for (const section of sections) {
      delete parsed.digests[section];
    }
    localStorage.setItem(CACHE_META_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    /* ignore cache invalidation storage errors */
  }
}

/**
 * Computes a stable short version tag for images/resumes to drive cache busting cleanly.
 */
export function extractAssetVersionTag(
  fileData: string,
  uploadDate?: string,
  explicitVersion?: string
): string {
  if (explicitVersion) return explicitVersion;
  if (!fileData) return "default";
  return hashContent(`${fileData.slice(0, 256)}:${fileData.length}:${uploadDate || ""}`);
}

/**
 * Appends a cache-busting `?v=` query parameter to HTTP or relative path URLs without touching `data:` URIs.
 */
export function appendVersionParam(url: string, versionTag: string): string {
  if (!url || !versionTag || url.startsWith("data:") || url.startsWith("blob:")) {
    return url;
  }
  try {
    const isAbsolute = /^https?:\/\//i.test(url);
    const base = isAbsolute ? undefined : window.location.origin;
    const parsed = new URL(url, base);
    parsed.searchParams.set("v", versionTag);
    return isAbsolute ? parsed.toString() : `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    const separator = url.includes("?") ? "&" : "?";
    return `${url}${separator}v=${encodeURIComponent(versionTag)}`;
  }
}
