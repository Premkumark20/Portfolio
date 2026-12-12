import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { 
  fetchPortfolioData, 
  PortfolioData, 
  ExperienceItem, 
  ResumeItem,
  ProfileImageItem,
  TempCredential,
  generateCSVFromData,
  clearCSVFromStorage,
  parseCSVData,
  saveCSVToStorage,
  getInitialPortfolioData,
  getDefaultData,
  hasCSVField
} from '@/lib/csvData';
import {
  extractAssetVersionTag,
  mergeUpdatedSections,
  recordSectionCacheVersions,
} from '@/services/portfolioCacheService';
import { portfolioSyncService } from '@/services/portfolioSyncService';
import { 
  createSaltedHash,
  verifySaltedHash
} from '@/lib/hash';
import { supabase } from '@/lib/supabaseClient';
import { toast } from 'sonner';
import { capitalizeWords } from '@/lib/utils';

interface PortfolioContextType {
  data: PortfolioData | null;
  loading: boolean;
  isSyncing: boolean;
  isAuthenticated: boolean;
  isTempUser: boolean;
  tempPermission: 'read' | 'edit';
  canEdit: boolean;
  hasCustomCredentials: boolean;
  login: (username: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  updateAdminCredentials: (newUsername: string, newPassword: string) => Promise<boolean>;
  resetAdminCredentials: () => Promise<boolean>;
  createTempCredential: (username: string, password: string, durationHours: number, permission?: 'read' | 'edit') => Promise<boolean>;
  updateTempCredentials: (username: string, password: string) => Promise<boolean>;
  updateTempPermission: (permission: 'read' | 'edit') => Promise<boolean>;
  deleteTempCredential: () => Promise<boolean>;
  updatePersonalInfo: (fields: Partial<PortfolioData>) => Promise<boolean>;
  // Resumes CRUD
  addResume: (resume: ResumeItem) => Promise<boolean>;
  renameResume: (id: string, newTitle: string, newFileData?: string) => Promise<boolean>;
  deleteResume: (id: string) => Promise<boolean>;
  setPrimaryResume: (id: string) => Promise<boolean>;
  // Profile Images CRUD
  addProfileImage: (image: ProfileImageItem) => Promise<boolean>;
  updateProfileImage: (id: string, newTitle: string, newFileData?: string) => Promise<boolean>;
  deleteProfileImage: (id: string) => Promise<boolean>;
  setPrimaryProfileImage: (id: string) => Promise<boolean>;
  // Experience CRUD & Reorder
  addExperience: (exp: ExperienceItem) => Promise<boolean>;
  updateExperience: (index: number, exp: ExperienceItem) => Promise<boolean>;
  deleteExperience: (index: number) => Promise<boolean>;
  moveExperience: (index: number, direction: 'up' | 'down') => Promise<boolean>;
  reorderExperiences: (fromIndex: number, toIndex: number) => Promise<boolean>;
  // Projects CRUD & Reorder
  addProject: (proj: PortfolioData['projects'][0]) => Promise<boolean>;
  updateProject: (index: number, proj: PortfolioData['projects'][0]) => Promise<boolean>;
  deleteProject: (index: number) => Promise<boolean>;
  moveProject: (index: number, direction: 'up' | 'down') => Promise<boolean>;
  reorderProjects: (fromIndex: number, toIndex: number) => Promise<boolean>;
  // Education CRUD & Reorder
  addEducation: (edu: PortfolioData['educationList'][0]) => Promise<boolean>;
  updateEducation: (index: number, edu: PortfolioData['educationList'][0]) => Promise<boolean>;
  deleteEducation: (index: number) => Promise<boolean>;
  moveEducation: (index: number, direction: 'up' | 'down') => Promise<boolean>;
  reorderEducation: (fromIndex: number, toIndex: number) => Promise<boolean>;
  // Services CRUD & Reorder
  addService: (srv: PortfolioData['servicesList'][0]) => Promise<boolean>;
  updateService: (index: number, srv: PortfolioData['servicesList'][0]) => Promise<boolean>;
  deleteService: (index: number) => Promise<boolean>;
  moveService: (index: number, direction: 'up' | 'down') => Promise<boolean>;
  reorderServices: (fromIndex: number, toIndex: number) => Promise<boolean>;
  // Skills CRUD & Reorder
  addSkillCategory: (sk: PortfolioData['skillsList'][0]) => Promise<boolean>;
  updateSkillCategory: (index: number, sk: PortfolioData['skillsList'][0]) => Promise<boolean>;
  deleteSkillCategory: (index: number) => Promise<boolean>;
  moveSkillCategory: (index: number, direction: 'up' | 'down') => Promise<boolean>;
  reorderSkills: (fromIndex: number, toIndex: number) => Promise<boolean>;
  // Certifications CRUD & Reorder
  addCertification: (cert: PortfolioData['certifications'][0]) => Promise<boolean>;
  updateCertification: (index: number, cert: PortfolioData['certifications'][0]) => Promise<boolean>;
  deleteCertification: (index: number) => Promise<boolean>;
  moveCertification: (index: number, direction: 'up' | 'down') => Promise<boolean>;
  reorderCertifications: (fromIndex: number, toIndex: number) => Promise<boolean>;
  // Stats CRUD & Reorder
  updateStats: (stats: PortfolioData['statsList']) => Promise<boolean>;
  moveStat: (index: number, direction: 'up' | 'down') => Promise<boolean>;
  reorderStats: (fromIndex: number, toIndex: number) => Promise<boolean>;
  // Reset & CSV Actions
  resetToDefaults: () => Promise<void>;
  downloadCSV: () => Promise<void>;
  importCSVContent: (csvText: string) => Promise<boolean>;
}

const PortfolioContext = createContext<PortfolioContextType | undefined>(undefined);

const ADMIN_AUTH_KEY = 'portfolio_admin_auth_status';
const ADMIN_ROLE_KEY = 'portfolio_admin_role';
const CUSTOM_CREDS_KEY = 'portfolio_admin_custom_creds';

function moveArrayItem<T>(arr: T[], index: number, direction: 'up' | 'down'): T[] {
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= arr.length) return arr;
  const result = [...arr];
  const temp = result[index];
  result[index] = result[targetIndex];
  result[targetIndex] = temp;
  return result;
}

