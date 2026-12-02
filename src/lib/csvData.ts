import { Users, User } from "lucide-react";
import { supabase } from "./supabaseClient";
import { obfuscateText, deobfuscateText } from "./hash";
import { capitalizeWords } from "./utils";

const defaultCsvModules = import.meta.glob<{ DEFAULT_PORTFOLIO_CSV?: string }>("../data/defaultPortfolioCsv.ts", { eager: true });
const DEFAULT_PORTFOLIO_CSV = Object.values(defaultCsvModules)[0]?.DEFAULT_PORTFOLIO_CSV || "field,value";

export interface ExperienceItem {
  id?: string;
  order?: number;
  role: string;
  company: string;
  location: string;
  duration: string;
  summary: string;
  tags: string[];
  gradient?: string;
}

export interface ResumeItem {
  id: string;
  name: string;
  uploadDate: string;
  fileData: string;
  isPrimary: boolean;
  version?: string;
}

export interface ProfileImageItem {
  id: string;
  name: string;
  uploadDate: string;
  fileData: string;
  isPrimary: boolean;
  version?: string;
}

export interface TempCredential {
  id: string;
  userHash: string;
  passHash: string;
  createdAt: number;
  expiresAt: number;
  durationLabel: string;
  permission: 'read' | 'edit';
  plainUsername?: string;
  plainPassword?: string;
}

export interface PortfolioData {
  name: string;
  title: string;
  specialization: string;
  education: string;
  cgpa: string;
  email: string;
  phone: string;
  address: string;
  github_username: string;
  github_link: string;
  linkedin_username: string;
  linkedin_link: string;
  leetcode_username: string;
  leetcode_link: string;
  statusBadge: string;
  heroTags: string[];
  bioSummary: string;
  about: string;
  resumes?: ResumeItem[];
  profileImages?: ProfileImageItem[];
  experiences: ExperienceItem[];
  projects: Array<{
    order?: number;
    title: string;
    description: string;
    tech: string[];
    type: string;
    duration: string;
    category: string;
    github: string | null;
    live: string | null;
    progress: number;
  }>;
  certifications: Array<{
    order?: number;
    title: string;
    provider: string;
    date: string;
    certificateId: string;
    link: string;
    level: string;
  }>;
  educationList: Array<{
    order?: number;
    type: string;
    institution: string;
    location: string;
    degree: string;
    specialization: string;
    period: string;
    score: string;
    statusBadge: string;
    isPrimary: boolean;
  }>;
  servicesList: Array<{
    order?: number;
    title: string;
    desc: string;
    tech: string[];
  }>;
  skillsList: Array<{
    order?: number;
    category: string;
    skills: string[];
  }>;
  statsList: Array<{
    order?: number;
    label: string;
    value: string;
    subtext: string;
  }>;
  seoTitle?: string;
  seoDescription?: string;
  seoKeywords?: string;
  seoOgImage?: string;
  seoProfileAlt?: string;
  seoCanonicalUrl?: string;
  adminUserHash?: string;
  adminPassHash?: string;
  tempCredential?: TempCredential | null;
}



const parseCSVRows = (csvText: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let current = '';
  let inQuotes = false;
  const text = csvText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(current);
        current = '';
      } else if (ch === '\n') {
        row.push(current);
        rows.push(row);
        row = [];
        current = '';
      } else {
        current += ch;
      }
    }
  }

  if (current.length > 0 || row.length > 0) {
    row.push(current);
    rows.push(row);
  }

  return rows;
};

export const hasCSVField = (csvText: string, targetField: string): boolean => {
  try {
    const rows = parseCSVRows(csvText);
    for (let i = 1; i < rows.length; i++) {
      const field = (rows[i]?.[0] || '').trim();
      if (field === targetField) return true;
    }
  } catch {
    /* ignore */
  }
  return false;
};

