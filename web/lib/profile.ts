export type ProfileFields = {
  display_name: string;
  job_title: string;
  job_role: string;
  organisation: string;
  sector: string;
  team_size: string;
  use_case: string;
  experience_level: string;
};

export const EMPTY_PROFILE: ProfileFields = {
  display_name: "",
  job_title: "",
  job_role: "",
  organisation: "",
  sector: "",
  team_size: "",
  use_case: "",
  experience_level: "",
};

export const ROLE_OPTIONS = [
  { value: "", label: "Select a role" },
  { value: "data_scientist", label: "Data scientist" },
  { value: "ml_engineer", label: "ML engineer" },
  { value: "data_analyst", label: "Data analyst" },
  { value: "product_manager", label: "Product manager" },
  { value: "researcher", label: "Researcher" },
  { value: "risk_compliance", label: "Risk or compliance" },
  { value: "educator", label: "Educator" },
  { value: "student", label: "Student" },
  { value: "other", label: "Other" },
];

export const USE_CASE_OPTIONS = [
  { value: "", label: "Select a primary use" },
  { value: "dataset_review", label: "Dataset pre-flight" },
  { value: "research", label: "Research or study" },
  { value: "other", label: "Other" },
];

export const SECTOR_OPTIONS = [
  { value: "", label: "Select a sector" },
  { value: "technology", label: "Technology" },
  { value: "finance", label: "Finance and banking" },
  { value: "healthcare", label: "Healthcare" },
  { value: "education", label: "Education" },
  { value: "public_sector", label: "Public sector" },
  { value: "research", label: "Research and academia" },
  { value: "nonprofit", label: "Non-profit" },
  { value: "other", label: "Other" },
];

export const TEAM_SIZE_OPTIONS = [
  { value: "", label: "Select team size" },
  { value: "solo", label: "Just me" },
  { value: "2_10", label: "2-10 people" },
  { value: "11_50", label: "11-50 people" },
  { value: "51_200", label: "51-200 people" },
  { value: "201_1000", label: "201-1,000 people" },
  { value: "1000_plus", label: "1,000+ people" },
];

export const EXPERIENCE_OPTIONS = [
  { value: "", label: "Select experience" },
  { value: "new", label: "New to fairness checks" },
  { value: "some", label: "Some experience" },
  { value: "practitioner", label: "Regular practitioner" },
  { value: "expert", label: "Expert reviewer" },
];

export function profileFromAccount(
  account: Partial<Record<keyof ProfileFields, string | null>>,
): ProfileFields {
  return {
    display_name: account.display_name ?? "",
    job_title: account.job_title ?? "",
    job_role: account.job_role ?? "",
    organisation: account.organisation ?? "",
    sector: account.sector ?? "",
    team_size: account.team_size ?? "",
    use_case: account.use_case ?? "",
    experience_level: account.experience_level ?? "",
  };
}

export function mandatoryComplete(profile: ProfileFields): boolean {
  return Boolean(profile.display_name.trim() && profile.job_role && profile.use_case);
}