function reorderArray<T>(list: T[], fromIndex: number, toIndex: number): T[] {
  if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= list.length || toIndex >= list.length) {
    return list;
  }
  const result = [...list];
  const [removed] = result.splice(fromIndex, 1);
  result.splice(toIndex, 0, removed);
  return result;
}

function withOrder<T>(arr: T[]): T[] {
  return arr.map((item, i) => ({ ...item, order: i + 1 }));
}

export const PortfolioProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [data, setData] = useState<PortfolioData>(getInitialPortfolioData);
  const [loading, setLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return sessionStorage.getItem(ADMIN_AUTH_KEY) === 'true';
  });
  const [isTempUser, setIsTempUser] = useState<boolean>(() => {
    return sessionStorage.getItem(ADMIN_ROLE_KEY) === 'temp';
  });

  const tempPermission: 'read' | 'edit' = data?.tempCredential?.permission || 'read';
  const canEdit: boolean = isAuthenticated ? (!isTempUser || tempPermission === 'edit') : false;

  const hasCustomCredentials: boolean = Boolean(
    (data?.adminUserHash && data?.adminPassHash) ||
    (() => {
      try {
        const raw = localStorage.getItem(CUSTOM_CREDS_KEY);
        if (!raw) return false;
        const parsed = JSON.parse(raw);
        return Boolean(parsed?.userHash && parsed?.passHash);
      } catch {
        return false;
      }
    })()
  );

  const lastCsvRef = useRef<string>('');
  const dataRef = useRef<PortfolioData>(data);
  useEffect(() => {
    dataRef.current = data;
    portfolioSyncService.setDataSourceAccessor(() => dataRef.current, lastCsvRef.current);
  }, [data]);

  const checkTempRevocation = (fresh: PortfolioData) => {
    if (sessionStorage.getItem(ADMIN_ROLE_KEY) !== 'temp') return;
    if (!fresh.tempCredential || Date.now() > fresh.tempCredential.expiresAt) {
      setIsAuthenticated(false);
      setIsTempUser(false);
      sessionStorage.removeItem(ADMIN_AUTH_KEY);
      sessionStorage.removeItem(ADMIN_ROLE_KEY);
      toast.error('Your access was deleted or expired.');
    } else if (
      dataRef.current?.tempCredential &&
      fresh.tempCredential.userHash !== dataRef.current.tempCredential.userHash
    ) {
      setIsAuthenticated(false);
      setIsTempUser(false);
      sessionStorage.removeItem(ADMIN_AUTH_KEY);
      sessionStorage.removeItem(ADMIN_ROLE_KEY);
      toast.error('Your access was revoked by the administrator.');
    }
  };

  useEffect(() => {
    portfolioSyncService.setDataSourceAccessor(() => dataRef.current, lastCsvRef.current);

    fetchPortfolioData()
      .then((fetched) => {
        if (fetched && fetched.name) {
          const fetchedCsv = generateCSVFromData(fetched);
          lastCsvRef.current = fetchedCsv;
          portfolioSyncService.setDataSourceAccessor(() => fetched, fetchedCsv);
          recordSectionCacheVersions(fetched);
          setData((prev) => mergeUpdatedSections(prev, fetched, [
            'personal', 'profileImage', 'resumes', 'projects', 'experience',
            'education', 'services', 'skills', 'certifications', 'stats', 'seo', 'auth'
          ]));
          checkTempRevocation(fetched);
        }
      })
      .finally(() => {
        setLoading(false);
      });

    // Centralized cross-device Supabase Realtime + multi-tab sync + offline/reconnect recovery
    const unsubscribeSync = portfolioSyncService.start(
      (incoming, changedSections, rawCsv) => {
        lastCsvRef.current = rawCsv;
        setData((prev) => mergeUpdatedSections(prev, incoming, changedSections));
        checkTempRevocation(incoming);
      },
      () => {
        const defaults = getDefaultData();
        const defCsv = generateCSVFromData(defaults);
        lastCsvRef.current = defCsv;
        setData(defaults);
      }
    );

    return () => {
      unsubscribeSync();
    };
  }, []);

  // Real-time automatic logout for temporary credentials when expired or deleted
  useEffect(() => {
    if (!isAuthenticated || !isTempUser) return;

    // Local clock expiration check every 2 seconds
    const checkLocalExpiry = () => {
      if (data?.tempCredential && Date.now() > data.tempCredential.expiresAt) {
        logout();
        toast.error('Your access has expired.');
        return false;
      }
      const customCsv = localStorage.getItem('portfolio_custom_csv_data');
      if (customCsv) {
        try {
          const parsed = parseCSVData(customCsv);
          if (!parsed.tempCredential || Date.now() > parsed.tempCredential.expiresAt) {
            logout();
            toast.error('Your access was deleted or expired.');
            return false;
          }
        } catch {
          /* ignore malformed localStorage CSV */
        }
      }
      return true;
    };

    checkLocalExpiry();
    const localTimer = setInterval(checkLocalExpiry, 2000);

    // Lightweight backup check ONLY when Realtime socket isn't SUBSCRIBED
    const cloudTimer = setInterval(() => {
      if (portfolioSyncService.getTelemetry().status !== 'connected') {
        void portfolioSyncService.reconcileFromCloud();
      }
    }, 15000);

    return () => {
      clearInterval(localTimer);
      clearInterval(cloudTimer);
    };
  }, [isAuthenticated, isTempUser, data?.tempCredential]);

  const saveAndSync = async (
    newData: PortfolioData,
    successMessage?: string,
    useInfoToast: boolean = false
  ): Promise<boolean> => {
    const previousData = dataRef.current;
    const previousCsv = lastCsvRef.current;
    setIsSyncing(true);
    try {
      const result = await portfolioSyncService.saveAndPublish(previousData, newData);
      if (!result.ok) {
        // Restore previous state & storage if database operation fails
        lastCsvRef.current = previousCsv;
        setData(previousData);
        if (previousCsv) saveCSVToStorage(previousCsv);
        toast.error(result.error || 'Database update failed. Reverted changes.');
        return false;
      }

      const nextCsv = generateCSVFromData(newData);
      lastCsvRef.current = nextCsv;
      dataRef.current = newData;
      setData(newData);
      if (successMessage) {
        if (useInfoToast) toast.info(successMessage);
        else toast.success(successMessage);
      }
      return true;
    } catch (err) {
      lastCsvRef.current = previousCsv;
      setData(previousData);
      toast.error(err instanceof Error ? err.message : 'Database synchronization failed.');
      return false;
    } finally {
      setIsSyncing(false);
    }
  };

  const checkTempCredentials = async (
    inputUser: string,
    inputPass: string,
    sourceData?: PortfolioData | null
  ): Promise<boolean> => {
    const target = sourceData || data;
    const cred = target?.tempCredential;
    if (!cred || !cred.userHash || !cred.passHash) return false;
    
    const userValid = await verifySaltedHash(inputUser, cred.userHash);
    const passValid = await verifySaltedHash(inputPass, cred.passHash);
    if (!userValid || !passValid) return false;

    // Check validity
    if (Date.now() > cred.expiresAt) {
      toast.error('Access pass has expired!');
      return false;
    }

    setIsAuthenticated(true);
    setIsTempUser(true);
    sessionStorage.setItem(ADMIN_AUTH_KEY, 'true');
    sessionStorage.setItem(ADMIN_ROLE_KEY, 'temp');
    toast.success('Access granted successfully!');
    return true;
  };

  const login = async (username: string, password: string): Promise<boolean> => {
    const inputUser = username.trim();
    const inputPass = password.trim();
    if (!inputUser || !inputPass) {
      toast.error('Username and password are required!');
      return false;
    }

    // 1. Master Administrator Account (.env) - ALWAYS usable fail-safe
    const masterUser = (import.meta.env.VITE_MASTER_ADMIN_USERNAME || '').trim();
    const masterPass = String(import.meta.env.VITE_MASTER_ADMIN_PASSWORD || '').trim();
    const isMaster = Boolean(masterUser && masterPass && inputUser === masterUser && inputPass === masterPass);

    if (isMaster) {
      setIsAuthenticated(true);
      setIsTempUser(false);
      sessionStorage.setItem(ADMIN_AUTH_KEY, 'true');
      sessionStorage.setItem(ADMIN_ROLE_KEY, 'admin');
      toast.success('Administrator authenticated successfully!');
      return true;
    }

    // 2. Check Custom Admin Credentials (stored in data/CSV or localStorage)
    const customCredsRaw = localStorage.getItem(CUSTOM_CREDS_KEY);
    let localCustomUserHash = '';
    let localCustomPassHash = '';
    if (customCredsRaw) {
      try {
        const parsed = JSON.parse(customCredsRaw);
        localCustomUserHash = parsed.userHash || '';
        localCustomPassHash = parsed.passHash || '';
      } catch {
        /* ignore malformed custom creds */
      }
    }

    const activeCustomUserHash = data?.adminUserHash || localCustomUserHash;
    const activeCustomPassHash = data?.adminPassHash || localCustomPassHash;

    // Check active custom credentials locally first
    if (activeCustomUserHash && activeCustomPassHash) {
      const isCustomValid = 
        await verifySaltedHash(inputUser, activeCustomUserHash) &&
        await verifySaltedHash(inputPass, activeCustomPassHash);
      if (isCustomValid) {
        setIsAuthenticated(true);
        setIsTempUser(false);
        sessionStorage.setItem(ADMIN_AUTH_KEY, 'true');
        sessionStorage.setItem(ADMIN_ROLE_KEY, 'admin');
        toast.success('Administrator authenticated successfully!');
        return true;
      }
    }

    // 3. Check Temporary Credentials against local data
    if (await checkTempCredentials(inputUser, inputPass)) {
      return true;
    }

    // 4. Live Supabase Fallback Check:
    // Query Supabase cloud directly for live cross-device credentials verification
    let cloudHasCustom = false;
    if (supabase) {
      try {
        const { data: row, error } = await supabase
          .from('portfolio_data')
          .select('content')
          .eq('id', 'main')
          .maybeSingle();

        if (!error && row?.content) {
          const fresh = parseCSVData(row.content);
          if (fresh.name) {
            saveCSVToStorage(row.content);
            setData(fresh);

            // Check custom admin credentials with fresh cloud data
            if (fresh.adminUserHash && fresh.adminPassHash) {
              cloudHasCustom = true;
              const isCloudCustomValid =
                await verifySaltedHash(inputUser, fresh.adminUserHash) &&
                await verifySaltedHash(inputPass, fresh.adminPassHash);
              if (isCloudCustomValid) {
                setIsAuthenticated(true);
                setIsTempUser(false);
                sessionStorage.setItem(ADMIN_AUTH_KEY, 'true');
                sessionStorage.setItem(ADMIN_ROLE_KEY, 'admin');
                toast.success('Administrator authenticated successfully!');
                return true;
              }
            }

            // Check temporary credentials with fresh cloud data
            if (await checkTempCredentials(inputUser, inputPass, fresh)) {
              return true;
            }
          }
        }
      } catch (err) {
        console.warn('Supabase live credentials verification error:', err);
      }
    }

    // 5. Check fresh static portfolio.csv (handles direct file updates on disk or GitHub pages deployment)
    let staticHasCustom = false;
    try {
      const res = await fetch(`/data/portfolio.csv?v=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const text = await res.text();
        if (text && text.includes('field') && text.includes('name')) {
          const parsed = parseCSVData(text);
          if (parsed.adminUserHash && parsed.adminPassHash) {
            staticHasCustom = true;
            const isStaticCustomValid =
              await verifySaltedHash(inputUser, parsed.adminUserHash) &&
              await verifySaltedHash(inputPass, parsed.adminPassHash);
            if (isStaticCustomValid) {
              setData(parsed);
              saveCSVToStorage(text);
              setIsAuthenticated(true);
              setIsTempUser(false);
              sessionStorage.setItem(ADMIN_AUTH_KEY, 'true');
              sessionStorage.setItem(ADMIN_ROLE_KEY, 'admin');
              toast.success('Administrator authenticated successfully!');
              return true;
            }
          }
        }
      }
    } catch {
      /* ignore static CSV fetch fallback errors */
    }

    // 6. If custom admin credentials are configured (locally, in cloud, or in CSV),
    // the old default credentials MUST NOT work! Only the updated credentials are valid.
    const hasCustomCreds = Boolean(
      (activeCustomUserHash && activeCustomPassHash) ||
      cloudHasCustom ||
      staticHasCustom
    );

    if (hasCustomCreds) {
      toast.error('Invalid administrator credentials or expired pass!');
      return false;
    }

    // 7. Environment administrator account (.env) works when NO custom credentials have been configured (or after "Reset to Default / .env")
    const envUser = (import.meta.env.VITE_ADMIN_USERNAME || '').trim();
    const envPass = String(import.meta.env.VITE_ADMIN_PASSWORD || '').trim();
    if (envUser && envPass && inputUser === envUser && inputPass === envPass) {
      setIsAuthenticated(true);
      setIsTempUser(false);
      sessionStorage.setItem(ADMIN_AUTH_KEY, 'true');
      sessionStorage.setItem(ADMIN_ROLE_KEY, 'admin');
      toast.success('Administrator authenticated successfully!');
      return true;
    }

    toast.error('Invalid administrator credentials or expired pass!');
    return false;
  };

  const logout = async () => {
    setIsAuthenticated(false);
    setIsTempUser(false);
    sessionStorage.removeItem(ADMIN_AUTH_KEY);
    sessionStorage.removeItem(ADMIN_ROLE_KEY);
    toast.info('Logged out from admin panel.');
  };

  const updateAdminCredentials = async (newUsername: string, newPassword: string): Promise<boolean> => {
    if (!data) return false;
    const u = newUsername.trim();
    const p = newPassword.trim();
    if (!u || !p) {
      toast.error('Username and password cannot be empty!');
      return false;
    }

    const userHash = await createSaltedHash(u);
    const passHash = await createSaltedHash(p);

    const updated: PortfolioData = {
      ...data,
      adminUserHash: userHash,
      adminPassHash: passHash,
    };

    localStorage.setItem(CUSTOM_CREDS_KEY, JSON.stringify({
      username: u,
      userHash,
      passHash,
    }));

    return await saveAndSync(updated, 'Admin credentials updated and synced to cloud with salted hashes!');
  };

  const resetAdminCredentials = async (): Promise<boolean> => {
    if (!data) return false;
    localStorage.removeItem(CUSTOM_CREDS_KEY);
    const updated: PortfolioData = {
      ...data,
      adminUserHash: '',
      adminPassHash: '',
    };
    return await saveAndSync(updated, 'Admin credentials reset to default / .env settings.', true);
  };

  const createTempCredential = async (
    username: string, 
    password: string, 
    durationHours: number,
    permission: 'read' | 'edit' = 'read'
  ): Promise<boolean> => {
    if (!data) return false;
    const u = username.trim();
    const p = password.trim();
    if (!u || !p) {
      toast.error('Temporary username and password cannot be empty!');
      return false;
    }

    // Enforce only one temporary pass can exist. Can generate another only after expire or delete.
    if (data.tempCredential && Date.now() < data.tempCredential.expiresAt) {
      toast.error('An active temporary pass already exists. You can generate a new pass only after it expires or is deleted.');
      return false;
    }

    if (durationHours < 1 || durationHours > 720) {
      toast.error('Validity must be between 1 hour and 30 days (720 hours)!');
      return false;
    }

    const userHash = await createSaltedHash(u);
    const passHash = await createSaltedHash(p);
    const now = Date.now();
    const expiresAt = now + durationHours * 3600 * 1000;

    let durationLabel = `${durationHours}h`;
    if (durationHours >= 24) {
      const days = Math.round(durationHours / 24);
      durationLabel = `${days} day${days > 1 ? 's' : ''}`;
    }

    // Cache plain credentials locally for the admin who generated it
    try {
      localStorage.setItem('portfolio_temp_plain_cache', JSON.stringify({
        userHash,
        passHash,
        username: u,
        password: p,
      }));
    } catch {
      /* ignore static CSV fetch fallback errors */
    }

    const newTemp: TempCredential = {
      id: `temp-${now}`,
      userHash,
      passHash,
      createdAt: now,
      expiresAt,
      durationLabel,
      permission,
      plainUsername: u,
      plainPassword: p,
    };

    const updated = { ...data, tempCredential: newTemp };
    return await saveAndSync(updated, `Temporary access pass created! [${permission === 'edit' ? 'Can Edit' : 'Read-Only'}, ${durationLabel}].`);
  };

  const updateTempCredentials = async (
    username: string,
    password: string
  ): Promise<boolean> => {
    if (!data || !data.tempCredential) {
      toast.error('No active temporary pass found to update.');
      return false;
    }
    const u = username.trim();
    const p = password.trim();
    if (!u || !p) {
      toast.error('Username and password cannot be empty!');
      return false;
    }

    const userHash = await createSaltedHash(u);
    const passHash = await createSaltedHash(p);

    // Cache locally as well
    try {
      localStorage.setItem('portfolio_temp_plain_cache', JSON.stringify({
        userHash,
        passHash,
        username: u,
        password: p,
      }));
    } catch {
      /* ignore static CSV fetch fallback errors */
    }

    const updatedTemp: TempCredential = {
      ...data.tempCredential,
      userHash,
      passHash,
      plainUsername: u,
      plainPassword: p,
    };

    const updated = { ...data, tempCredential: updatedTemp };
    return await saveAndSync(updated, 'Temporary pass credentials updated and synced to cloud!');
  };

  const updateTempPermission = async (permission: 'read' | 'edit'): Promise<boolean> => {
    if (!data || !data.tempCredential) return false;
    const updatedTemp: TempCredential = {
      ...data.tempCredential,
      permission,
    };
    const updated = { ...data, tempCredential: updatedTemp };
    return await saveAndSync(updated, `Temporary pass permission set to: ${permission === 'edit' ? 'Can Edit' : 'Read-Only'}`);
  };

  const deleteTempCredential = async (): Promise<boolean> => {
    if (!data) return false;
    try {
      localStorage.removeItem('portfolio_temp_plain_cache');
    } catch {
      /* ignore static CSV fetch fallback errors */
    }
    const updated = { ...data, tempCredential: null };
    return await saveAndSync(updated, 'Temporary access pass deleted.', true);
  };

  const checkCanEdit = (): boolean => {
    if (!canEdit) {
      toast.error('Editing is disabled (Read-Only mode).');
      return false;
    }
    return true;
  };

  const formatPersonalInfo = (fields: Partial<PortfolioData>): Partial<PortfolioData> => {
    const formatted = { ...fields };
    if (formatted.name) formatted.name = capitalizeWords(formatted.name);
    if (formatted.title) formatted.title = capitalizeWords(formatted.title);
    if (formatted.specialization) formatted.specialization = capitalizeWords(formatted.specialization);
    if (formatted.statusBadge) formatted.statusBadge = capitalizeWords(formatted.statusBadge);
    if (formatted.education) formatted.education = capitalizeWords(formatted.education);
    if (formatted.address) formatted.address = capitalizeWords(formatted.address);
    if (formatted.heroTags) formatted.heroTags = formatted.heroTags.map(t => capitalizeWords(t));
    return formatted;
  };

  const formatProject = (proj: PortfolioData['projects'][0]): PortfolioData['projects'][0] => ({
    ...proj,
    title: capitalizeWords(proj.title),
    category: proj.category ? capitalizeWords(proj.category) : '',
    type: proj.type ? capitalizeWords(proj.type) : '',
    duration: proj.duration ? capitalizeWords(proj.duration) : '',
    tech: (proj.tech || []).map(t => capitalizeWords(t)),
  });

  const formatEducation = (edu: PortfolioData['educationList'][0]): PortfolioData['educationList'][0] => ({
    ...edu,
    type: edu.type ? capitalizeWords(edu.type) : '',
    institution: capitalizeWords(edu.institution),
    degree: capitalizeWords(edu.degree),
    location: edu.location ? capitalizeWords(edu.location) : '',
    specialization: edu.specialization ? capitalizeWords(edu.specialization) : '',
    period: edu.period ? capitalizeWords(edu.period) : '',
    score: edu.score ? capitalizeWords(edu.score) : '',
    statusBadge: edu.statusBadge ? capitalizeWords(edu.statusBadge) : '',
  });

  const formatService = (srv: PortfolioData['servicesList'][0]): PortfolioData['servicesList'][0] => ({
    ...srv,
    title: capitalizeWords(srv.title),
    tech: (srv.tech || []).map(t => capitalizeWords(t)),
  });

  const formatSkillCategory = (sk: PortfolioData['skillsList'][0]): PortfolioData['skillsList'][0] => ({
    ...sk,
    category: sk.category ? capitalizeWords(sk.category) : '',
    skills: (sk.skills || []).map(t => capitalizeWords(t)),
  });

  const formatCertification = (cert: PortfolioData['certifications'][0]): PortfolioData['certifications'][0] => ({
    ...cert,
    title: capitalizeWords(cert.title),
    provider: cert.provider ? capitalizeWords(cert.provider) : '',
    level: cert.level ? capitalizeWords(cert.level) : '',
    date: cert.date ? capitalizeWords(cert.date) : '',
  });

  const formatStat = (st: PortfolioData['statsList'][0]): PortfolioData['statsList'][0] => ({
    ...st,
    label: capitalizeWords(st.label),
    subtext: st.subtext ? capitalizeWords(st.subtext) : '',
  });

  const updatePersonalInfo = async (fields: Partial<PortfolioData>): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const formatted = formatPersonalInfo(fields);
    const updated = { ...data, ...formatted };
    return await saveAndSync(updated, 'Personal information updated!');
  };

  // Resume CRUD
  const addResume = async (resume: ResumeItem): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const versionTag = extractAssetVersionTag(resume.fileData, resume.uploadDate, String(Date.now()));
    const finalResume = { ...resume, name: capitalizeWords(resume.name), version: versionTag };

    if (import.meta.env.DEV && resume.fileData && resume.fileData.startsWith('data:')) {
      try {
        const res = await fetch('/api/resume/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName: resume.name.endsWith('.pdf') ? resume.name : `${resume.name}.pdf`,
            fileData: resume.fileData,
          }),
        });
        if (res.ok) {
          const json = await res.json();
          if (json.path) {
            finalResume.fileData = json.path;
          }
        }
      } catch (err) {
        console.warn('Backend resume upload warning:', err);
      }
    } else if (resume.fileData && resume.fileData.startsWith('data:')) {
      finalResume.fileData = await portfolioSyncService.uploadMediaAsset({
        folder: 'resumes',
        fileName: finalResume.name.endsWith('.pdf') ? finalResume.name : `${finalResume.name}.pdf`,
        fileData: resume.fileData,
        versionTag,
      });
    }

    const existing = data.resumes || [];
    const isFirst = existing.length === 0;
    const isPrimary = finalResume.isPrimary || isFirst;
    const updatedResumes = existing.map(r => isPrimary ? { ...r, isPrimary: false } : r);
    updatedResumes.unshift({ ...finalResume, isPrimary });
    updatedResumes.sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
    return await saveAndSync({ ...data, resumes: updatedResumes }, 'Resume uploaded successfully!');
  };

  const renameResume = async (id: string, newTitle: string, newFileData?: string): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const cleanTitle = capitalizeWords(newTitle.trim());
    if (!cleanTitle) {
      toast.error('Resume title cannot be empty!');
      return false;
    }

    const existing = data.resumes || [];
    const target = existing.find(r => r.id === id);
    if (!target) return false;

    const versionTag = newFileData
      ? extractAssetVersionTag(newFileData, target.uploadDate, String(Date.now()))
      : target.version;
    let updatedFileData = newFileData || target.fileData;

    if (import.meta.env.DEV && !newFileData && target.fileData && target.fileData.startsWith('/resume/')) {
      const oldFileName = target.fileData.replace('/resume/', '');
      const ext = oldFileName.includes('.') ? oldFileName.split('.').pop() : 'pdf';
      const cleanNewBase = cleanTitle.replace(/[^a-zA-Z0-9_.-]/g, '_');
      const newFileName = cleanNewBase.endsWith(`.${ext}`) ? cleanNewBase : `${cleanNewBase}.${ext}`;

      if (oldFileName !== newFileName) {
        try {
          const res = await fetch('/api/resume/rename', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ oldFileName, newFileName }),
          });
          if (res.ok) {
            const json = await res.json();
            if (json.newPath) {
              updatedFileData = json.newPath;
            }
          }
        } catch (err) {
          console.warn('Backend resume rename warning:', err);
        }
      }
    } else if (newFileData && newFileData.startsWith('data:') && versionTag) {
      updatedFileData = await portfolioSyncService.uploadMediaAsset({
        folder: 'resumes',
        fileName: `${cleanTitle.replace(/[^a-zA-Z0-9_.-]/g, '_')}.pdf`,
        fileData: newFileData,
        versionTag,
      });
    }

    const list = existing.map(r => {
      if (r.id === id) {
        return {
          ...r,
          name: cleanTitle,
          fileData: updatedFileData,
          version: versionTag,
          uploadDate: newFileData
            ? new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
            : r.uploadDate,
        };
      }
      return r;
    });

    return await saveAndSync(
      { ...data, resumes: list },
      newFileData ? 'Resume updated successfully!' : 'Resume renamed successfully!'
    );
  };

  const deleteResume = async (id: string): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const target = (data.resumes || []).find(r => r.id === id);
    if (import.meta.env.DEV && target && target.fileData) {
      const fileName = target.fileData.startsWith('/resume/') 
        ? target.fileData.replace('/resume/', '') 
        : (target.name.endsWith('.pdf') ? target.name : `${target.name}.pdf`);

      try {
        await fetch('/api/resume/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileName }),
        });
      } catch (err) {
        console.warn('Backend resume delete warning:', err);
      }
    }

    const list = (data.resumes || []).filter(r => r.id !== id);
    if (list.length > 0 && !list.some(r => r.isPrimary)) {
      list[0].isPrimary = true;
    }
    return await saveAndSync({ ...data, resumes: list }, 'Resume removed!');
  };

  const setPrimaryResume = async (id: string): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const list = (data.resumes || [])
      .map(r => ({
        ...r,
        isPrimary: r.id === id
      }))
      .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
    return await saveAndSync({ ...data, resumes: list }, 'Primary resume set for download!');
  };

  // Profile Images CRUD
  const addProfileImage = async (image: ProfileImageItem): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const cleanName = capitalizeWords(image.name.trim()) || 'Profile_Image';
    const versionTag = extractAssetVersionTag(image.fileData, image.uploadDate, String(Date.now()));
    const storedFileData = await portfolioSyncService.uploadMediaAsset({
      folder: 'profile',
      fileName: `profile-primary.webp`,
      fileData: image.fileData,
      versionTag,
    });
    const existing = data.profileImages || [];
    const isFirst = existing.length === 0;
    const isPrimary = image.isPrimary || isFirst;
    const updatedList = existing.map(p => isPrimary ? { ...p, isPrimary: false } : p);
    updatedList.unshift({ ...image, name: cleanName, fileData: storedFileData, isPrimary, version: versionTag });
    updatedList.sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
    return await saveAndSync({ ...data, profileImages: updatedList }, 'Profile image uploaded and saved to database!');
  };

  const updateProfileImage = async (id: string, newTitle: string, newFileData?: string): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const cleanTitle = capitalizeWords(newTitle.trim());
    if (!cleanTitle) {
      toast.error('Profile image name cannot be empty!');
      return false;
    }
    const existing = data.profileImages || [];
    const target = existing.find(p => p.id === id);
    const versionTag = newFileData
      ? extractAssetVersionTag(newFileData, target?.uploadDate, String(Date.now()))
      : target?.version;
    const resolvedNewFileData = newFileData && versionTag
      ? await portfolioSyncService.uploadMediaAsset({
          folder: 'profile',
          fileName: `profile-${id}.webp`,
          fileData: newFileData,
          versionTag,
        })
      : undefined;

    const list = existing.map(p => {
      if (p.id === id) {
        return {
          ...p,
          name: cleanTitle,
          fileData: resolvedNewFileData || p.fileData,
          version: versionTag,
          uploadDate: newFileData
            ? new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
            : p.uploadDate,
        };
      }
      return p;
    });
    return await saveAndSync({ ...data, profileImages: list }, 'Profile image updated!');
  };

  const deleteProfileImage = async (id: string): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const list = (data.profileImages || []).filter(p => p.id !== id);
    if (list.length > 0 && !list.some(p => p.isPrimary)) {
      list[0].isPrimary = true;
    }
    return await saveAndSync({ ...data, profileImages: list }, 'Profile image deleted!');
  };

  const setPrimaryProfileImage = async (id: string): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const list = (data.profileImages || [])
      .map(p => ({
        ...p,
        isPrimary: p.id === id,
      }))
      .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
    return await saveAndSync({ ...data, profileImages: list }, 'Primary profile image updated!');
  };

  // Experience CRUD & Reorder
  const formatExp = (exp: ExperienceItem): ExperienceItem => ({
    ...exp,
    role: capitalizeWords(exp.role),
    company: capitalizeWords(exp.company),
    location: exp.location ? capitalizeWords(exp.location) : '',
    duration: exp.duration ? capitalizeWords(exp.duration) : '',
    tags: (exp.tags || []).map(t => capitalizeWords(t)),
  });

  const addExperience = async (exp: ExperienceItem): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const formatted = formatExp(exp);
    const updated = { ...data, experiences: withOrder([formatted, ...(data.experiences || [])]) };
    return await saveAndSync(updated, 'Experience added!');
  };

  const updateExperience = async (index: number, exp: ExperienceItem): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const list = [...(data.experiences || [])];
    list[index] = formatExp(exp);
    const updated = { ...data, experiences: withOrder(list) };
    return await saveAndSync(updated, 'Experience updated!');
  };

  const deleteExperience = async (index: number): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const list = (data.experiences || []).filter((_, i) => i !== index);
    const updated = { ...data, experiences: withOrder(list) };
    return await saveAndSync(updated, 'Experience deleted!');
  };

  const moveExperience = async (index: number, direction: 'up' | 'down'): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const list = moveArrayItem(data.experiences || [], index, direction);
    return await saveAndSync({ ...data, experiences: withOrder(list) }, 'Experience reordered!');
  };

  const reorderExperiences = async (fromIndex: number, toIndex: number): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const list = reorderArray(data.experiences || [], fromIndex, toIndex);
    return await saveAndSync({ ...data, experiences: withOrder(list) }, 'Experience order updated!');
  };

  // Projects CRUD & Reorder
  const addProject = async (proj: PortfolioData['projects'][0]): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const formatted = formatProject(proj);
    const updated = { ...data, projects: withOrder([formatted, ...(data.projects || [])]) };
    return await saveAndSync(updated, 'Project added!');
  };

  const updateProject = async (index: number, proj: PortfolioData['projects'][0]): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const list = [...(data.projects || [])];
    list[index] = formatProject(proj);
    const updated = { ...data, projects: withOrder(list) };
    return await saveAndSync(updated, 'Project updated!');
  };

  const deleteProject = async (index: number): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const list = (data.projects || []).filter((_, i) => i !== index);
    const updated = { ...data, projects: withOrder(list) };
    return await saveAndSync(updated, 'Project deleted!');
  };

  const moveProject = async (index: number, direction: 'up' | 'down'): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const list = moveArrayItem(data.projects || [], index, direction);
    return await saveAndSync({ ...data, projects: withOrder(list) }, 'Project reordered!');
  };

  const reorderProjects = async (fromIndex: number, toIndex: number): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const list = reorderArray(data.projects || [], fromIndex, toIndex);
    return await saveAndSync({ ...data, projects: withOrder(list) }, 'Projects order updated!');
  };

  // Education CRUD & Reorder
  const addEducation = async (edu: PortfolioData['educationList'][0]): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const formatted = formatEducation(edu);
    const updated = { ...data, educationList: withOrder([formatted, ...(data.educationList || [])]) };
    return await saveAndSync(updated, 'Education entry added!');
  };

  const updateEducation = async (index: number, edu: PortfolioData['educationList'][0]): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const list = [...(data.educationList || [])];
    list[index] = formatEducation(edu);
    const updated = { ...data, educationList: withOrder(list) };
    return await saveAndSync(updated, 'Education entry updated!');
  };

  const deleteEducation = async (index: number): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const list = (data.educationList || []).filter((_, i) => i !== index);
    const updated = { ...data, educationList: withOrder(list) };
    return await saveAndSync(updated, 'Education entry deleted!');
  };

  const moveEducation = async (index: number, direction: 'up' | 'down'): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const list = moveArrayItem(data.educationList || [], index, direction);
    return await saveAndSync({ ...data, educationList: withOrder(list) }, 'Education reordered!');
  };

  const reorderEducation = async (fromIndex: number, toIndex: number): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const list = reorderArray(data.educationList || [], fromIndex, toIndex);
    return await saveAndSync({ ...data, educationList: withOrder(list) }, 'Education order updated!');
  };

  // Services CRUD & Reorder
  const addService = async (srv: PortfolioData['servicesList'][0]): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const formatted = formatService(srv);
    const updated = { ...data, servicesList: withOrder([formatted, ...(data.servicesList || [])]) };
    return await saveAndSync(updated, 'Service added!');
  };

  const updateService = async (index: number, srv: PortfolioData['servicesList'][0]): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const list = [...(data.servicesList || [])];
    list[index] = formatService(srv);
    const updated = { ...data, servicesList: withOrder(list) };
    return await saveAndSync(updated, 'Service updated!');
  };

  const deleteService = async (index: number): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const list = (data.servicesList || []).filter((_, i) => i !== index);
    const updated = { ...data, servicesList: withOrder(list) };
    return await saveAndSync(updated, 'Service deleted!');
  };

  const moveService = async (index: number, direction: 'up' | 'down'): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const list = moveArrayItem(data.servicesList || [], index, direction);
    return await saveAndSync({ ...data, servicesList: withOrder(list) }, 'Service reordered!');
  };

  const reorderServices = async (fromIndex: number, toIndex: number): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const list = reorderArray(data.servicesList || [], fromIndex, toIndex);
    return await saveAndSync({ ...data, servicesList: withOrder(list) }, 'Services order updated!');
  };

  // Skills CRUD & Reorder
  const addSkillCategory = async (sk: PortfolioData['skillsList'][0]): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const formatted = formatSkillCategory(sk);
    const updated = { ...data, skillsList: withOrder([...(data.skillsList || []), formatted]) };
    return await saveAndSync(updated, 'Skill category added!');
  };

  const updateSkillCategory = async (index: number, sk: PortfolioData['skillsList'][0]): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const list = [...(data.skillsList || [])];
    list[index] = formatSkillCategory(sk);
    const updated = { ...data, skillsList: withOrder(list) };
    return await saveAndSync(updated, 'Skill category updated!');
  };

  const deleteSkillCategory = async (index: number): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const list = (data.skillsList || []).filter((_, i) => i !== index);
    const updated = { ...data, skillsList: withOrder(list) };
    return await saveAndSync(updated, 'Skill category deleted!');
  };

  const moveSkillCategory = async (index: number, direction: 'up' | 'down'): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const list = moveArrayItem(data.skillsList || [], index, direction);
    return await saveAndSync({ ...data, skillsList: withOrder(list) }, 'Skill category reordered!');
  };

  const reorderSkills = async (fromIndex: number, toIndex: number): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const list = reorderArray(data.skillsList || [], fromIndex, toIndex);
    return await saveAndSync({ ...data, skillsList: withOrder(list) }, 'Skills order updated!');
  };

  // Certifications CRUD & Reorder
  const resolveCertLink = async (cert: PortfolioData['certifications'][0]) => {
    if (!cert.link || !cert.link.startsWith('data:')) {
      return cert.link || '';
    }
    const isImage = cert.link.startsWith('data:image/');
    const mimeMatch = /^data:image\/([a-zA-Z0-9+.-]+);/i.exec(cert.link);
    const ext = isImage ? (mimeMatch?.[1]?.replace('jpeg', 'jpg') || 'png') : 'pdf';
    const baseName = (cert.title || 'certificate').replace(/[^a-zA-Z0-9._-]/g, '_');
    const versionTag = extractAssetVersionTag(cert.link, cert.date, String(Date.now()));
    return portfolioSyncService.uploadMediaAsset({
      folder: 'certificates',
      fileName: `${baseName}.${ext}`,
      fileData: cert.link,
      versionTag,
    });
  };

  const addCertification = async (cert: PortfolioData['certifications'][0]): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const uploadedLink = await resolveCertLink(cert);
    const formatted = formatCertification({ ...cert, link: uploadedLink });
    const updated = { ...data, certifications: withOrder([formatted, ...(data.certifications || [])]) };
    return await saveAndSync(updated, 'Certification added!');
  };

  const updateCertification = async (index: number, cert: PortfolioData['certifications'][0]): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const uploadedLink = await resolveCertLink(cert);
    const list = [...(data.certifications || [])];
    list[index] = formatCertification({ ...cert, link: uploadedLink });
    const updated = { ...data, certifications: withOrder(list) };
    return await saveAndSync(updated, 'Certification updated!');
  };

  const deleteCertification = async (index: number): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const list = (data.certifications || []).filter((_, i) => i !== index);
    const updated = { ...data, certifications: withOrder(list) };
    return await saveAndSync(updated, 'Certification deleted!');
  };

  const moveCertification = async (index: number, direction: 'up' | 'down'): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const list = moveArrayItem(data.certifications || [], index, direction);
    return await saveAndSync({ ...data, certifications: withOrder(list) }, 'Certification reordered!');
  };

  const reorderCertifications = async (fromIndex: number, toIndex: number): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const list = reorderArray(data.certifications || [], fromIndex, toIndex);
    return await saveAndSync({ ...data, certifications: withOrder(list) }, 'Certifications order updated!');
  };

  // Stats CRUD & Reorder
  const updateStats = async (stats: PortfolioData['statsList']): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const formattedList = stats.map(formatStat);
    const updated = { ...data, statsList: withOrder(formattedList) };
    return await saveAndSync(updated, 'Statistics updated!');
  };

  const moveStat = async (index: number, direction: 'up' | 'down'): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const list = moveArrayItem(data.statsList || [], index, direction);
    return await saveAndSync({ ...data, statsList: withOrder(list) }, 'Stat reordered!');
  };

  const reorderStats = async (fromIndex: number, toIndex: number): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    if (!data) return false;
    const list = reorderArray(data.statsList || [], fromIndex, toIndex);
    return await saveAndSync({ ...data, statsList: withOrder(list) }, 'Stats order updated!');
  };

  const resetToDefaults = async () => {
    if (!checkCanEdit()) return;
    setIsSyncing(true);
    try {
      clearCSVFromStorage();
      localStorage.removeItem(CUSTOM_CREDS_KEY);
      if (supabase) {
        try {
          await supabase.from('portfolio_data').delete().eq('id', 'main');
        } catch (err) {
          console.warn('Supabase reset warning:', err);
        }
      }
      const defaults = getDefaultData();
      setData(defaults);
      if (typeof BroadcastChannel !== 'undefined') {
        try {
          const channel = new BroadcastChannel('portfolio_sync_channel');
          channel.postMessage({ type: 'RESET_DATA' });
          channel.close();
        } catch {
          /* ignore malformed localStorage CSV */
        }
      }
      toast.success('Portfolio data reset to factory defaults!');
    } finally {
      setIsSyncing(false);
    }
  };

  const downloadCSV = async () => {
    setIsSyncing(true);
    try {
      let csvContent = '';
      // 1. Fetch latest updated data directly from Supabase if available
      if (supabase) {
        try {
          const { data: row, error } = await supabase
            .from('portfolio_data')
            .select('content')
            .eq('id', 'main')
            .maybeSingle();

          if (!error && row?.content && row.content.trim()) {
            csvContent = row.content;
          }
        } catch (err) {
          console.warn('Could not fetch from Supabase for download, using current data:', err);
        }
      }

      // 2. Fallback to current memory data if Supabase was empty or offline
      if (!csvContent && data) {
        csvContent = generateCSVFromData(data);
      }

      if (!csvContent) {
        toast.error('No portfolio data available to download.');
        return;
      }

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', 'portfolio.csv');
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      toast.success('Downloaded latest updated data from Supabase!');
    } finally {
      setIsSyncing(false);
    }
  };

  const importCSVContent = async (csvText: string): Promise<boolean> => {
    if (!checkCanEdit()) return false;
    try {
      const parsed = parseCSVData(csvText);
      if (parsed && parsed.name) {
        const ok = await saveAndSync(parsed, 'CSV data imported and applied successfully!');
        if (ok) saveCSVToStorage(csvText);
        return ok;
      } else {
        toast.error('Invalid CSV format!');
        return false;
      }
    } catch {
      toast.error('Error parsing imported CSV file.');
      return false;
    }
  };

  return (
    <PortfolioContext.Provider
      value={{
        data,
        loading,
        isSyncing,
        isAuthenticated,
        isTempUser,
        tempPermission,
        canEdit,
        hasCustomCredentials,
        login,
        logout,
        updateAdminCredentials,
        resetAdminCredentials,
        createTempCredential,
        updateTempCredentials,
        updateTempPermission,
        deleteTempCredential,
        updatePersonalInfo,
        addResume,
        renameResume,
        deleteResume,
        setPrimaryResume,
        addProfileImage,
        updateProfileImage,
        deleteProfileImage,
        setPrimaryProfileImage,
        addExperience,
        updateExperience,
        deleteExperience,
        moveExperience,
        reorderExperiences,
        addProject,
        updateProject,
        deleteProject,
        moveProject,
        reorderProjects,
        addEducation,
        updateEducation,
        deleteEducation,
        moveEducation,
        reorderEducation,
        addService,
        updateService,
        deleteService,
        moveService,
        reorderServices,
        addSkillCategory,
        updateSkillCategory,
        deleteSkillCategory,
        moveSkillCategory,
        reorderSkills,
        addCertification,
        updateCertification,
        deleteCertification,
        moveCertification,
        reorderCertifications,
        updateStats,
        moveStat,
        reorderStats,
        resetToDefaults,
        downloadCSV,
        importCSVContent,
      }}
    >
      {children}
    </PortfolioContext.Provider>
  );
};

export const usePortfolio = () => {
  const context = useContext(PortfolioContext);
  if (!context) {
    throw new Error('usePortfolio must be used within a PortfolioProvider');
  }
  return context;
};
