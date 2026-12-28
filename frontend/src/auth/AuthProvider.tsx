import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import { getSupabaseClient } from "../config/supabase";

export type UserRole = "admin" | "doctor" | "staff";

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  firstName: string;
  middleName: string;
  lastName: string;
  role: UserRole;
  specialty: string | null;
  specialties: string[];
  avatarPath: string | null;
  avatarUrl: string | null;
}

export interface DoctorProfileUpdate {
  firstName: string;
  middleName: string;
  lastName: string;
  specialties: string[];
  avatarFile?: File | null;
  removeAvatar?: boolean;
}

interface AuthContextValue {
  session: Session | null;
  profile: UserProfile | null;
  loading: boolean;
  error: string | null;
  signIn: (email: string, password: string) => Promise<{ user: User; profile: UserProfile }>;
  signOut: () => Promise<void>;
  updateDoctorProfile: (details: DoctorProfileUpdate) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "An unexpected authentication error occurred.";
}

function isUserRole(value: unknown): value is UserRole {
  return value === "admin" || value === "doctor" || value === "staff";
}

async function loadProfile(userId: string): Promise<UserProfile> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, email, full_name, role")
    .eq("id", userId)
    .maybeSingle();

  if (error) throw error;
  if (
    !data
    || typeof data.id !== "string"
    || typeof data.email !== "string"
    || typeof data.full_name !== "string"
    || !isUserRole(data.role)
  ) {
    throw new Error("This account has no valid MediTrack profile. Contact your administrator.");
  }

  const nameParts = data.full_name.trim().split(/\s+/).filter(Boolean);
  let firstName = nameParts[0] ?? "";
  let middleName = nameParts.length > 2 ? nameParts.slice(1, -1).join(" ") : "";
  let lastName = nameParts.length > 1 ? nameParts[nameParts.length - 1] : "";
  let avatarPath: string | null = null;
  const { data: details } = await supabase
    .from("profiles")
    .select("first_name, middle_name, last_name, avatar_path")
    .eq("id", userId)
    .maybeSingle();
  if (details) {
    firstName = details.first_name || firstName;
    middleName = details.middle_name || "";
    lastName = details.last_name || lastName;
    avatarPath = details.avatar_path || null;
  }

  let avatarUrl: string | null = null;
  if (avatarPath) {
    const { data: signedAvatar } = await supabase.storage.from("doctor-avatars").createSignedUrl(avatarPath, 60 * 60);
    avatarUrl = signedAvatar?.signedUrl ?? null;
  }

  let specialty: string | null = null;
  let specialties: string[] = [];
  if (data.role === "doctor") {
    const { data: doctorData, error: doctorError } = await supabase
      .from("doctors")
      .select("specialty")
      .eq("profile_id", data.id)
      .maybeSingle();
    if (doctorError) throw doctorError;
    if (!doctorData || typeof doctorData.specialty !== "string") {
      throw new Error("This doctor account has no specialty profile. Contact your administrator.");
    }
    specialty = doctorData.specialty;
    specialties = specialty.split(",").map((item) => item.trim()).filter(Boolean);
    const { data: specialtyData } = await supabase
      .from("doctors")
      .select("specialties")
      .eq("profile_id", data.id)
      .maybeSingle();
    if (Array.isArray(specialtyData?.specialties)) {
      specialties = specialtyData.specialties.filter((item): item is string => typeof item === "string");
    }
  }

  return {
    id: data.id,
    email: data.email,
    fullName: data.full_name,
    firstName,
    middleName,
    lastName,
    role: data.role,
    specialty,
    specialties,
    avatarPath,
    avatarUrl,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | null = null;

    try {
      const supabase = getSupabaseClient();
      const authChange = supabase.auth.onAuthStateChange((event, nextSession) => {
        setSession(nextSession);
        if (!nextSession || event === "SIGNED_IN" || event === "INITIAL_SESSION" || event === "USER_UPDATED") {
          setProfile(null);
          setError(null);
          setLoading(Boolean(nextSession));
        }
      });
      unsubscribe = () => authChange.data.subscription.unsubscribe();

      void supabase.auth.getSession().then(({ data, error: sessionError }) => {
        if (!active) return;
        if (sessionError) {
          setError(sessionError.message);
          setLoading(false);
          return;
        }
        setSession(data.session);
        if (!data.session) setLoading(false);
      }).catch((sessionError: unknown) => {
        if (!active) return;
        setError(errorMessage(sessionError));
        setLoading(false);
      });
    } catch (clientError) {
      setError(errorMessage(clientError));
      setLoading(false);
    }

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  useEffect(() => {
    if (!session) {
      setProfile(null);
      return;
    }

    let active = true;
    setLoading(true);
    void loadProfile(session.user.id).then((nextProfile) => {
      if (!active) return;
      setProfile(nextProfile);
      setError(null);
      setLoading(false);
    }).catch((profileError: unknown) => {
      if (!active) return;
      setProfile(null);
      setError(errorMessage(profileError));
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [session?.user.id]);

  const signIn = useCallback(async (email: string, password: string) => {
    const supabase = getSupabaseClient();
    setError(null);
    const { data, error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (signInError) throw signInError;

    try {
      const nextProfile = await loadProfile(data.user.id);
      setSession(data.session);
      setProfile(nextProfile);
      setLoading(false);
      return { user: data.user, profile: nextProfile };
    } catch (profileError) {
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) {
        throw new Error(`${errorMessage(profileError)} Sign-out also failed: ${signOutError.message}`);
      }
      throw profileError;
    }
  }, []);

  const signOut = useCallback(async () => {
    const { error: signOutError } = await getSupabaseClient().auth.signOut();
    if (signOutError) throw signOutError;
  }, []);

  const updateDoctorProfile = useCallback(async (details: DoctorProfileUpdate) => {
    const current = profile;
    if (!current || current.role !== "doctor") throw new Error("A signed-in doctor profile is required.");
    const supabase = getSupabaseClient();
    const firstName = details.firstName.trim();
    const middleName = details.middleName.trim();
    const lastName = details.lastName.trim();
    const specialties = [...new Set(details.specialties.map((item) => item.trim()).filter(Boolean))];
    const specialty = specialties.join(", ");
    const fullName = [firstName, middleName, lastName].filter(Boolean).join(" ");
    let avatarPath = details.removeAvatar ? null : current.avatarPath;

    if (details.avatarFile) {
      const extension = details.avatarFile.type === "image/png" ? "png" : details.avatarFile.type === "image/webp" ? "webp" : "jpg";
      avatarPath = `${current.id}/avatar.${extension}`;
      const { error: uploadError } = await supabase.storage.from("doctor-avatars").upload(avatarPath, details.avatarFile, {
        cacheControl: "3600",
        contentType: details.avatarFile.type,
        upsert: true,
      });
      if (uploadError) {
        if (uploadError.message.toLowerCase().includes("bucket not found")) {
          throw new Error("Profile photo storage isn’t configured in Supabase yet. Apply the pending doctor profile migration, then try again.");
        }
        throw uploadError;
      }
    }

    const { error: updateError } = await supabase.rpc("update_own_doctor_profile", {
      p_first_name: firstName,
      p_middle_name: middleName,
      p_last_name: lastName,
      p_specialties: specialties,
      p_avatar_path: avatarPath,
    });
    if (updateError) {
      if (/update_own_doctor_profile|function .* does not exist|schema cache/i.test(updateError.message)) {
        throw new Error("Doctor profile updates aren’t configured in Supabase yet. Apply the pending doctor profile migrations, then try again.");
      }
      throw updateError;
    }

    if (current.avatarPath && current.avatarPath !== avatarPath) {
      await supabase.storage.from("doctor-avatars").remove([current.avatarPath]);
    }
    let avatarUrl: string | null = null;
    if (avatarPath) {
      const { data: signedAvatar } = await supabase.storage.from("doctor-avatars").createSignedUrl(avatarPath, 60 * 60);
      avatarUrl = signedAvatar?.signedUrl ?? null;
    }
    setProfile((loaded) => loaded?.role === "doctor"
      ? { ...loaded, fullName, firstName, middleName, lastName, specialty, specialties, avatarPath, avatarUrl }
      : loaded);
  }, [profile]);

  const value = useMemo(
    () => ({ session, profile, loading, error, signIn, signOut, updateDoctorProfile }),
    [session, profile, loading, error, signIn, signOut, updateDoctorProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider.");
  return context;
}