export const parseCSVData = (csvText: string): PortfolioData => {
  try {
    const rows = parseCSVRows(csvText);
    const data: Record<string, string> = {};

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (!row || row.length === 0) continue;
      const field = (row[0] || '').trim();
      if (!field) continue;
      const values = row.slice(1);
      while (values.length > 1 && values[values.length - 1].trim() === '') {
        values.pop();
      }
      data[field] = values.join(',').trim();
    }

    const resumes: ResumeItem[] = [];
    const profileImages: ProfileImageItem[] = [];
    const experiences: ExperienceItem[] = [];
    const projects = [];
    const certifications = [];
    const educationList = [];
    const servicesList = [];
    const skillsList = [];
    const statsList = [];

    // Parse resumes
    for (let i = 1; i <= 10; i++) {
      const name = data[`resume${i}_name`];
      if (name) {
        resumes.push({
          id: `resume-${i}`,
          name,
          uploadDate: data[`resume${i}_date`] || '',
          fileData: data[`resume${i}_file`] || '',
          isPrimary: data[`resume${i}_primary`] === 'true',
          version: data[`resume${i}_version`] || undefined,
        });
      }
    }

    if (resumes.length === 0) {
      resumes.push({
        id: 'resume-1',
        name: 'Prem_Kumar_Resume.pdf',
        uploadDate: 'May 2025',
        fileData: '/resume/Prem_Kumar_Resume.pdf',
        isPrimary: true,
      });
    } else if (!resumes.some((r) => r.isPrimary)) {
      resumes[0].isPrimary = true;
    }
    resumes.sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));

    // Parse profile images
    for (let i = 1; i <= 20; i++) {
      const name = data[`profile${i}_name`];
      if (name) {
        profileImages.push({
          id: `profile-${i}`,
          name,
          uploadDate: data[`profile${i}_date`] || '',
          fileData: data[`profile${i}_file`] || '',
          isPrimary: data[`profile${i}_primary`] === 'true',
          version: data[`profile${i}_version`] || undefined,
        });
      }
    }
    if (profileImages.length > 0 && !profileImages.some((p) => p.isPrimary)) {
      profileImages[0].isPrimary = true;
    }
    profileImages.sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));

    // Parse experiences
    for (let i = 1; i <= 15; i++) {
      const role = data[`exp${i}_role`];
      if (role) {
        const rawOrder = parseInt(data[`exp${i}_order`], 10);
        const order = !isNaN(rawOrder) ? rawOrder : i;
        experiences.push({
          id: `exp-${i}`,
          order,
          role: capitalizeWords(role),
          company: capitalizeWords(data[`exp${i}_company`] || ''),
          location: data[`exp${i}_location`] ? capitalizeWords(data[`exp${i}_location`]) : '',
          duration: data[`exp${i}_duration`] ? capitalizeWords(data[`exp${i}_duration`]) : '',
          summary: data[`exp${i}_summary`] || '',
          tags: (data[`exp${i}_tags`] || '').split(',').map(t => capitalizeWords(t.trim())).filter(Boolean),
          gradient: data[`exp${i}_gradient`] || 'from-primary to-primary-glow',
        });
      }
    }
    experiences.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

    // Parse projects
    for (let i = 1; i <= 15; i++) {
      const title = data[`project${i}_title`];
      if (title) {
        const rawOrder = parseInt(data[`project${i}_order`], 10);
        const order = !isNaN(rawOrder) ? rawOrder : i;
        const rawProgress = parseInt(data[`project${i}_progress`], 10);
        const progress = !isNaN(rawProgress) ? rawProgress : Math.max(50, 90 - (i - 1) * 10);

        projects.push({
          order,
          title: capitalizeWords(title),
          description: data[`project${i}_description`] || '',
          tech: (data[`project${i}_tech`] || '').split(',').map(t => capitalizeWords(t.trim())).filter(t => t),
          type: data[`project${i}_type`] ? capitalizeWords(data[`project${i}_type`]) : '',
          duration: data[`project${i}_duration`] ? capitalizeWords(data[`project${i}_duration`]) : '',
          category: data[`project${i}_category`] ? capitalizeWords(data[`project${i}_category`]) : '',
          github: data[`project${i}_github`] || null,
          live: data[`project${i}_live`] || null,
          progress,
        });
      }
    }
    projects.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

    // Parse certifications
    for (let i = 1; i <= 15; i++) {
      const title = data[`cert${i}_title`];
      if (title) {
        const rawOrder = parseInt(data[`cert${i}_order`], 10);
        const order = !isNaN(rawOrder) ? rawOrder : i;
        certifications.push({
          order,
          title: capitalizeWords(title),
          provider: data[`cert${i}_provider`] ? capitalizeWords(data[`cert${i}_provider`]) : '',
          date: data[`cert${i}_date`] ? capitalizeWords(data[`cert${i}_date`]) : '',
          certificateId: data[`cert${i}_id`] || '',
          link: data[`cert${i}_link`] || '',
          level: data[`cert${i}_level`] ? capitalizeWords(data[`cert${i}_level`]) : '',
        });
      }
    }
    certifications.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

    // Parse education items
    for (let i = 1; i <= 15; i++) {
      const degree = data[`edu${i}_degree`];
      if (degree) {
        const rawOrder = parseInt(data[`edu${i}_order`], 10);
        const order = !isNaN(rawOrder) ? rawOrder : i;
        let score = data[`edu${i}_score`] || '';
        if (i === 1 && data.cgpa) {
          score = score.includes('CGPA') ? `${data.cgpa} CGPA` : data.cgpa;
        }
        educationList.push({
          order,
          type: capitalizeWords(data[`edu${i}_type`] || (i === 1 ? 'Degree' : i === 2 ? 'High School' : 'Secondary School')),
          institution: capitalizeWords(data[`edu${i}_institution`] || ''),
          location: data[`edu${i}_location`] ? capitalizeWords(data[`edu${i}_location`]) : '',
          degree: capitalizeWords(degree),
          specialization: data[`edu${i}_specialization`] ? capitalizeWords(data[`edu${i}_specialization`]) : '',
          period: data[`edu${i}_period`] ? capitalizeWords(data[`edu${i}_period`]) : '',
          score: data[`edu${i}_score`] ? capitalizeWords(data[`edu${i}_score`]) : score,
          statusBadge: capitalizeWords(data[`edu${i}_status`] || (i === 1 ? 'Currently Enrolled' : 'Completed')),
          isPrimary: i === 1,
        });
      }
    }
    educationList.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

    // Parse services
    for (let i = 1; i <= 15; i++) {
      const title = data[`service${i}_title`];
      if (title) {
        const rawOrder = parseInt(data[`service${i}_order`], 10);
        const order = !isNaN(rawOrder) ? rawOrder : i;
        servicesList.push({
          order,
          title: capitalizeWords(title),
          desc: data[`service${i}_desc`] || '',
          tech: (data[`service${i}_tech`] || '').split(',').map(t => capitalizeWords(t.trim())).filter(t => t),
        });
      }
    }
    servicesList.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

    // Parse skills
    for (let i = 1; i <= 15; i++) {
      const category = data[`skill${i}_title`];
      if (category) {
        const rawOrder = parseInt(data[`skill${i}_order`], 10);
        const order = !isNaN(rawOrder) ? rawOrder : i;
        skillsList.push({
          order,
          category: capitalizeWords(category),
          skills: (data[`skill${i}_items`] || '').split(',').map(s => capitalizeWords(s.trim())).filter(s => s),
        });
      }
    }
    skillsList.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

    // Parse stats
    for (let i = 1; i <= 10; i++) {
      const label = data[`stat${i}_label`];
      if (label) {
        const rawOrder = parseInt(data[`stat${i}_order`], 10);
        const order = !isNaN(rawOrder) ? rawOrder : i;
        statsList.push({
          order,
          label: capitalizeWords(label),
          value: data[`stat${i}_value`] || '',
          subtext: data[`stat${i}_subtext`] ? capitalizeWords(data[`stat${i}_subtext`]) : '',
        });
      }
    }
    statsList.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

    const heroTags = (data.hero_tags || '').split(',').map(t => t.trim()).filter(Boolean);

    const adminUserHash = data['auth_admin_user_hash'] || data['admin_user_hash'] || data['auth_admin_username_hash'] || '';
    const adminPassHash = data['auth_admin_pass_hash'] || data['admin_pass_hash'] || data['auth_admin_password_hash'] || '';

    let tempCredential: TempCredential | null = null;
    const tempUserHash = data['temp_cred_user_hash'] || data['temp_cred1_user_hash'];
    const tempPassHash = data['temp_cred_pass_hash'] || data['temp_cred1_pass_hash'];
    const tempExpiresAt = parseInt(data['temp_cred_expires_at'] || data['temp_cred1_expires_at'] || '0', 10);
    const tempCreatedAt = parseInt(data['temp_cred_created_at'] || data['temp_cred1_created_at'] || '0', 10);
    const tempDuration = data['temp_cred_duration'] || data['temp_cred1_duration'] || 'Custom';
    const tempPermRaw = data['temp_cred_permission'] || data['temp_cred1_permission'] || 'read';
    const tempPermission: 'read' | 'edit' = tempPermRaw === 'edit' ? 'edit' : 'read';

    if (tempUserHash && tempPassHash && !isNaN(tempExpiresAt) && tempExpiresAt > 0) {
      let plainUsername = data['temp_cred_plain_username'] || data['temp_cred_username'] || '';
      let plainPassword = '';
      const rawEncPass = data['temp_cred_plain_password'] || data['temp_cred_password'] || '';
      if (rawEncPass) {
        plainPassword = deobfuscateText(rawEncPass);
      }

      // Check localStorage cache as fallback if not present in CSV
      if (!plainUsername || !plainPassword) {
        try {
          const cached = localStorage.getItem('portfolio_temp_plain_cache');
          if (cached) {
            const parsed = JSON.parse(cached);
            if (parsed.userHash === tempUserHash && parsed.passHash === tempPassHash) {
              if (!plainUsername) plainUsername = parsed.username || '';
              if (!plainPassword) plainPassword = parsed.password || '';
            }
          }
        } catch {
          /* ignore localStorage parse errors */
        }
      }

      tempCredential = {
        id: `temp-${tempCreatedAt || Date.now()}`,
        userHash: tempUserHash,
        passHash: tempPassHash,
        createdAt: tempCreatedAt || Date.now(),
        expiresAt: tempExpiresAt,
        durationLabel: tempDuration,
        permission: tempPermission,
        plainUsername: plainUsername || 'Temporary User',
        plainPassword: plainPassword || '',
      };
    }

    return {
      name: data.name ? capitalizeWords(data.name) : '',
      title: data.title ? capitalizeWords(data.title) : '',
      specialization: data.specialization ? capitalizeWords(data.specialization) : '',
      education: data.education ? capitalizeWords(data.education) : '',
      cgpa: data.cgpa || '',
      email: data.email || '',
      phone: data.phone || '',
      address: data.address ? capitalizeWords(data.address) : '',
      github_username: data.github_username || '',
      github_link: data.github_link || '',
      linkedin_username: data.linkedin_username || '',
      linkedin_link: data.linkedin_link || '',
      leetcode_username: data.leetcode_username || '',
      leetcode_link: data.leetcode_link || '',
      statusBadge: data.status_badge ? capitalizeWords(data.status_badge) : '',
      heroTags: heroTags.map(capitalizeWords),
      bioSummary: data.bio_summary || '',
      about: data.about || '',
      resumes,
      profileImages,
      experiences,
      projects,
      certifications,
      educationList,
      servicesList,
      skillsList,
      statsList,
      seoTitle: data.seo_title || '',
      seoDescription: data.seo_description || '',
      seoKeywords: data.seo_keywords || '',
      seoOgImage: data.seo_og_image || '',
      seoProfileAlt: data.seo_profile_alt || '',
      seoCanonicalUrl: data.seo_canonical_url || '',
      adminUserHash,
      adminPassHash,
      tempCredential,
    };
  } catch (error) {
    console.error('Error parsing CSV:', error);
    return getDefaultData();
  }
};

