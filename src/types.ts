export type Company = {
  domain: string;
  name?: string;
  grade?: string;
};

export type Contact = {
  firstName: string;
  lastName: string;
  fullName: string;
  title: string;
  linkedinUrl: string;
  personId: string;
  companyDomain: string;
  companyName?: string;
  headline?: string;
  tenureYears?: number;
  companyPitch?: string;
  email?: string;
};

export type Draft = {
  subject: string;
  body: string;
};

export type Outreach = {
  contact: Contact;
  subject: string;
  body: string;
};

export type RunOptions = {
  limit: number;
  perDomain: number;
  seniorities: string[];
  concurrency: number;
  cache: boolean;
  refresh: boolean;
};

export type Stage = {
  update: (msg: string) => void;
  done: (msg: string) => void;
};

export type Reporter = {
  stage: (label: string) => Stage;
  note: (msg: string) => void;
};