export const generateCSVFromData = (data: PortfolioData): string => {
  const lines: string[] = ['field,value'];

  const addLine = (field: string, value: string | number | boolean | null | undefined) => {
    if (value === null || value === undefined) {
      lines.push(`${field},`);
      return;
    }
    const valStr = String(value);
    if (valStr.includes(',') || valStr.includes('"') || valStr.includes('\n')) {
      lines.push(`${field},"${valStr.replace(/"/g, '""')}"`);
    } else {
      lines.push(`${field},${valStr}`);
    }
  };

  addLine('name', data.name);
  addLine('title', data.title);
  addLine('specialization', data.specialization);
  addLine('education', data.education);
  addLine('cgpa', data.cgpa);
  addLine('email', data.email);
  addLine('phone', data.phone);
  addLine('address', data.address);
  addLine('github_username', data.github_username);
  addLine('github_link', data.github_link);
  addLine('linkedin_username', data.linkedin_username);
  addLine('linkedin_link', data.linkedin_link);
  addLine('leetcode_username', data.leetcode_username);
  addLine('leetcode_link', data.leetcode_link);
  addLine('status_badge', data.statusBadge);
  addLine('hero_tags', data.heroTags ? data.heroTags.join(', ') : '');
  addLine('bio_summary', data.bioSummary);
  addLine('about', data.about);

  // Resumes
  (data.resumes || []).forEach((res, i) => {
    const idx = i + 1;
    addLine(`resume${idx}_name`, res.name);
    addLine(`resume${idx}_date`, res.uploadDate);
    addLine(`resume${idx}_file`, res.fileData);
    addLine(`resume${idx}_primary`, res.isPrimary ? 'true' : 'false');
    if (res.version) addLine(`resume${idx}_version`, res.version);
  });

  // Profile Images
  (data.profileImages || []).forEach((img, i) => {
    const idx = i + 1;
    addLine(`profile${idx}_name`, img.name);
    addLine(`profile${idx}_date`, img.uploadDate);
    addLine(`profile${idx}_file`, img.fileData);
    addLine(`profile${idx}_primary`, img.isPrimary ? 'true' : 'false');
    if (img.version) addLine(`profile${idx}_version`, img.version);
  });

  // Stats
  (data.statsList || []).forEach((stat, i) => {
    const idx = i + 1;
    addLine(`stat${idx}_order`, idx);
    addLine(`stat${idx}_label`, stat.label);
    addLine(`stat${idx}_value`, stat.value);
    addLine(`stat${idx}_subtext`, stat.subtext);
  });

  // Services
  (data.servicesList || []).forEach((srv, i) => {
    const idx = i + 1;
    addLine(`service${idx}_order`, idx);
    addLine(`service${idx}_title`, srv.title);
    addLine(`service${idx}_desc`, srv.desc);
    addLine(`service${idx}_tech`, srv.tech ? srv.tech.join(', ') : '');
  });

  // Skills
  (data.skillsList || []).forEach((sk, i) => {
    const idx = i + 1;
    addLine(`skill${idx}_order`, idx);
    addLine(`skill${idx}_title`, sk.category);
    addLine(`skill${idx}_items`, sk.skills ? sk.skills.join(', ') : '');
  });

  // Projects
  (data.projects || []).forEach((proj, i) => {
    const idx = i + 1;
    addLine(`project${idx}_order`, idx);
    addLine(`project${idx}_title`, proj.title);
    addLine(`project${idx}_description`, proj.description);
    addLine(`project${idx}_tech`, proj.tech ? proj.tech.join(', ') : '');
    addLine(`project${idx}_type`, proj.type);
    addLine(`project${idx}_duration`, proj.duration);
    addLine(`project${idx}_category`, proj.category);
    addLine(`project${idx}_github`, proj.github || '');
    addLine(`project${idx}_live`, proj.live || '');
    addLine(`project${idx}_progress`, proj.progress);
  });

  // Certifications
  (data.certifications || []).forEach((cert, i) => {
    const idx = i + 1;
    addLine(`cert${idx}_order`, idx);
    addLine(`cert${idx}_title`, cert.title);
    addLine(`cert${idx}_provider`, cert.provider);
    addLine(`cert${idx}_date`, cert.date);
    addLine(`cert${idx}_id`, cert.certificateId);
    addLine(`cert${idx}_link`, cert.link);
    addLine(`cert${idx}_level`, cert.level);
  });

  // Education
  (data.educationList || []).forEach((edu, i) => {
    const idx = i + 1;
    addLine(`edu${idx}_order`, idx);
    addLine(`edu${idx}_type`, edu.type);
    addLine(`edu${idx}_institution`, edu.institution);
    addLine(`edu${idx}_location`, edu.location);
    addLine(`edu${idx}_degree`, edu.degree);
    addLine(`edu${idx}_specialization`, edu.specialization);
    addLine(`edu${idx}_period`, edu.period);
    addLine(`edu${idx}_score`, edu.score);
    addLine(`edu${idx}_status`, edu.statusBadge);
  });

  // Experiences
  (data.experiences || []).forEach((exp, i) => {
    const idx = i + 1;
    addLine(`exp${idx}_order`, idx);
    addLine(`exp${idx}_role`, exp.role);
    addLine(`exp${idx}_company`, exp.company);
    addLine(`exp${idx}_location`, exp.location);
    addLine(`exp${idx}_duration`, exp.duration);
    addLine(`exp${idx}_summary`, exp.summary);
    addLine(`exp${idx}_tags`, exp.tags ? exp.tags.join(', ') : '');
    addLine(`exp${idx}_gradient`, exp.gradient || '');
  });

  // Dynamic SEO Metadata (if configured in Admin Dashboard)
  if (data.seoTitle) addLine('seo_title', data.seoTitle);
  if (data.seoDescription) addLine('seo_description', data.seoDescription);
  if (data.seoKeywords) addLine('seo_keywords', data.seoKeywords);
  if (data.seoOgImage) addLine('seo_og_image', data.seoOgImage);
  if (data.seoProfileAlt) addLine('seo_profile_alt', data.seoProfileAlt);
  if (data.seoCanonicalUrl) addLine('seo_canonical_url', data.seoCanonicalUrl);

  // Hashed Admin Credentials (if customized)
  if (data.adminUserHash) addLine('auth_admin_user_hash', data.adminUserHash);
  if (data.adminPassHash) addLine('auth_admin_pass_hash', data.adminPassHash);

  // Temporary Credential (hashes, expiration, and safe obfuscated credentials for cross-device sync)
  if (data.tempCredential && data.tempCredential.userHash && data.tempCredential.passHash) {
    addLine('temp_cred_user_hash', data.tempCredential.userHash);
    addLine('temp_cred_pass_hash', data.tempCredential.passHash);
    addLine('temp_cred_expires_at', data.tempCredential.expiresAt);
    addLine('temp_cred_created_at', data.tempCredential.createdAt);
    addLine('temp_cred_duration', data.tempCredential.durationLabel);
    addLine('temp_cred_permission', data.tempCredential.permission || 'read');
    if (data.tempCredential.plainUsername) {
      addLine('temp_cred_plain_username', data.tempCredential.plainUsername);
    }
    if (data.tempCredential.plainPassword) {
      addLine('temp_cred_plain_password', obfuscateText(data.tempCredential.plainPassword));
    }
  }

  return lines.join('\n');
};

const STORAGE_KEY = 'portfolio_custom_csv_data';

export const saveCSVToStorage = (csvText: string) => {
  try {
    localStorage.setItem(STORAGE_KEY, csvText);
  } catch (err) {
    console.error('Error saving CSV to localStorage:', err);
  }
};

export const loadCSVFromStorage = (): string | null => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw || !raw.trim()) return null;
    const parsed = parseCSVData(raw);
    if (!parsed.name || !parsed.name.trim()) {
      console.warn('Disregarding invalid or empty CSV from localStorage.');
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return raw;
  } catch (err) {
    console.error('Error loading CSV from localStorage:', err);
    return null;
  }
};

export const clearCSVFromStorage = () => {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (err) {
    console.error('Error clearing CSV from localStorage:', err);
  }
};

let _defaultParsedData: PortfolioData | null = null;

export const getDefaultData = (): PortfolioData => {
  if (!_defaultParsedData) {
    _defaultParsedData = parseCSVData(DEFAULT_PORTFOLIO_CSV);
  }
  return _defaultParsedData;
};

export const getInitialPortfolioData = (): PortfolioData => {
  const customCsv = loadCSVFromStorage();
  if (customCsv && customCsv.trim()) {
    const parsed = parseCSVData(customCsv);
    if (parsed.name && parsed.name.trim()) {
      if (!hasCSVField(customCsv, 'about')) {
        parsed.about = getDefaultData().about;
      }
      _cachedData = parsed;
      return parsed;
    }
    clearCSVFromStorage();
  }
  const defaultData = getDefaultData();
  _cachedData = defaultData;
  return defaultData;
};

// ── Singleton cache ──────────────────────────────────────────────────────────
let _cachedData: PortfolioData | null = null;
let _fetchPromise: Promise<PortfolioData> | null = null;

export const saveCSVToServer = async (csvText: string) => {
  if (!import.meta.env.DEV) return;
  try {
    await fetch('/api/portfolio/save', {
      method: 'POST',
      headers: { 'Content-Type': 'text/csv' },
      body: csvText,
    });
  } catch (err) {
    console.warn('Could not persist CSV to server endpoint:', err);
  }
};

export const saveCSVToSupabase = async (csvText: string): Promise<boolean> => {
  if (!supabase) {
    console.warn('Supabase client is not available.');
    return false;
  }
  try {
    const { error } = await supabase
      .from('portfolio_data')
      .upsert({ id: 'main', content: csvText, updated_at: new Date().toISOString() });
    if (error) {
      console.warn('Supabase save warning:', error.message);
      return false;
    } else {
      console.log('Portfolio CSV saved to Supabase cloud database.');
      return true;
    }
  } catch (err: unknown) {
    console.warn('Supabase save exception:', err);
    return false;
  }
};

export const updateCachedData = async (newData: PortfolioData): Promise<boolean> => {
  _cachedData = newData;
  const csv = generateCSVFromData(newData);
  saveCSVToStorage(csv);
  saveCSVToServer(csv);
  const cloudOk = await saveCSVToSupabase(csv);
  return cloudOk;
};

export const fetchPortfolioData = async (forceRefresh: boolean = false): Promise<PortfolioData> => {
  if (!forceRefresh && _cachedData && _cachedData.name) return _cachedData;
  if (!forceRefresh && _fetchPromise) return _fetchPromise;

  _fetchPromise = _doFetch();
  try {
    _cachedData = await _fetchPromise;
  } finally {
    _fetchPromise = null;
  }
  return _cachedData;
};

const _doFetch = async (): Promise<PortfolioData> => {
  // 1. Primary: Query Supabase Cloud Database first to synchronize latest data across all devices (Desktop, Mobile, etc.)
  if (supabase) {
    try {
      const timeoutPromise = new Promise<null>((_, reject) =>
        setTimeout(() => reject(new Error('Supabase fetch timed out')), 6000)
      );

      const fetchPromise = (async () => {
        const { data: row, error } = await supabase
          .from('portfolio_data')
          .select('content')
          .eq('id', 'main')
          .maybeSingle();

        if (error || !row?.content) return null;
        return row.content;
      })();

      const content = await Promise.race([fetchPromise, timeoutPromise]);
      if (content && typeof content === 'string' && content.trim()) {
        const supabaseData = parseCSVData(content);
        if (supabaseData.name && supabaseData.name.trim()) {
          console.log('Portfolio data loaded from Supabase Cloud Database.');
          if (!hasCSVField(content, 'about')) {
            supabaseData.about = getDefaultData().about;
            const migratedCsv = generateCSVFromData(supabaseData);
            saveCSVToStorage(migratedCsv);
            void saveCSVToSupabase(migratedCsv);
          } else {
            saveCSVToStorage(content);
          }
          _cachedData = supabaseData;
          // Warm-decode the primary profile image immediately so Hero paints without delay
          if (typeof window !== 'undefined') {
            const primaryImg = supabaseData.profileImages?.find((p) => p.isPrimary) || supabaseData.profileImages?.[0];
            if (primaryImg?.fileData) {
              const preload = new Image();
              preload.src = primaryImg.fileData;
            }
          }
          return supabaseData;
        }
      }
    } catch (err: unknown) {
      console.info('Supabase cloud fetch skipped or timed out, falling back to local storage / static CSV.', err);
    }
  }

  // 2. Check valid custom stored CSV in localStorage
  const customCsv = loadCSVFromStorage();
  if (customCsv && customCsv.trim()) {
    const localData = parseCSVData(customCsv);
    if (localData.name && localData.name.trim()) {
      console.log('Portfolio data loaded from custom stored CSV.');
      if (!hasCSVField(customCsv, 'about')) {
        localData.about = getDefaultData().about;
        saveCSVToStorage(generateCSVFromData(localData));
      }
      _cachedData = localData;
      return localData;
    }
  }

  // 3. Fetch static portfolio.csv file (from dist/public /data/portfolio.csv)
  try {
    const cacheBuster = `${Date.now()}`;
    const base = import.meta.env.BASE_URL || './';
    const urls = [
      `${base}data/portfolio.csv?v=${cacheBuster}`,
      `/data/portfolio.csv?v=${cacheBuster}`,
      `./data/portfolio.csv?v=${cacheBuster}`,
      `data/portfolio.csv?v=${cacheBuster}`,
    ];

    for (const url of urls) {
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (res.ok) {
          const text = await res.text();
          if (text && text.trim() && text.includes('field') && text.includes('name')) {
            const parsed = parseCSVData(text);
            if (parsed.name && parsed.name.trim()) {
              console.log('Portfolio data loaded from local CSV file:', url);
              _cachedData = parsed;
              return parsed;
            }
          }
        }
      } catch {
        /* try next candidate URL */
      }
    }
  } catch (error) {
    console.warn('Local CSV fetch error:', error);
  }

  // 4. Default guaranteed fallback loaded from bundled portfolio.csv
  const fallback = getDefaultData();
  _cachedData = fallback;
  return fallback;
};

// Kick off cloud hydration immediately on module load (parallel with React mount)
if (typeof window !== 'undefined') {
  void fetchPortfolioData();
}